/**
 * prep_guide.js — Comprehensive Requirements & Preparation Guide (#/prep-guide)
 * Dedicated Phase 8 ES6+ module for Scholarships_App (lazy-loaded JSON, zero build step).
 */

import {
  getRoadmapCheckedIds,
  toggleRoadmapStep,
  resetRoadmapSteps,
  getRoadmapProgress,
} from './storage.js';

/* ==========================================================================
   Constants & Module State
   ========================================================================== */

const SUB_TABS = [
  {
    id: 'exams',
    icon: '📝',
    label_ar: 'اختبارات اللغة والقدرات',
    subtitle_ar: 'IELTS / TOEFL / GRE / لغات و MOI',
  },
  {
    id: 'writing',
    icon: '✍️',
    label_ar: 'أكاديمية كتابة الخطابات',
    subtitle_ar: '6 أنواع + أمثلة قبل/بعد + أخطاء قاتلة',
  },
  {
    id: 'cv_rec',
    icon: '📄',
    label_ar: 'الـ CV الأكاديمي وخطابات التوصية',
    subtitle_ar: 'معايير ATS + Google XYZ + قوالب جاهزة',
  },
  {
    id: 'outreach_roadmap',
    icon: '📬',
    label_ar: 'مراسلة الدكاترة، التوثيق وخريطة 6 شهور',
    subtitle_ar: 'Cold Email + uni-assist/WES + قائمة إنجاز',
  },
];

const VALID_SUB_TAB_IDS = new Set(SUB_TABS.map((t) => t.id));

const SECTION_BAR_COLORS = [
  'var(--accent-primary)',
  'var(--accent-indigo)',
  'var(--status-full)',
  'var(--status-upcoming)',
  '#a78bfa',
  '#2dd4bf',
];

const PILLAR_COLORS = {
  ats_parseability: 'var(--accent-primary)',
  quantified_impact: 'var(--status-full)',
  mechatronics_domain_keywords: 'var(--accent-indigo)',
  action_verbs_and_language: 'var(--status-upcoming)',
  academic_scholarship_readiness: '#a78bfa',
  structure_and_length: '#2dd4bf',
};

const uiState = {
  activeTab: 'exams',
  examFilter: 'all', // 'all' | 'english' | 'aptitude' | 'foreign_lang'
  activeDocType: 'sop',
  showCompareMatrix: true,
  bulletTrackFilter: 'all',
};

let cachedData = null;
let loadingPromise = null;
let activeMountEl = null;
let activeContext = null;
let renderSeq = 0;
const copyRegistry = new Map();

/* ==========================================================================
   Pure Helpers & Clipboard Utility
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

function safeUrl(url) {
  if (typeof url !== 'string') return '#';
  const trimmed = url.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : '#';
}

function pct(part, total) {
  if (!total) return '0%';
  return `${Math.round((part / total) * 1000) / 10}%`;
}

async function copyTextToClipboard(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to textarea selection
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

/* ==========================================================================
   Lazy Knowledge-Base Loader (Cached in Memory After First Visit)
   ========================================================================== */

async function ensureGuideData() {
  if (cachedData) return cachedData;
  if (loadingPromise) return loadingPromise;

  loadingPromise = Promise.all([
    fetch('./data/prep_guide.json', { cache: 'no-cache' }),
    fetch('./data/writing_standards.json', { cache: 'no-cache' }),
    fetch('./data/cv_ats_standards.json', { cache: 'no-cache' }),
  ])
    .then(async ([rPrep, rWrite, rCv]) => {
      if (!rPrep.ok || !rWrite.ok || !rCv.ok) {
        throw new Error(`HTTP ${rPrep.status}/${rWrite.status}/${rCv.status}`);
      }
      const [prepGuide, writingStandards, cvStandards] = await Promise.all([
        rPrep.json(),
        rWrite.json(),
        rCv.json(),
      ]);
      cachedData = { prepGuide, writingStandards, cvStandards };
      return cachedData;
    })
    .finally(() => {
      loadingPromise = null;
    });

  return loadingPromise;
}

/* ==========================================================================
   Dynamic Platform Stats for Sub-Tab 1 (Exam Cards)
   ========================================================================== */

function computeExamPlatformStats(scholarships, countriesById) {
  const list = Array.isArray(scholarships) ? scholarships : [];
  const total = list.length || 1;

  const ieltsList = list.filter((s) => typeof s.structured?.ielts_min === 'number');
  const minIelts =
    ieltsList.length > 0 ? Math.min(...ieltsList.map((s) => s.structured.ielts_min)) : null;

  const toeflList = list.filter((s) => typeof s.structured?.toefl_ibt_min === 'number');
  const minToefl =
    toeflList.length > 0 ? Math.min(...toeflList.map((s) => s.structured.toefl_ibt_min)) : null;

  const greRequired = list.filter((s) => s.structured?.gre_requirement === 'required').length;
  const greOptional = list.filter((s) => s.structured?.gre_requirement === 'optional').length;
  const noGrePct = pct(total - greRequired, total);

  const waiverCount = list.filter((s) => s.structured?.english_waiver_possible).length;

  const countByCountry = (cid) => list.filter((s) => s.country_id === cid).length;
  const countryLabel = (cid, fallback) => countriesById?.get(cid)?.name_ar || fallback;

  return {
    ielts: `📊 مطلوب IELTS في ${ieltsList.length} منحة بالمنصة${minIelts ? ` (بدءاً من ${minIelts})` : ''}`,
    toefl: `📊 مطلوب TOEFL في ${toeflList.length} منحة بالمنصة${minToefl ? ` (بدءاً من ${minToefl})` : ''}`,
    gre: `📊 GRE إلزامي في ${greRequired} منح فقط (${noGrePct} بدون GRE إلزامي · ${greOptional} اختياري)`,
    moi: `📊 إعفاء لغة (MOI) أو سنة تحضيرية متاح في ${waiverCount} منحة بالمنصة`,
    germany: `📊 ${countByCountry('germany')} منح مسجلة في ${countryLabel('germany', 'ألمانيا')} بالمنصة`,
    japan: `📊 ${countByCountry('japan')} منح مسجلة في ${countryLabel('japan', 'اليابان')} بالمنصة`,
    south_korea: `📊 ${countByCountry('south_korea')} منح مسجلة في ${countryLabel('south_korea', 'كوريا الجنوبية')} بالمنصة`,
    turkey: `📊 ${countByCountry('turkey')} منح مسجلة في ${countryLabel('turkey', 'تركيا')} بالمنصة`,
  };
}

/* ==========================================================================
   SUB-TAB 1: Standardized Exams & MOI Waiver Guide
   ========================================================================== */

function renderExamsTab(data, ctx) {
  const exams = data.prepGuide.exams || [];
  const statsMap = computeExamPlatformStats(ctx.scholarships, ctx.countriesById);

  const counts = {
    all: exams.length,
    english: exams.filter((e) => e.category === 'english').length,
    aptitude: exams.filter((e) => e.category === 'aptitude').length,
    foreign_lang: exams.filter((e) => e.category === 'foreign_lang').length,
  };

  const filtered =
    uiState.examFilter === 'all'
      ? exams
      : exams.filter((e) => e.category === uiState.examFilter);

  const cardsHtml = filtered
    .map((ex) => {
      const liveStat = statsMap[ex.stat_key] || '';
      const catBadge =
        ex.category === 'english'
          ? '<span class="badge badge-source">لغة إنجليزية / إعفاء</span>'
          : ex.category === 'aptitude'
            ? '<span class="badge badge-upcoming">اختبار قدرات</span>'
            : '<span class="badge badge-embassy">لغة أجنبية</span>';

      const bookingHtml = (ex.booking_links || [])
        .map(
          (lk) => `
            <a href="${escapeHtml(safeUrl(lk.url))}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">
              ${escapeHtml(lk.label_ar)} ↗
            </a>
          `
        )
        .join('');

      const prepLinksHtml = (ex.free_prep_links || [])
        .map(
          (lk) => `
            <a href="${escapeHtml(safeUrl(lk.url))}" target="_blank" rel="noopener noreferrer" class="prep-resource-pill">
              📚 ${escapeHtml(lk.label_ar)} ↗
            </a>
          `
        )
        .join('');

      return `
        <article class="prep-exam-card">
          <div class="pec-top">
            <div class="pec-badges">
              <span class="badge badge-priority ltr-text">${escapeHtml(ex.short_code)}</span>
              ${catBadge}
            </div>
            ${liveStat ? `<span class="pec-live-stat">${escapeHtml(liveStat)}</span>` : ''}
          </div>

          <div class="pec-titles">
            <h3>${escapeHtml(ex.name_ar)}</h3>
            <div class="card-title-en">${escapeHtml(ex.name_en)}</div>
          </div>

          <p class="pec-summary">${escapeHtml(ex.summary_ar)}</p>

          <div class="pec-facts-grid">
            <div class="pec-fact">
              <span class="pec-fact-label">💳 الرسوم (مصر / عالمياً)</span>
              <span class="pec-fact-val">${escapeHtml(ex.fee_ar)}</span>
            </div>
            <div class="pec-fact">
              <span class="pec-fact-label">⏳ الصلاحية</span>
              <span class="pec-fact-val">${escapeHtml(ex.validity_ar)}</span>
            </div>
            <div class="pec-fact">
              <span class="pec-fact-label">🎯 الدرجة المستهدفة للمنح</span>
              <span class="pec-fact-val">${escapeHtml(ex.target_score_ar)}</span>
            </div>
            <div class="pec-fact">
              <span class="pec-fact-label">🖥️ نظام الاختبار</span>
              <span class="pec-fact-val">${escapeHtml(ex.format_ar)}</span>
            </div>
          </div>

          <div class="prep-tip-box">
            <strong>💡 نصيحة لمهندس الميكاترونيكس:</strong> ${escapeHtml(ex.engineering_tip_ar)}
          </div>

          <div class="pec-steps-box">
            <h4>إزاي تحجز وتستعد؟</h4>
            <ol class="prep-ordered-list">
              ${(ex.steps_ar || []).map((st) => `<li>${escapeHtml(st)}</li>`).join('')}
            </ol>
          </div>

          <div class="pec-actions-footer">
            <div class="pec-booking-row">${bookingHtml}</div>
            <div class="pec-prep-links">
              <span class="pec-prep-label">مصادر مذاكرة مجانية رسمية:</span>
              <div class="pec-prep-pills">${prepLinksHtml}</div>
            </div>
          </div>
        </article>
      `;
    })
    .join('');

  return `
    <div class="prep-tab-content">
      <div class="prep-subhead-row">
        <div>
          <h2 class="section-title">📝 اختبارات اللغة والقدرات وشهادة الإعفاء (MOI)</h2>
          <p class="section-subtitle">دليل الحجز الرسمي في مصر وعالمياً مع ربط فوري بأرقام المنح المتابعة داخل المنصة.</p>
        </div>
        <div class="filter-bar" role="group" aria-label="تصفية الاختبارات">
          <button type="button" class="filter-pill ${uiState.examFilter === 'all' ? 'is-active' : ''}" data-exam-filter="all">الكل (${counts.all})</button>
          <button type="button" class="filter-pill ${uiState.examFilter === 'english' ? 'is-active' : ''}" data-exam-filter="english">لغة إنجليزية وإعفاء MOI (${counts.english})</button>
          <button type="button" class="filter-pill ${uiState.examFilter === 'aptitude' ? 'is-active' : ''}" data-exam-filter="aptitude">اختبارات قدرات GRE (${counts.aptitude})</button>
          <button type="button" class="filter-pill ${uiState.examFilter === 'foreign_lang' ? 'is-active' : ''}" data-exam-filter="foreign_lang">لغات أجنبية (${counts.foreign_lang})</button>
        </div>
      </div>

      <div class="prep-exams-grid">
        ${cardsHtml}
      </div>
    </div>
  `;
}

/* ==========================================================================
   SUB-TAB 2: Academic Writing Academy (6 Document Types)
   ========================================================================== */

function renderWritingAcademyTab(data) {
  const ws = data.writingStandards;
  const matrix = ws.comparison_matrix || [];
  const docs = ws.document_types || [];
  const resources = ws.authoritative_resources || [];

  const activeDoc = docs.find((d) => d.id === uiState.activeDocType) || docs[0];

  // Collapsible Comparison Matrix (Desktop table + Mobile stacked cards)
  const matrixTableRows = matrix
    .map(
      (row) => `
        <tr class="${row.id === activeDoc.id ? 'is-row-active' : ''}">
          <td>
            <button type="button" class="matrix-doc-btn" data-select-doc="${escapeHtml(row.id)}">
              <strong>${escapeHtml(row.name_ar)}</strong>
              <span class="ltr-text">${escapeHtml(row.name_en)}</span>
            </button>
          </td>
          <td><div class="specs-chips">${(row.typical_regions || []).slice(0, 4).map((r) => `<span class="spec-chip">${escapeHtml(r)}</span>`).join('')}</div></td>
          <td>${escapeHtml(row.typical_word_range)}</td>
          <td>${escapeHtml(row.format_style)}</td>
          <td>${escapeHtml(row.primary_focus_ar)}</td>
        </tr>
      `
    )
    .join('');

  const matrixMobileCards = matrix
    .map(
      (row) => `
        <div class="analysis-mobile-card ${row.id === activeDoc.id ? 'is-card-highlighted' : ''}">
          <div class="amc-top">
            <strong class="amc-title">${escapeHtml(row.name_ar)}</strong>
            <button type="button" class="btn btn-secondary btn-sm" data-select-doc="${escapeHtml(row.id)}">عرض الدليل</button>
          </div>
          <div class="card-title-en">${escapeHtml(row.name_en)}</div>
          <div class="specs-chips">${(row.typical_regions || []).slice(0, 4).map((r) => `<span class="spec-chip">${escapeHtml(r)}</span>`).join('')}</div>
          <div class="prep-kv-line"><strong>عدد الكلمات:</strong> ${escapeHtml(row.typical_word_range)}</div>
          <div class="prep-kv-line"><strong>الشكل:</strong> ${escapeHtml(row.format_style)}</div>
          <div class="prep-kv-line"><strong>التركيز الأساسي:</strong> ${escapeHtml(row.primary_focus_ar)}</div>
        </div>
      `
    )
    .join('');

  // 6 Interactive Document Selector Pills
  const selectorPillsHtml = docs
    .map((doc) => {
      const isSelected = doc.id === activeDoc.id;
      return `
        <button
          type="button"
          class="doc-type-selector-card ${isSelected ? 'is-selected' : ''}"
          data-select-doc="${escapeHtml(doc.id)}"
          aria-pressed="${isSelected ? 'true' : 'false'}"
        >
          <span class="dtsc-top">
            <span class="badge ${isSelected ? 'badge-source' : 'badge-track'} ltr-text">${escapeHtml(doc.short_code)}</span>
            <span class="dtsc-words ltr-text">${doc.word_count.min}–${doc.word_count.max}w</span>
          </span>
          <span class="dtsc-name-ar">${escapeHtml(doc.name_ar)}</span>
          <span class="dtsc-name-en ltr-text">${escapeHtml(doc.name_en)}</span>
        </button>
      `;
    })
    .join('');

  // Proportional Stacked Section Bar (sums strictly to 100%)
  const sections = activeDoc.sections || [];
  const proportionalBarHtml = sections
    .map((sec, idx) => {
      const color = SECTION_BAR_COLORS[idx % SECTION_BAR_COLORS.length];
      return `
        <div
          class="prop-bar-segment"
          style="width:${sec.target_percent}%;background:${color};"
          title="${escapeHtml(sec.name_ar)} (${sec.target_percent}%)"
        >
          <span>${sec.target_percent}%</span>
        </div>
      `;
    })
    .join('');

  const sectionLegendHtml = sections
    .map((sec, idx) => {
      const color = SECTION_BAR_COLORS[idx % SECTION_BAR_COLORS.length];
      return `
        <span class="prop-legend-item">
          <span class="prop-legend-dot" style="background:${color};"></span>
          <span>${sec.order}. ${escapeHtml(sec.name_ar)} (${sec.target_percent}%)</span>
        </span>
      `;
    })
    .join('');

  // Detailed Section Cards with MIT-style Before vs After Examples
  const sectionCardsHtml = sections
    .map((sec, idx) => {
      const color = SECTION_BAR_COLORS[idx % SECTION_BAR_COLORS.length];
      return `
        <article class="blueprint-section-card" style="border-right-color:${color};">
          <div class="bsc-head">
            <div>
              <h4 class="bsc-title">${sec.order}. ${escapeHtml(sec.name_ar)}</h4>
              <div class="card-title-en">${escapeHtml(sec.name_en)}</div>
            </div>
            <div class="bsc-weights">
              <span class="badge badge-source ltr-text">الوزن المثالي: ${sec.target_percent}%</span>
              <span class="count-pill ltr-text">المدى: ${sec.weight_percent_min}–${sec.weight_percent_max}%</span>
            </div>
          </div>

          <p class="bsc-guidance">${escapeHtml(sec.guidance_ar)}</p>

          <div class="before-after-grid">
            <div class="ba-box ba-weak">
              <div class="ba-label">❌ مثال ضعيف (Before — تجنبه)</div>
              <p class="ba-text ltr-text">${escapeHtml(sec.before_weak_example_en)}</p>
            </div>
            <div class="ba-box ba-strong">
              <div class="ba-label">✅ مثال هندسي قوي (After — احترافي)</div>
              <p class="ba-text ltr-text">${escapeHtml(sec.after_strong_example_en)}</p>
            </div>
          </div>
        </article>
      `;
    })
    .join('');

  // Best Practices & Red Flags
  const bestPracticesHtml = (activeDoc.best_practices || [])
    .map(
      (bp) => `
        <article class="bp-card">
          <h4>✨ ${escapeHtml(bp.title_ar)}</h4>
          <p>${escapeHtml(bp.explanation_ar)}</p>
        </article>
      `
    )
    .join('');

  const redFlagsHtml = (activeDoc.red_flags || [])
    .map(
      (rf) => `
        <article class="rf-card ${rf.severity === 'high' ? 'rf-high' : 'rf-medium'}">
          <div class="rf-head">
            <h4>🚩 ${escapeHtml(rf.title_ar)}</h4>
            <span class="badge ${rf.severity === 'high' ? 'badge-open' : 'badge-upcoming'}">
              ${rf.severity === 'high' ? 'خطأ فادح' : 'تنبيه مهم'}
            </span>
          </div>
          <p class="rf-desc">${escapeHtml(rf.explanation_ar)}</p>
          <div class="rf-fix"><strong>✅ كيف تصلحه:</strong> ${escapeHtml(rf.fix_tip_ar)}</div>
        </article>
      `
    )
    .join('');

  // External Authoritative Resources Grid
  const resourcesHtml = resources
    .map(
      (res) => `
        <a href="${escapeHtml(safeUrl(res.url))}" target="_blank" rel="noopener noreferrer" class="auth-resource-card">
          <div class="arc-top">
            <span class="badge badge-track ltr-text">${escapeHtml(res.organization)}</span>
            <span class="arc-arrow" aria-hidden="true">↗</span>
          </div>
          <h4 class="arc-title ltr-text">${escapeHtml(res.title)}</h4>
          <p class="arc-desc">${escapeHtml(res.description_ar)}</p>
        </a>
      `
    )
    .join('');

  const fmt = activeDoc.formatting_rules || {};
  const wc = activeDoc.word_count || {};
  const tvr = activeDoc.taught_vs_research_guidance_ar || {};

  return `
    <div class="prep-tab-content">
      <!-- Collapsible Side-by-Side Comparison Matrix -->
      <section class="prep-panel">
        <div class="prep-panel-head">
          <div>
            <h2 class="section-title">⚖️ مقارنة سريعة بين أنواع الخطابات الأكاديمية الـ 6</h2>
            <p class="section-subtitle">اعرف بدقة متى تكتب SOP ومتى تكتب LOM أو LOI أو Personal Statement أو Research Proposal أو Cold Email.</p>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="toggle-matrix-btn">
            ${uiState.showCompareMatrix ? 'إخفاء جدول المقارنة ▲' : 'عرض جدول المقارنة ▼'}
          </button>
        </div>

        ${
          uiState.showCompareMatrix
            ? `
              <div class="analysis-table-wrap desktop-only-table" style="margin-top:14px;">
                <table class="analysis-table">
                  <thead>
                    <tr>
                      <th style="width:190px;">نوع الخطاب</th>
                      <th style="width:200px;">الأقاليم والبرامج</th>
                      <th style="width:165px;">عدد الكلمات</th>
                      <th style="width:185px;">التنسيق والشكل</th>
                      <th>التركيز الأساسي</th>
                    </tr>
                  </thead>
                  <tbody>${matrixTableRows}</tbody>
                </table>
              </div>
              <div class="analysis-mobile-list mobile-only-cards" style="margin-top:14px;">${matrixMobileCards}</div>
            `
            : ''
        }
      </section>

      <!-- Interactive 6 Document Type Selector -->
      <section class="section-block">
        <div class="section-header">
          <div>
            <h2 class="section-title">🎯 اختر نوع الخطاب لعرض دليله الهندسي الكامل</h2>
            <p class="section-subtitle">كل نوع له هيكل وأوزان وأمثلة «قبل وبعد» وأخطاء قاتلة مختلفة تماماً.</p>
          </div>
        </div>
        <div class="doc-selector-grid" role="group" aria-label="اختيار نوع الخطاب">
          ${selectorPillsHtml}
        </div>
      </section>

      <!-- Active Document Deep-Dive Specification -->
      <section class="doc-detail-shell" id="active-doc-detail">
        <div class="doc-detail-header">
          <div>
            <div class="doc-detail-badges">
              <span class="badge badge-source ltr-text">${escapeHtml(activeDoc.short_code)}</span>
              <span class="badge badge-full ltr-text">المثالي: ~${wc.ideal} كلمة (${wc.min}–${wc.max})</span>
              <span class="badge badge-track">الحد الأقصى: ${fmt.max_pages} ${fmt.max_pages === 1 ? 'صفحة' : 'صفحات'}</span>
              <span class="badge ${fmt.include_formal_letter_header ? 'badge-embassy' : 'badge-track'}">
                ${fmt.include_formal_letter_header ? '✉️ يتطلب ترويسة خطاب رسمي' : '📄 مقال أكاديمي بدون ترويسة بريدية'}
              </span>
            </div>
            <h3>${escapeHtml(activeDoc.name_ar)}</h3>
            <div class="card-title-en">${escapeHtml(activeDoc.name_en)}</div>
          </div>
        </div>

        <p class="doc-when-choose">${escapeHtml(activeDoc.when_to_choose_ar)}</p>

        <!-- Where Used + Word Count & Formatting Grid -->
        <div class="doc-specs-grid">
          <article class="doc-spec-box">
            <h4>🌍 أين يُطلب هذا الخطاب؟</h4>
            <ul class="req-list">
              ${(activeDoc.where_used_ar || []).map((u) => `<li>${escapeHtml(u)}</li>`).join('')}
            </ul>
          </article>

          <article class="doc-spec-box">
            <h4>📐 مواصفات الطول والتنسيق المعتمدة</h4>
            <ul class="req-list">
              <li><strong>الطول المثالي:</strong> ${wc.min} – ${wc.max} كلمة (الأنسب حول ${wc.ideal} كلمة).</li>
              <li><strong>الخطوط الموصى بها:</strong> <span class="ltr-text">${escapeHtml((fmt.font_recommendations || []).join(', '))}</span> (${escapeHtml(fmt.font_size_pt)}).</li>
              <li><strong>تباعد الأسطر:</strong> ${escapeHtml(fmt.line_spacing)}.</li>
              <li><strong>التنسيق:</strong> ${escapeHtml(fmt.layout_style_ar)}</li>
            </ul>
            ${
              (wc.special_cases_ar || []).length > 0
                ? `<div class="special-cases-box">
                    <strong>⚠️ حالات خاصة هامة:</strong>
                    <ul>${wc.special_cases_ar.map((sc) => `<li>${escapeHtml(sc)}</li>`).join('')}</ul>
                  </div>`
                : ''
            }
          </article>
        </div>

        <!-- Taught vs Research Split Box -->
        <div class="tvr-grid">
          <article class="tvr-card tvr-taught">
            <h4>🎓 للماجستير المنهجي (Taught MSc / M.Eng.)</h4>
            <p>${escapeHtml(tvr.taught_msc_ar)}</p>
          </article>
          <article class="tvr-card tvr-research">
            <h4>🔬 للماجستير البحثي والدكتوراه (Research MSc / PhD)</h4>
            <p>${escapeHtml(tvr.research_msc_phd_ar)}</p>
          </article>
        </div>

        <!-- Core Questions Asked by Admissions Committee -->
        <article class="doc-questions-box">
          <h4>❓ الأسئلة الجوهرية التي تبحث لجنة القبول عن إجابتها في خطابك</h4>
          <ol class="prep-ordered-list">
            ${(activeDoc.core_questions_answered_ar || []).map((q) => `<li>${escapeHtml(q)}</li>`).join('')}
          </ol>
        </article>

        <!-- Visual Proportional Section Blueprint (100%) -->
        <div class="blueprint-wrap">
          <div class="section-header" style="margin-bottom:10px;">
            <div>
              <h4 class="blueprint-heading">🧩 الهيكل المعتمد وتوزيع الأوزان (100%) + أمثلة قبل وبعد</h4>
              <p class="section-subtitle">أمثلة هندسية مستلهمة من منهجية MIT CommKit للمقارنة بين الصياغة الضعيفة والاحترافية.</p>
            </div>
          </div>

          <div class="prop-bar-track" aria-label="توزيع أوزان أقسام الخطاب">${proportionalBarHtml}</div>
          <div class="prop-legend-row">${sectionLegendHtml}</div>

          <div class="blueprint-sections-list">
            ${sectionCardsHtml}
          </div>
        </div>

        <!-- Best Practices -->
        <div class="sub-block">
          <h4 class="blueprint-heading">🏆 أفضل الممارسات العالمية لكتابة ${escapeHtml(activeDoc.short_code)}</h4>
          <div class="bp-grid">${bestPracticesHtml}</div>
        </div>

        <!-- Red Flags -->
        <div class="sub-block">
          <h4 class="blueprint-heading">🚩 أخطاء قاتلة (Red Flags) ترفض خطابك فوراً</h4>
          <div class="rf-grid">${redFlagsHtml}</div>
        </div>
      </section>

      <!-- Verified Authoritative External Resources -->
      <section class="section-block">
        <div class="section-header">
          <div>
            <h2 class="section-title">📚 مراجع عالمية موثّقة لكتابة الخطابات الأكاديمية</h2>
            <p class="section-subtitle">روابط مباشرة لأشهر أدلة الجامعات العالمية ومجتمعات المراجعة المجانية.</p>
          </div>
        </div>
        <div class="auth-resources-grid">${resourcesHtml}</div>
      </section>
    </div>
  `;
}

/* ==========================================================================
   SUB-TAB 3: Academic CV (ATS 100-Point Rubric) & Recommendation Letters
   ========================================================================== */

function renderCvAndRecTab(data, ctx) {
  const cv = data.cvStandards;
  const lor = data.prepGuide.recommendation_letters;

  const rubric = cv.scoring_rubric || [];
  const norms = cv.regional_cv_norms || {};
  const bullets = cv.before_after_bullets || [];
  const cvResources = cv.authoritative_resources || [];

  // 100-point proportional bar
  const rubricBarHtml = rubric
    .map((p) => {
      const color = PILLAR_COLORS[p.id] || 'var(--accent-primary)';
      return `
        <div class="prop-bar-segment" style="width:${p.max_points}%;background:${color};" title="${escapeHtml(p.name_ar)} (${p.max_points} نقطة)">
          <span>${p.max_points}</span>
        </div>
      `;
    })
    .join('');

  const pillarCardsHtml = rubric
    .map((p) => {
      const color = PILLAR_COLORS[p.id] || 'var(--accent-primary)';
      let signalNote = '';
      if (p.id === 'ats_parseability') {
        signalNote = 'عناوين قياسية + روابط GitHub/LinkedIn + تحذير الأعمدة والصور';
      } else if (p.id === 'quantified_impact') {
        signalNote = `${(p.checks?.metric_patterns || []).length} فئات قياس هندسية (%، Hz، ms، RMSE، DOF، تكلفة)`;
      } else if (p.id === 'action_verbs_and_language') {
        signalNote = `${(p.checks?.strong_engineering_verbs || []).length} فعل قيادة هندسية + كشف العبارات الضعيفة وضمائر المتكلم`;
      } else if (p.id === 'mechatronics_domain_keywords') {
        const totalKw = Object.values(p.tracks || {}).reduce(
          (acc, t) => acc + (t.core_keywords?.length || 0) + (t.bonus_keywords?.length || 0),
          0
        );
        signalNote = `${totalKw} مهارة وكلمة مفتاحية عبر التخصصات الـ 5 (ROS 2، STM32، PLC، EMG...)`;
      } else if (p.id === 'academic_scholarship_readiness') {
        signalNote = 'GPA + مشروع التخرج + أبحاث ومسابقات IEEE/ROV + IELTS/GRE + GitHub';
      } else if (p.id === 'structure_and_length') {
        const wc = p.checks?.word_count_thresholds || {};
        signalNote = `الطول المثالي: ${wc.ideal_min || 400}–${wc.ideal_max || 950} كلمة (1–2 صفحة) + تنبيهات الخصوصية الإقليمية`;
      }

      return `
        <article class="pillar-card" style="border-top-color:${color};">
          <div class="pillar-head">
            <span class="pillar-order ltr-text">#${p.order}</span>
            <span class="pillar-points ltr-text" style="color:${color};">${p.max_points} / 100</span>
          </div>
          <h4>${escapeHtml(p.name_ar)}</h4>
          <div class="card-title-en">${escapeHtml(p.name_en)}</div>
          <p class="pillar-summary">${escapeHtml(p.summary_ar)}</p>
          <div class="pillar-signal-chip">🔍 ${escapeHtml(signalNote)}</div>
        </article>
      `;
    })
    .join('');

  // Google XYZ Before/After Bullets
  const trackLabelMap = new Map((ctx.tracks || []).map((t) => [t.id, t.label_ar]));
  const filteredBullets =
    uiState.bulletTrackFilter === 'all'
      ? bullets
      : bullets.filter((b) => b.track === uiState.bulletTrackFilter);

  const bulletTrackPills = [
    `<button type="button" class="filter-pill ${uiState.bulletTrackFilter === 'all' ? 'is-active' : ''}" data-bullet-track="all">الكل (${bullets.length})</button>`,
    ...(ctx.tracks || []).map((t) => {
      const cnt = bullets.filter((b) => b.track === t.id).length;
      if (!cnt) return '';
      return `<button type="button" class="filter-pill ${uiState.bulletTrackFilter === t.id ? 'is-active' : ''}" data-bullet-track="${escapeHtml(t.id)}">${escapeHtml(t.label_ar)} (${cnt})</button>`;
    }),
  ].join('');

  const bulletsHtml = filteredBullets
    .map(
      (b) => `
        <article class="xyz-bullet-card">
          <div class="xyz-card-top">
            <span class="badge badge-source">${escapeHtml(trackLabelMap.get(b.track) || b.track)}</span>
            <span class="count-pill ltr-text">Google XYZ Formula</span>
          </div>
          <div class="before-after-grid">
            <div class="ba-box ba-weak">
              <div class="ba-label">❌ قبل (صياغة وصفية ضعيفة)</div>
              <p class="ba-text ltr-text">${escapeHtml(b.before_en)}</p>
            </div>
            <div class="ba-box ba-strong">
              <div class="ba-label">✅ بعد (إنجاز هندسي مقاس بالأرقام)</div>
              <p class="ba-text ltr-text">${escapeHtml(b.after_en)}</p>
            </div>
          </div>
          <div class="xyz-explain">💡 ${escapeHtml(b.explanation_ar)}</div>
        </article>
      `
    )
    .join('');

  // Regional CV Norms (4 Regions)
  const regionIcons = {
    usa_canada_uk: '🇺🇸',
    germany_europe: '🇪🇺',
    gulf_saudi_qatar: '🇸🇦',
    east_asia: '🌏',
  };
  const regionalCardsHtml = Object.entries(norms)
    .map(
      ([rKey, rObj]) => `
        <article class="regional-norm-card">
          <div class="rnc-head">
            <span class="flag-emoji rnc-icon" aria-hidden="true">${regionIcons[rKey] || '🌍'}</span>
            <h4>${escapeHtml(rObj.region_name_ar)}</h4>
          </div>
          <div class="rnc-meta-row">
            <strong>📏 الطول المفضل:</strong> ${escapeHtml(rObj.preferred_length_ar)}
          </div>
          <div class="rnc-meta-row rnc-photo-policy">
            <strong>📸 سياسة الصورة والبيانات الشخصية:</strong> ${escapeHtml(rObj.photo_policy_ar)}
          </div>
          <ul class="req-list">
            ${(rObj.key_expectations_ar || []).map((ex) => `<li>${escapeHtml(ex)}</li>`).join('')}
          </ul>
        </article>
      `
    )
    .join('');

  // Recommendation Letters Playbook + 2 Copyable Templates
  const lorTemplatesHtml = (lor.email_templates || [])
    .map((tmpl) => {
      const isEn = tmpl.language === 'en';
      const copyKey = `lor_${tmpl.id}`;
      copyRegistry.set(copyKey, `Subject: ${tmpl.subject}\n\n${tmpl.body}`);
      return `
        <article class="email-template-card">
          <div class="etc-head">
            <div>
              <h4>${escapeHtml(tmpl.title_ar)}</h4>
              <span class="badge ${isEn ? 'badge-source' : 'badge-full'}">${isEn ? 'English Template' : 'نموذج عربي جاهز'}</span>
            </div>
            <button
              type="button"
              class="btn btn-primary btn-sm copy-template-btn"
              data-copy-key="${escapeHtml(copyKey)}"
              data-copy-label="${escapeHtml(tmpl.title_ar)}"
            >
              📋 نسخ القالب
            </button>
          </div>
          <div class="etc-subject ${isEn ? 'ltr-text' : ''}">
            <strong>Subject:</strong> ${escapeHtml(tmpl.subject)}
          </div>
          <pre class="etc-body ${isEn ? 'ltr-text' : ''}">${escapeHtml(tmpl.body)}</pre>
        </article>
      `;
    })
    .join('');

  const cvResourcesHtml = cvResources
    .map(
      (res) => `
        <a href="${escapeHtml(safeUrl(res.url))}" target="_blank" rel="noopener noreferrer" class="auth-resource-card">
          <div class="arc-top">
            <span class="badge badge-track ltr-text">${escapeHtml(res.organization)}</span>
            <span class="arc-arrow" aria-hidden="true">↗</span>
          </div>
          <h4 class="arc-title ltr-text">${escapeHtml(res.title)}</h4>
          <p class="arc-desc">${escapeHtml(res.description_ar)}</p>
        </a>
      `
    )
    .join('');

  return `
    <div class="prep-tab-content">
      <!-- 6-Pillar ATS 100-Point Rubric -->
      <section class="prep-panel">
        <div class="section-header" style="margin-bottom:12px;">
          <div>
            <h2 class="section-title">📊 معيار تقييم السيرة الذاتية الهندسية (100 نقطة — ATS &amp; Academic CV)</h2>
            <p class="section-subtitle">نفس الـ 6 محاور العلمية التي سيفحص بها محرك الـ CV في المرحلة القادمة (مبني على Workday/Greenhouse + MIT CAPD + Harvard OCS).</p>
          </div>
          <span class="badge badge-full ltr-text">Total: 100 Points</span>
        </div>

        <div class="prop-bar-track" aria-label="توزيع الـ 100 نقطة على محاور تقييم الـ CV">${rubricBarHtml}</div>

        <div class="pillars-grid">
          ${pillarCardsHtml}
        </div>
      </section>

      <!-- Google XYZ Formula Showcase -->
      <section class="section-block">
        <div class="section-header">
          <div>
            <h2 class="section-title">⚡ معادلة Google XYZ لصياغة مشاريع الميكاترونيكس</h2>
            <p class="section-subtitle">«حقّقت [X]، مقاساً بـ [Y]، عبر تنفيذ [Z]» — شاهد الفرق العملي في صياغة نقاط الـ CV.</p>
          </div>
          <div class="filter-bar" role="group" aria-label="تصفية أمثلة الـ CV حسب التخصص">
            ${bulletTrackPills}
          </div>
        </div>
        <div class="xyz-bullets-list">${bulletsHtml}</div>
      </section>

      <!-- Regional CV Norms -->
      <section class="section-block">
        <div class="section-header">
          <div>
            <h2 class="section-title">🌍 الفروق الإقليمية للسيرة الذاتية (الصورة، الطول، والتنسيق)</h2>
            <p class="section-subtitle">مخالفة قواعد الدولة (مثل وضع صورة شخصية في CV أمريكا) قد تُضعف ملفك فوراً — التزم بقواعد كل إقليم.</p>
          </div>
        </div>
        <div class="regional-norms-grid">${regionalCardsHtml}</div>
      </section>

      <!-- Recommendation Letters Playbook -->
      <section class="section-block">
        <div class="section-header">
          <div>
            <h2 class="section-title">✉️ دليل خطابات التوصية الأكاديمية (LOR Playbook)</h2>
            <p class="section-subtitle">${escapeHtml(lor.overview_ar)}</p>
          </div>
        </div>

        <div class="lor-playbook-grid">
          <article class="doc-spec-box">
            <h4>👨‍🏫 ممن تطلب خطاب التوصية؟</h4>
            <div class="lor-who-list">
              ${(lor.who_to_ask_ar || [])
                .map(
                  (w) => `
                    <div class="lor-who-item">
                      <strong>${escapeHtml(w.role_ar)}</strong>
                      <p>${escapeHtml(w.why_ar)}</p>
                    </div>
                  `
                )
                .join('')}
            </div>
          </article>

          <article class="doc-spec-box">
            <h4>📦 حزمة الـ Brag Sheet التي ترسلها للدكتور</h4>
            <div class="prep-tip-box" style="margin-bottom:12px;">
              <strong>⏰ التوقيت الذهبي:</strong> ${escapeHtml(lor.timing_ar)}
            </div>
            <ul class="req-list">
              ${(lor.brag_sheet_items_ar || []).map((it) => `<li>${escapeHtml(it)}</li>`).join('')}
            </ul>
          </article>
        </div>

        <div class="email-templates-grid" style="margin-top:16px;">
          ${lorTemplatesHtml}
        </div>
      </section>

      <!-- Authoritative CV Resources -->
      <section class="section-block">
        <div class="section-header">
          <div>
            <h2 class="section-title">📚 مراجع وقوالب رسمية للسيرة الذاتية الأكاديمية</h2>
            <p class="section-subtitle">أدلة MIT و Harvard و Purdue OWL وقوالب Europass و Overleaf LaTeX الجاهزة.</p>
          </div>
        </div>
        <div class="auth-resources-grid">${cvResourcesHtml}</div>
      </section>
    </div>
  `;
}

/* ==========================================================================
   SUB-TAB 4: Supervisor Outreach, Attestation & 6-Month Persistent Roadmap
   ========================================================================== */

function renderOutreachAndRoadmapTab(data) {
  const sup = data.prepGuide.supervisor_outreach;
  const att = data.prepGuide.attestation_and_docs || [];
  const roadmap = data.prepGuide.six_month_roadmap || [];

  const ct = sup.cold_email_template;
  copyRegistry.set('cold_main', `Subject: ${ct.subject}\n\n${ct.body}`);
  copyRegistry.set('cold_followup', `Subject: ${ct.followup_subject}\n\n${ct.followup_body}`);

  const workflowHtml = (sup.workflow_steps_ar || [])
    .map(
      (st) => `
        <div class="workflow-step-card">
          <span class="wsc-num ltr-text">${st.step_num}</span>
          <div>
            <h4>${escapeHtml(st.title_ar)}</h4>
            <p>${escapeHtml(st.detail_ar)}</p>
          </div>
        </div>
      `
    )
    .join('');

  const attestationCardsHtml = att
    .map(
      (card) => `
        <article class="attestation-card">
          <div class="att-head">
            <span class="att-icon" aria-hidden="true">${escapeHtml(card.icon)}</span>
            <div>
              <h4>${escapeHtml(card.title_ar)}</h4>
              <span class="att-regions">${escapeHtml(card.regions_ar)}</span>
            </div>
          </div>
          <div class="att-time-badge">⏱️ المدة المتوقعة: <strong>${escapeHtml(card.processing_time_ar)}</strong></div>
          <p class="att-summary">${escapeHtml(card.summary_ar)}</p>
          <ul class="req-list">
            ${(card.checklist_ar || []).map((it) => `<li>${escapeHtml(it)}</li>`).join('')}
          </ul>
          <div class="att-links">
            ${(card.official_links || [])
              .map(
                (lk) => `
                  <a href="${escapeHtml(safeUrl(lk.url))}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">
                    ${escapeHtml(lk.label_ar)} ↗
                  </a>
                `
              )
              .join('')}
          </div>
        </article>
      `
    )
    .join('');

  // Persistent 6-Month Roadmap Checklist (grouped cleanly Months 6 -> 1)
  const stepIds = roadmap.map((s) => s.id);
  const checkedSet = new Set(getRoadmapCheckedIds());
  const progress = getRoadmapProgress(stepIds);

  const monthGroups = [6, 5, 4, 3, 2, 1];
  const roadmapGroupsHtml = monthGroups
    .map((m) => {
      const mSteps = roadmap.filter((s) => s.month_before === m);
      if (mSteps.length === 0) return '';
      const groupTitle = m === 1 ? 'الشهر الأخير قبل التسليم (اللمسات النهائية)' : `قبل موعد التقديم بـ ${m} شهور`;
      const doneInGroup = mSteps.filter((s) => checkedSet.has(s.id)).length;
      return `
        <div class="roadmap-month-group">
          <div class="rmg-head">
            <h4>🗓️ ${escapeHtml(groupTitle)}</h4>
            <span class="count-pill ltr-text">${doneInGroup}/${mSteps.length}</span>
          </div>
          <div class="roadmap-steps-list">
            ${mSteps
              .map((st) => {
                const isDone = checkedSet.has(st.id);
                return `
                  <label class="roadmap-step-item ${isDone ? 'is-checked' : ''}">
                    <input type="checkbox" data-roadmap-step="${escapeHtml(st.id)}" ${isDone ? 'checked' : ''} />
                    <div class="rsi-content">
                      <div class="rsi-top">
                        <span class="rsi-title">${st.order}. ${escapeHtml(st.title_ar)}</span>
                        <span class="badge badge-track">📌 ${escapeHtml(st.deliverable_ar)}</span>
                      </div>
                      <p class="rsi-detail">${escapeHtml(st.detail_ar)}</p>
                    </div>
                  </label>
                `;
              })
              .join('')}
          </div>
        </div>
      `;
    })
    .join('');

  return `
    <div class="prep-tab-content">
      <!-- Supervisor Cold Email Playbook -->
      <section class="prep-panel">
        <div class="section-header" style="margin-bottom:12px;">
          <div>
            <h2 class="section-title">📬 دليل مراسلة الأساتذة والمشرفين (Supervisor Cold Email)</h2>
            <p class="section-subtitle">${escapeHtml(sup.overview_ar)}</p>
          </div>
          <span class="badge badge-source ltr-text">150 – 220 Words Max</span>
        </div>

        <div class="doc-specs-grid" style="margin-bottom:16px;">
          <article class="doc-spec-box">
            <h4>🎯 متى تكون مراسلة المشرف خطوة حاسمة؟</h4>
            <ul class="req-list">
              ${(sup.when_essential_ar || []).map((w) => `<li>${escapeHtml(w)}</li>`).join('')}
            </ul>
          </article>
          <article class="doc-spec-box">
            <h4>✅ القواعد الذهبية لمعدل رد مرتفع</h4>
            <ul class="req-list">
              ${(sup.golden_rules_ar || []).map((r) => `<li>${escapeHtml(r)}</li>`).join('')}
            </ul>
          </article>
        </div>

        <h3 class="blueprint-heading" style="margin-bottom:12px;">🧭 خطة المراسلة العملية في 5 خطوات</h3>
        <div class="workflow-steps-grid">${workflowHtml}</div>

        <div class="email-templates-grid" style="margin-top:18px;">
          <article class="email-template-card">
            <div class="etc-head">
              <div>
                <h4>${escapeHtml(ct.title_ar)}</h4>
                <span class="badge badge-full">الرسالة الأولى (Mechatronics / Robotics)</span>
              </div>
              <button
                type="button"
                class="btn btn-primary btn-sm copy-template-btn"
                data-copy-key="cold_main"
                data-copy-label="قالب مراسلة المشرف (Cold Email)"
              >
                📋 نسخ القالب
              </button>
            </div>
            <div class="etc-subject ltr-text"><strong>Subject:</strong> ${escapeHtml(ct.subject)}</div>
            <pre class="etc-body ltr-text">${escapeHtml(ct.body)}</pre>
          </article>

          <article class="email-template-card">
            <div class="etc-head">
              <div>
                <h4>نموذج رسالة المتابعة المهذبة بعد 10 أيام عمل</h4>
                <span class="badge badge-upcoming">Follow-Up (بعد 10 أيام)</span>
              </div>
              <button
                type="button"
                class="btn btn-secondary btn-sm copy-template-btn"
                data-copy-key="cold_followup"
                data-copy-label="قالب رسالة المتابعة (Follow-up)"
              >
                📋 نسخ المتابعة
              </button>
            </div>
            <div class="etc-subject ltr-text"><strong>Subject:</strong> ${escapeHtml(ct.followup_subject)}</div>
            <pre class="etc-body ltr-text">${escapeHtml(ct.followup_body)}</pre>
          </article>
        </div>
      </section>

      <!-- Document Attestation & Equivalency -->
      <section class="section-block">
        <div class="section-header">
          <div>
            <h2 class="section-title">🏛️ التوثيق ومعادلة الشهادات والأوراق القانونية</h2>
            <p class="section-subtitle">الإجراءات الرسمية لخريجي الهندسة في مصر للتوثيق الخارجي وتقييمات uni-assist و WES.</p>
          </div>
        </div>
        <div class="attestation-grid">${attestationCardsHtml}</div>
      </section>

      <!-- Interactive Persistent 6-Month Roadmap -->
      <section class="section-block" id="six-month-roadmap-section">
        <div class="prep-panel roadmap-panel">
          <div class="section-header" style="margin-bottom:12px;">
            <div>
              <h2 class="section-title">🗓️ خريطة التحضير الذكية قبل التقديم بـ 6 شهور</h2>
              <p class="section-subtitle">تُحفظ خطواتك تلقائياً في متصفحك (localStorage) لتتابع جاهزيتك خطوة بخطوة حتى تسليم الملفات.</p>
            </div>
            <button
              type="button"
              class="btn btn-ghost btn-sm"
              id="roadmap-reset-btn"
              ${progress.completed === 0 ? 'disabled' : ''}
            >
              ↺ إعادة ضبط القائمة
            </button>
          </div>

          <div class="roadmap-progress-box">
            <div class="progress-header">
              <span id="roadmap-progress-label">أنجزت <strong>${progress.completed}</strong> من <strong>${progress.total}</strong> خطوة تحضيرية</span>
              <span class="ltr-text" id="roadmap-progress-percent">${progress.percent}%</span>
            </div>
            <div class="progress-track" role="progressbar" aria-valuenow="${progress.percent}" aria-valuemin="0" aria-valuemax="100" id="roadmap-progress-bar-wrap">
              <div class="progress-fill" id="roadmap-progress-fill" style="width:${progress.percent}%;"></div>
            </div>
          </div>

          <div class="roadmap-groups-stack">
            ${roadmapGroupsHtml}
          </div>
        </div>
      </section>
    </div>
  `;
}

/* ==========================================================================
   Main View Renderer & Event Wiring
   ========================================================================== */

function updateRoadmapProgressUi(data) {
  const stepIds = (data.prepGuide.six_month_roadmap || []).map((s) => s.id);
  const progress = getRoadmapProgress(stepIds);

  const heroPill = document.getElementById('prep-hero-progress-pill');
  if (heroPill) {
    heroPill.innerHTML = `🗓️ خريطة الـ 6 شهور: <strong class="ltr-text">${progress.completed}/${progress.total} (${progress.percent}%)</strong>`;
  }

  const labelEl = document.getElementById('roadmap-progress-label');
  if (labelEl) {
    labelEl.innerHTML = `أنجزت <strong>${progress.completed}</strong> من <strong>${progress.total}</strong> خطوة تحضيرية`;
  }
  const pctEl = document.getElementById('roadmap-progress-percent');
  if (pctEl) pctEl.textContent = `${progress.percent}%`;

  const fillEl = document.getElementById('roadmap-progress-fill');
  if (fillEl) fillEl.style.width = `${progress.percent}%`;

  const wrapEl = document.getElementById('roadmap-progress-bar-wrap');
  if (wrapEl) wrapEl.setAttribute('aria-valuenow', String(progress.percent));

  const resetBtn = document.getElementById('roadmap-reset-btn');
  if (resetBtn) resetBtn.disabled = progress.completed === 0;
}

function renderView() {
  if (!activeMountEl || !activeContext || !cachedData) return;

  const data = cachedData;
  const ctx = activeContext;
  const roadmapIds = (data.prepGuide.six_month_roadmap || []).map((s) => s.id);
  const progress = getRoadmapProgress(roadmapIds);

  const subTabsHtml = SUB_TABS.map((tab) => {
    const isActive = tab.id === uiState.activeTab;
    return `
      <button
        type="button"
        class="prep-subtab-btn ${isActive ? 'is-active' : ''}"
        role="tab"
        aria-selected="${isActive ? 'true' : 'false'}"
        data-prep-tab="${escapeHtml(tab.id)}"
      >
        <span class="pst-top">
          <span aria-hidden="true">${tab.icon}</span>
          <span class="pst-title">${escapeHtml(tab.label_ar)}</span>
        </span>
        <span class="pst-sub">${escapeHtml(tab.subtitle_ar)}</span>
      </button>
    `;
  }).join('');

  let tabBodyHtml = '';
  if (uiState.activeTab === 'exams') {
    tabBodyHtml = renderExamsTab(data, ctx);
  } else if (uiState.activeTab === 'writing') {
    tabBodyHtml = renderWritingAcademyTab(data);
  } else if (uiState.activeTab === 'cv_rec') {
    tabBodyHtml = renderCvAndRecTab(data, ctx);
  } else {
    tabBodyHtml = renderOutreachAndRoadmapTab(data);
  }

  activeMountEl.innerHTML = `
    <div class="container page-enter prep-guide-page">
      <!-- Breadcrumbs -->
      <div class="breadcrumb-bar">
        <nav class="breadcrumbs" aria-label="مسار التصفح">
          <a href="#/">الرئيسية</a>
          <span aria-hidden="true">‹</span>
          <span class="crumb-current">دليل المتطلبات والتحضير الشامل</span>
        </nav>
        <a href="#/" class="btn btn-ghost btn-sm">→ العودة للرئيسية</a>
      </div>

      <!-- Page Hero -->
      <section class="analysis-hero">
        <div>
          <h1>🎓 دليل المتطلبات والتحضير الشامل</h1>
          <p class="analysis-hero-sub">مرجعك العملي الموثّق لاختبارات اللغة والقدرات، كتابة الخطابات الـ 6، السيرة الذاتية بمعايير ATS، مراسلة المشرفين، والتوثيق لدورة 2027–2028.</p>
        </div>
        <div class="home-hero-meta">
          <button type="button" class="meta-chip prep-progress-chip" id="prep-hero-progress-pill" title="الانتقال إلى خريطة التحضير التفاعلية">
            🗓️ خريطة الـ 6 شهور: <strong class="ltr-text">${progress.completed}/${progress.total} (${progress.percent}%)</strong>
          </button>
          <a href="#/analysis" class="btn btn-secondary btn-sm">📊 التحليلات وتصنيف الجامعات</a>
        </div>
      </section>

      <!-- 4 Interactive Sub-Tabs -->
      <div class="prep-subtabs-bar" role="tablist" aria-label="أقسام دليل التحضير">
        ${subTabsHtml}
      </div>

      <!-- Active Tab Panel -->
      <div role="tabpanel">
        ${tabBodyHtml}
      </div>
    </div>
  `;

  bindPrepGuideEvents(data, ctx);
}

function bindPrepGuideEvents(data, ctx) {
  if (!activeMountEl) return;

  // Hero progress pill -> jump to Sub-Tab 4 roadmap
  document.getElementById('prep-hero-progress-pill')?.addEventListener('click', () => {
    uiState.activeTab = 'outreach_roadmap';
    renderView();
    requestAnimationFrame(() => {
      document.getElementById('six-month-roadmap-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  // Main 4 sub-tabs
  activeMountEl.querySelectorAll('[data-prep-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.prepTab;
      if (!VALID_SUB_TAB_IDS.has(next) || next === uiState.activeTab) return;
      uiState.activeTab = next;
      renderView();
    });
  });

  // Sub-Tab 1: Exam filters
  activeMountEl.querySelectorAll('[data-exam-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      uiState.examFilter = btn.dataset.examFilter;
      renderView();
    });
  });

  // Sub-Tab 2: Matrix collapse & 6 Document Type selectors
  document.getElementById('toggle-matrix-btn')?.addEventListener('click', () => {
    uiState.showCompareMatrix = !uiState.showCompareMatrix;
    renderView();
  });

  activeMountEl.querySelectorAll('[data-select-doc]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextDoc = btn.dataset.selectDoc;
      if (!nextDoc) return;
      uiState.activeDocType = nextDoc;
      renderView();
      if (btn.classList.contains('matrix-doc-btn') || btn.closest('.analysis-mobile-card')) {
        requestAnimationFrame(() => {
          document.getElementById('active-doc-detail')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      }
    });
  });

  // Sub-Tab 3: Google XYZ track filter
  activeMountEl.querySelectorAll('[data-bullet-track]').forEach((btn) => {
    btn.addEventListener('click', () => {
      uiState.bulletTrackFilter = btn.dataset.bulletTrack;
      renderView();
    });
  });

  // Sub-Tab 3 & 4: One-click Copy buttons for LOR & Cold Email templates
  activeMountEl.querySelectorAll('.copy-template-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const text = copyRegistry.get(btn.dataset.copyKey) || '';
      const label = btn.dataset.copyLabel || 'القالب';
      const ok = await copyTextToClipboard(text);
      if (ok) {
        const original = btn.textContent;
        btn.textContent = '✅ تم النسخ!';
        setTimeout(() => {
          btn.textContent = original;
        }, 1800);
        ctx.showToast?.(`تم نسخ «${label}» بنجاح 📋`);
      } else {
        ctx.showToast?.('تعذر النسخ التلقائي — يمكنك التحديد والنسخ يدوياً');
      }
    });
  });

  // Sub-Tab 4: Persistent 6-Month Roadmap checkboxes
  activeMountEl.querySelectorAll('[data-roadmap-step]').forEach((checkbox) => {
    checkbox.addEventListener('change', () => {
      const stepId = checkbox.dataset.roadmapStep;
      toggleRoadmapStep(stepId, checkbox.checked);
      checkbox.closest('.roadmap-step-item')?.classList.toggle('is-checked', checkbox.checked);

      // Update month group counter badge synchronously
      const group = checkbox.closest('.roadmap-month-group');
      if (group) {
        const allBoxes = group.querySelectorAll('input[type="checkbox"]');
        const checkedBoxes = group.querySelectorAll('input[type="checkbox"]:checked');
        const pill = group.querySelector('.rmg-head .count-pill');
        if (pill) pill.textContent = `${checkedBoxes.length}/${allBoxes.length}`;
      }

      updateRoadmapProgressUi(data);
    });
  });

  document.getElementById('roadmap-reset-btn')?.addEventListener('click', () => {
    resetRoadmapSteps();
    ctx.showToast?.('تمت إعادة ضبط قائمة خريطة الـ 6 شهور ↺');
    renderView();
  });
}

/* ==========================================================================
   Public Module API
   ========================================================================== */

export const ScholarshipsPrepGuide = {
  async render(containerEl, context) {
    const token = ++renderSeq;
    activeMountEl = containerEl;
    activeContext = context;

    if (context?.subTab && VALID_SUB_TAB_IDS.has(context.subTab)) {
      uiState.activeTab = context.subTab;
    }

    if (cachedData) {
      renderView();
      return;
    }

    containerEl.innerHTML = `
      <div class="container">
        <div class="loading-state">
          <div class="spinner" aria-hidden="true"></div>
          <p>جاري تحميل دليل التحضير ومعايير الكتابة والـ ATS...</p>
        </div>
      </div>
    `;

    try {
      await ensureGuideData();
      if (token !== renderSeq) return; // User navigated away before load completed
      renderView();
    } catch (err) {
      console.error('Failed to load Prep Guide knowledge bases:', err);
      if (token !== renderSeq) return;
      containerEl.innerHTML = `
        <div class="container">
          <div class="empty-state-box" style="margin-top:36px;">
            <span class="empty-state-icon">⚠️</span>
            <h3>تعذر تحميل ملفات دليل التحضير</h3>
            <p>تحقق من الاتصال بالخادم المحلي ثم أعد المحاولة.</p>
            <button type="button" class="btn btn-primary" id="retry-prep-guide-btn" style="margin-top:8px;">إعادة المحاولة</button>
          </div>
        </div>
      `;
      document.getElementById('retry-prep-guide-btn')?.addEventListener('click', () => {
        ScholarshipsPrepGuide.render(containerEl, context);
      });
    }
  },
};
