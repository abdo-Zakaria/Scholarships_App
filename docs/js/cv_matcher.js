/**
 * cv_matcher.js — Client-Side PDF.js Extraction, ATS CV Audit & 80-Scholarship Gap Matcher UI
 * Dedicated Phase 9 ES6+ module for Scholarships_App (100% browser-local, zero uploads).
 */

import {
  getCVProfile,
  saveCVProfile,
  clearCVProfile,
} from './storage.js';

const PDFJS_WORKER_URL = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
const PAGE_BATCH_SIZE = 15;

/* ==========================================================================
   Module State
   ========================================================================== */

let cachedStandards = null;
let standardsPromise = null;
let activeMountEl = null;
let activeContext = null;
let renderSeq = 0;

const uiState = {
  inputMode: 'upload', // 'upload' | 'paste'
  activeResultView: 'matcher', // 'matcher' | 'audit'
  activeBucket: 'eligible', // 'eligible' | 'almost_eligible' | 'not_yet_eligible'
  filterOpenOnly: false,
  filterFullOnly: false,
  filterTier: 'all',
  filterTrack: 'all',
  filterQuery: '',
  visibleLimit: PAGE_BATCH_SIZE,
  pdfStatus: null, // { type: 'info'|'warn'|'error', messageAr: string }
  pdfMeta: null,
  hasAnalyzed: false,
  profile: {
    cvText: '',
    fileName: '',
    lastAnalyzedAt: null,
    gpaScale: '4.0',
    gpaValue: 3.0,
    gpa4Normalized: 3.0,
    englishType: 'none',
    ieltsScore: null,
    toeflScore: null,
    hasMoi: false,
    hasGre: false,
    greQuant: null,
    hasResearchOrPubs: false,
    targetTrack: 'all',
    targetRegion: 'usa_canada_uk',
  },
  lastAudit: null,
  lastMatch: null,
  lastWhatIf: [],
};

/* ==========================================================================
   Helpers
   ========================================================================== */

function getAnalyzer() {
  return typeof window !== 'undefined' ? window.ScholarshipsCVAnalyzer : null;
}

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function countWordsSimple(text) {
  const tokens = String(text || '').trim().match(/[\w\u0600-\u06FF+.#/-]+/g);
  return tokens ? tokens.length : 0;
}

async function ensureStandards() {
  if (cachedStandards) return cachedStandards;
  if (standardsPromise) return standardsPromise;

  standardsPromise = fetch('./data/cv_ats_standards.json', { cache: 'no-cache' })
    .then(async (resp) => {
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      cachedStandards = await resp.json();
      return cachedStandards;
    })
    .finally(() => {
      standardsPromise = null;
    });

  return standardsPromise;
}

/* ==========================================================================
   100% Client-Side PDF.js Text Extractor
   ========================================================================== */

async function extractTextFromPdfFile(file) {
  if (!file) throw new Error('NO_FILE');
  if (file.size > 12 * 1024 * 1024) {
    throw new Error('FILE_TOO_LARGE');
  }
  const pdfjs = typeof window !== 'undefined' ? window.pdfjsLib : null;
  if (!pdfjs) {
    throw new Error('PDFJS_UNAVAILABLE');
  }

  pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_URL;
  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(arrayBuffer) });
  const pdf = await loadingTask.promise;

  const pageTexts = [];
  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();
    let pageOut = '';
    let lastY = null;

    for (const item of content.items || []) {
      const str = typeof item.str === 'string' ? item.str : '';
      if (!str) continue;
      const y = Array.isArray(item.transform) ? item.transform[5] : null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 4.5) {
        pageOut += '\n';
      } else if (pageOut && !pageOut.endsWith('\n') && !pageOut.endsWith(' ') && !str.startsWith(' ')) {
        pageOut += ' ';
      }
      pageOut += str;
      if (item.hasEOL) {
        pageOut += '\n';
      }
      if (y !== null) lastY = y;
    }
    pageTexts.push(pageOut.trim());
  }

  const fullText = pageTexts.filter(Boolean).join('\n\n').trim();
  const pages = pdf.numPages || 1;
  const charsPerPage = Math.round(fullText.length / Math.max(1, pages));

  return {
    text: fullText,
    meta: {
      pages,
      totalChars: fullText.length,
      charsPerPage,
    },
  };
}

/* ==========================================================================
   Core Computation & Profile Sync
   ========================================================================== */

function hydrateFromStorage() {
  const saved = getCVProfile();
  if (!saved) return;
  uiState.profile = { ...uiState.profile, ...saved };
  if (saved.cvText && saved.cvText.trim().length > 0) {
    uiState.hasAnalyzed = true;
    uiState.inputMode = saved.fileName ? 'upload' : 'paste';
  }
}

function runAnalysisEngines({ autoFillFromCv = false, persist = true } = {}) {
  const Analyzer = getAnalyzer();
  if (!Analyzer || !cachedStandards || !activeContext) return;

  const text = (uiState.profile.cvText || '').trim();
  if (!text && !uiState.hasAnalyzed) {
    uiState.lastAudit = null;
    uiState.lastMatch = null;
    uiState.lastWhatIf = [];
    return;
  }

  const audit = text
    ? Analyzer.auditCV(text, cachedStandards, {
        targetRegion: uiState.profile.targetRegion,
        targetTrack: uiState.profile.targetTrack,
        pdfMeta: uiState.pdfMeta,
      })
    : null;

  if (audit && autoFillFromCv) {
    const ext = audit.autoExtractedProfile || {};
    if (ext.gpa4 !== null) {
      uiState.profile.gpaScale = ext.gpaScale || '4.0';
      uiState.profile.gpaValue = ext.gpaValue;
      uiState.profile.gpa4Normalized = ext.gpa4;
    }
    if (ext.ielts !== null) {
      uiState.profile.englishType = 'ielts';
      uiState.profile.ieltsScore = ext.ielts;
      uiState.profile.toeflScore = null;
    } else if (ext.toefl !== null) {
      uiState.profile.englishType = 'toefl';
      uiState.profile.toeflScore = ext.toefl;
      uiState.profile.ieltsScore = null;
    } else {
      uiState.profile.englishType = 'none';
      uiState.profile.ieltsScore = null;
      uiState.profile.toeflScore = null;
    }
    uiState.profile.hasMoi = Boolean(ext.hasMoi);
    uiState.profile.hasGre = Boolean(ext.hasGre);
    uiState.profile.greQuant = ext.greQuant || null;
    uiState.profile.hasResearchOrPubs = Boolean(ext.hasResearch);
    if (ext.strongestTrack && uiState.profile.targetTrack === 'all') {
      // Keep targetTrack='all' for broad matching unless user narrows it manually
    }
    uiState.profile.lastAnalyzedAt = new Date().toISOString();
  }

  uiState.profile.gpa4Normalized = Analyzer.normalizeGpaTo4(
    uiState.profile.gpaScale,
    uiState.profile.gpaValue
  );

  const match = Analyzer.matchScholarships(
    uiState.profile,
    audit,
    activeContext.scholarships,
    activeContext.countriesById
  );
  const whatIf = Analyzer.computeWhatIfInsights(
    uiState.profile,
    audit,
    activeContext.scholarships,
    activeContext.countriesById
  );

  uiState.lastAudit = audit;
  uiState.lastMatch = match;
  uiState.lastWhatIf = whatIf;
  uiState.hasAnalyzed = true;

  if (persist) {
    saveCVProfile(uiState.profile);
  }
}

/* ==========================================================================
   Rendering: Input Workspace & What-If Simulator
   ========================================================================== */

function renderGpaValueControl() {
  const Analyzer = getAnalyzer();
  const p = uiState.profile;
  if (p.gpaScale === 'egypt_grade') {
    const presets = Analyzer?.EGYPT_GRADE_PRESETS || {};
    const options = Object.entries(presets)
      .map(
        ([k, obj]) =>
          `<option value="${escapeHtml(k)}" ${String(p.gpaValue) === k ? 'selected' : ''}>${escapeHtml(obj.labelAr)}</option>`
      )
      .join('');
    return `<select id="wf-gpa-value" class="af-select" aria-label="التقدير المصري">${options}</select>`;
  }

  if (p.gpaScale === 'percent') {
    const val = typeof p.gpaValue === 'number' && p.gpaValue <= 100 && p.gpaValue >= 50 ? p.gpaValue : 80;
    return `
      <input
        type="number"
        id="wf-gpa-value"
        class="af-select ltr-text"
        min="50"
        max="100"
        step="0.5"
        value="${escapeHtml(val)}"
        aria-label="النسبة المئوية"
      />
    `;
  }

  const val4 = typeof p.gpaValue === 'number' && p.gpaValue <= 4.0 ? p.gpaValue : p.gpa4Normalized || 3.0;
  return `
    <input
      type="number"
      id="wf-gpa-value"
      class="af-select ltr-text"
      min="1.5"
      max="4.0"
      step="0.05"
      value="${escapeHtml(val4)}"
      aria-label="معدل GPA من 4.0"
    />
  `;
}

function renderInputWorkspace(ctx) {
  const p = uiState.profile;
  const wc = countWordsSimple(p.cvText);
  const hasSaved = Boolean(getCVProfile()?.cvText || uiState.hasAnalyzed);

  const trackOptions = (ctx.tracks || [])
    .map(
      (t) =>
        `<option value="${escapeHtml(t.id)}" ${p.targetTrack === t.id ? 'selected' : ''}>${escapeHtml(t.label_ar)}</option>`
    )
    .join('');

  const statusBannerHtml = uiState.pdfStatus
    ? `<div class="cv-status-banner cv-status-${escapeHtml(uiState.pdfStatus.type)}">${escapeHtml(uiState.pdfStatus.messageAr)}</div>`
    : '';

  return `
    <section class="cv-workspace-grid" aria-label="إدخال السيرة الذاتية ومحاكاة الملف الشخصي">
      <!-- Primary Card: Upload PDF or Paste Text -->
      <article class="cv-card cv-input-card">
        <div class="cv-card-head">
          <div>
            <h2>1️⃣ ارفع الـ CV (PDF) أو الصق النص</h2>
            <p>استخراج نصي محلي عبر PDF.js — مثالي لفحص توافق ملفك الحقيقي مع أنظمة ATS.</p>
          </div>
          <div class="cv-mode-switch" role="tablist" aria-label="طريقة إدخال الـ CV">
            <button type="button" class="filter-pill ${uiState.inputMode === 'upload' ? 'is-active' : ''}" data-input-mode="upload">📄 رفع PDF</button>
            <button type="button" class="filter-pill ${uiState.inputMode === 'paste' ? 'is-active' : ''}" data-input-mode="paste">📋 لصق نص</button>
          </div>
        </div>

        ${
          uiState.inputMode === 'upload'
            ? `
              <div class="cv-dropzone" id="cv-dropzone" tabindex="0" role="button" aria-label="اسحب ملف الـ CV بصيغة PDF هنا أو اضغط للاختيار">
                <input type="file" id="cv-file-input" accept=".pdf,application/pdf" class="sr-only" />
                <div class="dz-icon" aria-hidden="true">📄</div>
                <div class="dz-title">اسحب ملف الـ CV بصيغة PDF هنا أو اضغط لاختياره</div>
                <div class="dz-sub">الحد الأقصى 12 ميجابايت · يُعالج محلياً بالكامل داخل متصفحك بدون رفع لأي خادم</div>
                ${
                  p.fileName
                    ? `<div class="dz-file-chip">✅ الملف الحالي: <span class="ltr-text">${escapeHtml(p.fileName)}</span> (${wc} كلمة)</div>`
                    : ''
                }
              </div>
            `
            : `
              <div class="cv-paste-wrap">
                <div class="cv-paste-meta">
                  <label for="cv-paste-textarea">الصق نص سيرتك الذاتية هنا (بالإنجليزية أو مع تفاصيل عربية):</label>
                  <span class="count-pill ltr-text" id="cv-paste-word-count">${wc} words</span>
                </div>
                <textarea
                  id="cv-paste-textarea"
                  class="cv-textarea ltr-text"
                  placeholder="Paste your Academic CV / Resume text here (Education, GPA, Projects, ROS 2, STM32, PLC, Skills)..."
                >${escapeHtml(p.cvText)}</textarea>
              </div>
            `
        }

        ${statusBannerHtml}

        <div class="cv-input-footer">
          <div class="af-field" style="flex:1;min-width:210px;">
            <label for="cv-target-region">🌍 الإقليم المستهدف لقواعد تنسيق الـ CV</label>
            <select id="cv-target-region" class="af-select">
              <option value="usa_canada_uk" ${p.targetRegion === 'usa_canada_uk' ? 'selected' : ''}>🇺🇸 أمريكا / كندا / بريطانيا (بدون صورة أو تاريخ ميلاد)</option>
              <option value="germany_europe" ${p.targetRegion === 'germany_europe' ? 'selected' : ''}>🇪🇺 ألمانيا وأوروبا (DAAD / Europass / ETH)</option>
              <option value="gulf_saudi_qatar" ${p.targetRegion === 'gulf_saudi_qatar' ? 'selected' : ''}>🇸🇦 الخليج (السعودية — KAUST/KFUPM وقطر)</option>
              <option value="east_asia" ${p.targetRegion === 'east_asia' ? 'selected' : ''}>🌏 شرق آسيا (اليابان MEXT / كوريا / الصين / سنغافورة)</option>
            </select>
          </div>
          <button type="button" class="btn btn-primary cv-analyze-btn" id="run-cv-analysis-btn">
            🔍 افحص الـ CV وطابقه مع الـ ${ctx.scholarships.length} منحة
          </button>
        </div>
      </article>

      <!-- Secondary Card: Interactive What-If Applicant Profile -->
      <article class="cv-card cv-whatif-card">
        <div class="cv-card-head">
          <div>
            <h2>2️⃣ ملفك الشخصي ومحاكاة «ماذا لو؟»</h2>
            <p>يُملأ تلقائياً من الـ CV — عدّل أي رقم لتشاهد تغيّر المنح المؤهلة لحظياً بدون إعادة رفع الملف.</p>
          </div>
          <span class="badge badge-full ltr-text" id="wf-gpa-norm-badge">GPA: ${p.gpa4Normalized.toFixed(2)} / 4.0</span>
        </div>

        <div class="whatif-form-grid">
          <div class="af-field">
            <label for="wf-gpa-scale">مقياس التقدير / GPA</label>
            <select id="wf-gpa-scale" class="af-select">
              <option value="4.0" ${p.gpaScale === '4.0' ? 'selected' : ''}>مقياس 4.0 (GPA)</option>
              <option value="percent" ${p.gpaScale === 'percent' ? 'selected' : ''}>نسبة مئوية (%)</option>
              <option value="egypt_grade" ${p.gpaScale === 'egypt_grade' ? 'selected' : ''}>تقدير جامعي مصري</option>
            </select>
          </div>

          <div class="af-field">
            <label for="wf-gpa-value">القيمة / التقدير</label>
            <div id="wf-gpa-value-wrap">${renderGpaValueControl()}</div>
          </div>

          <div class="af-field">
            <label for="wf-english-type">اختبار اللغة الإنجليزية</label>
            <select id="wf-english-type" class="af-select">
              <option value="none" ${p.englishType === 'none' ? 'selected' : ''}>لسه مامتحنتش</option>
              <option value="ielts" ${p.englishType === 'ielts' ? 'selected' : ''}>IELTS Academic</option>
              <option value="toefl" ${p.englishType === 'toefl' ? 'selected' : ''}>TOEFL iBT</option>
            </select>
          </div>

          <div class="af-field ${p.englishType === 'none' ? 'is-field-muted' : ''}" id="wf-english-score-field">
            <label for="wf-english-score">${p.englishType === 'toefl' ? 'درجة TOEFL iBT (60–120)' : 'درجة IELTS (5.0–9.0)'}</label>
            <input
              type="number"
              id="wf-english-score"
              class="af-select ltr-text"
              min="${p.englishType === 'toefl' ? '40' : '4.5'}"
              max="${p.englishType === 'toefl' ? '120' : '9.0'}"
              step="${p.englishType === 'toefl' ? '1' : '0.5'}"
              value="${p.englishType === 'ielts' ? (p.ieltsScore ?? 6.5) : p.englishType === 'toefl' ? (p.toeflScore ?? 85) : ''}"
              placeholder="${p.englishType === 'none' ? 'اختر الاختبار أولاً' : ''}"
              ${p.englishType === 'none' ? 'disabled' : ''}
            />
          </div>

          <div class="af-field wf-span-2">
            <label for="wf-target-track">التخصص الأساسي المستهدف</label>
            <select id="wf-target-track" class="af-select">
              <option value="all" ${p.targetTrack === 'all' ? 'selected' : ''}>جميع تخصصات الميكاترونيكس (5 مسارات)</option>
              ${trackOptions}
            </select>
          </div>
        </div>

        <div class="whatif-checks-stack">
          <label class="wf-check-row">
            <input type="checkbox" id="wf-has-moi" ${p.hasMoi ? 'checked' : ''} />
            <span>📜 عندي شهادة الدراسة باللغة الإنجليزية (MOI — Medium of Instruction)</span>
          </label>

          <div class="wf-gre-row">
            <label class="wf-check-row" style="flex:1;">
              <input type="checkbox" id="wf-has-gre" ${p.hasGre ? 'checked' : ''} />
              <span>🧠 عندي نتيجة اختبار GRE General</span>
            </label>
            <input
              type="number"
              id="wf-gre-quant"
              class="af-select ltr-text wf-gre-input"
              min="130"
              max="170"
              step="1"
              value="${p.greQuant ?? ''}"
              placeholder="Quant (165)"
              aria-label="درجة GRE Quantitative"
              ${p.hasGre ? '' : 'disabled'}
            />
          </div>

          <label class="wf-check-row">
            <input type="checkbox" id="wf-has-research" ${p.hasResearchOrPubs ? 'checked' : ''} />
            <span>🔬 عندي مشروع تخرج هندسي قوي أو أبحاث/مسابقات (IEEE / ROV / Thesis)</span>
          </label>
        </div>

        <div class="whatif-footer-actions">
          <button type="button" class="btn btn-secondary btn-sm" id="wf-quick-match-btn">
            ⚡ طابق ملفي مع الـ ${ctx.scholarships.length} منحة الآن
          </button>
          ${
            hasSaved
              ? `<button type="button" class="btn btn-ghost btn-sm cv-clear-btn" id="clear-cv-data-btn">🗑️ مسح بياناتي من المتصفح</button>`
              : ''
          }
        </div>
      </article>
    </section>
  `;
}

/* ==========================================================================
   Rendering: Results Workspace (Summary Banner + View 1 Matcher + View 2 Audit)
   ========================================================================== */

function renderRankingMiniBadge(s) {
  const gr = s?.structured?.global_ranking;
  if (!gr || gr.ranking_tier === 'multi_university') return '';
  if (gr.qs_world_rank_display) {
    const cls =
      gr.ranking_tier === 'top_10'
        ? 'badge-rank-gold'
        : gr.ranking_tier === 'top_50'
          ? 'badge-rank-silver'
          : gr.ranking_tier === 'top_100'
            ? 'badge-rank-bronze'
            : 'badge-rank-standard';
    return `<span class="badge ${cls}">🏅 <span class="ltr-text">QS ${escapeHtml(gr.qs_world_rank_display)}</span></span>`;
  }
  if (gr.ranking_tier === 'specialized_research') {
    return '<span class="badge badge-rank-research">🔬 بحثية متخصصة</span>';
  }
  return '';
}

function renderStatusMiniBadge(status) {
  if (status === 'open') return '<span class="badge badge-open">🚨 مفتوح الآن</span>';
  if (status === 'upcoming') return '<span class="badge badge-upcoming">🗓️ قريباً</span>';
  return '<span class="badge badge-closed">🔒 مغلق</span>';
}

function renderFundingMiniBadge(ft) {
  return ft === 'full'
    ? '<span class="badge badge-full">✨ تمويل كامل</span>'
    : '<span class="badge badge-partial">تمويل جزئي</span>';
}

function getFilteredBucketItems() {
  const match = uiState.lastMatch;
  if (!match) return [];
  const raw =
    uiState.activeBucket === 'eligible'
      ? match.eligible
      : uiState.activeBucket === 'almost_eligible'
        ? match.almost_eligible
        : match.not_yet_eligible;

  const q = uiState.filterQuery.trim().toLowerCase();
  return raw.filter((item) => {
    const s = item.scholarship;
    if (uiState.filterOpenOnly && s.status !== 'open') return false;
    if (uiState.filterFullOnly && s.funding_type !== 'full') return false;
    if (uiState.filterTier !== 'all' && String(item.country?.priority_tier) !== uiState.filterTier) {
      return false;
    }
    if (uiState.filterTrack !== 'all' && !(s.tracks || []).includes(uiState.filterTrack)) {
      return false;
    }
    if (q) {
      const hay = `${s.name_ar} ${s.name_en} ${s.program_name} ${item.country?.name_ar || ''} ${item.country?.name_en || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function renderMatcherCardsHtml(filteredItems) {
  if (filteredItems.length === 0) {
    return `
      <div class="empty-state-box">
        <span class="empty-state-icon">🔍</span>
        <h3>لا توجد منح مطابقة للفلاتر الحالية في هذه الفئة</h3>
        <p>جرّب توسيع الفلاتر أو الانتقال لتبويب فئة تأهل أخرى.</p>
      </div>
    `;
  }

  const slice = filteredItems.slice(0, uiState.visibleLimit);
  const cards = slice
    .map((item) => {
      const s = item.scholarship;
      const c = item.country;
      const bucketCls =
        item.bucket === 'eligible'
          ? 'mc-eligible'
          : item.bucket === 'almost_eligible'
            ? 'mc-almost'
            : 'mc-not-yet';

      const checksHtml = (item.checks || [])
        .map(
          (ch) =>
            `<span class="gap-chip gap-${escapeHtml(ch.status)}">${escapeHtml(ch.labelAr)}</span>`
        )
        .join('');

      const prepGuideHref = item.prepActionTab ? `#/prep-guide/${item.prepActionTab}` : null;

      return `
        <article class="matcher-result-card ${bucketCls}">
          <div class="mrc-top">
            <div class="mrc-badges">
              ${c ? `<span class="count-pill"><span class="flag-emoji">${escapeHtml(c.flag)}</span> ${escapeHtml(c.name_ar)}</span>` : ''}
              ${renderStatusMiniBadge(s.status)}
              ${renderFundingMiniBadge(s.funding_type)}
              ${renderRankingMiniBadge(s)}
            </div>
            <div class="mrc-score-box">
              <span class="mrc-score-label">التوافق</span>
              <strong class="ltr-text">${item.matchScore}%</strong>
            </div>
          </div>

          <div class="mrc-titles">
            <a href="#/scholarship/${encodeURIComponent(s.id)}" class="mrc-title-ar">${escapeHtml(s.name_ar)}</a>
            <div class="card-title-en">${escapeHtml(s.name_en)}</div>
            <div class="mrc-program">${escapeHtml(s.program_name)}</div>
          </div>

          <div class="mrc-match-track" aria-hidden="true">
            <div class="mrc-match-fill" style="width:${item.matchScore}%;"></div>
          </div>

          <div class="mrc-gaps-wrap">${checksHtml}</div>

          <div class="mrc-footer">
            <div style="display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap;">
              <a href="#/scholarship/${encodeURIComponent(s.id)}" class="btn btn-secondary btn-sm">
                عرض التفاصيل والمتطلبات ←
              </a>
              <a href="#/sop-studio/${encodeURIComponent(s.id)}" class="btn btn-ghost btn-sm">
                ✍️ اكتب خطاب
              </a>
            </div>
            ${
              prepGuideHref && (item.gaps.length > 0 || s.structured?.requires_supervisor_contact)
                ? `<a href="${escapeHtml(prepGuideHref)}" class="btn btn-ghost btn-sm">
                    🎓 إزاي تجهّز الشرط ده؟
                  </a>`
                : ''
            }
          </div>
        </article>
      `;
    })
    .join('');

  const remaining = filteredItems.length - slice.length;
  return `
    <div class="matcher-cards-grid">${cards}</div>
    ${
      remaining > 0
        ? `<div class="leaderboard-expand-row">
            <button type="button" class="btn btn-secondary" id="matcher-load-more-btn">
              عرض المزيد (+${Math.min(PAGE_BATCH_SIZE, remaining)} من أصل ${remaining} منحة متبقية) ▼
            </button>
          </div>`
        : ''
    }
  `;
}

function renderMatcherView(ctx) {
  const match = uiState.lastMatch;
  if (!match) return '';

  const spotlightHtml = (match.top5Recommended || [])
    .map((item, idx) => {
      const s = item.scholarship;
      const c = item.country;
      return `
        <a href="#/scholarship/${encodeURIComponent(s.id)}" class="spotlight-card">
          <div class="sc-top">
            <span class="rank-index-badge ${idx < 3 ? `rank-idx-${idx + 1}` : ''}">#${idx + 1}</span>
            <span class="sc-match-pill ltr-text">${item.matchScore}% توافق</span>
          </div>
          <div class="sc-country">
            <span class="flag-emoji">${escapeHtml(c?.flag || '')}</span>
            <span>${escapeHtml(c?.name_ar || '')}</span>
            ${renderRankingMiniBadge(s)}
          </div>
          <h4 class="sc-title">${escapeHtml(s.name_ar)}</h4>
          <div class="sc-meta">
            ${renderStatusMiniBadge(s.status)}
            ${s.deadline ? `<span class="spec-chip ltr-text">${escapeHtml(s.deadline)}</span>` : '<span class="spec-chip">موعد متجدد</span>'}
          </div>
        </a>
      `;
    })
    .join('');

  const filteredItems = getFilteredBucketItems();
  const trackOptions = (ctx.tracks || [])
    .map(
      (t) =>
        `<option value="${escapeHtml(t.id)}" ${uiState.filterTrack === t.id ? 'selected' : ''}>${escapeHtml(t.label_ar)}</option>`
    )
    .join('');

  return `
    <div class="matcher-view-stack">
      <!-- Top 5 Recommended Spotlight Row -->
      <section class="prep-panel">
        <div class="section-header" style="margin-bottom:12px;">
          <div>
            <h3 class="section-title">🔥 أفضل 5 منح تقدم عليها دلوقتي</h3>
            <p class="section-subtitle">أقوى الفرص المؤهلة والممولة بالكامل مرتبة حسب أولوية دولك ونسبة التوافق.</p>
          </div>
        </div>
        <div class="spotlight-grid">${spotlightHtml}</div>
      </section>

      <!-- 3 Eligibility Bucket Tabs + Inline Filters -->
      <section class="prep-panel">
        <div class="bucket-tabs-bar" role="tablist" aria-label="فئات التأهل للمنح">
          <button
            type="button"
            role="tab"
            aria-selected="${uiState.activeBucket === 'eligible' ? 'true' : 'false'}"
            class="bucket-tab-btn bt-eligible ${uiState.activeBucket === 'eligible' ? 'is-active' : ''}"
            data-bucket="eligible"
          >
            <span>✅ مؤهل تماماً</span>
            <strong class="ltr-text">${match.eligible.length}</strong>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected="${uiState.activeBucket === 'almost_eligible' ? 'true' : 'false'}"
            class="bucket-tab-btn bt-almost ${uiState.activeBucket === 'almost_eligible' ? 'is-active' : ''}"
            data-bucket="almost_eligible"
          >
            <span>🟡 قريب جداً — ناقص شرط واحد</span>
            <strong class="ltr-text">${match.almost_eligible.length}</strong>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected="${uiState.activeBucket === 'not_yet_eligible' ? 'true' : 'false'}"
            class="bucket-tab-btn bt-not-yet ${uiState.activeBucket === 'not_yet_eligible' ? 'is-active' : ''}"
            data-bucket="not_yet_eligible"
          >
            <span>🔴 غير مؤهل حالياً</span>
            <strong class="ltr-text">${match.not_yet_eligible.length}</strong>
          </button>
        </div>

        <!-- Inline Filters -->
        <div class="matcher-filters-bar">
          <button type="button" class="filter-pill ${uiState.filterOpenOnly ? 'is-active' : ''}" id="mf-open-btn">🚨 مفتوح الآن فقط</button>
          <button type="button" class="filter-pill ${uiState.filterFullOnly ? 'is-active' : ''}" id="mf-full-btn">💰 تمويل كامل فقط</button>
          <select id="mf-tier-select" class="af-select mf-select" aria-label="تصفية حسب أولوية الدولة">
            <option value="all" ${uiState.filterTier === 'all' ? 'selected' : ''}>كل أولويات الدول (1–5)</option>
            <option value="1" ${uiState.filterTier === '1' ? 'selected' : ''}>⭐ الفئة 1 (السعودية وقطر)</option>
            <option value="2" ${uiState.filterTier === '2' ? 'selected' : ''}>⭐ الفئة 2 (تركيا)</option>
            <option value="3" ${uiState.filterTier === '3' ? 'selected' : ''}>⭐ الفئة 3 (أوروبا)</option>
            <option value="4" ${uiState.filterTier === '4' ? 'selected' : ''}>⭐ الفئة 4 (أمريكا والصين)</option>
            <option value="5" ${uiState.filterTier === '5' ? 'selected' : ''}>⭐ الفئة 5 (آسيا وكندا وأستراليا)</option>
          </select>
          <select id="mf-track-select" class="af-select mf-select" aria-label="تصفية حسب التخصص">
            <option value="all" ${uiState.filterTrack === 'all' ? 'selected' : ''}>كل التخصصات</option>
            ${trackOptions}
          </select>
          <input
            type="search"
            id="matcher-search-input"
            class="af-select mf-search"
            placeholder="ابحث عن جامعة أو دولة..."
            value="${escapeHtml(uiState.filterQuery)}"
            aria-label="بحث داخل نتائج المطابقة"
          />
        </div>

        <div id="matcher-cards-mount">
          ${renderMatcherCardsHtml(filteredItems)}
        </div>
      </section>
    </div>
  `;
}

function renderAuditView() {
  const audit = uiState.lastAudit;
  if (!audit) {
    return `
      <div class="empty-state-box">
        <span class="empty-state-icon">📄</span>
        <h3>لم يتم إدخال نص سيرة ذاتية بعد</h3>
        <p>ارفع ملف PDF أو الصق نص الـ CV (أو اضغط «🧪 جرّب بـ CV ميكاترونيكس تجريبي») للحصول على تقييم الـ 100 نقطة الكامل.</p>
      </div>
    `;
  }

  // 1. 6-Pillar Breakdown Cards
  const pillarsHtml = (audit.pillars || [])
    .map((p) => {
      const pctVal = Math.round((p.score / Math.max(1, p.maxPoints)) * 100);
      const statusCls =
        p.status === 'strong' ? 'ease-accessible' : p.status === 'moderate' ? 'ease-moderate' : 'ease-competitive';
      return `
        <article class="audit-pillar-card">
          <div class="apc-head">
            <div>
              <h4>${p.order}. ${escapeHtml(p.name_ar)}</h4>
              <div class="card-title-en">${escapeHtml(p.name_en)}</div>
            </div>
            <strong class="apc-score ltr-text ${statusCls}">${p.score} / ${p.maxPoints}</strong>
          </div>
          <div class="ease-meter-track">
            <div class="ease-meter-fill ${statusCls}" style="width:${pctVal}%;"></div>
          </div>
          <ul class="apc-findings">
            ${(p.findingsAr || []).map((f) => `<li>${escapeHtml(f)}</li>`).join('')}
          </ul>
          ${
            (p.fixesAr || []).length > 0
              ? `<div class="apc-fixes">
                  <strong>🔧 خطوة التحسين:</strong>
                  <ul>${p.fixesAr.map((fx) => `<li>${escapeHtml(fx)}</li>`).join('')}</ul>
                </div>`
              : ''
          }
        </article>
      `;
    })
    .join('');

  // 2. 5-Track Affinity Breakdown
  const focusTrack =
    uiState.profile.targetTrack !== 'all' ? uiState.profile.targetTrack : audit.strongestTrack;
  const focusTrackObj =
    (audit.trackBreakdown || []).find((t) => t.id === focusTrack) || audit.trackBreakdown?.[0];

  const trackBarsHtml = (audit.trackBreakdown || [])
    .map((t) => {
      const isStrongest = t.id === audit.strongestTrack;
      return `
        <div class="track-aff-row ${isStrongest ? 'is-strongest' : ''}">
          <div class="tar-head">
            <span>
              <strong>${escapeHtml(t.short_label_ar)}</strong>
              ${isStrongest ? '<span class="badge badge-full" style="margin-inline-start:6px;">الأقوى في سيرتك</span>' : ''}
            </span>
            <span class="ltr-text">${t.strengthPercent}% (${t.coreMatched.length}/${t.totalCore} أساسي)</span>
          </div>
          <div class="ease-meter-track">
            <div class="ease-meter-fill ${t.strengthPercent >= 60 ? 'ease-accessible' : t.strengthPercent >= 35 ? 'ease-moderate' : 'ease-competitive'}" style="width:${Math.max(4, t.strengthPercent)}%;"></div>
          </div>
        </div>
      `;
    })
    .join('');

  const matchedSkillsHtml =
    (audit.matchedSkills || []).length > 0
      ? audit.matchedSkills.map((sk) => `<span class="badge badge-full ltr-text">${escapeHtml(sk)}</span>`).join('')
      : '<span class="muted-inline">لم يتم رصد مهارات تقنية قياسية بعد.</span>';

  const missingSkillsHtml =
    (focusTrackObj?.missingCore || []).length > 0
      ? focusTrackObj.missingCore
          .slice(0, 8)
          .map((sk) => `<span class="badge badge-upcoming ltr-text">+ ${escapeHtml(sk)}</span>`)
          .join('')
      : '<span class="badge badge-full">🎉 تغطية ممتازة لجميع مهارات التخصص الأساسية!</span>';

  // 3. Top 5 Actionable Fixes
  const topFixesHtml =
    (audit.topActionableFixes || []).length > 0
      ? `<ol class="top-fixes-list">
          ${audit.topActionableFixes
            .map(
              (fx) => `
                <li>
                  <span class="tf-text">${escapeHtml(fx.titleAr)}</span>
                  <span class="badge badge-source ltr-text">+${fx.recoverable} pts</span>
                </li>
              `
            )
            .join('')}
        </ol>`
      : '<div class="prep-tip-box">🎉 سيرتك الذاتية تحقق معايير ATS والأكاديمية الهندسية بدرجة ممتازة!</div>';

  // 4. Flagged Issues + Quantified Proof + Regional Norm
  const flaggedHtml =
    (audit.flaggedIssues || []).length > 0
      ? `<ul class="flagged-issues-list">
          ${audit.flaggedIssues
            .map(
              (iss) => `
                <li class="fi-item fi-${escapeHtml(iss.severity)}">
                  <strong>${escapeHtml(iss.labelAr)}</strong>
                  <span class="fi-excerpt ltr-text">${escapeHtml(iss.excerpt)}</span>
                </li>
              `
            )
            .join('')}
        </ul>`
      : '<div class="prep-tip-box">✅ ممتاز! لم يتم رصد عبارات ضعيفة أو ضمائر متكلم أو مخالفات خصوصية للإقليم المستهدف.</div>';

  const proofHtml =
    (audit.matchedMetricSnippets || []).length > 0
      ? `<ul class="proof-snippets-list">
          ${audit.matchedMetricSnippets.map((sn) => `<li class="ltr-text">✅ ${escapeHtml(sn)}</li>`).join('')}
        </ul>`
      : '<p class="muted-inline">لم يتم العثور على جمل تحتوي على أرقام هندسية مقاسة حتى الآن.</p>';

  const regionalHtml = audit.regionalNorm
    ? `
      <div class="regional-advice-box">
        <h4>🌍 نصيحة الإقليم المستهدف: ${escapeHtml(audit.regionalNorm.region_name_ar)}</h4>
        <p><strong>الطول:</strong> ${escapeHtml(audit.regionalNorm.preferred_length_ar)}</p>
        <p><strong>البيانات الشخصية والصورة:</strong> ${escapeHtml(audit.regionalNorm.photo_policy_ar)}</p>
      </div>
    `
    : '';

  return `
    <div class="audit-view-stack">
      <!-- 6-Pillar Breakdown -->
      <section class="prep-panel">
        <div class="section-header" style="margin-bottom:14px;">
          <div>
            <h3 class="section-title">📊 تفصيل تقييم السيرة الذاتية عبر الـ 6 محاور (100 نقطة)</h3>
            <p class="section-subtitle">طول النص المحلَّل: <strong>${audit.wordCount} كلمة</strong> · أفعال هندسية قوية مرصودة: <strong>${audit.matchedStrongVerbs.length}</strong>.</p>
          </div>
          <a href="#/prep-guide/cv_rec" class="btn btn-ghost btn-sm">📚 مراجعة معايير ATS و Google XYZ</a>
        </div>
        <div class="audit-pillars-grid">${pillarsHtml}</div>
      </section>

      <!-- 5-Track Affinity & Keywords -->
      <section class="prep-panel">
        <div class="section-header" style="margin-bottom:12px;">
          <div>
            <h3 class="section-title">🤖 توافق سيرتك مع تخصصات الميكاترونيكس الـ 5</h3>
            <p class="section-subtitle">مطابقة الكلمات المفتاحية التقنية القياسية لاكتشاف أقوى مساراتك والفجوات المقترحة.</p>
          </div>
        </div>
        <div class="track-aff-list">${trackBarsHtml}</div>

        <div class="doc-specs-grid" style="margin-top:16px;">
          <div class="doc-spec-box">
            <h4>✅ المهارات المكتشفة في سيرتك (${audit.matchedSkills.length})</h4>
            <div class="skills-cloud">${matchedSkillsHtml}</div>
          </div>
          <div class="doc-spec-box">
            <h4>➕ كلمات مفتاحية عالية القيمة مقترحة لمسار «${escapeHtml(focusTrackObj?.short_label_ar || '')}»</h4>
            <div class="skills-cloud">${missingSkillsHtml}</div>
          </div>
        </div>
      </section>

      <!-- Top 5 Actionable Fixes + Exact Flagged Issues -->
      <div class="doc-specs-grid">
        <section class="prep-panel">
          <h3 class="section-title" style="margin-bottom:12px;">🚀 أهم 5 تعديلات ترفع درجتك فوراً</h3>
          ${topFixesHtml}
          ${regionalHtml}
        </section>

        <section class="prep-panel">
          <h3 class="section-title" style="margin-bottom:12px;">🚩 ملاحظات وعبارات مرصودة في النص</h3>
          ${flaggedHtml}
          <div style="margin-top:16px;">
            <h4 style="margin:0 0 8px;font-size:0.9rem;">📈 أمثلة إنجازات مقاسة بالأرقام من سيرتك:</h4>
            ${proofHtml}
          </div>
        </section>
      </div>
    </div>
  `;
}

function renderResultsRegion() {
  const region = document.getElementById('cv-results-region');
  if (!region || !activeContext) return;

  if (!uiState.hasAnalyzed || !uiState.lastMatch) {
    region.innerHTML = `
      <div class="cv-placeholder-panel">
        <div class="empty-state-icon" aria-hidden="true">🎯</div>
        <h3>ابدأ بفحص الـ CV أو تجربة السيرة الذاتية الجاهزة</h3>
        <p>ارفع ملف PDF من جهازك أو الصق النص أو اضغط <strong>«🧪 جرّب بـ CV ميكاترونيكس تجريبي»</strong> لتحصل فوراً على تقييم ATS من 100 نقطة ومطابقة فورية لجميع الـ ${activeContext.scholarships.length} منحة.</p>
      </div>
    `;
    return;
  }

  const audit = uiState.lastAudit;
  const match = uiState.lastMatch;
  const score = audit ? audit.totalScore : null;
  const scoreColor =
    score === null
      ? 'var(--text-muted)'
      : score >= 85
        ? 'var(--status-full)'
        : score >= 70
          ? 'var(--accent-primary)'
          : score >= 50
            ? 'var(--status-upcoming)'
            : 'var(--status-open)';

  const whatIfHtml =
    (uiState.lastWhatIf || []).length > 0
      ? `
        <div class="whatif-insights-banner">
          ${uiState.lastWhatIf
            .map(
              (ins) => `
                <div class="wib-item">
                  <span>${ins.icon} <strong>${escapeHtml(ins.textAr)}</strong></span>
                  <a href="${escapeHtml(ins.ctaHref)}" class="inline-scholar-link">${escapeHtml(ins.ctaLabelAr)}</a>
                </div>
              `
            )
            .join('')}
        </div>
      `
      : '';

  region.innerHTML = `
    <!-- Top Combined Executive Summary Banner -->
    <section class="cv-summary-banner" aria-label="ملخص نتائج الفحص والمطابقة">
      <div class="csb-gauge-card">
        <div class="score-ring" style="--score-pct:${score ?? 0};--score-color:${scoreColor};">
          <div class="score-ring-inner">
            <strong class="ltr-text">${score !== null ? score : '—'}</strong>
            <span class="ltr-text">/ 100</span>
          </div>
        </div>
        <div class="csb-gauge-text">
          <span class="kpi-label">درجة الـ CV (ATS + أكاديمي)</span>
          <strong style="color:${scoreColor};">${audit ? escapeHtml(audit.gradeLabelAr) : 'أدخل نص الـ CV للتقييم'}</strong>
        </div>
      </div>

      <button type="button" class="csb-stat-card csb-eligible" data-jump-bucket="eligible">
        <span class="kpi-label">✅ مؤهل تماماً</span>
        <strong class="csb-num ltr-text">${match.eligible.length}</strong>
        <span class="kpi-hint">منها ${match.eligibleOpenFreeCount} مفتوحة مجانية الآن</span>
      </button>

      <button type="button" class="csb-stat-card csb-almost" data-jump-bucket="almost_eligible">
        <span class="kpi-label">🟡 قريب جداً (ناقص شرط)</span>
        <strong class="csb-num ltr-text">${match.almost_eligible.length}</strong>
        <span class="kpi-hint">يفصلك شرط واحد قابل للتحقيق</span>
      </button>

      <button type="button" class="csb-stat-card csb-not-yet" data-jump-bucket="not_yet_eligible">
        <span class="kpi-label">🔴 غير مؤهل حالياً</span>
        <strong class="csb-num ltr-text">${match.not_yet_eligible.length}</strong>
        <span class="kpi-hint">تتطلب معدل أعلى أو أكثر من شرط</span>
      </button>
    </section>

    ${whatIfHtml}

    <!-- 2 Main Results View Tabs -->
    <div class="cv-view-tabs" role="tablist" aria-label="تبديل بين مطابقة المنح وتقرير فحص الـ CV">
      <button
        type="button"
        role="tab"
        aria-selected="${uiState.activeResultView === 'matcher' ? 'true' : 'false'}"
        class="cv-view-tab-btn ${uiState.activeResultView === 'matcher' ? 'is-active' : ''}"
        data-result-view="matcher"
      >
        🎯 مطابقة المنح وتحليل الفجوات (${match.total} منحة)
      </button>
      <button
        type="button"
        role="tab"
        aria-selected="${uiState.activeResultView === 'audit' ? 'true' : 'false'}"
        class="cv-view-tab-btn ${uiState.activeResultView === 'audit' ? 'is-active' : ''}"
        data-result-view="audit"
      >
        📊 تقرير فحص الـ CV القياسي (ATS &amp; Academic Audit${score !== null ? ` — ${score}/100` : ''})
      </button>
    </div>

    <div role="tabpanel">
      ${uiState.activeResultView === 'matcher' ? renderMatcherView(activeContext) : renderAuditView()}
    </div>
  `;

  bindResultsEvents();
}

/* ==========================================================================
   Event Binding (Split Cleanly: Shell Events vs. Results Events)
   ========================================================================== */

function syncWhatIfControlsFromState() {
  const p = uiState.profile;
  const scaleEl = document.getElementById('wf-gpa-scale');
  if (scaleEl) scaleEl.value = p.gpaScale;

  const gpaWrap = document.getElementById('wf-gpa-value-wrap');
  if (gpaWrap) {
    gpaWrap.innerHTML = renderGpaValueControl();
    bindGpaValueInput();
  }

  const normBadge = document.getElementById('wf-gpa-norm-badge');
  if (normBadge) normBadge.textContent = `GPA: ${p.gpa4Normalized.toFixed(2)} / 4.0`;

  const engTypeEl = document.getElementById('wf-english-type');
  if (engTypeEl) engTypeEl.value = p.englishType;
  updateEnglishScoreFieldUi();

  const trackEl = document.getElementById('wf-target-track');
  if (trackEl) trackEl.value = p.targetTrack;

  const moiEl = document.getElementById('wf-has-moi');
  if (moiEl) moiEl.checked = Boolean(p.hasMoi);

  const greEl = document.getElementById('wf-has-gre');
  if (greEl) greEl.checked = Boolean(p.hasGre);

  const greQEl = document.getElementById('wf-gre-quant');
  if (greQEl) {
    greQEl.disabled = !p.hasGre;
    greQEl.value = p.greQuant ?? '';
  }

  const resEl = document.getElementById('wf-has-research');
  if (resEl) resEl.checked = Boolean(p.hasResearchOrPubs);
}

function updateEnglishScoreFieldUi() {
  const p = uiState.profile;
  const wrap = document.getElementById('wf-english-score-field');
  const input = document.getElementById('wf-english-score');
  const label = wrap?.querySelector('label');
  if (!wrap || !input || !label) return;

  if (p.englishType === 'none') {
    wrap.classList.add('is-field-muted');
    input.disabled = true;
    input.value = '';
    input.placeholder = 'اختر الاختبار أولاً';
    label.textContent = 'درجة اختبار اللغة';
  } else if (p.englishType === 'ielts') {
    wrap.classList.remove('is-field-muted');
    input.disabled = false;
    input.min = '4.5';
    input.max = '9.0';
    input.step = '0.5';
    if (p.ieltsScore === null) p.ieltsScore = 6.5;
    input.value = String(p.ieltsScore);
    label.textContent = 'درجة IELTS Academic (4.5–9.0)';
  } else {
    wrap.classList.remove('is-field-muted');
    input.disabled = false;
    input.min = '40';
    input.max = '120';
    input.step = '1';
    if (p.toeflScore === null) p.toeflScore = 85;
    input.value = String(p.toeflScore);
    label.textContent = 'درجة TOEFL iBT (40–120)';
  }
}

function triggerLiveWhatIfRecalc() {
  const Analyzer = getAnalyzer();
  if (!Analyzer) return;
  uiState.profile.gpa4Normalized = Analyzer.normalizeGpaTo4(
    uiState.profile.gpaScale,
    uiState.profile.gpaValue
  );
  const normBadge = document.getElementById('wf-gpa-norm-badge');
  if (normBadge) normBadge.textContent = `GPA: ${uiState.profile.gpa4Normalized.toFixed(2)} / 4.0`;

  uiState.hasAnalyzed = true;
  uiState.visibleLimit = PAGE_BATCH_SIZE;
  runAnalysisEngines({ autoFillFromCv: false, persist: true });
  renderResultsRegion();
}

function bindGpaValueInput() {
  const gpaValEl = document.getElementById('wf-gpa-value');
  if (!gpaValEl) return;
  const ev = gpaValEl.tagName === 'SELECT' ? 'change' : 'input';
  gpaValEl.addEventListener(ev, () => {
    if (uiState.profile.gpaScale === 'egypt_grade') {
      uiState.profile.gpaValue = gpaValEl.value;
    } else {
      const parsed = parseFloat(gpaValEl.value);
      if (!Number.isNaN(parsed)) {
        uiState.profile.gpaValue = parsed;
      }
    }
    triggerLiveWhatIfRecalc();
  });
}

async function handlePdfFileSelected(file) {
  if (!file) return;
  if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
    uiState.pdfStatus = {
      type: 'error',
      messageAr: 'يرجى اختيار ملف بصيغة PDF فقط، أو الانتقال لتبويب «لصق نص» لإدخال السيرة مباشرة.',
    };
    renderFullShell();
    return;
  }

  uiState.pdfStatus = { type: 'info', messageAr: `⏳ جاري استخراج النص محلياً من «${file.name}» داخل متصفحك...` };
  renderFullShell();

  try {
    const { text, meta } = await extractTextFromPdfFile(file);
    uiState.pdfMeta = meta;
    uiState.profile.fileName = file.name;
    uiState.profile.cvText = text;

    if (meta.charsPerPage < 150 || text.length < 120) {
      uiState.pdfStatus = {
        type: 'warn',
        messageAr: `⚠️ تحذير ATS مهم: يبدو أن «${file.name}» ملف PDF مصوَّر (Image-Only — تم استخراج ${meta.totalChars} حرفاً من ${meta.pages} صفحة). أنظمة الفرز الآلي (Workday/Greenhouse/Taleo) لا تقرأ الصور؛ صدّر سيرتك كـ Text-based PDF من Overleaf/Word أو انتقل لتبويب «لصق نص».`,
      };
    } else {
      uiState.pdfStatus = {
        type: 'info',
        messageAr: `✅ تم استخراج ${meta.totalChars} حرفاً (${countWordsSimple(text)} كلمة) من ${meta.pages} صفحة محلياً بنجاح!`,
      };
    }

    runAnalysisEngines({ autoFillFromCv: true, persist: true });
    renderFullShell();
    const totalCount = activeContext?.scholarships?.length || 0;
    activeContext?.showToast?.(`تم فحص الـ CV ومطابقته مع الـ ${totalCount} منحة ✅`);
  } catch (err) {
    console.error('PDF extraction error:', err);
    let msg = 'تعذر قراءة ملف PDF — تأكد أنه غير تالف أو انتقل لتبويب «لصق نص» للصق السيرة مباشرة.';
    if (err?.name === 'PasswordException') {
      msg = '🔒 ملف الـ PDF محمي بكلمة مرور — يرجى فك الحماية أو لصق النص مباشرة.';
    } else if (err?.message === 'FILE_TOO_LARGE') {
      msg = 'حجم الملف يتجاوز 12 ميجابايت — يرجى ضغط الملف أو لصق النص مباشرة.';
    } else if (err?.message === 'PDFJS_UNAVAILABLE') {
      msg = 'تعذر تحميل مكتبة قراءة PDF (قد تكون غير متصل بالإنترنت) — يمكنك لصق نص الـ CV مباشرة في تبويب «لصق نص».';
    }
    uiState.pdfStatus = { type: 'error', messageAr: msg };
    renderFullShell();
  }
}

function bindShellEvents() {
  if (!activeMountEl || !activeContext) return;
  const Analyzer = getAnalyzer();

  // Demo Mechatronics CV button
  document.getElementById('load-demo-cv-btn')?.addEventListener('click', () => {
    if (!Analyzer) return;
    uiState.profile.cvText = Analyzer.DEMO_MECHATRONICS_CV;
    uiState.profile.fileName = 'Demo_Mechatronics_CV_2026.txt';
    uiState.pdfMeta = null;
    uiState.inputMode = 'paste';
    uiState.pdfStatus = {
      type: 'info',
      messageAr: '🧪 تم تحميل سيرة ذاتية تجريبية لمهندس ميكاترونيكس (GPA 3.45، ROS 2، STM32، PLC، sEMG/MediaPipe) وتشغيل الفحص والمطابقة الفورية!',
    };
    uiState.activeResultView = 'matcher';
    uiState.activeBucket = 'eligible';
    runAnalysisEngines({ autoFillFromCv: true, persist: true });
    // Start demo with hasMoi=false so user clearly sees both MOI and IELTS What-If boosts!
    uiState.profile.hasMoi = false;
    runAnalysisEngines({ autoFillFromCv: false, persist: true });
    renderFullShell();
    activeContext.showToast?.('تم تشغيل الفحص والمطابقة على الـ CV التجريبي 🧪');
  });

  // Clear saved data button (both top & form)
  const handleClear = () => {
    clearCVProfile();
    uiState.profile = {
      cvText: '',
      fileName: '',
      lastAnalyzedAt: null,
      gpaScale: '4.0',
      gpaValue: 3.0,
      gpa4Normalized: 3.0,
      englishType: 'none',
      ieltsScore: null,
      toeflScore: null,
      hasMoi: false,
      hasGre: false,
      greQuant: null,
      hasResearchOrPubs: false,
      targetTrack: 'all',
      targetRegion: 'usa_canada_uk',
    };
    uiState.hasAnalyzed = false;
    uiState.lastAudit = null;
    uiState.lastMatch = null;
    uiState.lastWhatIf = [];
    uiState.pdfMeta = null;
    uiState.pdfStatus = null;
    renderFullShell();
    activeContext.showToast?.('تم مسح جميع بيانات الـ CV من متصفحك بنجاح 🗑️');
  };
  document.getElementById('clear-cv-data-btn')?.addEventListener('click', handleClear);
  document.getElementById('hero-clear-cv-btn')?.addEventListener('click', handleClear);

  // Input mode toggle (Upload PDF vs Paste Text)
  activeMountEl.querySelectorAll('[data-input-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      uiState.inputMode = btn.dataset.inputMode;
      renderFullShell();
    });
  });

  // PDF Dropzone + File Input
  const dropzone = document.getElementById('cv-dropzone');
  const fileInput = document.getElementById('cv-file-input');
  if (dropzone && fileInput) {
    dropzone.addEventListener('click', () => fileInput.click());
    dropzone.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        fileInput.click();
      }
    });
    dropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropzone.classList.add('is-dragover');
    });
    dropzone.addEventListener('dragleave', () => dropzone.classList.remove('is-dragover'));
    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('is-dragover');
      const file = e.dataTransfer?.files?.[0];
      if (file) handlePdfFileSelected(file);
    });
    fileInput.addEventListener('change', () => {
      const file = fileInput.files?.[0];
      if (file) handlePdfFileSelected(file);
    });
  }

  // Paste Textarea live word count
  const pasteArea = document.getElementById('cv-paste-textarea');
  const wcBadge = document.getElementById('cv-paste-word-count');
  pasteArea?.addEventListener('input', () => {
    uiState.profile.cvText = pasteArea.value;
    uiState.pdfMeta = null;
    if (wcBadge) wcBadge.textContent = `${countWordsSimple(pasteArea.value)} words`;
  });

  // Target Region selector
  document.getElementById('cv-target-region')?.addEventListener('change', (e) => {
    uiState.profile.targetRegion = e.target.value;
    if (uiState.hasAnalyzed) {
      runAnalysisEngines({ autoFillFromCv: false, persist: true });
      renderResultsRegion();
    }
  });

  // Primary Analyze CTA
  document.getElementById('run-cv-analysis-btn')?.addEventListener('click', () => {
    const text = (uiState.profile.cvText || '').trim();
    if (!text) {
      activeContext.showToast?.('يرجى رفع ملف PDF أو لصق نص الـ CV أولاً (أو اضغط تجربة الـ CV الجاهز)');
      return;
    }
    runAnalysisEngines({ autoFillFromCv: true, persist: true });
    syncWhatIfControlsFromState();
    renderResultsRegion();
    // Ensure clear button appears
    if (!document.getElementById('hero-clear-cv-btn')) {
      renderFullShell();
    }
    activeContext.showToast?.('تم فحص الـ CV ومطابقته مع جميع المنح ✅');
    requestAnimationFrame(() => {
      document.getElementById('cv-results-region')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  // Quick Match (even without CV text — using What-If profile alone)
  document.getElementById('wf-quick-match-btn')?.addEventListener('click', () => {
    uiState.hasAnalyzed = true;
    uiState.activeResultView = 'matcher';
    runAnalysisEngines({ autoFillFromCv: false, persist: true });
    renderResultsRegion();
    const totalCount = activeContext?.scholarships?.length || 0;
    activeContext.showToast?.(`تم تحديث مطابقة الـ ${totalCount} منحة حسب ملفك ⚡`);
    requestAnimationFrame(() => {
      document.getElementById('cv-results-region')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  // What-If Simulator live controls
  document.getElementById('wf-gpa-scale')?.addEventListener('change', (e) => {
    const nextScale = e.target.value;
    uiState.profile.gpaScale = nextScale;
    if (nextScale === 'percent') uiState.profile.gpaValue = 82;
    else if (nextScale === 'egypt_grade') uiState.profile.gpaValue = 'very_good_high';
    else uiState.profile.gpaValue = uiState.profile.gpa4Normalized || 3.2;

    const wrap = document.getElementById('wf-gpa-value-wrap');
    if (wrap) {
      wrap.innerHTML = renderGpaValueControl();
      bindGpaValueInput();
    }
    triggerLiveWhatIfRecalc();
  });

  bindGpaValueInput();

  document.getElementById('wf-english-type')?.addEventListener('change', (e) => {
    const nextType = e.target.value;
    uiState.profile.englishType = nextType;
    if (nextType === 'none') {
      uiState.profile.ieltsScore = null;
      uiState.profile.toeflScore = null;
    } else if (nextType === 'ielts') {
      uiState.profile.ieltsScore = uiState.profile.ieltsScore ?? 6.5;
      uiState.profile.toeflScore = null;
    } else {
      uiState.profile.toeflScore = uiState.profile.toeflScore ?? 85;
      uiState.profile.ieltsScore = null;
    }
    updateEnglishScoreFieldUi();
    triggerLiveWhatIfRecalc();
  });

  document.getElementById('wf-english-score')?.addEventListener('input', (e) => {
    const val = parseFloat(e.target.value);
    if (Number.isNaN(val)) return;
    if (uiState.profile.englishType === 'ielts') uiState.profile.ieltsScore = val;
    else if (uiState.profile.englishType === 'toefl') uiState.profile.toeflScore = Math.round(val);
    triggerLiveWhatIfRecalc();
  });

  document.getElementById('wf-target-track')?.addEventListener('change', (e) => {
    uiState.profile.targetTrack = e.target.value;
    triggerLiveWhatIfRecalc();
  });

  document.getElementById('wf-has-moi')?.addEventListener('change', (e) => {
    uiState.profile.hasMoi = e.target.checked;
    triggerLiveWhatIfRecalc();
  });

  document.getElementById('wf-has-gre')?.addEventListener('change', (e) => {
    uiState.profile.hasGre = e.target.checked;
    const qInput = document.getElementById('wf-gre-quant');
    if (qInput) {
      qInput.disabled = !e.target.checked;
      if (!e.target.checked) {
        uiState.profile.greQuant = null;
        qInput.value = '';
      }
    }
    triggerLiveWhatIfRecalc();
  });

  document.getElementById('wf-gre-quant')?.addEventListener('input', (e) => {
    const val = parseInt(e.target.value, 10);
    uiState.profile.greQuant = Number.isNaN(val) ? null : val;
    triggerLiveWhatIfRecalc();
  });

  document.getElementById('wf-has-research')?.addEventListener('change', (e) => {
    uiState.profile.hasResearchOrPubs = e.target.checked;
    triggerLiveWhatIfRecalc();
  });
}

function bindResultsEvents() {
  const region = document.getElementById('cv-results-region');
  if (!region) return;

  // Clicking summary bucket KPIs switches directly to that bucket in Matcher view
  region.querySelectorAll('[data-jump-bucket]').forEach((btn) => {
    btn.addEventListener('click', () => {
      uiState.activeResultView = 'matcher';
      uiState.activeBucket = btn.dataset.jumpBucket;
      uiState.visibleLimit = PAGE_BATCH_SIZE;
      renderResultsRegion();
    });
  });

  // Main 2 result view tabs
  region.querySelectorAll('[data-result-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      uiState.activeResultView = btn.dataset.resultView;
      renderResultsRegion();
    });
  });

  // Bucket tabs
  region.querySelectorAll('[data-bucket]').forEach((btn) => {
    btn.addEventListener('click', () => {
      uiState.activeBucket = btn.dataset.bucket;
      uiState.visibleLimit = PAGE_BATCH_SIZE;
      renderResultsRegion();
    });
  });

  const refreshCardsOnly = () => {
    const mount = document.getElementById('matcher-cards-mount');
    if (!mount) return;
    mount.innerHTML = renderMatcherCardsHtml(getFilteredBucketItems());
    bindLoadMoreBtn();
  };

  const bindLoadMoreBtn = () => {
    document.getElementById('matcher-load-more-btn')?.addEventListener('click', () => {
      uiState.visibleLimit += PAGE_BATCH_SIZE;
      refreshCardsOnly();
    });
  };
  bindLoadMoreBtn();

  document.getElementById('mf-open-btn')?.addEventListener('click', (e) => {
    uiState.filterOpenOnly = !uiState.filterOpenOnly;
    uiState.visibleLimit = PAGE_BATCH_SIZE;
    e.currentTarget.classList.toggle('is-active', uiState.filterOpenOnly);
    refreshCardsOnly();
  });

  document.getElementById('mf-full-btn')?.addEventListener('click', (e) => {
    uiState.filterFullOnly = !uiState.filterFullOnly;
    uiState.visibleLimit = PAGE_BATCH_SIZE;
    e.currentTarget.classList.toggle('is-active', uiState.filterFullOnly);
    refreshCardsOnly();
  });

  document.getElementById('mf-tier-select')?.addEventListener('change', (e) => {
    uiState.filterTier = e.target.value;
    uiState.visibleLimit = PAGE_BATCH_SIZE;
    refreshCardsOnly();
  });

  document.getElementById('mf-track-select')?.addEventListener('change', (e) => {
    uiState.filterTrack = e.target.value;
    uiState.visibleLimit = PAGE_BATCH_SIZE;
    refreshCardsOnly();
  });

  document.getElementById('matcher-search-input')?.addEventListener('input', (e) => {
    uiState.filterQuery = e.target.value;
    uiState.visibleLimit = PAGE_BATCH_SIZE;
    refreshCardsOnly();
  });
}

function renderFullShell() {
  if (!activeMountEl || !activeContext) return;
  const hasSaved = Boolean(getCVProfile()?.cvText || uiState.hasAnalyzed);

  activeMountEl.innerHTML = `
    <div class="container page-enter cv-matcher-page">
      <!-- Breadcrumbs -->
      <div class="breadcrumb-bar">
        <nav class="breadcrumbs" aria-label="مسار التصفح">
          <a href="#/">الرئيسية</a>
          <span aria-hidden="true">‹</span>
          <span class="crumb-current">فاحص الـ CV القياسي ومطابقة المنح</span>
        </nav>
        <a href="#/" class="btn btn-ghost btn-sm">→ العودة للرئيسية</a>
      </div>

      <!-- Page Hero -->
      <section class="analysis-hero">
        <div>
          <div class="cv-privacy-row">
            <span class="badge badge-full">🔒 تحليل محلي 100% داخل متصفحك — ملفك لا يُرفع لأي سيرفر</span>
          </div>
          <h1>📄 فاحص الـ CV القياسي (ATS) ومطابقة المنح</h1>
          <p class="analysis-hero-sub">قيّم سيرتك الذاتية الهندسية من 100 نقطة وفق معايير Workday/MIT/Harvard وطابقها لحظياً مع جميع الـ ${activeContext.scholarships.length} منحة عالمية مع تحليل الفجوات.</p>
        </div>
        <div class="home-hero-meta">
          <button type="button" class="btn btn-primary btn-sm" id="load-demo-cv-btn">
            🧪 جرّب بـ CV ميكاترونيكس تجريبي
          </button>
          ${
            hasSaved
              ? `<button type="button" class="btn btn-ghost btn-sm cv-clear-btn" id="hero-clear-cv-btn">🗑️ مسح بياناتي</button>`
              : ''
          }
        </div>
      </section>

      ${renderInputWorkspace(activeContext)}

      <!-- Dynamic Results Workspace -->
      <div id="cv-results-region"></div>
    </div>
  `;

  bindShellEvents();
  renderResultsRegion();
}

/* ==========================================================================
   Public Module API
   ========================================================================== */

export const ScholarshipsCVMatcher = {
  async render(containerEl, context) {
    const token = ++renderSeq;
    activeMountEl = containerEl;
    activeContext = context;

    hydrateFromStorage();

    if (cachedStandards) {
      if (uiState.hasAnalyzed) {
        runAnalysisEngines({ autoFillFromCv: false, persist: false });
      }
      renderFullShell();
      return;
    }

    containerEl.innerHTML = `
      <div class="container">
        <div class="loading-state">
          <div class="spinner" aria-hidden="true"></div>
          <p>جاري تجهيز محرك فحص الـ CV ومعايير ATS...</p>
        </div>
      </div>
    `;

    try {
      await ensureStandards();
      if (token !== renderSeq) return;
      if (uiState.hasAnalyzed) {
        runAnalysisEngines({ autoFillFromCv: false, persist: false });
      }
      renderFullShell();
    } catch (err) {
      console.error('Failed to load cv_ats_standards.json:', err);
      if (token !== renderSeq) return;
      containerEl.innerHTML = `
        <div class="container">
          <div class="empty-state-box" style="margin-top:36px;">
            <span class="empty-state-icon">⚠️</span>
            <h3>تعذر تحميل معايير فحص الـ CV</h3>
            <p>تحقق من الاتصال بالخادم المحلي ثم أعد المحاولة.</p>
          </div>
        </div>
      `;
    }
  },
};

if (typeof window !== 'undefined') {
  window.ScholarshipsCVMatcher = ScholarshipsCVMatcher;
}
