#!/usr/bin/env node
/**
 * test_cv_analyzer.js — Zero-Dependency Node.js Unit Test Suite for Phase 9 (docs/js/cv_analyzer.js)
 *
 * Tests against the REAL docs/data/cv_ats_standards.json and docs/data/scholarships.json:
 *   1. Demo Mechatronics CV scores accurately across all 6 pillars (exact integer sum === totalScore, 0..100).
 *   2. Weak/cliché CV ("responsible for", "I worked on", zero numbers) is penalized on verbs & metrics and flags exact phrases.
 *   3. Regional warning triggers when "Date of Birth" / "Marital Status" appear under usa_canada_uk.
 *   4. GPA normalization works across 4.0, percentage %, and Egyptian grades.
 *   5. All 80 scholarships partition cleanly (eligible + almost_eligible + not_yet_eligible === 80) with zero NaN/undefined.
 *   6. What-If IELTS 6.5 delta produces a strictly positive increase when starting from no English test.
 */

'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const Analyzer = require(path.join(ROOT, 'docs', 'js', 'cv_analyzer.js'));

const standards = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'docs', 'data', 'cv_ats_standards.json'), 'utf8')
);
const dataset = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'docs', 'data', 'scholarships.json'), 'utf8')
);

const scholarships = dataset.scholarships;
const countriesMap = new Map(dataset.countries.map((c) => [c.id, c]));

let passed = 0;

function runTest(name, fn) {
  fn();
  passed += 1;
  console.log(`  [PASS] ${name}`);
}

console.log('====================================================================');
console.log('Scholarships_App — Phase 9 CV Analyzer & Matcher Unit Tests');
console.log('====================================================================');

// Test 1: Demo Mechatronics CV — 6-Pillar Audit & Exact Sum Parity
runTest('1. Demo Mechatronics CV scores cleanly across all 6 pillars (sum === totalScore)', () => {
  const report = Analyzer.auditCV(Analyzer.DEMO_MECHATRONICS_CV, standards, {
    targetRegion: 'usa_canada_uk',
    targetTrack: 'all',
  });

  assert.equal(report.pillars.length, 6, 'Must produce exactly 6 pillars');
  const sum = report.pillars.reduce((acc, p) => acc + p.score, 0);
  assert.equal(report.totalScore, sum, 'totalScore must equal exact sum of pillar scores');
  assert.ok(report.totalScore >= 75 && report.totalScore <= 100, `Demo CV should score strong (got ${report.totalScore})`);

  for (const p of report.pillars) {
    assert.ok(Number.isInteger(p.score), `Pillar ${p.id} score must be an integer`);
    assert.ok(p.score >= 0 && p.score <= p.maxPoints, `Pillar ${p.id} score out of bounds`);
  }

  assert.equal(report.trackBreakdown.length, 5, 'Must analyze all 5 canonical tracks');
  assert.equal(report.autoExtractedProfile.gpa4, 3.45, 'Must auto-extract 3.45 GPA from demo CV');
  assert.equal(report.autoExtractedProfile.englishType, 'none', 'Demo CV starts without IELTS/TOEFL');
  assert.ok(report.matchedSkills.length >= 15, `Expected >=15 matched skills (got ${report.matchedSkills.length})`);
  assert.ok(report.matchedMetricSnippets.length >= 3, 'Must extract quantified proof snippets');
});

// Test 2: Weak / Cliché CV Penalty & Exact Flagged Phrases
runTest('2. Weak/cliché CV with zero numbers & first-person pronouns is heavily penalized and flagged', () => {
  const weakCv = `
    Ahmed Ali
    ahmed@gmail.com
    Objective: I am a hard-working and passionate about engineering fast learner.
    Education: Bachelor of Engineering
    Projects:
    I worked on a robot car with my friends. I was responsible for wiring and helped with testing.
    I assisted in various projects during my studies and was involved in lab tasks.
  `;

  const report = Analyzer.auditCV(weakCv, standards, { targetRegion: 'usa_canada_uk' });
  const impactPillar = report.pillars.find((p) => p.id === 'quantified_impact');
  const verbPillar = report.pillars.find((p) => p.id === 'action_verbs_and_language');

  assert.equal(impactPillar.score, 0, 'Zero numbers must score 0/20 on quantified_impact');
  assert.ok(verbPillar.score <= 6, `Weak/first-person CV should score <=6/15 on verbs (got ${verbPillar.score})`);

  const flagLabels = report.flaggedIssues.map((f) => f.labelAr.toLowerCase()).join(' | ');
  assert.ok(flagLabels.includes('responsible for'), 'Must flag "responsible for"');
  assert.ok(flagLabels.includes('worked on'), 'Must flag "worked on"');
  assert.ok(
    report.flaggedIssues.some((f) => f.type === 'first_person'),
    'Must flag first-person pronouns (I / my)'
  );
  assert.ok(report.totalScore < 50, `Weak CV total score should be < 50 (got ${report.totalScore})`);
});

// Test 3: Regional Compliance Warning (USA/Canada/UK)
runTest('3. Regional warning triggers for Date of Birth & Marital Status under usa_canada_uk', () => {
  const cvWithPersonalInfo = `${Analyzer.DEMO_MECHATRONICS_CV}\nDate of Birth: 15/03/2003\nMarital Status: Single\nMilitary Status: Exempted`;

  const reportUS = Analyzer.auditCV(cvWithPersonalInfo, standards, { targetRegion: 'usa_canada_uk' });
  const regFlagsUS = reportUS.flaggedIssues.filter((f) => f.type === 'regional_privacy');
  assert.ok(regFlagsUS.length >= 2, `Expected >=2 regional privacy flags for USA/UK/Canada (got ${regFlagsUS.length})`);

  const structUS = reportUS.pillars.find((p) => p.id === 'structure_and_length');
  const cleanUS = Analyzer.auditCV(Analyzer.DEMO_MECHATRONICS_CV, standards, { targetRegion: 'usa_canada_uk' });
  const structClean = cleanUS.pillars.find((p) => p.id === 'structure_and_length');
  assert.ok(structUS.score < structClean.score, 'Personal info violation under USA/UK must deduct structure points');
});

// Test 4: GPA Scale Normalization (4.0, Percentage %, Egyptian Grades)
runTest('4. GPA scale normalization works accurately across 4.0, %, and Egyptian grades', () => {
  assert.equal(Analyzer.normalizeGpaTo4('4.0', 3.45), 3.45);
  assert.equal(Analyzer.normalizeGpaTo4('4.0', 4.5), 4.0);
  assert.equal(Analyzer.normalizeGpaTo4('percent', 92), 4.0);
  assert.equal(Analyzer.normalizeGpaTo4('percent', 85), 3.7);
  assert.equal(Analyzer.normalizeGpaTo4('percent', 80), 3.4);
  assert.equal(Analyzer.normalizeGpaTo4('percent', 75), 3.1);
  assert.equal(Analyzer.normalizeGpaTo4('percent', 70), 2.8);
  assert.equal(Analyzer.normalizeGpaTo4('percent', 65), 2.5);
  assert.equal(Analyzer.normalizeGpaTo4('egypt_grade', 'excellent_honors'), 3.85);
  assert.equal(Analyzer.normalizeGpaTo4('egypt_grade', 'excellent'), 3.7);
  assert.equal(Analyzer.normalizeGpaTo4('egypt_grade', 'very_good'), 3.05);
  assert.equal(Analyzer.normalizeGpaTo4('egypt_grade', 'good'), 2.5);
});

// Test 5: All Scholarships Partition Cleanly with Zero NaN/Undefined
runTest('5. All scholarships partition strictly into 3 buckets with zero NaN/undefined', () => {
  const audit = Analyzer.auditCV(Analyzer.DEMO_MECHATRONICS_CV, standards, { targetRegion: 'usa_canada_uk' });
  const profile = {
    cvText: Analyzer.DEMO_MECHATRONICS_CV,
    gpaScale: '4.0',
    gpaValue: 3.45,
    gpa4Normalized: 3.45,
    englishType: 'none',
    ieltsScore: null,
    toeflScore: null,
    hasMoi: false,
    hasGre: false,
    greQuant: null,
    hasResearchOrPubs: true,
    targetTrack: 'all',
    targetRegion: 'usa_canada_uk',
  };

  const result = Analyzer.matchScholarships(profile, audit, scholarships, countriesMap);
  const totalPartitioned =
    result.eligible.length + result.almost_eligible.length + result.not_yet_eligible.length;

  assert.ok(scholarships.length >= 150, `Expected >= 150 scholarships in dataset (got ${scholarships.length})`);
  assert.equal(totalPartitioned, scholarships.length, `Partition must sum to ${scholarships.length} (got ${totalPartitioned})`);
  assert.equal(result.top5Recommended.length, 5, 'Must return 5 spotlight recommendations');

  for (const bucketArr of [result.eligible, result.almost_eligible, result.not_yet_eligible]) {
    for (const item of bucketArr) {
      assert.ok(typeof item.matchScore === 'number' && !Number.isNaN(item.matchScore), 'matchScore must be valid number');
      assert.ok(item.matchScore >= 0 && item.matchScore <= 100, 'matchScore out of 0..100 range');
      assert.ok(typeof item.skillOverlapPercent === 'number' && !Number.isNaN(item.skillOverlapPercent));
      assert.ok(Array.isArray(item.checks) && item.checks.length >= 3, 'Each scholarship must have >=3 gap checks');
    }
  }
});

// Test 6: What-If IELTS 6.5 & GRE Simulator Produces Strictly Positive Gains
runTest('6. What-If IELTS 6.5 simulator produces strictly positive eligible delta from no English test', () => {
  const audit = Analyzer.auditCV(Analyzer.DEMO_MECHATRONICS_CV, standards, { targetRegion: 'usa_canada_uk' });
  const baseProfile = {
    cvText: Analyzer.DEMO_MECHATRONICS_CV,
    gpaScale: '4.0',
    gpaValue: 3.45,
    gpa4Normalized: 3.45,
    englishType: 'none',
    ieltsScore: null,
    toeflScore: null,
    hasMoi: false,
    hasGre: false,
    greQuant: null,
    hasResearchOrPubs: true,
    targetTrack: 'all',
    targetRegion: 'usa_canada_uk',
  };

  const baseMatch = Analyzer.matchScholarships(baseProfile, audit, scholarships, countriesMap);
  const ielts65Match = Analyzer.matchScholarships(
    { ...baseProfile, englishType: 'ielts', ieltsScore: 6.5 },
    audit,
    scholarships,
    countriesMap
  );
  const insights = Analyzer.computeWhatIfInsights(baseProfile, audit, scholarships, countriesMap);

  const ieltsInsight = insights.find((i) => i.id === 'ielts_65');
  assert.ok(ieltsInsight, 'Must generate an IELTS 6.5 What-If insight when user has no English test');
  assert.ok(ieltsInsight.delta > 0, `IELTS 6.5 delta must be > 0 (got ${ieltsInsight.delta})`);
  assert.equal(
    ielts65Match.eligible.length - baseMatch.eligible.length,
    ieltsInsight.delta,
    'What-If insight delta must match exact eligible increase'
  );

  console.log(
    `         -> Demo GPA 3.45: No English = ${baseMatch.eligible.length} eligible | With IELTS 6.5 = ${ielts65Match.eligible.length} eligible (+${ieltsInsight.delta})`
  );
});

console.log('====================================================================');
console.log(`[OK] All ${passed}/${passed} Phase 9 CV Analyzer & Scholarship Matcher tests PASSED.`);
console.log('====================================================================');
