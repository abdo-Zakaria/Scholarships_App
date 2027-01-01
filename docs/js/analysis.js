/**
 * analysis.js — Interactive Analytics Dashboard & Global University Rankings (#/analysis)
 * Dedicated Phase 7 ES6+ module for Scholarships_App (zero build step, Chart.js v4 + CSS fallback).
 */

import { getHomeUniversity } from './storage.js';

/* ==========================================================================
   Label Maps & Constants
   ========================================================================== */

const REQUIRED_TAG_LABELS = {
  cv: 'السيرة الذاتية (CV)',
  transcript: 'كشف الدرجات والشهادة',
  ielts_or_toefl: 'شهادة لغة (IELTS / TOEFL)',
  recommendation_letters: 'خطابات التوصية',
  sop_or_lom: 'خطاب الغرض / الدافع (SOP/LOM)',
  passport: 'جواز السفر / الهوية',
  work_or_research_exp: 'خبرة بحثية أو عملية',
  supervisor_acceptance: 'موافقة مشرف بحثي (PI)',
  research_proposal: 'مقترح بحثي (Proposal)',
  english_waiver_or_prep: 'إعفاء لغة (MOI) / سنة تحضيرية',
  gre: 'اختبار GRE إلزامي',
  portfolio_or_projects: 'ملف مشاريع / Portfolio',
};

const DOC_TYPE_LABELS = {
  sop: 'SOP — خطاب الغرض من الدراسة',
  lom: 'LOM — خطاب الدافع الأوروبي',
  research_proposal: 'مقترح بحثي (Research Proposal)',
  loi: 'LOI — خطاب النوايا',
  personal_statement: 'Personal Statement — البيان الشخصي',
  cold_email: 'مراسلة المشرف (Cold Email)',
};

const DOC_TYPE_SHORT = {
  sop: 'SOP',
  lom: 'LOM',
  research_proposal: 'Proposal',
  loi: 'LOI',
  personal_statement: 'PS',
  cold_email: 'Cold Email',
};

const TIER_LABELS = {
  1: 'الفئة 1 (السعودية وقطر)',
  2: 'الفئة 2 (تركيا)',
  3: 'الفئة 3 (أوروبا)',
  4: 'الفئة 4 (أمريكا والصين)',
  5: 'الفئة 5 (آسيا وكندا وأستراليا)',
};

const RANK_TIER_LABELS = {
  top_10: 'Top 10 عالمياً',
  top_50: 'Top 11–50 عالمياً',
  top_100: 'Top 51–100 عالمياً',
  top_250: 'Top 101–250 عالمياً',
  top_500: 'Top 251–500 عالمياً',
  ranked_500_plus: 'تصنيف +500 عالمياً',
  specialized_research: 'جامعات بحثية متخصصة',
};

const LEADERBOARD_PREVIEW_LIMIT = 15;

/* ==========================================================================
   Module State (Preserved cleanly across Back/Forward & Theme Toggle)
   ========================================================================== */

const uiState = {
  tier: 'all',
  status: 'all',
  funding: 'all',
  track: 'all',
  top10Mode: 'all', // 'all' | 'open' | 'full'
  rankSort: 'world', // 'world' | 'eng'
  rankFilter: 'all', // 'all' | 'top_50' | 'open' | 'full' | 'specialized'
  rankExpanded: false,
  chart6Mode: 'track', // 'track' | 'tier' | 'qs'
};

let activeMountEl = null;
let activeContext = null;
let lastFilteredList = [];
const chartInstances = new Map();

/* ==========================================================================
   Pure Helpers
   ========================================================================== */

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function pct(part, total) {
  if (!total) return '0%';
  return `${Math.round((part / total) * 1000) / 10}%`;
}

function formatGpa(st) {
  if (!st || st.min_gpa_4 === null || st.min_gpa_4 === undefined) return 'مرن';
  const g4 = Number(st.min_gpa_4);
  const g4Str = Number.isInteger(g4) ? g4.toFixed(1) : String(g4);
  return st.min_gpa_percent ? `${g4Str} (${st.min_gpa_percent}%)` : g4Str;
}

function formatEnglishShort(st) {
  if (!st) return '—';
  if (st.ielts_min !== null && st.ielts_min !== undefined) {
    return st.english_waiver_possible ? `IELTS ${st.ielts_min} · إعفاء` : `IELTS ${st.ielts_min}`;
  }
  if (st.toefl_ibt_min !== null && st.toefl_ibt_min !== undefined) {
    return st.english_waiver_possible
      ? `TOEFL ${st.toefl_ibt_min} · إعفاء`
      : `TOEFL ${st.toefl_ibt_min}`;
  }
  return st.english_waiver_possible ? 'إعفاء / تحضيري' : 'غير إلزامي';
}

function formatGreShort(gre) {
  if (gre === 'required') return 'GRE إلزامي';
  if (gre === 'optional') return 'GRE اختياري';
  return 'بدون GRE';
}

function renderStatusMiniBadge(status) {
  if (status === 'open') return '<span class="badge badge-open">🚨 مفتوح الآن</span>';
  if (status === 'upcoming') return '<span class="badge badge-upcoming">🗓️ قريباً</span>';
  return '<span class="badge badge-closed">🔒 مغلق</span>';
}

function renderFundingMiniBadge(fundingType) {
  if (fundingType === 'full') return '<span class="badge badge-full">✨ تمويل كامل</span>';
  return '<span class="badge badge-partial">تمويل جزئي</span>';
}

function easeTierClass(tier) {
  if (tier === 'accessible') return 'ease-accessible';
  if (tier === 'moderate') return 'ease-moderate';
  return 'ease-competitive';
}

function easeTierLabel(tier) {
  if (tier === 'accessible') return 'ميسّرة';
  if (tier === 'moderate') return 'متوسطة';
  return 'تنافسية';
}

function rankBadgeClass(tier) {
  if (tier === 'top_10') return 'badge-rank-gold';
  if (tier === 'top_50') return 'badge-rank-silver';
  if (tier === 'top_100') return 'badge-rank-bronze';
  if (tier === 'specialized_research') return 'badge-rank-research';
  return 'badge-rank-standard';
}

function hasActiveGlobalFilters() {
  return (
    uiState.tier !== 'all' ||
    uiState.status !== 'all' ||
    uiState.funding !== 'all' ||
    uiState.track !== 'all'
  );
}

function getFilteredScholarships(ctx) {
  return ctx.scholarships.filter((s) => {
    const country = ctx.countriesById.get(s.country_id);
    if (uiState.tier !== 'all' && String(country?.priority_tier) !== uiState.tier) {
      return false;
    }
    if (uiState.status !== 'all' && s.status !== uiState.status) {
      return false;
    }
    if (uiState.funding !== 'all' && s.funding_type !== uiState.funding) {
      return false;
    }
    if (uiState.track !== 'all' && !(s.tracks || []).includes(uiState.track)) {
      return false;
    }
    return true;
  });
}

function compareDeadlinesAsc(a, b) {
  if (a.deadline && b.deadline) return a.deadline.localeCompare(b.deadline);
  if (a.deadline && !b.deadline) return -1;
  if (!a.deadline && b.deadline) return 1;
  return a.name_ar.localeCompare(b.name_ar, 'ar');
}

/* ==========================================================================
   Section B: 6 Executive KPI Cards
   ========================================================================== */

function computeKpis(list, ctx) {
  const total = list.length;
  const countriesSet = new Set(list.map((s) => s.country_id));
  const continentsSet = new Set(
    list.map((s) => ctx.countriesById.get(s.country_id)?.continent_id).filter(Boolean)
  );
  const fullCount = list.filter((s) => s.funding_type === 'full').length;
  const partialCount = total - fullCount;
  const openList = list.filter((s) => s.status === 'open');
  const openFreeCount = openList.filter((s) => s.funding_type === 'full').length;
  const upcomingCount = list.filter((s) => s.status === 'upcoming').length;
  const closedCount = list.filter((s) => s.status === 'closed').length;

  const withGpa = list.filter(
    (s) => s.structured && typeof s.structured.min_gpa_4 === 'number'
  );
  let lowestGpaVal = null;
  let lowestGpaItems = [];
  if (withGpa.length > 0) {
    lowestGpaVal = Math.min(...withGpa.map((s) => s.structured.min_gpa_4));
    lowestGpaItems = withGpa
      .filter((s) => s.structured.min_gpa_4 === lowestGpaVal)
      .sort((a, b) => (b.structured?.ease_score || 0) - (a.structured?.ease_score || 0));
  }

  const noGreCount = list.filter(
    (s) => (s.structured?.gre_requirement || 'not_required') !== 'required'
  ).length;
  const waiverCount = list.filter((s) => s.structured?.english_waiver_possible).length;

  return {
    total,
    countriesCount: countriesSet.size,
    continentsCount: continentsSet.size,
    fullCount,
    partialCount,
    openCount: openList.length,
    openFreeCount,
    upcomingCount,
    closedCount,
    lowestGpaVal,
    lowestGpaItems,
    noGreCount,
    waiverCount,
  };
}

function renderKpiSection(kpis) {
  let lowestGpaValueHtml = 'مرن';
  let lowestGpaHintHtml = 'تقييم شمولي بدون حد رقمي';
  if (kpis.lowestGpaVal !== null && kpis.lowestGpaItems.length > 0) {
    const lead = kpis.lowestGpaItems[0];
    const pctVal = lead.structured?.min_gpa_percent;
    lowestGpaValueHtml = `${kpis.lowestGpaVal} <span class="kpi-sub-unit">/ 4.0</span>`;
    const extraCount = kpis.lowestGpaItems.length - 1;
    lowestGpaHintHtml = `
      ${pctVal ? `(${pctVal}%) · ` : ''}
      <a href="#/scholarship/${encodeURIComponent(lead.id)}" class="inline-scholar-link">${escapeHtml(lead.name_ar)}</a>
      ${extraCount > 0 ? `<span class="muted-inline"> (+${extraCount} أخرى)</span>` : ''}
    `;
  }

  return `
    <section class="analysis-kpi-grid" aria-label="المؤشرات التنفيذية للمنح">
      <article class="kpi-card">
        <div class="kpi-top">
          <span class="kpi-label">إجمالي المنح المحللة</span>
          <span aria-hidden="true">🎓</span>
        </div>
        <div class="kpi-value">${kpis.total}</div>
        <div class="kpi-hint">تغطي ${kpis.countriesCount} دولة عبر ${kpis.continentsCount} قارات</div>
      </article>

      <article class="kpi-card">
        <div class="kpi-top">
          <span class="kpi-label">ممولة بالكامل (مجانية)</span>
          <span aria-hidden="true">✨</span>
        </div>
        <div class="kpi-value" style="color:var(--status-full);">${kpis.fullCount}</div>
        <div class="kpi-hint">${pct(kpis.fullCount, kpis.total)} من الإجمالي · التمويل الجزئي: ${kpis.partialCount}</div>
      </article>

      <article class="kpi-card kpi-card-urgent">
        <div class="kpi-top">
          <span class="kpi-label">مفتوحة للتقديم الآن</span>
          <span class="siren-pulse" aria-hidden="true">🚨</span>
        </div>
        <div class="kpi-value">${kpis.openCount}</div>
        <div class="kpi-hint">منها <strong>${kpis.openFreeCount}</strong> منحة مجانية بالكامل</div>
      </article>

      <article class="kpi-card">
        <div class="kpi-top">
          <span class="kpi-label">تفتح قريباً / مغلقة</span>
          <span aria-hidden="true">🗓️</span>
        </div>
        <div class="kpi-value">${kpis.upcomingCount} <span class="kpi-sub-unit">/ ${kpis.closedCount}</span></div>
        <div class="kpi-hint">🗓️ ${kpis.upcomingCount} قريباً · 🔒 ${kpis.closedCount} مغلقة حالياً</div>
      </article>

      <article class="kpi-card kpi-card-highlight">
        <div class="kpi-top">
          <span class="kpi-label">أقل GPA مطلوب عالمياً</span>
          <span aria-hidden="true">📉</span>
        </div>
        <div class="kpi-value">${lowestGpaValueHtml}</div>
        <div class="kpi-hint">${lowestGpaHintHtml}</div>
      </article>

      <article class="kpi-card">
        <div class="kpi-top">
          <span class="kpi-label">منح بدون اختبار GRE</span>
          <span aria-hidden="true">✅</span>
        </div>
        <div class="kpi-value" style="color:var(--accent-primary);">${kpis.noGreCount}</div>
        <div class="kpi-hint">${pct(kpis.noGreCount, kpis.total)} بدون GRE إلزامي · ${kpis.waiverCount} بإعفاء لغة/تحضيري</div>
      </article>
    </section>
  `;
}

/* ==========================================================================
   Section C: Continent-by-Continent Breakdown (2x2 Grid)
   ========================================================================== */

function computeContinentStats(list, ctx) {
  const sortedContinents = [...ctx.continents].sort((a, b) => a.order - b.order);

  const rows = sortedContinents.map((cont) => {
    const items = list.filter(
      (s) => ctx.countriesById.get(s.country_id)?.continent_id === cont.id
    );
    const countriesCount = new Set(items.map((s) => s.country_id)).size;

    const withGpa = items.filter((s) => typeof s.structured?.min_gpa_4 === 'number');
    let lowestGpa = null;
    let lowestGpaScholars = [];
    let avgGpa = null;
    if (withGpa.length > 0) {
      lowestGpa = Math.min(...withGpa.map((s) => s.structured.min_gpa_4));
      lowestGpaScholars = withGpa
        .filter((s) => s.structured.min_gpa_4 === lowestGpa)
        .sort((a, b) => (b.structured?.ease_score || 0) - (a.structured?.ease_score || 0));
      const sum = withGpa.reduce((acc, s) => acc + s.structured.min_gpa_4, 0);
      avgGpa = Math.round((sum / withGpa.length) * 100) / 100;
    }

    const withIelts = items.filter((s) => typeof s.structured?.ielts_min === 'number');
    const lowestIelts = withIelts.length > 0 ? Math.min(...withIelts.map((s) => s.structured.ielts_min)) : null;
    const noTestCount = items.filter(
      (s) => s.structured?.ielts_min === null && s.structured?.toefl_ibt_min === null
    ).length;
    const waiverCount = items.filter((s) => s.structured?.english_waiver_possible).length;

    const openFree = items.filter((s) => s.status === 'open' && s.funding_type === 'full').length;
    const upcoming = items.filter((s) => s.status === 'upcoming').length;
    const closed = items.filter((s) => s.status === 'closed').length;

    const easiest =
      items.length > 0
        ? [...items].sort((a, b) => {
            const diff = (b.structured?.ease_score || 0) - (a.structured?.ease_score || 0);
            if (diff !== 0) return diff;
            return (
              (ctx.countriesById.get(a.country_id)?.priority_tier || 9) -
              (ctx.countriesById.get(b.country_id)?.priority_tier || 9)
            );
          })[0]
        : null;

    const rankedUnis = items.filter(
      (s) => s.type === 'university' && typeof s.structured?.global_ranking?.qs_world_rank_num === 'number'
    );
    let topRankedUni = null;
    if (rankedUnis.length > 0) {
      topRankedUni = [...rankedUnis].sort(
        (a, b) =>
          a.structured.global_ranking.qs_world_rank_num -
          b.structured.global_ranking.qs_world_rank_num
      )[0];
    } else {
      const specUnis = items.filter(
        (s) => s.type === 'university' && s.structured?.global_ranking?.ranking_tier === 'specialized_research'
      );
      if (specUnis.length > 0) topRankedUni = specUnis[0];
    }

    return {
      continent: cont,
      total: items.length,
      countriesCount,
      lowestGpa,
      lowestGpaScholars,
      avgGpa,
      lowestIelts,
      noTestCount,
      waiverCount,
      openFree,
      upcoming,
      closed,
      easiest,
      topRankedUni,
    };
  });

  const validLowests = rows.map((r) => r.lowestGpa).filter((v) => v !== null);
  const globalLowestGpa = validLowests.length > 0 ? Math.min(...validLowests) : null;

  return { rows, globalLowestGpa };
}

function renderContinentComparisonSection(list, ctx) {
  const { rows, globalLowestGpa } = computeContinentStats(list, ctx);

  // Compact GPA comparison strip across continents
  const gpaStripHtml = rows
    .filter((r) => r.lowestGpa !== null)
    .map((r) => {
      const isLowest = globalLowestGpa !== null && r.lowestGpa === globalLowestGpa;
      const fillPct = Math.max(18, Math.min(100, Math.round((r.lowestGpa / 4.0) * 100)));
      return `
        <div class="gpa-strip-item ${isLowest ? 'is-lowest' : ''}">
          <div class="gpa-strip-head">
            <span>${escapeHtml(r.continent.name_ar)}</span>
            <strong class="ltr-text">${r.lowestGpa} / 4.0</strong>
          </div>
          <div class="gpa-strip-track">
            <div class="gpa-strip-fill" style="width:${fillPct}%;"></div>
          </div>
        </div>
      `;
    })
    .join('');

  const cardsHtml = rows
    .map((r) => {
      const isLowestBarrier =
        globalLowestGpa !== null && r.lowestGpa !== null && r.lowestGpa === globalLowestGpa;

      if (r.total === 0) {
        return `
          <article class="continent-compare-card is-empty">
            <div class="cc-header">
              <div>
                <h3 class="cc-title">${escapeHtml(r.continent.name_ar)}</h3>
                <span class="cc-meta">0 منح مطابقة للفلاتر الحالية</span>
              </div>
            </div>
            <p class="cc-empty-msg">لا توجد منح في هذه القارة تطابق الفلاتر المختارة حالياً.</p>
          </article>
        `;
      }

      const lowestLinksHtml = r.lowestGpaScholars
        .slice(0, 2)
        .map((s) => {
          const c = ctx.countriesById.get(s.country_id);
          return `<a href="#/scholarship/${encodeURIComponent(s.id)}" class="cc-scholar-link">
            <span class="flag-emoji">${escapeHtml(c?.flag || '')}</span>
            <span>${escapeHtml(s.name_ar)}</span>
          </a>`;
        })
        .join('');
      const extraLowest = r.lowestGpaScholars.length > 2 ? r.lowestGpaScholars.length - 2 : 0;
      const lowestPct = r.lowestGpaScholars[0]?.structured?.min_gpa_percent;

      const ieltsSummary =
        r.noTestCount > 0
          ? `بدون اختبار إلزامي (${r.noTestCount})`
          : r.lowestIelts !== null
            ? `IELTS ${r.lowestIelts}`
            : 'TOEFL / إعفاء';

      const easiestCountry = r.easiest ? ctx.countriesById.get(r.easiest.country_id) : null;
      const topUniCountry = r.topRankedUni ? ctx.countriesById.get(r.topRankedUni.country_id) : null;
      const topUniGr = r.topRankedUni?.structured?.global_ranking;

      return `
        <article class="continent-compare-card ${isLowestBarrier ? 'is-best-gpa' : ''}">
          <div class="cc-header">
            <div>
              <h3 class="cc-title">${escapeHtml(r.continent.name_ar)}</h3>
              <span class="cc-meta">${r.total} منحة · ${r.countriesCount} ${r.countriesCount === 1 ? 'دولة' : 'دول'}</span>
            </div>
            ${
              isLowestBarrier
                ? '<span class="badge badge-full">🏆 أقل حاجز GPA</span>'
                : ''
            }
          </div>

          <div class="cc-gpa-box">
            <div class="cc-gpa-row">
              <span class="cc-field-label">📉 أقل GPA مسموح في القارة</span>
              <span class="cc-gpa-val ltr-text">
                ${r.lowestGpa !== null ? `${r.lowestGpa} / 4.0${lowestPct ? ` (${lowestPct}%)` : ''}` : 'مرن'}
              </span>
            </div>
            ${
              lowestLinksHtml
                ? `<div class="cc-links-wrap">${lowestLinksHtml}${
                    extraLowest > 0 ? `<span class="count-pill">+${extraLowest} أخرى</span>` : ''
                  }</div>`
                : ''
            }
          </div>

          <div class="cc-metrics-row">
            <div class="cc-mini-metric">
              <span class="cc-field-label">متوسط الـ GPA</span>
              <strong class="ltr-text">${r.avgGpa !== null ? r.avgGpa.toFixed(2) : '—'}</strong>
            </div>
            <div class="cc-mini-metric">
              <span class="cc-field-label">أقل شرط لغة</span>
              <strong>${escapeHtml(ieltsSummary)}</strong>
            </div>
            <div class="cc-mini-metric">
              <span class="cc-field-label">إعفاء / تحضيري</span>
              <strong>${r.waiverCount} ${r.waiverCount === 1 ? 'منحة' : 'منح'}</strong>
            </div>
          </div>

          <div class="cc-status-chips">
            <span class="badge badge-open">🚨 ${r.openFree} مفتوح مجاني</span>
            <span class="badge badge-upcoming">🗓️ ${r.upcoming} قريباً</span>
            <span class="badge badge-closed">🔒 ${r.closed} مغلق</span>
          </div>

          <div class="cc-highlights">
            ${
              r.easiest
                ? `<div class="cc-highlight-row">
                    <span class="cc-field-label">🏆 أسهل منحة:</span>
                    <a href="#/scholarship/${encodeURIComponent(r.easiest.id)}" class="inline-scholar-link">
                      <span class="flag-emoji">${escapeHtml(easiestCountry?.flag || '')}</span>
                      ${escapeHtml(r.easiest.name_ar)}
                    </a>
                    <span class="ease-chip ${easeTierClass(r.easiest.structured?.ease_tier)} ltr-text">${r.easiest.structured?.ease_score}/100</span>
                  </div>`
                : ''
            }
            ${
              r.topRankedUni
                ? `<div class="cc-highlight-row">
                    <span class="cc-field-label">🏅 أعلى جامعة مصنفة:</span>
                    <a href="#/scholarship/${encodeURIComponent(r.topRankedUni.id)}" class="inline-scholar-link">
                      <span class="flag-emoji">${escapeHtml(topUniCountry?.flag || '')}</span>
                      ${escapeHtml(r.topRankedUni.name_ar)}
                    </a>
                    <span class="badge ${rankBadgeClass(topUniGr?.ranking_tier)}">
                      ${
                        topUniGr?.qs_world_rank_display
                          ? `<span class="ltr-text">QS ${escapeHtml(topUniGr.qs_world_rank_display)}</span>`
                          : 'بحثية متخصصة'
                      }
                    </span>
                  </div>`
                : ''
            }
          </div>
        </article>
      `;
    })
    .join('');

  return `
    <section class="section-block" id="continent-comparison-section">
      <div class="section-header">
        <div>
          <h2 class="section-title"><span aria-hidden="true">🌍</span> مقارنة القارات — أقل GPA وإحصائيات كل قارة</h2>
          <p class="section-subtitle">مقارنة فورية لمتطلبات القبول وأسهل الفرص وأعلى الجامعات تصنيفاً عبر القارات الأربع.</p>
        </div>
      </div>

      ${gpaStripHtml ? `<div class="gpa-compare-strip" aria-label="مقارنة أقل GPA بين القارات">${gpaStripHtml}</div>` : ''}

      <div class="continents-compare-grid">
        ${cardsHtml}
      </div>
    </section>
  `;
}

/* ==========================================================================
   Section D: Top 10 Most Accessible Scholarships
   ========================================================================== */

function renderTop10Section(list, ctx) {
  let pool = list;
  if (uiState.top10Mode === 'open') {
    pool = list.filter((s) => s.status === 'open');
  } else if (uiState.top10Mode === 'full') {
    pool = list.filter((s) => s.funding_type === 'full');
  }

  const top10 = [...pool]
    .sort((a, b) => {
      const scoreDiff = (b.structured?.ease_score || 0) - (a.structured?.ease_score || 0);
      if (scoreDiff !== 0) return scoreDiff;
      const tierA = ctx.countriesById.get(a.country_id)?.priority_tier ?? 9;
      const tierB = ctx.countriesById.get(b.country_id)?.priority_tier ?? 9;
      if (tierA !== tierB) return tierA - tierB;
      const openA = a.status === 'open' ? 0 : 1;
      const openB = b.status === 'open' ? 0 : 1;
      if (openA !== openB) return openA - openB;
      return compareDeadlinesAsc(a, b);
    })
    .slice(0, 10);

  let bodyHtml = '';
  if (top10.length === 0) {
    bodyHtml = `
      <div class="empty-state-box">
        <span class="empty-state-icon">🎯</span>
        <h3>لا توجد منح مطابقة لخيار العرض الحالي</h3>
        <p>جرّب التبديل إلى «الكل» أو تعديل الفلاتر العلوية.</p>
      </div>
    `;
  } else {
    const tableRows = top10
      .map((s, idx) => {
        const c = ctx.countriesById.get(s.country_id);
        const st = s.structured || {};
        const score = st.ease_score || 0;
        const tierCls = easeTierClass(st.ease_tier);
        const reasonsHtml = (st.ease_reasons_ar || [])
          .slice(0, 3)
          .map((r) => `<span class="reason-pill">${escapeHtml(r)}</span>`)
          .join('');

        return `
          <tr>
            <td class="rank-num-cell"><span class="rank-index-badge ${idx < 3 ? `rank-idx-${idx + 1}` : ''}">#${idx + 1}</span></td>
            <td>
              <a href="#/scholarship/${encodeURIComponent(s.id)}" class="table-scholar-link">
                <span class="table-scholar-ar">${escapeHtml(s.name_ar)}</span>
                <span class="table-scholar-meta">
                  <span class="flag-emoji">${escapeHtml(c?.flag || '')}</span>
                  <span>${escapeHtml(c?.name_ar || '')}</span>
                  <span>·</span>
                  <span class="ltr-text">${escapeHtml(s.name_en)}</span>
                </span>
              </a>
            </td>
            <td>
              <div class="cell-stack">
                ${renderStatusMiniBadge(s.status)}
                ${renderFundingMiniBadge(s.funding_type)}
              </div>
            </td>
            <td>
              <div class="ease-meter-box">
                <div class="ease-meter-head">
                  <strong class="ltr-text ${tierCls}">${score}/100</strong>
                  <span class="ease-tier-tag ${tierCls}">${easeTierLabel(st.ease_tier)}</span>
                </div>
                <div class="ease-meter-track">
                  <div class="ease-meter-fill ${tierCls}" style="width:${score}%;"></div>
                </div>
              </div>
            </td>
            <td>
              <div class="specs-chips">
                <span class="spec-chip ltr-text">GPA ${escapeHtml(formatGpa(st))}</span>
                <span class="spec-chip">${escapeHtml(formatEnglishShort(st))}</span>
                <span class="spec-chip">${escapeHtml(formatGreShort(st.gre_requirement))}</span>
                <span class="spec-chip ltr-text">${escapeHtml(DOC_TYPE_SHORT[st.primary_doc_type] || st.primary_doc_type || 'SOP')}</span>
              </div>
            </td>
            <td><div class="reasons-wrap">${reasonsHtml}</div></td>
          </tr>
        `;
      })
      .join('');

    const mobileCards = top10
      .map((s, idx) => {
        const c = ctx.countriesById.get(s.country_id);
        const st = s.structured || {};
        const score = st.ease_score || 0;
        const tierCls = easeTierClass(st.ease_tier);
        const reasonsHtml = (st.ease_reasons_ar || [])
          .slice(0, 3)
          .map((r) => `<span class="reason-pill">${escapeHtml(r)}</span>`)
          .join('');
        return `
          <a href="#/scholarship/${encodeURIComponent(s.id)}" class="analysis-mobile-card">
            <div class="amc-top">
              <span class="rank-index-badge ${idx < 3 ? `rank-idx-${idx + 1}` : ''}">#${idx + 1}</span>
              <div class="amc-badges">
                ${renderStatusMiniBadge(s.status)}
                ${renderFundingMiniBadge(s.funding_type)}
              </div>
            </div>
            <div class="amc-title">${escapeHtml(s.name_ar)}</div>
            <div class="amc-country">
              <span class="flag-emoji">${escapeHtml(c?.flag || '')}</span>
              <span>${escapeHtml(c?.name_ar || '')}</span>
            </div>
            <div class="ease-meter-box">
              <div class="ease-meter-head">
                <span>مؤشر سهولة القبول</span>
                <strong class="ltr-text ${tierCls}">${score}/100 (${easeTierLabel(st.ease_tier)})</strong>
              </div>
              <div class="ease-meter-track">
                <div class="ease-meter-fill ${tierCls}" style="width:${score}%;"></div>
              </div>
            </div>
            <div class="specs-chips">
              <span class="spec-chip ltr-text">GPA ${escapeHtml(formatGpa(st))}</span>
              <span class="spec-chip">${escapeHtml(formatEnglishShort(st))}</span>
              <span class="spec-chip">${escapeHtml(formatGreShort(st.gre_requirement))}</span>
              <span class="spec-chip ltr-text">${escapeHtml(DOC_TYPE_SHORT[st.primary_doc_type] || 'SOP')}</span>
            </div>
            <div class="reasons-wrap">${reasonsHtml}</div>
          </a>
        `;
      })
      .join('');

    bodyHtml = `
      <div class="analysis-table-wrap desktop-only-table">
        <table class="analysis-table">
          <thead>
            <tr>
              <th style="width:54px;">الترتيب</th>
              <th>المنحة والدولة</th>
              <th style="width:130px;">الحالة والتمويل</th>
              <th style="width:145px;">مؤشر السهولة</th>
              <th style="width:210px;">المواصفات السريعة</th>
              <th>أبرز أسباب سهولة القبول</th>
            </tr>
          </thead>
          <tbody>${tableRows}</tbody>
        </table>
      </div>
      <div class="analysis-mobile-list mobile-only-cards">${mobileCards}</div>
    `;
  }

  return `
    <section class="section-block" id="top10-easiest-section">
      <div class="section-header">
        <div>
          <h2 class="section-title"><span aria-hidden="true">🏆</span> أسهل 10 منح من حيث المتطلبات</h2>
          <p class="section-subtitle">ترتيب موضوعي حسب مؤشر السهولة (GPA، مرونة اللغة، عدم اشتراط GRE، وتغطية التمويل).</p>
        </div>
        <div class="filter-bar" role="group" aria-label="تصفية أسهل 10 منح">
          <button type="button" class="filter-pill ${uiState.top10Mode === 'all' ? 'is-active' : ''}" data-top10-mode="all">الكل</button>
          <button type="button" class="filter-pill ${uiState.top10Mode === 'open' ? 'is-active' : ''}" data-top10-mode="open">🚨 مفتوح الآن فقط</button>
          <button type="button" class="filter-pill ${uiState.top10Mode === 'full' ? 'is-active' : ''}" data-top10-mode="full">💰 تمويل كامل فقط</button>
        </div>
      </div>
      ${bodyHtml}
    </section>
  `;
}

/* ==========================================================================
   Section E: Global University Rankings Leaderboard (QS 2026)
   ========================================================================== */

function sortUniversitiesByRanking(unis, mode) {
  return [...unis].sort((a, b) => {
    const gra = a.structured?.global_ranking || {};
    const grb = b.structured?.global_ranking || {};
    const wa = typeof gra.qs_world_rank_num === 'number' ? gra.qs_world_rank_num : 99999;
    const wb = typeof grb.qs_world_rank_num === 'number' ? grb.qs_world_rank_num : 99999;
    const ea = typeof gra.qs_eng_tech_rank_num === 'number' ? gra.qs_eng_tech_rank_num : 99999;
    const eb = typeof grb.qs_eng_tech_rank_num === 'number' ? grb.qs_eng_tech_rank_num : 99999;

    if (mode === 'eng') {
      if (ea !== eb) return ea - eb;
      if (wa !== wb) return wa - wb;
    } else {
      if (wa !== wb) return wa - wb;
      // Place specialized_research before completely unranked
      const specA = gra.ranking_tier === 'specialized_research' ? 0 : 1;
      const specB = grb.ranking_tier === 'specialized_research' ? 0 : 1;
      if (specA !== specB) return specA - specB;
      if (ea !== eb) return ea - eb;
    }
    return (b.structured?.ease_score || 0) - (a.structured?.ease_score || 0);
  });
}

function renderRankingsLeaderboardSection(list, ctx) {
  const Compare = typeof window !== 'undefined' ? window.ScholarshipsUniversityCompare : null;
  const homeUni = getHomeUniversity();
  const compareOf = (s) => (Compare && homeUni ? Compare.compareTargetToHome(s, homeUni) : null);

  if (uiState.rankFilter === 'higher' && !homeUni) {
    uiState.rankFilter = 'all';
  }

  const allUnis = list.filter((s) => s.type === 'university');
  const higherCount = homeUni
    ? allUnis.filter((s) => compareOf(s)?.status === 'higher').length
    : 0;
  const top10Count = allUnis.filter((s) => {
    const n = s.structured?.global_ranking?.qs_world_rank_num;
    return typeof n === 'number' && n <= 10;
  }).length;
  const top50Count = allUnis.filter((s) => {
    const n = s.structured?.global_ranking?.qs_world_rank_num;
    return typeof n === 'number' && n <= 50;
  }).length;
  const top100Count = allUnis.filter((s) => {
    const n = s.structured?.global_ranking?.qs_world_rank_num;
    return typeof n === 'number' && n <= 100;
  }).length;
  const specializedCount = allUnis.filter(
    (s) => s.structured?.global_ranking?.ranking_tier === 'specialized_research'
  ).length;

  let filteredUnis = allUnis;
  if (uiState.rankFilter === 'top_50') {
    filteredUnis = allUnis.filter((s) => {
      const n = s.structured?.global_ranking?.qs_world_rank_num;
      return typeof n === 'number' && n <= 50;
    });
  } else if (uiState.rankFilter === 'open') {
    filteredUnis = allUnis.filter((s) => s.status === 'open');
  } else if (uiState.rankFilter === 'full') {
    filteredUnis = allUnis.filter((s) => s.funding_type === 'full');
  } else if (uiState.rankFilter === 'specialized') {
    filteredUnis = allUnis.filter(
      (s) => s.structured?.global_ranking?.ranking_tier === 'specialized_research'
    );
  } else if (uiState.rankFilter === 'higher' && homeUni) {
    filteredUnis = allUnis.filter((s) => compareOf(s)?.status === 'higher');
  }

  const renderCmpMiniBadge = (s) => {
    const cmp = compareOf(s);
    if (!cmp || !cmp.shortBadgeAr) return '';
    if (cmp.status === 'higher') {
      return `<span class="badge badge-cmp-higher" title="${escapeHtml(cmp.tooltipAr)}">${escapeHtml(cmp.shortBadgeAr)}</span>`;
    }
    if (cmp.status === 'similar') {
      return `<span class="badge badge-cmp-similar" title="${escapeHtml(cmp.tooltipAr)}">${escapeHtml(cmp.shortBadgeAr)}</span>`;
    }
    if (cmp.status === 'lower') {
      return `<span class="badge badge-cmp-lower" title="${escapeHtml(cmp.tooltipAr)}">${escapeHtml(cmp.shortBadgeAr)}</span>`;
    }
    return '';
  };

  const sortedUnis = sortUniversitiesByRanking(filteredUnis, uiState.rankSort);
  const canExpand = sortedUnis.length > LEADERBOARD_PREVIEW_LIMIT;
  const visibleUnis = uiState.rankExpanded
    ? sortedUnis
    : sortedUnis.slice(0, LEADERBOARD_PREVIEW_LIMIT);

  let bodyHtml = '';
  if (visibleUnis.length === 0) {
    bodyHtml = `
      <div class="empty-state-box">
        <span class="empty-state-icon">🏅</span>
        <h3>لا توجد جامعات مصنفة مطابقة للفلتر الحالي</h3>
        <p>جرّب التبديل إلى «الكل» لرؤية القائمة الكاملة للجامعات المصنفة في QS 2026.</p>
      </div>
    `;
  } else {
    const tableRows = visibleUnis
      .map((s) => {
        const c = ctx.countriesById.get(s.country_id);
        const cont = c ? ctx.continentsById.get(c.continent_id) : null;
        const st = s.structured || {};
        const gr = st.global_ranking || {};
        const tierCls = easeTierClass(st.ease_tier);

        const worldBadge = gr.qs_world_rank_display
          ? `<span class="badge ${rankBadgeClass(gr.ranking_tier)}"><span class="ltr-text">QS ${escapeHtml(gr.qs_world_rank_display)}</span></span>`
          : `<span class="badge badge-rank-research">🔬 بحثية متخصصة</span>`;

        const engBadge = gr.qs_eng_tech_rank_display
          ? `<span class="badge badge-rank-eng"><span class="ltr-text">Eng ${escapeHtml(gr.qs_eng_tech_rank_display)}</span></span>`
          : `<span class="muted-dash">—</span>`;

        return `
          <tr>
            <td>${worldBadge}</td>
            <td>${engBadge}</td>
            <td>
              <a href="#/scholarship/${encodeURIComponent(s.id)}" class="table-scholar-link">
                <span class="table-scholar-ar">${escapeHtml(s.name_ar)}</span>
                <span class="table-scholar-meta">
                  <span class="flag-emoji">${escapeHtml(c?.flag || '')}</span>
                  <span>${escapeHtml(c?.name_ar || '')}</span>
                  ${cont ? `<span>· ${escapeHtml(cont.name_ar)}</span>` : ''}
                  ${renderCmpMiniBadge(s)}
                </span>
                ${
                  gr.ranking_note_ar
                    ? `<span class="rank-note-sub">${escapeHtml(gr.ranking_note_ar)}</span>`
                    : ''
                }
              </a>
            </td>
            <td>
              <div class="cell-stack">
                ${renderStatusMiniBadge(s.status)}
                ${renderFundingMiniBadge(s.funding_type)}
              </div>
            </td>
            <td>
              <div class="specs-chips">
                <span class="spec-chip ltr-text">GPA ${escapeHtml(formatGpa(st))}</span>
                <span class="spec-chip">${escapeHtml(formatEnglishShort(st))}</span>
                <span class="ease-chip ${tierCls} ltr-text" title="مؤشر السهولة">${st.ease_score}/100</span>
              </div>
            </td>
          </tr>
        `;
      })
      .join('');

    const mobileCards = visibleUnis
      .map((s) => {
        const c = ctx.countriesById.get(s.country_id);
        const cont = c ? ctx.continentsById.get(c.continent_id) : null;
        const st = s.structured || {};
        const gr = st.global_ranking || {};
        const tierCls = easeTierClass(st.ease_tier);

        const worldBadge = gr.qs_world_rank_display
          ? `<span class="badge ${rankBadgeClass(gr.ranking_tier)}">🏅 <span class="ltr-text">QS ${escapeHtml(gr.qs_world_rank_display)}</span></span>`
          : `<span class="badge badge-rank-research">🔬 بحثية متخصصة</span>`;
        const engBadge = gr.qs_eng_tech_rank_display
          ? `<span class="badge badge-rank-eng">⚙️ <span class="ltr-text">Eng ${escapeHtml(gr.qs_eng_tech_rank_display)}</span></span>`
          : '';

        return `
          <a href="#/scholarship/${encodeURIComponent(s.id)}" class="analysis-mobile-card">
            <div class="amc-top">
              <div class="amc-badges">${worldBadge}${engBadge}${renderCmpMiniBadge(s)}</div>
              <span class="ease-chip ${tierCls} ltr-text">${st.ease_score}/100</span>
            </div>
            <div class="amc-title">${escapeHtml(s.name_ar)}</div>
            <div class="amc-country">
              <span class="flag-emoji">${escapeHtml(c?.flag || '')}</span>
              <span>${escapeHtml(c?.name_ar || '')}${cont ? ` · ${escapeHtml(cont.name_ar)}` : ''}</span>
            </div>
            ${gr.ranking_note_ar ? `<div class="rank-note-sub">${escapeHtml(gr.ranking_note_ar)}</div>` : ''}
            <div class="amc-badges" style="margin-top:4px;">
              ${renderStatusMiniBadge(s.status)}
              ${renderFundingMiniBadge(s.funding_type)}
              <span class="spec-chip ltr-text">GPA ${escapeHtml(formatGpa(st))}</span>
              <span class="spec-chip">${escapeHtml(formatEnglishShort(st))}</span>
            </div>
          </a>
        `;
      })
      .join('');

    bodyHtml = `
      <div class="analysis-table-wrap desktop-only-table">
        <table class="analysis-table">
          <thead>
            <tr>
              <th style="width:128px;">التصنيف العالمي (QS)</th>
              <th style="width:118px;">الهندسة والتقنية</th>
              <th>الجامعة والمنحة</th>
              <th style="width:130px;">الحالة والتمويل</th>
              <th style="width:225px;">المتطلبات ومؤشر السهولة</th>
            </tr>
          </thead>
          <tbody>${tableRows}</tbody>
        </table>
      </div>
      <div class="analysis-mobile-list mobile-only-cards">${mobileCards}</div>
      ${
        canExpand
          ? `<div class="leaderboard-expand-row">
              <button type="button" class="btn btn-secondary" id="toggle-rankings-expand-btn">
                ${
                  uiState.rankExpanded
                    ? 'إخفاء وعرض أعلى 15 جامعة فقط ▲'
                    : `عرض جميع الجامعات المصنفة (${sortedUnis.length}) ▼`
                }
              </button>
            </div>`
          : ''
      }
    `;
  }

  return `
    <section class="section-block" id="university-rankings-section">
      <div class="section-header">
        <div>
          <h2 class="section-title"><span aria-hidden="true">🏅</span> تصنيف الجامعات العالمية المانحة</h2>
          <p class="section-subtitle">ترتيب جميع الجامعات المانحة وفق أحدث تصنيف عالمي موثّق — بدون أي أرقام مختلقة للمعاهد البحثية المستقلة.</p>
        </div>
        <span class="meta-chip">📚 المصدر: <span class="ltr-text">QS World University Rankings 2026</span></span>
      </div>

      <!-- Rankings Summary Chips -->
      <div class="ranking-summary-chips">
        <span class="rank-stat-chip chip-gold">🥇 ضمن Top 10 عالمياً: <strong>${top10Count}</strong></span>
        <span class="rank-stat-chip chip-silver">🥈 ضمن Top 50 عالمياً: <strong>${top50Count}</strong></span>
        <span class="rank-stat-chip chip-bronze">🥉 ضمن Top 100 عالمياً: <strong>${top100Count}</strong></span>
        <span class="rank-stat-chip chip-research">🔬 جامعات بحثية متخصصة: <strong>${specializedCount}</strong></span>
      </div>

      <!-- Sort Toggle & Quick Filter Bar -->
      <div class="rankings-controls">
        <div class="filter-bar" role="group" aria-label="طريقة الترتيب">
          <button type="button" class="filter-pill ${uiState.rankSort === 'world' ? 'is-active' : ''}" data-rank-sort="world">
            🌍 الترتيب العالمي العام (QS World)
          </button>
          <button type="button" class="filter-pill ${uiState.rankSort === 'eng' ? 'is-active' : ''}" data-rank-sort="eng">
            ⚙️ ترتيب الهندسة والتكنولوجيا (QS Eng &amp; Tech)
          </button>
        </div>

        <div class="filter-bar" role="group" aria-label="تصفية جدول الجامعات">
          <button type="button" class="filter-pill ${uiState.rankFilter === 'all' ? 'is-active' : ''}" data-rank-filter="all">الكل (${allUnis.length})</button>
          ${
            homeUni
              ? `<button type="button" class="filter-pill filter-pill-higher ${uiState.rankFilter === 'higher' ? 'is-active' : ''}" data-rank-filter="higher" id="analysis-higher-only-btn">⬆️ أعلى من جامعتي فقط (${higherCount})</button>`
              : ''
          }
          <button type="button" class="filter-pill ${uiState.rankFilter === 'top_50' ? 'is-active' : ''}" data-rank-filter="top_50">Top 50 فقط</button>
          <button type="button" class="filter-pill ${uiState.rankFilter === 'open' ? 'is-active' : ''}" data-rank-filter="open">🚨 مفتوح الآن</button>
          <button type="button" class="filter-pill ${uiState.rankFilter === 'full' ? 'is-active' : ''}" data-rank-filter="full">💰 تمويل كامل مجاني</button>
          <button type="button" class="filter-pill ${uiState.rankFilter === 'specialized' ? 'is-active' : ''}" data-rank-filter="specialized">🔬 بحثية متخصصة</button>
        </div>
      </div>

      ${bodyHtml}
    </section>
  `;
}

/* ==========================================================================
   Section F: 6 Interactive Charts Grid (Chart.js v4 + Offline CSS Fallback)
   ========================================================================== */

function computeChartDatasets(list, ctx) {
  const total = list.length || 1;

  // Chart 1: Required Tags
  const tagCounts = new Map();
  for (const s of list) {
    for (const tag of s.structured?.required_tags || []) {
      tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
    }
  }
  const tagEntries = [...tagCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([key, count]) => ({
      key,
      label: REQUIRED_TAG_LABELS[key] || key,
      count,
    }));

  const ieltsCount = tagCounts.get('ielts_or_toefl') || 0;
  const greCount = tagCounts.get('gre') || 0;
  const supCount = tagCounts.get('supervisor_acceptance') || 0;
  const tagsTakeaway = `تطلب ${pct(ieltsCount, total)} من المنح شهادة لغة، و${pct(supCount, total)} موافقة مشرف بحثي، بينما لا يشترط اختبار GRE سوى ${pct(greCount, total)} فقط.`;

  // Chart 2: Status
  const statusData = [
    { label: 'مفتوح الآن', count: list.filter((s) => s.status === 'open').length },
    { label: 'يفتح قريباً', count: list.filter((s) => s.status === 'upcoming').length },
    { label: 'مغلق حالياً', count: list.filter((s) => s.status === 'closed').length },
  ];

  // Chart 3: Funding x Organization Type
  const embFull = list.filter((s) => s.type === 'embassy' && s.funding_type === 'full').length;
  const embPartial = list.filter((s) => s.type === 'embassy' && s.funding_type === 'partial').length;
  const uniFull = list.filter((s) => s.type === 'university' && s.funding_type === 'full').length;
  const uniPartial = list.filter((s) => s.type === 'university' && s.funding_type === 'partial').length;

  // Chart 4: Min GPA Distribution
  const gpaBuckets = [
    { label: '≤ 2.8', count: 0 },
    { label: '3.0 – 3.19', count: 0 },
    { label: '3.2 – 3.49', count: 0 },
    { label: '≥ 3.5', count: 0 },
    { label: 'مرن بدون حد', count: 0 },
  ];
  for (const s of list) {
    const g = s.structured?.min_gpa_4;
    if (g === null || g === undefined) gpaBuckets[4].count += 1;
    else if (g <= 2.8) gpaBuckets[0].count += 1;
    else if (g < 3.2) gpaBuckets[1].count += 1;
    else if (g < 3.5) gpaBuckets[2].count += 1;
    else gpaBuckets[3].count += 1;
  }

  // Chart 5: Primary Document Types
  const docCounts = new Map();
  for (const s of list) {
    const dt = s.structured?.primary_doc_type || 'sop';
    docCounts.set(dt, (docCounts.get(dt) || 0) + 1);
  }
  const docEntries = [...docCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([key, count]) => ({
      key,
      label: DOC_TYPE_LABELS[key] || key,
      count,
    }));

  // Chart 6: Toggleable (Track | Tier | QS Ranking Tier)
  const trackEntries = ctx.tracks.map((t) => ({
    label: t.label_ar,
    count: list.filter((s) => (s.tracks || []).includes(t.id)).length,
  }));

  const tierEntries = [1, 2, 3, 4, 5].map((tier) => ({
    label: TIER_LABELS[tier],
    count: list.filter((s) => ctx.countriesById.get(s.country_id)?.priority_tier === tier).length,
  }));

  const qsOrder = ['top_10', 'top_50', 'top_100', 'top_250', 'top_500', 'ranked_500_plus', 'specialized_research'];
  const qsEntries = qsOrder.map((rt) => ({
    label: RANK_TIER_LABELS[rt],
    count: list.filter(
      (s) => s.type === 'university' && s.structured?.global_ranking?.ranking_tier === rt
    ).length,
  }));

  return {
    total: list.length,
    tagEntries,
    tagsTakeaway,
    statusData,
    fundingMatrix: { embFull, embPartial, uniFull, uniPartial },
    gpaBuckets,
    docEntries,
    trackEntries,
    tierEntries,
    qsEntries,
  };
}

function renderChartsSection(list, ctx) {
  const ds = computeChartDatasets(list, ctx);

  return `
    <section class="section-block" id="analytics-charts-section">
      <div class="section-header">
        <div>
          <h2 class="section-title"><span aria-hidden="true">📈</span> الرسوم البيانية التحليلية</h2>
          <p class="section-subtitle">تحليل بصري تفاعلي يتحدث تلقائياً مع الفلاتر ويدعم المظهر الداكن والفاتح.</p>
        </div>
      </div>

      <div class="charts-grid">
        <!-- Chart 1: Full-Width Horizontal Bar (Required Tags) -->
        <article class="chart-card chart-card-wide">
          <div class="chart-card-head">
            <div>
              <h3 class="chart-card-title">📋 أكثر المتطلبات طلباً في المنح</h3>
              <p class="chart-card-sub">نسبة تكرار كل متطلب عبر ${ds.total} منحة محللة</p>
            </div>
          </div>
          <div class="chart-canvas-wrap chart-tall" id="chart-wrap-tags">
            <canvas id="chart-required-tags" aria-label="أكثر المتطلبات طلباً في المنح"></canvas>
          </div>
          <div class="chart-takeaway-banner">💡 <strong>الخلاصة:</strong> ${escapeHtml(ds.tagsTakeaway)}</div>
        </article>

        <!-- Chart 2: Status Doughnut -->
        <article class="chart-card">
          <div class="chart-card-head">
            <div>
              <h3 class="chart-card-title">🚨 توزيع حالة المنح</h3>
              <p class="chart-card-sub">المفتوح الآن مقابل القادم قريباً والمغلق</p>
            </div>
          </div>
          <div class="chart-canvas-wrap" id="chart-wrap-status">
            <canvas id="chart-status" aria-label="توزيع حالة المنح"></canvas>
          </div>
        </article>

        <!-- Chart 3: Funding & Organization Type Grouped Bar -->
        <article class="chart-card">
          <div class="chart-card-head">
            <div>
              <h3 class="chart-card-title">💰 توزيع التمويل ونوع الجهة</h3>
              <p class="chart-card-sub">مقارنة التمويل الكامل والجزئي بين السفارات والجامعات</p>
            </div>
          </div>
          <div class="chart-canvas-wrap" id="chart-wrap-funding">
            <canvas id="chart-funding-type" aria-label="توزيع التمويل ونوع الجهة"></canvas>
          </div>
        </article>

        <!-- Chart 4: Min GPA Distribution -->
        <article class="chart-card">
          <div class="chart-card-head">
            <div>
              <h3 class="chart-card-title">🎓 توزيع أقل تقدير GPA مطلوب</h3>
              <p class="chart-card-sub">عدد المنح حسب شريحة المعدل التراكمي (مقياس 4.0)</p>
            </div>
          </div>
          <div class="chart-canvas-wrap" id="chart-wrap-gpa">
            <canvas id="chart-gpa" aria-label="توزيع أقل تقدير GPA مطلوب"></canvas>
          </div>
        </article>

        <!-- Chart 5: Primary Document Types -->
        <article class="chart-card">
          <div class="chart-card-head">
            <div>
              <h3 class="chart-card-title">✍️ أنواع الخطابات المطلوبة</h3>
              <p class="chart-card-sub">توزيع الخطاب الأساسي حسب الأقاليم والجامعات</p>
            </div>
          </div>
          <div class="chart-canvas-wrap" id="chart-wrap-docs">
            <canvas id="chart-doc-types" aria-label="أنواع الخطابات المطلوبة"></canvas>
          </div>
        </article>

        <!-- Chart 6: Toggleable Coverage (Track / Tier / QS Ranking) -->
        <article class="chart-card chart-card-wide">
          <div class="chart-card-head chart-head-with-controls">
            <div>
              <h3 class="chart-card-title">🎯 تغطية التخصصات وأولويات الدول وتصنيف QS</h3>
              <p class="chart-card-sub">بدّل زاوية التحليل لمقارنة انتشار الفرص</p>
            </div>
            <div class="filter-bar" role="group" aria-label="زاوية تحليل التغطية">
              <button type="button" class="filter-pill ${uiState.chart6Mode === 'track' ? 'is-active' : ''}" data-chart6-mode="track">حسب التخصص</button>
              <button type="button" class="filter-pill ${uiState.chart6Mode === 'tier' ? 'is-active' : ''}" data-chart6-mode="tier">حسب أولوية الدول</button>
              <button type="button" class="filter-pill ${uiState.chart6Mode === 'qs' ? 'is-active' : ''}" data-chart6-mode="qs">حسب تصنيف QS</button>
            </div>
          </div>
          <div class="chart-canvas-wrap" id="chart-wrap-coverage">
            <canvas id="chart-coverage" aria-label="تغطية التخصصات والأولويات وتصنيف QS"></canvas>
          </div>
        </article>
      </div>
    </section>
  `;
}

function getThemePalette() {
  const isLight = document.documentElement.getAttribute('data-theme') === 'light';
  return {
    isLight,
    textPrimary: isLight ? '#0f172a' : '#f1f5f9',
    textSecondary: isLight ? '#475569' : '#9fb0c7',
    gridColor: isLight ? 'rgba(15, 23, 42, 0.08)' : 'rgba(148, 163, 184, 0.14)',
    tooltipBg: isLight ? '#0f172a' : '#1e293b',
    tooltipBorder: isLight ? '#334155' : 'rgba(148, 163, 184, 0.3)',
    surfaceBg: isLight ? '#ffffff' : '#0f172a',
    sky: isLight ? '#0284c7' : '#38bdf8',
    indigo: isLight ? '#4f46e5' : '#818cf8',
    emerald: isLight ? '#059669' : '#34d399',
    rose: isLight ? '#e11d48' : '#fb7185',
    amber: isLight ? '#d97706' : '#fbbf24',
    slate: isLight ? '#64748b' : '#94a3b8',
    violet: isLight ? '#7c3aed' : '#a78bfa',
    teal: isLight ? '#0d9488' : '#2dd4bf',
  };
}

function renderCssFallbackBars(wrapId, items, totalDenom) {
  const wrap = document.getElementById(wrapId);
  if (!wrap) return;
  const maxVal = Math.max(1, ...items.map((i) => i.count));
  const denom = totalDenom || maxVal;
  wrap.classList.add('is-fallback');
  wrap.innerHTML = `
    <div class="css-fallback-bars">
      ${items
        .map((it) => {
          const widthPct = Math.max(4, Math.round((it.count / maxVal) * 100));
          return `
            <div class="cfb-row">
              <div class="cfb-head">
                <span>${escapeHtml(it.label)}</span>
                <strong class="ltr-text">${it.count} (${pct(it.count, denom)})</strong>
              </div>
              <div class="cfb-track">
                <div class="cfb-fill" style="width:${widthPct}%;${it.color ? `background:${it.color};` : ''}"></div>
              </div>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

function createCenterTextPlugin(totalCount, palette) {
  return {
    id: 'centerTotalText',
    afterDraw(chart) {
      const { ctx, chartArea } = chart;
      if (!chartArea) return;
      const cx = (chartArea.left + chartArea.right) / 2;
      const cy = (chartArea.top + chartArea.bottom) / 2;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = palette.textPrimary;
      ctx.font = '800 26px "Inter", "Cairo", sans-serif';
      ctx.fillText(String(totalCount), cx, cy - 8);
      ctx.fillStyle = palette.textSecondary;
      ctx.font = '600 12px "Cairo", sans-serif';
      ctx.fillText('إجمالي المنح', cx, cy + 16);
      ctx.restore();
    },
  };
}

function destroyCharts() {
  for (const instance of chartInstances.values()) {
    try {
      instance.destroy();
    } catch {
      // Ignore already destroyed instances
    }
  }
  chartInstances.clear();
}

function mountCharts(list, ctx) {
  destroyCharts();
  if (!list || list.length === 0) return;

  const ds = computeChartDatasets(list, ctx);
  const palette = getThemePalette();
  const ChartLib = typeof window !== 'undefined' ? window.Chart : null;

  // Offline / CDN blocked resilience: render high-contrast CSS bar charts
  if (typeof ChartLib !== 'function') {
    renderCssFallbackBars('chart-wrap-tags', ds.tagEntries, ds.total);
    renderCssFallbackBars('chart-wrap-status', ds.statusData, ds.total);
    renderCssFallbackBars(
      'chart-wrap-funding',
      [
        { label: 'سفارات وحكومات — تمويل كامل', count: ds.fundingMatrix.embFull },
        { label: 'سفارات وحكومات — تمويل جزئي', count: ds.fundingMatrix.embPartial },
        { label: 'جامعات — تمويل كامل', count: ds.fundingMatrix.uniFull },
        { label: 'جامعات — تمويل جزئي', count: ds.fundingMatrix.uniPartial },
      ],
      ds.total
    );
    renderCssFallbackBars('chart-wrap-gpa', ds.gpaBuckets, ds.total);
    renderCssFallbackBars('chart-wrap-docs', ds.docEntries, ds.total);
    const active6 =
      uiState.chart6Mode === 'tier'
        ? ds.tierEntries
        : uiState.chart6Mode === 'qs'
          ? ds.qsEntries
          : ds.trackEntries;
    renderCssFallbackBars('chart-wrap-coverage', active6, ds.total);
    return;
  }

  const baseFont = { family: '"Cairo", "Inter", sans-serif', size: 12, weight: '600' };
  const baseTooltip = {
    rtl: true,
    textDirection: 'rtl',
    backgroundColor: palette.tooltipBg,
    borderColor: palette.tooltipBorder,
    borderWidth: 1,
    titleFont: { family: '"Cairo", sans-serif', size: 13, weight: '700' },
    bodyFont: { family: '"Cairo", sans-serif', size: 12, weight: '600' },
    padding: 10,
    cornerRadius: 8,
  };

  // 1. Required Tags (Horizontal Bar)
  const elTags = document.getElementById('chart-required-tags');
  if (elTags) {
    chartInstances.set(
      'tags',
      new ChartLib(elTags, {
        type: 'bar',
        data: {
          labels: ds.tagEntries.map((x) => x.label),
          datasets: [
            {
              label: 'عدد المنح',
              data: ds.tagEntries.map((x) => x.count),
              backgroundColor: ds.tagEntries.map((_, i) =>
                i < 5 ? palette.sky : i < 9 ? palette.indigo : palette.amber
              ),
              borderRadius: 6,
              maxBarThickness: 22,
            },
          ],
        },
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: {
              ...baseTooltip,
              callbacks: {
                label: (c) => ` ${c.parsed.x} منحة (${pct(c.parsed.x, ds.total)})`,
              },
            },
          },
          scales: {
            x: {
              beginAtZero: true,
              suggestedMax: ds.total,
              grid: { color: palette.gridColor },
              ticks: { color: palette.textSecondary, font: baseFont, precision: 0 },
            },
            y: {
              grid: { display: false },
              ticks: { color: palette.textPrimary, font: baseFont },
            },
          },
        },
      })
    );
  }

  // 2. Status Doughnut with center total
  const elStatus = document.getElementById('chart-status');
  if (elStatus) {
    chartInstances.set(
      'status',
      new ChartLib(elStatus, {
        type: 'doughnut',
        data: {
          labels: ds.statusData.map((x) => x.label),
          datasets: [
            {
              data: ds.statusData.map((x) => x.count),
              backgroundColor: [palette.rose, palette.amber, palette.slate],
              borderColor: palette.surfaceBg,
              borderWidth: 3,
              hoverOffset: 6,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: '66%',
          plugins: {
            legend: {
              position: 'bottom',
              rtl: true,
              labels: { color: palette.textPrimary, font: baseFont, padding: 14, usePointStyle: true },
            },
            tooltip: {
              ...baseTooltip,
              callbacks: {
                label: (c) => ` ${c.label}: ${c.parsed} منحة (${pct(c.parsed, ds.total)})`,
              },
            },
          },
        },
        plugins: [createCenterTextPlugin(ds.total, palette)],
      })
    );
  }

  // 3. Funding & Organization Type (Grouped Bar)
  const elFunding = document.getElementById('chart-funding-type');
  if (elFunding) {
    chartInstances.set(
      'funding',
      new ChartLib(elFunding, {
        type: 'bar',
        data: {
          labels: ['سفارات وحكومات', 'جامعات'],
          datasets: [
            {
              label: 'تمويل كامل مجاني',
              data: [ds.fundingMatrix.embFull, ds.fundingMatrix.uniFull],
              backgroundColor: palette.emerald,
              borderRadius: 6,
              maxBarThickness: 42,
            },
            {
              label: 'تمويل جزئي',
              data: [ds.fundingMatrix.embPartial, ds.fundingMatrix.uniPartial],
              backgroundColor: palette.sky,
              borderRadius: 6,
              maxBarThickness: 42,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              position: 'bottom',
              rtl: true,
              labels: { color: palette.textPrimary, font: baseFont, padding: 14, usePointStyle: true },
            },
            tooltip: {
              ...baseTooltip,
              callbacks: {
                label: (c) => ` ${c.dataset.label}: ${c.parsed.y} (${pct(c.parsed.y, ds.total)})`,
              },
            },
          },
          scales: {
            x: {
              grid: { display: false },
              ticks: { color: palette.textPrimary, font: baseFont },
            },
            y: {
              beginAtZero: true,
              grid: { color: palette.gridColor },
              ticks: { color: palette.textSecondary, font: baseFont, precision: 0 },
            },
          },
        },
      })
    );
  }

  // 4. Min GPA Vertical Bar
  const elGpa = document.getElementById('chart-gpa');
  if (elGpa) {
    chartInstances.set(
      'gpa',
      new ChartLib(elGpa, {
        type: 'bar',
        data: {
          labels: ds.gpaBuckets.map((x) => x.label),
          datasets: [
            {
              label: 'عدد المنح',
              data: ds.gpaBuckets.map((x) => x.count),
              backgroundColor: [
                palette.emerald,
                palette.teal,
                palette.sky,
                palette.rose,
                palette.indigo,
              ],
              borderRadius: 6,
              maxBarThickness: 44,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: {
              ...baseTooltip,
              callbacks: {
                label: (c) => ` ${c.parsed.y} منحة (${pct(c.parsed.y, ds.total)})`,
              },
            },
          },
          scales: {
            x: {
              grid: { display: false },
              ticks: { color: palette.textPrimary, font: baseFont },
            },
            y: {
              beginAtZero: true,
              grid: { color: palette.gridColor },
              ticks: { color: palette.textSecondary, font: baseFont, precision: 0 },
            },
          },
        },
      })
    );
  }

  // 5. Primary Document Types Doughnut
  const elDocs = document.getElementById('chart-doc-types');
  if (elDocs) {
    const docPalette = [palette.sky, palette.indigo, palette.emerald, palette.amber, palette.violet, palette.rose];
    chartInstances.set(
      'docs',
      new ChartLib(elDocs, {
        type: 'doughnut',
        data: {
          labels: ds.docEntries.map((x) => x.label),
          datasets: [
            {
              data: ds.docEntries.map((x) => x.count),
              backgroundColor: ds.docEntries.map((_, i) => docPalette[i % docPalette.length]),
              borderColor: palette.surfaceBg,
              borderWidth: 3,
              hoverOffset: 6,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: '58%',
          plugins: {
            legend: {
              position: 'bottom',
              rtl: true,
              labels: { color: palette.textPrimary, font: baseFont, padding: 12, usePointStyle: true },
            },
            tooltip: {
              ...baseTooltip,
              callbacks: {
                label: (c) => ` ${c.label}: ${c.parsed} منحة (${pct(c.parsed, ds.total)})`,
              },
            },
          },
        },
      })
    );
  }

  // 6. Toggleable Coverage Bar (Track / Priority Tier / QS Ranking Tier)
  const elCov = document.getElementById('chart-coverage');
  if (elCov) {
    const mode = uiState.chart6Mode;
    const entries =
      mode === 'tier' ? ds.tierEntries : mode === 'qs' ? ds.qsEntries : ds.trackEntries;
    const denom =
      mode === 'qs'
        ? Math.max(1, list.filter((s) => s.type === 'university').length)
        : ds.total;
    const barColors =
      mode === 'qs'
        ? [palette.amber, palette.sky, palette.teal, palette.indigo, palette.violet, palette.slate, palette.emerald]
        : [palette.sky, palette.indigo, palette.emerald, palette.amber, palette.violet];

    chartInstances.set(
      'coverage',
      new ChartLib(elCov, {
        type: 'bar',
        data: {
          labels: entries.map((x) => x.label),
          datasets: [
            {
              label: mode === 'qs' ? 'عدد الجامعات' : 'عدد المنح',
              data: entries.map((x) => x.count),
              backgroundColor: entries.map((_, i) => barColors[i % barColors.length]),
              borderRadius: 6,
              maxBarThickness: 50,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: {
              ...baseTooltip,
              callbacks: {
                label: (c) =>
                  ` ${c.parsed.y} ${mode === 'qs' ? 'جامعة' : 'منحة'} (${pct(c.parsed.y, denom)})`,
              },
            },
          },
          scales: {
            x: {
              grid: { display: false },
              ticks: { color: palette.textPrimary, font: baseFont },
            },
            y: {
              beginAtZero: true,
              grid: { color: palette.gridColor },
              ticks: { color: palette.textSecondary, font: baseFont, precision: 0 },
            },
          },
        },
      })
    );
  }
}

/* ==========================================================================
   Section G: 3 Smart Actionable Lists
   ========================================================================== */

function renderActionableListsSection(list, ctx) {
  const lowGpaList = list
    .filter((s) => typeof s.structured?.min_gpa_4 === 'number' && s.structured.min_gpa_4 <= 3.0)
    .sort((a, b) => {
      const gDiff = a.structured.min_gpa_4 - b.structured.min_gpa_4;
      if (gDiff !== 0) return gDiff;
      return (b.structured?.ease_score || 0) - (a.structured?.ease_score || 0);
    });

  const waiverList = list
    .filter((s) => s.structured?.english_waiver_possible)
    .sort((a, b) => {
      const openDiff = (a.status === 'open' ? 0 : 1) - (b.status === 'open' ? 0 : 1);
      if (openDiff !== 0) return openDiff;
      return (b.structured?.ease_score || 0) - (a.structured?.ease_score || 0);
    });

  const openFreeNoGreList = list
    .filter(
      (s) =>
        s.status === 'open' &&
        s.funding_type === 'full' &&
        (s.structured?.gre_requirement || 'not_required') !== 'required'
    )
    .sort((a, b) => {
      const tDiff =
        (ctx.countriesById.get(a.country_id)?.priority_tier ?? 9) -
        (ctx.countriesById.get(b.country_id)?.priority_tier ?? 9);
      if (tDiff !== 0) return tDiff;
      return compareDeadlinesAsc(a, b);
    });

  function renderListCard(title, subtitle, items, badgeClass, tagBuilder) {
    const itemsHtml =
      items.length > 0
        ? items
            .slice(0, 10)
            .map((s) => {
              const c = ctx.countriesById.get(s.country_id);
              return `
                <li>
                  <a href="#/scholarship/${encodeURIComponent(s.id)}" class="actionable-item-link">
                    <div class="ail-main">
                      <span class="flag-emoji">${escapeHtml(c?.flag || '')}</span>
                      <div class="ail-text">
                        <span class="ail-title">${escapeHtml(s.name_ar)}</span>
                        <span class="ail-sub">${escapeHtml(c?.name_ar || '')}</span>
                      </div>
                    </div>
                    <span class="ail-tag">${tagBuilder(s)}</span>
                  </a>
                </li>
              `;
            })
            .join('')
        : '<li class="actionable-empty">لا توجد فرص مطابقة للفلاتر الحالية.</li>';

    return `
      <article class="actionable-list-card">
        <div class="alc-head">
          <div>
            <h3 class="alc-title">${title}</h3>
            <p class="alc-sub">${subtitle}</p>
          </div>
          <span class="badge ${badgeClass}">${items.length}</span>
        </div>
        <ul class="actionable-ul">${itemsHtml}</ul>
        ${
          items.length > 10
            ? `<div class="alc-more-note">يتم عرض أبرز 10 فرص من أصل ${items.length} منحة مطابقة</div>`
            : ''
        }
      </article>
    `;
  }

  return `
    <section class="section-block" id="actionable-lists-section">
      <div class="section-header">
        <div>
          <h2 class="section-title"><span aria-hidden="true">🎯</span> فرص سريعة حسب حالتك</h2>
          <p class="section-subtitle">قوائم ذكية جاهزة للتنفيذ الفوري مبنية على الفلاتر الحالية.</p>
        </div>
      </div>

      <div class="actionable-lists-grid">
        ${renderListCard(
          '📉 منح بأقل تقدير GPA (≤ 3.0)',
          'مرتبة من أقل معدل تراكمي ثم الأعلى سهولة',
          lowGpaList,
          'badge-full',
          (s) => `<span class="spec-chip ltr-text">GPA ${s.structured.min_gpa_4}</span>`
        )}

        ${renderListCard(
          '🗣️ منح بإعفاء لغة (MOI) أو سنة تحضيرية',
          'لا توقفك عن التقديم قبل حجز IELTS/TOEFL',
          waiverList,
          'badge-source',
          (s) => (s.status === 'open' ? '<span class="badge badge-open">مفتوح</span>' : '<span class="spec-chip">إعفاء / تحضيري</span>')
        )}

        ${renderListCard(
          '⚡ منح مجانية مفتوحة الآن بدون GRE',
          'مرتبة حسب أولوية الدولة ثم أقرب موعد إغلاق',
          openFreeNoGreList,
          'badge-open',
          (s) =>
            s.deadline
              ? `<span class="spec-chip ltr-text">${escapeHtml(s.deadline)}</span>`
              : '<span class="badge badge-open">مفتوح</span>'
        )}
      </div>
    </section>
  `;
}

/* ==========================================================================
   Section A: Full Page Template & Event Wiring
   ========================================================================== */

function renderView() {
  if (!activeMountEl || !activeContext) return;
  const ctx = activeContext;
  const filtered = getFilteredScholarships(ctx);
  lastFilteredList = filtered;

  const kpis = computeKpis(filtered, ctx);
  const filtersActive = hasActiveGlobalFilters();

  const trackOptionsHtml = ctx.tracks
    .map(
      (t) =>
        `<option value="${escapeHtml(t.id)}" ${uiState.track === t.id ? 'selected' : ''}>${escapeHtml(t.label_ar)}</option>`
    )
    .join('');

  const summaryLine = filtersActive
    ? `تحليل فوري لـ <strong>${filtered.length}</strong> منحة (من أصل ${ctx.scholarships.length}) عبر ${kpis.countriesCount} دولة و ${kpis.continentsCount} قارات`
    : `تحليل فوري لـ <strong>${ctx.scholarships.length}</strong> منحة عبر ${ctx.countries.length} دولة و ${ctx.continents.length} قارات`;

  const mainBodyHtml =
    filtered.length === 0
      ? `
        <div class="empty-state-box" style="margin-top:24px;">
          <span class="empty-state-icon">🔍</span>
          <h3>لا توجد منح مطابقة لمجموعة الفلاتر الحالية</h3>
          <p>جرّب توسيع أحد الفلاتر أو إعادة ضبط جميع الفلاتر للعودة إلى التحليل الكامل لـ ${ctx.scholarships.length} منحة.</p>
          <button type="button" class="btn btn-primary" id="empty-reset-filters-btn" style="margin-top:8px;">
            إعادة ضبط جميع الفلاتر
          </button>
        </div>
      `
      : `
        ${renderKpiSection(kpis)}
        ${renderContinentComparisonSection(filtered, ctx)}
        ${renderTop10Section(filtered, ctx)}
        ${renderRankingsLeaderboardSection(filtered, ctx)}
        ${renderChartsSection(filtered, ctx)}
        ${renderActionableListsSection(filtered, ctx)}
      `;

  activeMountEl.innerHTML = `
    <div class="container page-enter analysis-page">
      <!-- Breadcrumb Bar -->
      <div class="breadcrumb-bar">
        <nav class="breadcrumbs" aria-label="مسار التصفح">
          <a href="#/">الرئيسية</a>
          <span aria-hidden="true">‹</span>
          <span class="crumb-current">التحليلات وتصنيف الجامعات</span>
        </nav>
        <a href="#/" class="btn btn-ghost btn-sm">→ العودة للرئيسية</a>
      </div>

      <!-- Page Header -->
      <section class="analysis-hero">
        <div>
          <h1>📊 تحليل شامل لجميع المنح وتصنيف الجامعات</h1>
          <p class="analysis-hero-sub">${summaryLine}</p>
        </div>
        <div class="analysis-hero-jump">
          <a href="#continent-comparison-section" class="btn btn-ghost btn-sm" data-smooth-jump>🌍 القارات</a>
          <a href="#top10-easiest-section" class="btn btn-ghost btn-sm" data-smooth-jump>🏆 أسهل 10</a>
          <a href="#university-rankings-section" class="btn btn-ghost btn-sm" data-smooth-jump>🏅 تصنيف QS</a>
          <a href="#analytics-charts-section" class="btn btn-ghost btn-sm" data-smooth-jump>📈 الرسوم</a>
        </div>
      </section>

      <!-- Global Interactive Filter Bar -->
      <section class="analysis-filter-panel" aria-label="فلاتر التحليلات الشاملة">
        <div class="analysis-filters-grid">
          <div class="af-field">
            <label for="af-tier">أولوية الدولة</label>
            <select id="af-tier" class="af-select">
              <option value="all" ${uiState.tier === 'all' ? 'selected' : ''}>جميع الفئات (1–5)</option>
              <option value="1" ${uiState.tier === '1' ? 'selected' : ''}>⭐ الفئة 1 — السعودية وقطر</option>
              <option value="2" ${uiState.tier === '2' ? 'selected' : ''}>⭐ الفئة 2 — تركيا</option>
              <option value="3" ${uiState.tier === '3' ? 'selected' : ''}>⭐ الفئة 3 — أوروبا</option>
              <option value="4" ${uiState.tier === '4' ? 'selected' : ''}>⭐ الفئة 4 — أمريكا والصين</option>
              <option value="5" ${uiState.tier === '5' ? 'selected' : ''}>⭐ الفئة 5 — آسيا وكندا وأستراليا</option>
            </select>
          </div>

          <div class="af-field">
            <label for="af-status">حالة التقديم</label>
            <select id="af-status" class="af-select">
              <option value="all" ${uiState.status === 'all' ? 'selected' : ''}>جميع الحالات</option>
              <option value="open" ${uiState.status === 'open' ? 'selected' : ''}>🚨 مفتوح الآن</option>
              <option value="upcoming" ${uiState.status === 'upcoming' ? 'selected' : ''}>🗓️ يفتح قريباً</option>
              <option value="closed" ${uiState.status === 'closed' ? 'selected' : ''}>🔒 مغلق حالياً</option>
            </select>
          </div>

          <div class="af-field">
            <label for="af-funding">نوع التمويل</label>
            <select id="af-funding" class="af-select">
              <option value="all" ${uiState.funding === 'all' ? 'selected' : ''}>الكل (كامل وجزئي)</option>
              <option value="full" ${uiState.funding === 'full' ? 'selected' : ''}>✨ تمويل كامل مجاني</option>
              <option value="partial" ${uiState.funding === 'partial' ? 'selected' : ''}>تمويل جزئي</option>
            </select>
          </div>

          <div class="af-field">
            <label for="af-track">التخصص</label>
            <select id="af-track" class="af-select">
              <option value="all" ${uiState.track === 'all' ? 'selected' : ''}>جميع التخصصات (5)</option>
              ${trackOptionsHtml}
            </select>
          </div>

          <div class="af-actions">
            <button
              type="button"
              id="af-reset-btn"
              class="btn ${filtersActive ? 'btn-primary' : 'btn-secondary'} btn-sm af-reset-btn"
              ${filtersActive ? '' : 'disabled'}
            >
              ↺ إعادة ضبط الفلاتر
            </button>
          </div>
        </div>
      </section>

      ${mainBodyHtml}
    </div>
  `;

  bindAnalysisEvents();
  mountCharts(filtered, ctx);
}

function resetAllFilters() {
  uiState.tier = 'all';
  uiState.status = 'all';
  uiState.funding = 'all';
  uiState.track = 'all';
  uiState.top10Mode = 'all';
  uiState.rankFilter = 'all';
  uiState.rankExpanded = false;
  renderView();
}

function bindAnalysisEvents() {
  if (!activeMountEl) return;

  // Global selects
  const bindSelect = (id, key) => {
    const el = document.getElementById(id);
    el?.addEventListener('change', () => {
      uiState[key] = el.value;
      uiState.rankExpanded = false;
      renderView();
    });
  };
  bindSelect('af-tier', 'tier');
  bindSelect('af-status', 'status');
  bindSelect('af-funding', 'funding');
  bindSelect('af-track', 'track');

  document.getElementById('af-reset-btn')?.addEventListener('click', resetAllFilters);
  document.getElementById('empty-reset-filters-btn')?.addEventListener('click', resetAllFilters);

  // Smooth jump pills without breaking hash router
  activeMountEl.querySelectorAll('[data-smooth-jump]').forEach((link) => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const target = document.querySelector(link.getAttribute('href'));
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  // Top 10 section toggle
  activeMountEl.querySelectorAll('[data-top10-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      uiState.top10Mode = btn.dataset.top10Mode;
      renderView();
    });
  });

  // Rankings sort toggle
  activeMountEl.querySelectorAll('[data-rank-sort]').forEach((btn) => {
    btn.addEventListener('click', () => {
      uiState.rankSort = btn.dataset.rankSort;
      renderView();
    });
  });

  // Rankings filter pills
  activeMountEl.querySelectorAll('[data-rank-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      uiState.rankFilter = btn.dataset.rankFilter;
      uiState.rankExpanded = false;
      renderView();
    });
  });

  // Rankings expand/collapse
  document.getElementById('toggle-rankings-expand-btn')?.addEventListener('click', () => {
    uiState.rankExpanded = !uiState.rankExpanded;
    renderView();
  });

  // Chart 6 mode toggle (update only Chart 6 + active pill without losing scroll)
  activeMountEl.querySelectorAll('[data-chart6-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextMode = btn.dataset.chart6Mode;
      if (nextMode === uiState.chart6Mode) return;
      uiState.chart6Mode = nextMode;
      activeMountEl.querySelectorAll('[data-chart6-mode]').forEach((b) => {
        b.classList.toggle('is-active', b.dataset.chart6Mode === nextMode);
      });
      mountCharts(lastFilteredList, activeContext);
    });
  });
}

/* ==========================================================================
   Public Module API
   ========================================================================== */

export const ScholarshipsAnalysis = {
  render(containerEl, context) {
    destroyCharts();
    activeMountEl = containerEl;
    activeContext = context;
    renderView();
  },

  destroy() {
    destroyCharts();
    activeMountEl = null;
  },

  onThemeChange() {
    if (!activeMountEl || !activeContext || lastFilteredList.length === 0) return;
    mountCharts(lastFilteredList, activeContext);
  },
};
