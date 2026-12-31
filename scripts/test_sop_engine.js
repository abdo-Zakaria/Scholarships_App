#!/usr/bin/env node
/**
 * test_sop_engine.js — Zero-Dependency Node.js Unit Test Suite for Phase 10 (docs/js/sop_engine.js)
 *
 * Tests against REAL docs/data/writing_standards.json and docs/data/scholarships.json:
 *   1. resolveStudioConfig auto-configures KAUST (sop + 750 words), TUM/DAAD (lom + European word limit), and custom target.
 *   2. calculateSectionWordBudgets sums strictly to targetWordLimit across ALL 6 document types and multiple targets (180, 550, 750, 1000).
 *   3. buildMasterPrompt generates distinct non-empty prompts for all 6 document types, injects anti-hallucination placeholders when Professors/Labs omitted, and respects Taught vs Research focus.
 *   4. analyzeDraftStats accurately counts words, paragraphs, estimated pages, and empty/under/ideal/over compliance statuses.
 */

'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const Engine = require(path.join(ROOT, 'docs', 'js', 'sop_engine.js'));

const writingStandards = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'docs', 'data', 'writing_standards.json'), 'utf8')
);
const dataset = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'docs', 'data', 'scholarships.json'), 'utf8')
);

const scholarshipsById = new Map(dataset.scholarships.map((s) => [s.id, s]));
const countriesById = new Map(dataset.countries.map((c) => [c.id, c]));

let passed = 0;
function runTest(name, fn) {
  fn();
  passed += 1;
  console.log(`  [PASS] ${name}`);
}

console.log('====================================================================');
console.log('Scholarships_App — Phase 10 SOP Engine Unit Tests');
console.log('====================================================================');

// Test 1: resolveStudioConfig for KAUST, TUM, DAAD, and Custom Target
runTest('1. resolveStudioConfig auto-selects KAUST (SOP 750w), TUM/DAAD (LOM), and Custom fallback', () => {
  const kaust = scholarshipsById.get('sa-kaust-ms-phd');
  assert.ok(kaust, 'KAUST entry must exist');
  const kaustCfg = Engine.resolveStudioConfig(kaust, null, writingStandards, countriesById);
  assert.equal(kaustCfg.docType, 'sop');
  assert.equal(kaustCfg.targetWordLimit, 750);
  assert.ok(kaustCfg.recommendedDocTypes.includes('sop'));

  // Explicit override to secondary doc type (cold_email) switches word limit to cold_email ideal (~180)
  const kaustEmailCfg = Engine.resolveStudioConfig(kaust, 'cold_email', writingStandards, countriesById);
  assert.equal(kaustEmailCfg.docType, 'cold_email');
  assert.equal(kaustEmailCfg.targetWordLimit, 180);

  const tum = scholarshipsById.get('de-tum-rci');
  const daad = scholarshipsById.get('de-daad-epos');
  const tumCfg = Engine.resolveStudioConfig(tum, null, writingStandards, countriesById);
  const daadCfg = Engine.resolveStudioConfig(daad, null, writingStandards, countriesById);
  assert.equal(tumCfg.docType, 'lom');
  assert.ok(tumCfg.targetWordLimit >= 400 && tumCfg.targetWordLimit <= 700);
  assert.equal(daadCfg.docType, 'lom');
  assert.ok(daadCfg.targetWordLimit >= 400 && daadCfg.targetWordLimit <= 700);

  const customCfg = Engine.resolveStudioConfig(null, null, writingStandards, countriesById);
  assert.equal(customCfg.docType, 'sop');
  assert.equal(customCfg.scholarshipContext.isCustom, true);
  assert.ok(customCfg.targetWordLimit >= 700);
});

// Test 2: calculateSectionWordBudgets sums strictly to targetWordLimit across all 6 doc types & targets
runTest('2. calculateSectionWordBudgets sums strictly to targetWordLimit for all 6 doc types & multiple targets', () => {
  const targets = [180, 550, 750, 1000];
  assert.equal(writingStandards.document_types.length, 6);

  for (const docSpec of writingStandards.document_types) {
    for (const target of targets) {
      const budgets = Engine.calculateSectionWordBudgets(docSpec, target);
      assert.equal(budgets.length, docSpec.sections.length);
      const sum = budgets.reduce((acc, b) => acc + b.allocatedWords, 0);
      assert.equal(sum, target, `${docSpec.id} @ ${target} words summed to ${sum}`);
      for (const b of budgets) {
        assert.ok(b.allocatedWords >= 10, `${docSpec.id}.${b.id} allocated < 10 words`);
      }
    }
  }
});

// Test 3: buildMasterPrompt across all 6 types + anti-hallucination placeholder + Taught vs Research
runTest('3. buildMasterPrompt produces distinct prompts across all 6 types with anti-hallucination & degree focus', () => {
  const kaust = scholarshipsById.get('sa-kaust-ms-phd');
  const seenPrompts = new Set();

  for (const docSpec of writingStandards.document_types) {
    const cfg = Engine.resolveStudioConfig(kaust, docSpec.id, writingStandards, countriesById);
    const built = Engine.buildMasterPrompt(
      {
        ...Engine.DEMO_SOP_INPUTS,
        degreeLevel: 'research_phd',
        wordLimit: cfg.targetWordLimit,
      },
      cfg.docSpec,
      cfg.scholarshipContext
    );

    assert.ok(built.prompt.length > 800, `${docSpec.id} prompt too short`);
    assert.ok(built.prompt.includes(docSpec.name_en), `${docSpec.id} prompt must include document name`);
    assert.ok(built.prompt.includes('ZERO FABRICATION'), 'Must enforce anti-hallucination guardrail');
    assert.ok(built.prompt.includes('Research M.Sc.'), 'Must include Research focus directive');
    assert.ok(!seenPrompts.has(built.prompt), `Duplicate prompt detected for ${docSpec.id}`);
    seenPrompts.add(built.prompt);
  }

  // Test blank Professors/Labs -> MUST inject explicit placeholder instruction + Arabic warning
  const tum = scholarshipsById.get('de-tum-rci');
  const tumCfg = Engine.resolveStudioConfig(tum, null, writingStandards, countriesById);
  const taughtNoProfs = Engine.buildMasterPrompt(
    {
      ...Engine.DEMO_SOP_INPUTS,
      degreeLevel: 'taught_msc',
      wordLimit: tumCfg.targetWordLimit,
      targetProfessorsLabs: '',
    },
    tumCfg.docSpec,
    tumCfg.scholarshipContext
  );

  assert.ok(
    taughtNoProfs.prompt.includes('DO NOT FABRICATE'),
    'Must instruct not to fabricate professors/modules when omitted'
  );
  assert.ok(
    taughtNoProfs.prompt.includes('[INSERT'),
    'Must include explicit bracketed placeholder directive when professors/labs omitted'
  );
  assert.ok(
    taughtNoProfs.prompt.includes('Taught M.Sc.'),
    'Must include Taught MSc framing directive'
  );
  assert.ok(
    taughtNoProfs.readinessWarningsAr.some((w) => w.includes('PLACEHOLDER')),
    'Must warn user in Arabic about placeholder insertion'
  );
});

// Test 4: analyzeDraftStats accuracy across empty / under / ideal / over
runTest('4. analyzeDraftStats accurately counts words, paragraphs, pages, and empty/under/ideal/over statuses', () => {
  const emptyStats = Engine.analyzeDraftStats('', 750);
  assert.equal(emptyStats.wordCount, 0);
  assert.equal(emptyStats.limitStatus, 'empty');

  const underText = Array(300).fill('robotics').join(' ');
  const underStats = Engine.analyzeDraftStats(underText, 750);
  assert.equal(underStats.wordCount, 300);
  assert.equal(underStats.limitStatus, 'under');

  const idealPara = Array(250).fill('mechatronics').join(' ');
  const idealText = `${idealPara}\n\n${idealPara}\n\n${idealPara}`; // 750 words, 3 paragraphs
  const idealStats = Engine.analyzeDraftStats(idealText, 750);
  assert.equal(idealStats.wordCount, 750);
  assert.equal(idealStats.paragraphCount, 3);
  assert.equal(idealStats.limitStatus, 'ideal');
  assert.ok(idealStats.estimatedPages >= 1.5 && idealStats.estimatedPages <= 1.7);

  const overText = Array(950).fill('automation').join(' ');
  const overStats = Engine.analyzeDraftStats(overText, 750);
  assert.equal(overStats.wordCount, 950);
  assert.equal(overStats.limitStatus, 'over');
});

console.log('====================================================================');
console.log(`[OK] All ${passed}/${passed} Phase 10 SOP Engine unit tests PASSED.`);
console.log('====================================================================');
