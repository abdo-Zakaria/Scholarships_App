/**
 * test_university_compare.js — Zero-Dependency Node.js Unit Tests for Phase 12
 * Tests docs/js/university_compare.js against real docs/data/home_universities.json
 * and docs/data/scholarships.json.
 *
 * Run: node scripts/test_university_compare.js
 */

'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const Compare = require('../docs/js/university_compare.js');

const ROOT = path.resolve(__dirname, '..');
const homeUnisData = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'docs', 'data', 'home_universities.json'), 'utf8')
);
const scholarshipsData = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'docs', 'data', 'scholarships.json'), 'utf8')
);

const unisById = new Map(homeUnisData.universities.map((u) => [u.id, u]));
const schById = new Map(scholarshipsData.scholarships.map((s) => [s.id, s]));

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
console.log('Scholarships_App — Phase 12 Home University QS 2026 Comparator Tests');
console.log('====================================================================');

test('1. Default Egypt Engineering Faculty is Ain Shams (Eng #=245, World #=542) & all entries are Egypt-only', () => {
  assert.strictEqual(homeUnisData.metadata.default_university_id, 'eg-ain-shams-eng');
  const ainShams = unisById.get('eg-ain-shams-eng');
  assert.ok(ainShams, 'eg-ain-shams-eng must exist');
  assert.strictEqual(ainShams.is_default, true);
  assert.strictEqual(ainShams.qs_eng_tech_rank_num, 245);
  assert.strictEqual(ainShams.qs_world_rank_num, 542);
  assert.ok(homeUnisData.universities.length >= 25, 'Must include comprehensive Egyptian faculties');
  for (const u of homeUnisData.universities) {
    assert.strictEqual(u.country_code, 'EG', `Expected Egypt-only entry, got ${u.id} (${u.country_code})`);
  }
});

test('2. Ain Shams & Cairo Engineering compare accurately against MIT (higher), lower-ranked (lower), KAUST (specialized), Embassy (multi)', () => {
  const ainShams = unisById.get('eg-ain-shams-eng');
  const cairo = unisById.get('eg-cairo-eng');
  const mit = schById.get('us-mit-biomechatronics');
  const bme = schById.get('hu-bme-mechatronics'); // World #711-720
  const scienceTokyo = schById.get('jp-science-tokyo-igp'); // Eng #245
  const kaust = schById.get('sa-kaust-ms-phd'); // specialized_research
  const daad = schById.get('de-daad-epos'); // embassy

  assert.ok(ainShams && cairo && mit && bme && scienceTokyo && kaust && daad);

  // Ain Shams vs MIT -> higher (Eng #1 vs Eng #245)
  const cmpMit = Compare.compareTargetToHome(mit, ainShams);
  assert.strictEqual(cmpMit.status, 'higher');
  assert.strictEqual(cmpMit.basis, 'eng_tech');
  assert.strictEqual(cmpMit.delta, 244);

  // Ain Shams vs Science Tokyo (Eng #245 vs Eng #245) -> similar
  const cmpSimilar = Compare.compareTargetToHome(scienceTokyo, ainShams);
  assert.strictEqual(cmpSimilar.status, 'similar');
  assert.strictEqual(cmpSimilar.delta, 0);

  // Ain Shams vs BME (World #711 vs World #542) -> lower
  const cmpLower = Compare.compareTargetToHome(bme, ainShams);
  assert.strictEqual(cmpLower.status, 'lower');
  assert.strictEqual(cmpLower.basis, 'world');
  assert.ok(cmpLower.delta < -25);

  // Cairo (Eng #141) vs Science Tokyo (Eng #245) -> lower (-104)
  const cmpCairoLower = Compare.compareTargetToHome(scienceTokyo, cairo);
  assert.strictEqual(cmpCairoLower.status, 'lower');
  assert.strictEqual(cmpCairoLower.delta, -104);

  // Specialized institute (KAUST) -> specialized
  const cmpKaust = Compare.compareTargetToHome(kaust, ainShams);
  assert.strictEqual(cmpKaust.status, 'specialized');

  // Embassy (DAAD) -> multi
  const cmpDaad = Compare.compareTargetToHome(daad, ainShams);
  assert.strictEqual(cmpDaad.status, 'multi');

  // Null homeUni -> null
  assert.strictEqual(Compare.compareTargetToHome(mit, null), null);
});

test('3. Unranked Egyptian Engineering faculty (e.g., Minia / Zewail City) treats QS-ranked target as higher', () => {
  const minia = unisById.get('eg-minia-eng');
  const bme = schById.get('hu-bme-mechatronics');
  const kaust = schById.get('sa-kaust-ms-phd');
  assert.ok(minia && minia.qs_world_rank_num === null && minia.qs_eng_tech_rank_num === null);

  const cmpBme = Compare.compareTargetToHome(bme, minia);
  assert.strictEqual(cmpBme.status, 'higher');
  assert.strictEqual(cmpBme.basis, 'unranked_home');

  const cmpKaust = Compare.compareTargetToHome(kaust, minia);
  assert.strictEqual(cmpKaust.status, 'specialized');
});

test('4. summarizePlatformAgainstHome partitions all university scholarships cleanly with 0 NaN', () => {
  const expectedTotalUnis = scholarshipsData.scholarships.filter((s) => s.type === 'university').length;
  assert.ok(expectedTotalUnis >= 100, `Expected >= 100 university scholarships (got ${expectedTotalUnis})`);

  for (const id of ['eg-ain-shams-eng', 'eg-cairo-eng', 'eg-guc-eng', 'eg-minia-eng']) {
    const uni = unisById.get(id);
    const sum = Compare.summarizePlatformAgainstHome(scholarshipsData.scholarships, uni);
    assert.strictEqual(sum.totalUniversities, expectedTotalUnis);
    const partition = sum.higherCount + sum.similarCount + sum.lowerCount + sum.specializedCount + sum.unknownCount;
    assert.strictEqual(partition, expectedTotalUnis, `Partition mismatch for ${id}: ${partition} !== ${expectedTotalUnis}`);
    assert.strictEqual(sum.unknownCount, 0, `No university should be unknown for ${id}`);
    assert.ok(Array.isArray(sum.topUpgrades) && sum.topUpgrades.length === 5, `Expected 5 topUpgrades for ${id}`);
    for (const key of ['totalUniversities', 'higherCount', 'similarCount', 'lowerCount', 'specializedCount']) {
      assert.ok(Number.isInteger(sum[key]) && !Number.isNaN(sum[key]), `${key} must be valid integer`);
    }
  }
});

test('5. Bilingual Arabic/English/alias search finds Ain Shams, Cairo, GUC, and Shoubra cleanly', () => {
  const unis = homeUnisData.universities;
  const r1 = Compare.searchUniversities(unis, 'عين شمس');
  assert.ok(r1.length >= 1 && r1[0].id === 'eg-ain-shams-eng', 'Arabic "عين شمس" must match Ain Shams first');

  const r2 = Compare.searchUniversities(unis, 'Cairo');
  assert.ok(r2.some((u) => u.id === 'eg-cairo-eng'), 'English "Cairo" must match Cairo University');

  const r3 = Compare.searchUniversities(unis, 'القاهره');
  assert.ok(r3.some((u) => u.id === 'eg-cairo-eng'), 'Normalized Arabic "القاهره" must match Cairo University');

  const r4 = Compare.searchUniversities(unis, 'GUC');
  assert.ok(r4.length >= 1 && r4[0].id === 'eg-guc-eng', 'Alias "GUC" must match German University in Cairo');

  const r5 = Compare.searchUniversities(unis, 'شبرا');
  assert.ok(r5.some((u) => u.id === 'eg-benha-eng'), 'Alias "شبرا" must match Benha (Shoubra) Engineering');
});

console.log('====================================================================');
if (process.exitCode && process.exitCode !== 0) {
  console.error('[FAIL] One or more Phase 12 unit tests FAILED.');
} else {
  console.log(`[OK] All ${passed}/5 Phase 12 Home University QS 2026 Comparator tests PASSED.`);
}
console.log('====================================================================');
