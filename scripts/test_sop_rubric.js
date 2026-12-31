/**
 * test_sop_rubric.js — Zero-Dependency Node.js Unit Tests for Phase 11
 * Tests BOTH:
 *   1. docs/js/sop_rubric.js   (100-Point Academic Letter Rubric, Red Flags, Find-and-Replace, [INSERT] Guard)
 *   2. docs/js/sop_exporter.js (Pure-JS OOXML .docx PKZIP generator, XML escaping, Print-PDF HTML builder)
 *
 * Run: node scripts/test_sop_rubric.js
 */

'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const Rubric = require('../docs/js/sop_rubric.js');
const Exporter = require('../docs/js/sop_exporter.js');

const ROOT = path.resolve(__dirname, '..');
const writingStandards = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'docs', 'data', 'writing_standards.json'), 'utf8')
);
const scholarshipsData = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'docs', 'data', 'scholarships.json'), 'utf8')
);

const byId = new Map(scholarshipsData.scholarships.map((s) => [s.id, s]));

let passed = 0;
function test(name, fn) {
  try {
    fn();
    console.log(`  [PASS] ${name}`);
    passed += 1;
  } catch (err) {
    console.error(`  [FAIL] ${name}`);
    console.error('        ', err.message);
    process.exitCode = 1;
  }
}

console.log('====================================================================');
console.log('Scholarships_App — Phase 11 SOP Rubric & Pure-JS .docx Unit Tests');
console.log('====================================================================');

test('1. Weak cliché draft triggers high Red Flags, catches [INSERT], fails Find-and-Replace, scores < 55', () => {
  const kaust = byId.get('sa-kaust-ms-phd');
  assert.ok(kaust, 'KAUST scholarship must exist');

  const weakDraft = Rubric.buildWeakSampleDraft({
    docType: 'sop',
    scholarshipNameEn: kaust.name_en,
    programName: kaust.program_name,
  });

  const res = Rubric.evaluateLetterDraft(
    weakDraft,
    {
      docType: 'sop',
      targetWordLimit: 750,
      degreeLevel: 'research_phd',
      scholarshipNameEn: kaust.name_en,
      scholarshipNameAr: kaust.name_ar,
      programName: kaust.program_name,
      professorsOrLabs: 'KAUST RISC Lab, Prof. Eric Feron',
    },
    writingStandards
  );

  assert.strictEqual(res.isEmpty, false);
  assert.strictEqual(res.pillars.length, 5, 'Must have exactly 5 pillars');
  const maxSum = res.pillars.reduce((acc, p) => acc + p.maxPoints, 0);
  const scoreSum = res.pillars.reduce((acc, p) => acc + p.score, 0);
  assert.strictEqual(maxSum, 100, '5 pillars maxPoints must sum strictly to 100');
  assert.strictEqual(scoreSum, res.totalScore, 'totalScore must equal sum of 5 pillars');

  assert.ok(res.totalScore < 55, `Weak draft should score < 55, got ${res.totalScore}`);
  assert.strictEqual(res.findAndReplacePassed, false, 'Weak generic draft must fail Find-and-Replace');
  assert.ok(res.placeholderCount >= 2, `Should catch [INSERT ...] placeholders, got ${res.placeholderCount}`);
  assert.ok(
    res.redFlagMatches.some((m) => m.ruleId === 'childhood_cliche' && m.severity === 'high'),
    'Must flag childhood cliché'
  );
  assert.ok(
    res.redFlagMatches.some((m) => m.ruleId === 'generic_university_flattery' && m.severity === 'high'),
    'Must flag prestigious/world-class flattery'
  );
  assert.ok(
    res.redFlagMatches.some((m) => m.ruleId === 'empty_buzzwords' && m.severity === 'high'),
    'Must flag passionate/hard-working buzzwords'
  );

  // Verify exact character offsets match matchedText inside draft
  for (const issue of [...res.placeholderMatches, ...res.redFlagMatches]) {
    const sliced = weakDraft.slice(issue.startIndex, issue.endIndex);
    assert.strictEqual(sliced, issue.matchedText, `Offset mismatch for "${issue.matchedText}"`);
  }
});

test('2. Strong KAUST-tailored ~750-word SOP passes Find-and-Replace, 0 placeholders, scores >= 85', () => {
  const kaust = byId.get('sa-kaust-ms-phd');
  const strongDraft = Rubric.buildStrongSampleDraft({
    docType: 'sop',
    scholarshipNameEn: kaust.name_en,
    programName: kaust.program_name,
  });

  const res = Rubric.evaluateLetterDraft(
    strongDraft,
    {
      docType: 'sop',
      targetWordLimit: 750,
      degreeLevel: 'research_phd',
      scholarshipNameEn: kaust.name_en,
      scholarshipNameAr: kaust.name_ar,
      programName: kaust.program_name,
      professorsOrLabs: 'KAUST RISC Lab, Prof. Eric Feron',
    },
    writingStandards
  );

  assert.strictEqual(res.isEmpty, false);
  const scoreSum = res.pillars.reduce((acc, p) => acc + p.score, 0);
  assert.strictEqual(scoreSum, res.totalScore);
  assert.strictEqual(res.placeholderCount, 0, 'Strong draft must have 0 unresolved placeholders');
  assert.strictEqual(res.redFlagMatches.length, 0, `Strong draft should have 0 red flags, got ${res.redFlagMatches.map((m) => m.matchedText).join(', ')}`);
  assert.strictEqual(res.findAndReplacePassed, true, 'Strong KAUST draft must pass Find-and-Replace');
  assert.ok(res.evidenceSnippets.length >= 4, 'Must detect quantitative/engineering evidence snippets');
  assert.ok(res.totalScore >= 85, `Strong draft must score >= 85, got ${res.totalScore}`);
});

test('3. Cold Email (180w with Subject:) and German LOM (550w with Dear + Sincerely) evaluate cleanly', () => {
  const kaust = byId.get('sa-kaust-ms-phd');
  const tum = byId.get('de-tum-rci');
  assert.ok(tum, 'TUM scholarship must exist');

  // Cold Email
  const emailDraft = Rubric.buildStrongSampleDraft({
    docType: 'cold_email',
    scholarshipNameEn: kaust.name_en,
    programName: kaust.program_name,
  });
  const emailRes = Rubric.evaluateLetterDraft(
    emailDraft,
    {
      docType: 'cold_email',
      targetWordLimit: 180,
      scholarshipNameEn: kaust.name_en,
      programName: kaust.program_name,
      professorsOrLabs: 'Prof. Feron',
    },
    writingStandards
  );
  assert.strictEqual(emailRes.placeholderCount, 0);
  assert.strictEqual(emailRes.redFlagMatches.length, 0);
  assert.strictEqual(emailRes.findAndReplacePassed, true);
  assert.ok(emailRes.totalScore >= 85, `Strong Cold Email should score >= 85, got ${emailRes.totalScore}`);

  // German LOM (TUM)
  const lomDraft = Rubric.buildStrongSampleDraft({
    docType: 'lom',
    scholarshipNameEn: tum.name_en,
    programName: tum.program_name,
  });
  const lomRes = Rubric.evaluateLetterDraft(
    lomDraft,
    {
      docType: 'lom',
      targetWordLimit: 550,
      scholarshipNameEn: tum.name_en,
      programName: tum.program_name,
      professorsOrLabs: 'Robotics and Autonomous Systems Laboratory',
    },
    writingStandards
  );
  assert.strictEqual(lomRes.placeholderCount, 0);
  assert.strictEqual(lomRes.redFlagMatches.length, 0);
  assert.strictEqual(lomRes.findAndReplacePassed, true);
  assert.ok(lomRes.totalScore >= 85, `Strong TUM LOM should score >= 85, got ${lomRes.totalScore}`);

  // Numeric IEEE citations like [1] and [2, 3] must NOT trigger false-positive placeholder alerts
  const draftWithCitations = `${lomDraft}\n\nReferences: Adaptive control stability proofs [1] and sensor fusion benchmarks [2, 3].`;
  const citeRes = Rubric.evaluateLetterDraft(
    draftWithCitations,
    {
      docType: 'lom',
      targetWordLimit: 550,
      scholarshipNameEn: tum.name_en,
      programName: tum.program_name,
    },
    writingStandards
  );
  assert.strictEqual(citeRes.placeholderCount, 0, 'Numeric citations [1] / [2, 3] must not be flagged as placeholders');
});

test('4. Pure-JS buildDocxUint8Array generates valid OOXML PKZIP with escaped XML & Print HTML', () => {
  const sampleText =
    'Subject: Motivation & Research Plan <2027>\n\n' +
    'Dear Admissions Committee,\n\n' +
    'I engineered a 5-DOF prosthetic hand with 93.2% accuracy (< 36 ms latency) & 27% mass reduction using C++ "real-time" FreeRTOS & STM32H7.\n\n' +
    'Sincerely,\nYoussef Ahmed Hassan';

  const bytes = Exporter.buildDocxUint8Array({
    draftText: sampleText,
    docType: 'lom',
    docShortCode: 'LOM',
    docTitleEn: 'Letter of Motivation',
    applicantName: 'Youssef Ahmed Hassan',
    universityNameEn: 'Technical University of Munich (TUM)',
    programName: 'M.Sc. in Robotics, Cognition, Intelligence',
    fontFamily: 'Times New Roman',
    fontSizePt: 11.5,
    lineSpacing: 1.15,
    includeFormalHeader: true,
  });

  assert.ok(bytes instanceof Uint8Array, 'Must return Uint8Array');
  assert.ok(bytes.length > 1500, `DOCX binary too small: ${bytes.length}`);

  // PK\x03\x04 local header signature
  assert.strictEqual(bytes[0], 0x50, 'Byte 0 must be P (0x50)');
  assert.strictEqual(bytes[1], 0x4b, 'Byte 1 must be K (0x4B)');
  assert.strictEqual(bytes[2], 0x03, 'Byte 2 must be 0x03');
  assert.strictEqual(bytes[3], 0x04, 'Byte 3 must be 0x04');

  // Verify required OOXML filenames & XML-escaped special chars appear in the uncompressed ZIP store
  const rawStr = Buffer.from(bytes).toString('utf8');
  for (const requiredEntry of [
    '[Content_Types].xml',
    '_rels/.rels',
    'word/_rels/document.xml.rels',
    'word/styles.xml',
    'word/document.xml',
  ]) {
    assert.ok(rawStr.includes(requiredEntry), `Missing required OOXML entry: ${requiredEntry}`);
  }
  assert.ok(rawStr.includes('Motivation &amp; Research Plan &lt;2027&gt;'), 'Must XML-escape &, <, >');
  assert.ok(rawStr.includes('&quot;real-time&quot;'), 'Must XML-escape double quotes');
  assert.ok(rawStr.includes('Times New Roman'), 'Must embed selected font in styles.xml');

  // Verify clean filename suggestion & Print HTML builder
  const fname = Exporter.suggestFilename(
    { universityNameEn: 'KAUST — King Abdullah University', docShortCode: 'SOP' },
    'docx'
  );
  assert.strictEqual(fname, 'KAUST_SOP_Draft.docx');

  const printHtml = Exporter.buildPrintHtml({
    draftText: sampleText,
    docType: 'lom',
    docTitleEn: 'Letter of Motivation',
    applicantName: 'Youssef Ahmed Hassan',
    universityNameEn: 'Technical University of Munich (TUM)',
    fontFamily: 'Times New Roman',
    includeFormalHeader: true,
  });
  assert.ok(printHtml.includes('@page'), 'Print HTML must include @page rules');
  assert.ok(printHtml.includes('Motivation &amp; Research Plan &lt;2027&gt;'), 'Print HTML must escape HTML entities');
});

console.log('====================================================================');
if (process.exitCode && process.exitCode !== 0) {
  console.error('[FAIL] One or more Phase 11 unit tests FAILED.');
} else {
  console.log(`[OK] All ${passed}/4 Phase 11 SOP Rubric & Pure-JS .docx tests PASSED.`);
}
console.log('====================================================================');
