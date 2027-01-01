/**
 * university_compare.js — Pure Dual-Runtime Home University QS 2026 Comparator Engine (Phase 12)
 *
 * Compares any tracked scholarship's university ranking (QS World University Rankings 2026 &
 * QS Engineering & Technology 2026) fairly against the applicant's home Egyptian Faculty of Engineering
 * (defaulting to Faculty of Engineering, Ain Shams University).
 *
 * Apples-to-Apples Comparison Rules:
 *   1. Embassy / multi-university scholarships -> status: "multi"
 *   2. Specialized graduate-only research institutes (e.g., KAUST, MBZUAI, Sant'Anna, KAIST, HBKU) -> status: "specialized"
 *   3. Regular universities:
 *      - When BOTH target and home faculty have verified QS Engineering & Technology 2026 ranks -> compare Engineering vs Engineering!
 *      - Otherwise when BOTH have verified QS World 2026 overall ranks -> compare QS World vs QS World!
 *      - When home faculty is unranked in QS World & QS Eng 2026 -> any QS-ranked target is "higher".
 *   4. Band threshold: delta = homeRank - targetRank
 *      - delta > 25           -> "higher"  (⬆️ أعلى من جامعتك)
 *      - Math.abs(delta) <= 25 -> "similar" (↔️ مقاربة لتصنيف جامعتك)
 *      - delta < -25          -> "lower"   (⬇️ أقل من جامعتك)
 *
 * Works identically in:
 *   - Browser (<script src="./js/university_compare.js" defer> -> window.ScholarshipsUniversityCompare)
 *   - Node.js (require('../docs/js/university_compare.js') with zero external dependencies)
 */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ScholarshipsUniversityCompare = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SIMILAR_BAND = 25;

  /* ==========================================================================
     Bilingual Arabic / English Search Normalization
     ========================================================================== */

  function normalizeSearchText(str) {
    return String(str || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[\u064B-\u065F\u0670]/g, '') // Arabic diacritics
      .replace(/[أإآٱ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/ى/g, 'ي')
      .replace(/[^\w\u0600-\u06FF\s-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function searchUniversities(universities, rawQuery) {
    const list = Array.isArray(universities) ? universities : [];
    const q = normalizeSearchText(rawQuery);
    if (!q) return list;

    const terms = q.split(' ').filter(Boolean);
    const scored = [];

    for (const uni of list) {
      const hayParts = [
        uni.name_ar,
        uni.name_en,
        uni.short_name_ar,
        uni.sector_ar,
        ...(Array.isArray(uni.aliases) ? uni.aliases : []),
      ];
      const hay = normalizeSearchText(hayParts.join(' '));
      const allMatch = terms.every((t) => hay.includes(t));
      if (!allMatch) continue;

      // Rank exact/prefix alias or short-name hits higher
      let score = 10;
      const normShort = normalizeSearchText(uni.short_name_ar || uni.name_ar);
      const normEn = normalizeSearchText(uni.name_en);
      if (normShort.includes(q) || normEn.includes(q)) score += 15;
      if ((uni.aliases || []).some((a) => normalizeSearchText(a) === q)) score += 25;
      if (uni.qs_eng_tech_rank_num !== null && uni.qs_eng_tech_rank_num !== undefined) score += 5;
      if (uni.is_default) score += 2;
      scored.push({ uni, score });
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.map((x) => x.uni);
  }

  /* ==========================================================================
     1. Compare Single Scholarship / University Target vs Home Engineering Faculty
     ========================================================================== */

  function compareTargetToHome(scholarship, homeUni) {
    if (!homeUni || !scholarship) return null;

    const gr = scholarship.structured?.global_ranking || null;
    const tier = gr?.ranking_tier || (scholarship.type === 'embassy' ? 'multi_university' : null);
    const homeLabel = homeUni.short_name_ar || homeUni.name_ar || homeUni.name_en || 'جامعتك';

    if (scholarship.type === 'embassy' || tier === 'multi_university') {
      return {
        status: 'multi',
        basis: 'multi',
        delta: null,
        labelAr: 'منحة حكومية / متعددة الجامعات',
        shortBadgeAr: '',
        detailAr: 'منحة وطنية تغطي جامعات متعددة ويمكنك اختيار جامعة أعلى تصنيفاً من جامعتك عند التقديم.',
        tooltipAr: 'منحة حكومية / متعددة الجامعات',
        homeRankDisplay: homeUni.qs_eng_tech_rank_display || homeUni.qs_world_rank_display || 'غير مصنفة عالمياً',
        targetRankDisplay: null,
      };
    }

    if (tier === 'specialized_research') {
      const targetEng = gr?.qs_eng_tech_rank_display;
      const engNote = targetEng ? ` (تصنيف الهندسة QS ${targetEng})` : '';
      return {
        status: 'specialized',
        basis: 'specialized',
        delta: null,
        labelAr: 'جامعة بحثية متخصصة (مستوى عالمي)',
        shortBadgeAr: '🔬 بحثية عالمية',
        detailAr: `جامعة دراسات عليا وبحث علمي متخصصة ذات تأثير بحثي عالمي متقدم${engNote} — لا تُدرج في التصنيف العام الموزون بالبكالوريوس.`,
        tooltipAr: `جامعة بحثية متخصصة بمستوى عالمي${engNote}`,
        homeRankDisplay: homeUni.qs_eng_tech_rank_display || homeUni.qs_world_rank_display || 'غير مصنفة عالمياً',
        targetRankDisplay: targetEng || 'بحثية متخصصة',
      };
    }

    const targetEngNum = typeof gr?.qs_eng_tech_rank_num === 'number' ? gr.qs_eng_tech_rank_num : null;
    const targetWorldNum = typeof gr?.qs_world_rank_num === 'number' ? gr.qs_world_rank_num : null;
    const homeEngNum = typeof homeUni.qs_eng_tech_rank_num === 'number' ? homeUni.qs_eng_tech_rank_num : null;
    const homeWorldNum = typeof homeUni.qs_world_rank_num === 'number' ? homeUni.qs_world_rank_num : null;

    // Apples-to-apples pairing: prefer Engineering & Technology when BOTH have verified Eng ranks;
    // otherwise compare QS World overall when BOTH have verified World ranks.
    let basis = null;
    let homeNum = null;
    let targetNum = null;
    let homeDisp = null;
    let targetDisp = null;
    let basisLabelAr = '';

    if (homeEngNum !== null && targetEngNum !== null) {
      basis = 'eng_tech';
      homeNum = homeEngNum;
      targetNum = targetEngNum;
      homeDisp = homeUni.qs_eng_tech_rank_display || `#${homeEngNum}`;
      targetDisp = gr.qs_eng_tech_rank_display || `#${targetEngNum}`;
      basisLabelAr = 'تصنيف QS للهندسة والتكنولوجيا 2026';
    } else if (homeWorldNum !== null && targetWorldNum !== null) {
      basis = 'world';
      homeNum = homeWorldNum;
      targetNum = targetWorldNum;
      homeDisp = homeUni.qs_world_rank_display || `#${homeWorldNum}`;
      targetDisp = gr.qs_world_rank_display || `#${targetWorldNum}`;
      basisLabelAr = 'تصنيف QS العالمي العام 2026';
    } else if (homeWorldNum === null && homeEngNum === null && (targetWorldNum !== null || targetEngNum !== null)) {
      // Unranked Egyptian home faculty vs globally QS-ranked target university
      const disp = targetEngNum !== null
        ? `Eng ${gr.qs_eng_tech_rank_display || `#${targetEngNum}`}`
        : `QS ${gr.qs_world_rank_display || `#${targetWorldNum}`}`;
      return {
        status: 'higher',
        basis: 'unranked_home',
        delta: null,
        labelAr: '⬆️ أعلى من جامعتك',
        shortBadgeAr: '⬆️ أعلى من جامعتك',
        detailAr: `أعلى من تصنيف جامعتك (${homeLabel} غير مدرجة في جدول QS العالمي 2026 — وهذه الجامعة مصنفة ${disp}).`,
        tooltipAr: `${disp} مقابل ${homeLabel} (غير مدرجة في QS World 2026)`,
        homeRankDisplay: 'غير مدرجة في QS 2026',
        targetRankDisplay: disp,
      };
    } else if (homeEngNum !== null && targetEngNum === null && targetWorldNum !== null && homeWorldNum === null) {
      // Custom user entered ONLY Engineering rank, target only has World rank
      const disp = gr.qs_world_rank_display || `#${targetWorldNum}`;
      const hDisp = homeUni.qs_eng_tech_rank_display || `#${homeEngNum}`;
      const delta = homeEngNum - targetWorldNum;
      const status = delta > SIMILAR_BAND ? 'higher' : Math.abs(delta) <= SIMILAR_BAND ? 'similar' : 'lower';
      return buildBandResult(status, 'mixed', delta, disp, hDisp, homeLabel, 'QS 2026');
    } else {
      return {
        status: 'unknown',
        basis: 'none',
        delta: null,
        labelAr: 'بيانات المقارنة غير متوفرة',
        shortBadgeAr: '',
        detailAr: 'لا يتوفر تصنيف QS رقمي متطابق للمقارنة المباشرة.',
        tooltipAr: 'لا يتوفر تصنيف QS رقمي للمقارنة',
        homeRankDisplay: null,
        targetRankDisplay: null,
      };
    }

    const delta = homeNum - targetNum;
    let status = 'similar';
    if (delta > SIMILAR_BAND) {
      status = 'higher';
    } else if (delta < -SIMILAR_BAND) {
      status = 'lower';
    }

    return buildBandResult(status, basis, delta, targetDisp, homeDisp, homeLabel, basisLabelAr);
  }

  function buildBandResult(status, basis, delta, targetDisp, homeDisp, homeLabel, basisLabelAr) {
    const absDelta = Math.abs(delta);
    const prefix = basis === 'eng_tech' ? 'QS Eng ' : 'QS ';

    if (status === 'higher') {
      return {
        status: 'higher',
        basis,
        delta,
        labelAr: '⬆️ أعلى من جامعتك',
        shortBadgeAr: '⬆️ أعلى من جامعتك',
        detailAr: `أعلى من ${homeLabel} بحوالي ${absDelta} مركزاً في ${basisLabelAr} (${prefix}${targetDisp} مقابل ${prefix}${homeDisp}).`,
        tooltipAr: `${prefix}${targetDisp} مقابل ${homeLabel} (${prefix}${homeDisp})`,
        homeRankDisplay: `${prefix}${homeDisp}`,
        targetRankDisplay: `${prefix}${targetDisp}`,
      };
    }
    if (status === 'similar') {
      return {
        status: 'similar',
        basis,
        delta,
        labelAr: '↔️ مقاربة لتصنيف جامعتك',
        shortBadgeAr: '↔️ مقاربة لجامعتك',
        detailAr: `قريبة جداً من ترتيب ${homeLabel} في ${basisLabelAr} (${prefix}${targetDisp} مقابل ${prefix}${homeDisp}).`,
        tooltipAr: `${prefix}${targetDisp} مقابل ${homeLabel} (${prefix}${homeDisp})`,
        homeRankDisplay: `${prefix}${homeDisp}`,
        targetRankDisplay: `${prefix}${targetDisp}`,
      };
    }
    return {
      status: 'lower',
      basis,
      delta,
      labelAr: '⬇️ أقل من جامعتك',
      shortBadgeAr: '⬇️ أقل من جامعتك',
      detailAr: `أقل من ${homeLabel} بحوالي ${absDelta} مركزاً في ${basisLabelAr} (${prefix}${targetDisp} مقابل ${prefix}${homeDisp}).`,
      tooltipAr: `${prefix}${targetDisp} مقابل ${homeLabel} (${prefix}${homeDisp})`,
      homeRankDisplay: `${prefix}${homeDisp}`,
      targetRankDisplay: `${prefix}${targetDisp}`,
    };
  }

  /* ==========================================================================
     2. Platform-Wide Aggregation Against Home Engineering Faculty
     ========================================================================== */

  function summarizePlatformAgainstHome(scholarships, homeUni) {
    const list = Array.isArray(scholarships) ? scholarships : [];
    const universityList = list.filter((s) => s.type === 'university');

    if (!homeUni) {
      return {
        totalUniversities: universityList.length,
        higherCount: 0,
        similarCount: 0,
        lowerCount: 0,
        specializedCount: 0,
        unknownCount: 0,
        topUpgrades: [],
      };
    }

    let higherCount = 0;
    let similarCount = 0;
    let lowerCount = 0;
    let specializedCount = 0;
    let unknownCount = 0;
    const higherItems = [];

    for (const s of universityList) {
      const cmp = compareTargetToHome(s, homeUni);
      if (!cmp) continue;
      if (cmp.status === 'higher') {
        higherCount += 1;
        higherItems.push({ scholarship: s, comparison: cmp });
      } else if (cmp.status === 'similar') {
        similarCount += 1;
      } else if (cmp.status === 'lower') {
        lowerCount += 1;
      } else if (cmp.status === 'specialized') {
        specializedCount += 1;
      } else {
        unknownCount += 1;
      }
    }

    // Rank top 5 open + full-funded higher universities (preferring best QS Engineering/World rank)
    const rankSortVal = (s) => {
      const gr = s.structured?.global_ranking || {};
      if (typeof gr.qs_eng_tech_rank_num === 'number') return gr.qs_eng_tech_rank_num;
      if (typeof gr.qs_world_rank_num === 'number') return gr.qs_world_rank_num;
      return 99999;
    };

    const sortedUpgrades = [...higherItems].sort((a, b) => {
      const aOpenFull = a.scholarship.status === 'open' && a.scholarship.funding_type === 'full' ? 0 : 1;
      const bOpenFull = b.scholarship.status === 'open' && b.scholarship.funding_type === 'full' ? 0 : 1;
      if (aOpenFull !== bOpenFull) return aOpenFull - bOpenFull;

      const aOpen = a.scholarship.status === 'open' ? 0 : 1;
      const bOpen = b.scholarship.status === 'open' ? 0 : 1;
      if (aOpen !== bOpen) return aOpen - bOpen;

      const ra = rankSortVal(a.scholarship);
      const rb = rankSortVal(b.scholarship);
      if (ra !== rb) return ra - rb;

      return (b.scholarship.structured?.ease_score || 0) - (a.scholarship.structured?.ease_score || 0);
    });

    return {
      totalUniversities: universityList.length,
      higherCount,
      similarCount,
      lowerCount,
      specializedCount,
      unknownCount,
      topUpgrades: sortedUpgrades.slice(0, 5),
    };
  }

  return {
    SIMILAR_BAND,
    normalizeSearchText,
    searchUniversities,
    compareTargetToHome,
    summarizePlatformAgainstHome,
  };
}));
