/**
 * sop_studio.js — Academic Letters & SOP Studio Core (#/sop-studio)
 * Dedicated Phase 10 ES6+ module for Scholarships_App:
 *   - All 6 selectable graduate document types (SOP, LOM, LOI, PS, Research Proposal, Cold Email)
 *   - 80-Scholarship auto-configuration + Custom Target mode
 *   - CV auto-import from storage.getCVProfile() + local PDF.js extraction
 *   - Dual Generation Mode: 100% Free Master Prompt Builder + Direct BYOK Gemini API
 *   - Live LTR Draft Editor with debounced multi-draft localStorage persistence
 *   - Dedicated #sop-phase11-tools-slot hook for Phase 11 Rubric Checker & .docx/PDF Export
 */

import {
  getCVProfile,
  saveCVProfile,
  getSOPDrafts,
  getSOPDraft,
  saveSOPDraft,
  deleteSOPDraft,
  getBYOKConfig,
  saveBYOKConfig,
  clearBYOKConfig,
} from './storage.js';

const PDFJS_WORKER_URL = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
const SECTION_BAR_COLORS = [
  'var(--accent-primary)',
  'var(--accent-indigo)',
  'var(--status-full)',
  'var(--status-upcoming)',
  '#a78bfa',
  '#2dd4bf',
];

/* ==========================================================================
   Module State
   ========================================================================== */

let cachedStandards = null;
let standardsPromise = null;
let activeMountEl = null;
let activeContext = null;
let renderSeq = 0;
let autoSaveTimer = null;

function createEmptyProject() {
  return { titleAndTools: '', problem: '', result: '', researchQuestion: '' };
}

const uiState = {
  scholarshipId: 'custom', // valid scholarship id or 'custom'
  scholarshipSearch: '',
  docType: 'sop',
  degreeLevel: 'research_phd', // 'taught_msc' | 'research_phd'
  wordLimit: 900,
  genMode: 'prompt', // 'prompt' | 'byok'
  showCvPreview: false,
  showBlueprint: true,
  showApiKey: false,
  isGeneratingAi: false,
  aiErrorAr: '',
  generatedPrompt: '',
  readinessWarningsAr: [],
  inputs: {
    cvText: '',
    projects: [createEmptyProject(), createEmptyProject()],
    targetProfessorsLabs: '',
    postGradGoals: '',
    specialNotes: '',
    customUniversityName: '',
    customProgramName: '',
  },
  draftText: '',
};

/* ==========================================================================
   Helpers
   ========================================================================== */

function getEngine() {
  return typeof window !== 'undefined' ? window.ScholarshipsSOPEngine : null;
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

function currentDraftKey() {
  return `${uiState.scholarshipId || 'custom'}__${uiState.docType || 'sop'}`;
}

async function copyTextToClipboard(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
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

async function ensureWritingStandards() {
  if (cachedStandards) return cachedStandards;
  if (standardsPromise) return standardsPromise;

  standardsPromise = fetch('./data/writing_standards.json', { cache: 'no-cache' })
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

async function extractTextFromPdfLocal(file) {
  if (!file || file.size > 12 * 1024 * 1024) {
    throw new Error('FILE_TOO_LARGE');
  }
  const pdfjs = typeof window !== 'undefined' ? window.pdfjsLib : null;
  if (!pdfjs) throw new Error('PDFJS_UNAVAILABLE');

  pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_URL;
  const buf = await file.arrayBuffer();
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
  const pages = [];
  for (let i = 1; i <= pdf.numPages; i += 1) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    let out = '';
    let lastY = null;
    for (const item of content.items || []) {
      const str = typeof item.str === 'string' ? item.str : '';
      if (!str) continue;
      const y = Array.isArray(item.transform) ? item.transform[5] : null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 4.5) out += '\n';
      else if (out && !out.endsWith('\n') && !out.endsWith(' ') && !str.startsWith(' ')) out += ' ';
      out += str;
      if (item.hasEOL) out += '\n';
      if (y !== null) lastY = y;
    }
    pages.push(out.trim());
  }
  return pages.filter(Boolean).join('\n\n').trim();
}

/* ==========================================================================
   Config & Draft Sync Helpers
   ========================================================================== */

function getActiveScholarship() {
  if (!activeContext || !uiState.scholarshipId || uiState.scholarshipId === 'custom') return null;
  return activeContext.scholarshipsById?.get(uiState.scholarshipId) || null;
}

function getResolvedConfig() {
  const Engine = getEngine();
  if (!Engine || !cachedStandards) return null;
  return Engine.resolveStudioConfig(
    getActiveScholarship(),
    uiState.docType,
    cachedStandards,
    activeContext?.countriesById
  );
}

function applySelectionAndRestoreDraft(scholarshipId, docTypeOverride = null) {
  const Engine = getEngine();
  if (!Engine || !cachedStandards || !activeContext) return;

  const targetSch =
    scholarshipId && scholarshipId !== 'custom'
      ? activeContext.scholarshipsById?.get(scholarshipId) || null
      : null;

  uiState.scholarshipId = targetSch ? targetSch.id : 'custom';

  const cfg = Engine.resolveStudioConfig(
    targetSch,
    docTypeOverride,
    cachedStandards,
    activeContext.countriesById
  );

  uiState.docType = cfg.docType;
  uiState.wordLimit = cfg.targetWordLimit;
  uiState.generatedPrompt = '';
  uiState.readinessWarningsAr = [];
  uiState.aiErrorAr = '';

  // Restore saved draft for this exact (scholarship, docType) pair if present
  const saved = getSOPDraft(currentDraftKey());
  if (saved) {
    uiState.degreeLevel = saved.degreeLevel || 'research_phd';
    uiState.wordLimit = saved.wordLimit || cfg.targetWordLimit;
    uiState.draftText = saved.draftText || '';
    if (saved.inputs && typeof saved.inputs === 'object') {
      uiState.inputs = {
        ...uiState.inputs,
        ...saved.inputs,
        projects:
          Array.isArray(saved.inputs.projects) && saved.inputs.projects.length > 0
            ? saved.inputs.projects
            : uiState.inputs.projects,
      };
    }
  } else {
    uiState.draftText = '';
    // Keep user's CV text and core projects across university switches so they don't retype them!
    if (!uiState.inputs.cvText) {
      const savedCv = getCVProfile();
      if (savedCv?.cvText) uiState.inputs.cvText = savedCv.cvText;
    }
  }
}

function persistCurrentDraft(silent = true) {
  const sch = getActiveScholarship();
  const title = sch
    ? sch.name_ar
    : uiState.inputs.customUniversityName?.trim() || 'جامعة / برنامج مخصص';

  saveSOPDraft(currentDraftKey(), {
    scholarshipId: uiState.scholarshipId,
    scholarshipTitle: title,
    docType: uiState.docType,
    degreeLevel: uiState.degreeLevel,
    wordLimit: uiState.wordLimit,
    inputs: uiState.inputs,
    draftText: uiState.draftText,
  });

  refreshSavedDraftsSelect();
  if (!silent) {
    activeContext?.showToast?.('تم حفظ المسودة محلياً في متصفحك 💾');
  }
}

function scheduleAutoSave() {
  clearTimeout(autoSaveTimer);
  autoSaveTimer = setTimeout(() => {
    persistCurrentDraft(true);
    const ind = document.getElementById('sop-autosave-indicator');
    if (ind) {
      ind.classList.add('is-visible');
      setTimeout(() => ind.classList.remove('is-visible'), 1500);
    }
  }, 450);
}

/* ==========================================================================
   Direct BYOK Gemini API Call (Browser -> Official Google API Only)
   ========================================================================== */

async function callGeminiBYOK(apiKey, model, promptText) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: promptText }] }],
      generationConfig: {
        temperature: 0.45,
        maxOutputTokens: 4096,
      },
    }),
  });

  if (!response.ok) {
    let apiMsg = '';
    try {
      const errBody = await response.json();
      apiMsg = errBody?.error?.message || '';
    } catch {
      // Ignore parse error
    }
    if (response.status === 400 || response.status === 401 || response.status === 403) {
      throw new Error(
        `مفتاح Gemini API غير صالح أو مرفوض (${response.status})${apiMsg ? `: ${apiMsg}` : ''} — تأكد من نسخه بشكل كامل من Google AI Studio.`
      );
    }
    if (response.status === 429) {
      throw new Error(
        'تم تجاوز حد الطلبات المجاني مؤقتاً (HTTP 429) — انتظر دقيقة وأعد المحاولة أو استخدم وضع البرومبت الاحترافي المجاني.'
      );
    }
    throw new Error(`تعذر الاتصال بـ Google Gemini API (HTTP ${response.status})${apiMsg ? `: ${apiMsg}` : ''}`);
  }

  const data = await response.json();
  const parts = data?.candidates?.[0]?.content?.parts || [];
  const text = parts.map((p) => p.text || '').join('').trim();
  if (!text) {
    throw new Error('لم يرجع Gemini نصاً قابلاً للعرض — جرّب تعديل المدخلات أو استخدام وضع البرومبت.');
  }
  return text;
}

/* ==========================================================================
   Rendering Sections
   ========================================================================== */

function buildScholarshipOptionsHtml(query = '') {
  const q = query.trim().toLowerCase();
  const list = activeContext?.scholarships || [];
  const Engine = getEngine();
  const labels = Engine?.DOC_TYPE_SHORT_LABELS || {};

  const filtered = list.filter((s) => {
    if (!q) return true;
    const c = activeContext.countriesById?.get(s.country_id);
    const hay = `${s.name_ar} ${s.name_en} ${s.program_name} ${c?.name_ar || ''} ${c?.name_en || ''}`.toLowerCase();
    return hay.includes(q);
  });

  const opts = [
    `<option value="custom" ${uiState.scholarshipId === 'custom' ? 'selected' : ''}>✨ جامعة أو برنامج مخصص (خارج القائمة)</option>`,
  ];

  for (const s of filtered) {
    const c = activeContext.countriesById?.get(s.country_id);
    const gr = s.structured?.global_ranking;
    const qsTag = gr?.qs_world_rank_display ? ` [QS ${gr.qs_world_rank_display}]` : '';
    const docTag = labels[s.structured?.primary_doc_type] || 'SOP';
    const sel = uiState.scholarshipId === s.id ? 'selected' : '';
    opts.push(
      `<option value="${escapeHtml(s.id)}" ${sel}>${escapeHtml(c?.flag || '🎓')} ${escapeHtml(s.name_ar)} (${escapeHtml(docTag)})${escapeHtml(qsTag)}</option>`
    );
  }
  return opts.join('');
}

function buildSavedDraftsOptionsHtml() {
  const drafts = Object.values(getSOPDrafts()).sort((a, b) =>
    String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))
  );
  const Engine = getEngine();
  const labels = Engine?.DOC_TYPE_SHORT_LABELS || {};
  const activeKey = currentDraftKey();

  if (drafts.length === 0) {
    return '<option value="">لا توجد مسودات محفوظة بعد</option>';
  }
  return [
    `<option value="">📂 المسودات المحفوظة (${drafts.length})</option>`,
    ...drafts.map((d) => {
      const words = Engine ? Engine.countWords(d.draftText) : 0;
      const docLbl = labels[d.docType] || d.docType;
      const rawTitle = String(d.scholarshipTitle || 'مسودة');
      const shortTitle = rawTitle.length > 26 ? `${rawTitle.slice(0, 25)}…` : rawTitle;
      return `<option value="${escapeHtml(d.draftKey)}" ${d.draftKey === activeKey ? 'selected' : ''}>${escapeHtml(shortTitle)} — ${escapeHtml(docLbl)} (${words}w)</option>`;
    }),
  ].join('');
}

function refreshSavedDraftsSelect() {
  const sel = document.getElementById('sop-saved-drafts-select');
  if (sel) sel.innerHTML = buildSavedDraftsOptionsHtml();
  const delBtn = document.getElementById('sop-delete-draft-btn');
  if (delBtn) delBtn.disabled = !getSOPDraft(currentDraftKey());
}

function buildPhase11Context(resolvedCfg = null) {
  const cfg = resolvedCfg || getResolvedConfig();
  const sc = cfg?.scholarshipContext || {};
  return {
    draftText: uiState.draftText,
    docType: uiState.docType,
    docSpec: cfg?.docSpec || null,
    targetWordLimit: uiState.wordLimit,
    degreeLevel: uiState.degreeLevel,
    scholarshipId: uiState.scholarshipId,
    scholarshipNameEn: sc.isCustom
      ? (uiState.inputs.customUniversityName || '').trim()
      : (sc.nameEn || ''),
    scholarshipNameAr: sc.nameAr || '',
    programName: sc.isCustom
      ? (uiState.inputs.customProgramName || '').trim()
      : (sc.programName || ''),
    professorsOrLabs: uiState.inputs.targetProfessorsLabs || '',
    writingStandards: cachedStandards,
    getApplicantName: () => getCVProfile()?.applicantName || '',
    saveApplicantName: (name) => saveCVProfile({ applicantName: String(name || '').trim() }),
    showToast: (msg) => activeContext?.showToast?.(msg),
    setDraftText: (nextText) => {
      uiState.draftText = String(nextText || '');
      const ed = document.getElementById('sop-draft-editor');
      if (ed) ed.value = uiState.draftText;
      updateLiveEditorStatsUi();
      scheduleAutoSave();
    },
  };
}

function updateLiveEditorStatsUi() {
  const Engine = getEngine();
  if (!Engine) return;
  const stats = Engine.analyzeDraftStats(uiState.draftText, uiState.wordLimit);

  const pill = document.getElementById('sop-live-stats-pill');
  if (pill) {
    pill.className = `sop-word-pill sop-wc-${stats.limitStatus}`;
    pill.innerHTML = `<span class="ltr-text">${stats.wordCount} / ${stats.targetWordLimit}</span> كلمة — ${escapeHtml(stats.statusLabelAr)}`;
  }
  const meta = document.getElementById('sop-live-meta-counts');
  if (meta) {
    meta.textContent = `${stats.paragraphCount} فقرة · ~${stats.estimatedPages} صفحة`;
  }

  // Notify Phase 11 tools slot whenever draft stats or relevant inputs change
  const slot = document.getElementById('sop-phase11-tools-slot');
  if (slot) {
    slot.dataset.scholarshipId = uiState.scholarshipId || 'custom';
    slot.dataset.docType = uiState.docType || 'sop';
    slot.dataset.wordLimit = String(uiState.wordLimit);
    slot.dataset.wordCount = String(stats.wordCount);
    slot.dispatchEvent(
      new CustomEvent('sop:draft-updated', {
        detail: {
          ...buildPhase11Context(),
          wordLimit: uiState.wordLimit,
          stats,
        },
      })
    );
  }
}

function renderTopConfigurationCard(cfg) {
  const Engine = getEngine();
  const labels = Engine.DOC_TYPE_SHORT_LABELS;
  const sch = getActiveScholarship();
  const sc = cfg.scholarshipContext;
  const docSpec = cfg.docSpec;
  const docs = cachedStandards?.document_types || [];

  // Intelligence Banner when a real scholarship is selected
  let intelBannerHtml = '';
  if (sch) {
    const c = activeContext.countriesById?.get(sch.country_id);
    const secButtons = (sc.secondaryDocTypes || [])
      .map(
        (dt) => `
          <button type="button" class="filter-pill ${uiState.docType === dt ? 'is-active' : ''}" data-pick-doc="${escapeHtml(dt)}">
            📎 مطلوب أيضاً: ${escapeHtml(labels[dt] || dt)}
          </button>
        `
      )
      .join('');
    const skillsHtml = (sc.preferredSkills || [])
      .slice(0, 7)
      .map((sk) => `<span class="spec-chip ltr-text">${escapeHtml(sk)}</span>`)
      .join('');

    intelBannerHtml = `
      <div class="sop-intel-banner">
        <div class="sib-top">
          <div class="sib-identity">
            <span class="flag-emoji">${escapeHtml(c?.flag || '🎓')}</span>
            <strong>${escapeHtml(sch.name_ar)}</strong>
            <span class="badge badge-full">الخطاب الأساسي: ${escapeHtml(labels[sc.primaryDocType] || sc.primaryDocType)}</span>
            ${sc.docWordLimit ? `<span class="badge badge-source ltr-text">الحد الموصى به: ~${sc.docWordLimit} كلمة</span>` : ''}
            ${sc.globalRanking?.qs_world_rank_display ? `<span class="badge badge-rank-silver ltr-text">🏅 QS ${escapeHtml(sc.globalRanking.qs_world_rank_display)}</span>` : ''}
          </div>
          <a href="#/scholarship/${encodeURIComponent(sch.id)}" class="btn btn-ghost btn-sm">عرض صفحة المنحة ←</a>
        </div>
        <div class="sib-program">${escapeHtml(sch.program_name)}</div>
        ${secButtons ? `<div class="sib-secondary-row">${secButtons}</div>` : ''}
        ${
          skillsHtml
            ? `<div class="sib-skills-row"><span class="sib-skills-label">مهارات مفضلة في هذه المنحة:</span>${skillsHtml}</div>`
            : ''
        }
      </div>
    `;
  } else {
    intelBannerHtml = `
      <div class="sop-custom-fields-grid">
        <div class="af-field">
          <label for="sop-custom-univ">اسم الجامعة أو المنحة المستهدفة (مخصص)</label>
          <input type="text" id="sop-custom-univ" class="af-select" dir="auto" placeholder="مثال: TU Eindhoven / ETH Zurich / Chevening" value="${escapeHtml(uiState.inputs.customUniversityName)}" />
        </div>
        <div class="af-field">
          <label for="sop-custom-prog">اسم البرنامج الدقيق (مخصص)</label>
          <input type="text" id="sop-custom-prog" class="af-select" dir="auto" placeholder="مثال: M.Sc. in Robotics, Systems and Control" value="${escapeHtml(uiState.inputs.customProgramName)}" />
        </div>
      </div>
    `;
  }

  // 6 Document Type Selector Pills
  const docPillsHtml = docs
    .map((d) => {
      const isSelected = d.id === uiState.docType;
      const isPrimaryForSch = sch && sc.primaryDocType === d.id;
      const isSecondaryForSch = sch && (sc.secondaryDocTypes || []).includes(d.id);
      return `
        <button
          type="button"
          class="sop-doc-pill ${isSelected ? 'is-selected' : ''}"
          data-pick-doc="${escapeHtml(d.id)}"
          aria-pressed="${isSelected ? 'true' : 'false'}"
        >
          <span class="sdp-top">
            <span class="badge ${isSelected ? 'badge-source' : 'badge-track'} ltr-text">${escapeHtml(d.short_code)}</span>
            ${
              isPrimaryForSch
                ? '<span class="badge badge-priority" style="font-size:0.65rem;padding:1px 6px;">⭐ موصى به</span>'
                : isSecondaryForSch
                  ? '<span class="badge badge-embassy" style="font-size:0.65rem;padding:1px 6px;">مطلوب أيضاً</span>'
                  : ''
            }
          </span>
          <span class="sdp-name">${escapeHtml(d.name_ar)}</span>
          <span class="sdp-range ltr-text">${d.word_count.min}–${d.word_count.max}w</span>
        </button>
      `;
    })
    .join('');

  const tvr = docSpec?.taught_vs_research_guidance_ar || {};
  const activeDegreeNote =
    uiState.degreeLevel === 'taught_msc' ? tvr.taught_msc_ar : tvr.research_msc_phd_ar;

  return `
    <section class="prep-panel sop-config-card" aria-label="إعدادات المنحة ونوع الخطاب">
      <div class="sop-sch-picker-row">
        <div class="af-field" style="flex:0.85;min-width:200px;">
          <label for="sop-scholarship-search">🔍 تصفية قائمة الـ ${activeContext.scholarships.length} منحة</label>
          <input
            type="search"
            id="sop-scholarship-search"
            class="af-select"
            placeholder="ابحث باسم الجامعة أو الدولة (KAUST, TUM, DAAD...)"
            value="${escapeHtml(uiState.scholarshipSearch)}"
          />
        </div>
        <div class="af-field" style="flex:1.4;min-width:260px;">
          <label for="sop-scholarship-select">🏛️ اختر الجامعة / المنحة المستهدفة</label>
          <select id="sop-scholarship-select" class="af-select">
            ${buildScholarshipOptionsHtml(uiState.scholarshipSearch)}
          </select>
        </div>
      </div>

      ${intelBannerHtml}

      <!-- 6 Document Types -->
      <div class="sop-subsection">
        <div class="sop-sublabel">📄 اختر نوع الخطاب الأكاديمي (جميع الأنواع الـ 6 المعتمدة):</div>
        <div class="sop-doc-pills-grid" role="group" aria-label="اختيار نوع الخطاب">
          ${docPillsHtml}
        </div>
      </div>

      <!-- Degree Level Toggle + Editable Word Limit -->
      <div class="sop-degree-word-row">
        <div class="sop-degree-col">
          <span class="sop-sublabel">🎓 المسار الدراسي المستهدف:</span>
          <div class="filter-bar" role="group" aria-label="المسار الدراسي">
            <button type="button" class="filter-pill ${uiState.degreeLevel === 'taught_msc' ? 'is-active' : ''}" data-degree-level="taught_msc">
              📚 ماجستير دراسي (Taught MSc)
            </button>
            <button type="button" class="filter-pill ${uiState.degreeLevel === 'research_phd' ? 'is-active' : ''}" data-degree-level="research_phd">
              🔬 ماجستير بحثي / دكتوراه (Research / PhD)
            </button>
          </div>
          ${activeDegreeNote ? `<p class="sop-degree-hint">${escapeHtml(activeDegreeNote)}</p>` : ''}
        </div>

        <div class="sop-wordlimit-col">
          <label for="sop-word-limit-input" class="sop-sublabel">📏 حد الكلمات المستهدف:</label>
          <div class="sop-wl-input-row">
            <input
              type="number"
              id="sop-word-limit-input"
              class="af-select ltr-text"
              min="100"
              max="3000"
              step="25"
              value="${uiState.wordLimit}"
              style="width:110px;"
            />
            <span class="muted-inline">كلمة</span>
            <button type="button" class="btn btn-ghost btn-sm" id="sop-reset-wordlimit-btn" title="استعادة الحد القياسي لهذه المنحة/النوع">
              ↺ الحد القياسي (${cfg.targetWordLimit})
            </button>
          </div>
        </div>
      </div>
    </section>
  `;
}

function renderRightInputsColumn() {
  const savedCv = getCVProfile();
  const hasStoredCv = Boolean(savedCv?.cvText && savedCv.cvText.trim().length > 0);
  const Engine = getEngine();
  const cvWords = Engine ? Engine.countWords(uiState.inputs.cvText) : 0;

  const projectCardsHtml = uiState.inputs.projects
    .map(
      (pr, idx) => `
        <div class="sop-project-card" data-project-idx="${idx}">
          <div class="spc-head">
            <strong>🛠️ المشروع / البحث #${idx + 1}</strong>
            ${
              uiState.inputs.projects.length > 1
                ? `<button type="button" class="btn btn-ghost btn-sm" data-remove-project="${idx}" aria-label="حذف المشروع ${idx + 1}">✕ حذف</button>`
                : ''
            }
          </div>
          <div class="spc-fields">
            <div class="af-field">
              <label for="proj-title-${idx}">عنوان المشروع، دورك، والأدوات (Tech Stack)</label>
              <input type="text" id="proj-title-${idx}" class="af-select" dir="auto" data-proj-field="titleAndTools" data-proj-idx="${idx}" placeholder="مثال: 5-DOF Prosthetic Hand — STM32H7, sEMG, FreeRTOS, SolidWorks" value="${escapeHtml(pr.titleAndTools)}" />
            </div>
            <div class="af-field">
              <label for="proj-prob-${idx}">المشكلة التقنية التي واجهتها وعالجتها</label>
              <input type="text" id="proj-prob-${idx}" class="af-select" dir="auto" data-proj-field="problem" data-proj-idx="${idx}" placeholder="مثال: ارتفاع زمن الاستجابة (>150 ms) وانزلاق العجلات في SLAM" value="${escapeHtml(pr.problem)}" />
            </div>
            <div class="af-field">
              <label for="proj-res-${idx}">النتيجة المقاسة بالأرقام (Quantified Outcome)</label>
              <input type="text" id="proj-res-${idx}" class="af-select" dir="auto" data-proj-field="result" data-proj-idx="${idx}" placeholder="مثال: دقة 93.2% بزمن استجابة 36 ms وخفض الوزن 27%" value="${escapeHtml(pr.result)}" />
            </div>
            <div class="af-field">
              <label for="proj-q-${idx}">السؤال البحثي أو الدافع الذي فتحه المشروع للماجستير</label>
              <input type="text" id="proj-q-${idx}" class="af-select" dir="auto" data-proj-field="researchQuestion" data-proj-idx="${idx}" placeholder="مثال: معالجة انحراف الإشارات الحيوية بمرور الوقت عبر خوارزميات متكيفة" value="${escapeHtml(pr.researchQuestion)}" />
            </div>
          </div>
        </div>
      `
    )
    .join('');

  return `
    <div class="sop-col-inputs">
      <!-- 1. CV Source Card -->
      <section class="cv-card">
        <div class="cv-card-head">
          <div>
            <h2>1️⃣ بيانات الـ CV (السيرة الذاتية)</h2>
            <p>يُستخدم كمصدر حقائق فقط — لن يتم اختراع أي مهارة أو رقم غير موجود فيه.</p>
          </div>
          <span class="count-pill ltr-text" id="sop-cv-wc-pill">${cvWords} words</span>
        </div>

        ${
          hasStoredCv
            ? `<button type="button" class="btn btn-secondary btn-sm sop-import-cv-btn" id="sop-import-stored-cv-btn">
                📥 استيراد الـ CV المحفوظ من فاحص الـ CV (${Engine ? Engine.countWords(savedCv.cvText) : 0} كلمة)
              </button>`
            : ''
        }

        <div class="sop-cv-actions-row">
          <label class="btn btn-ghost btn-sm" style="cursor:pointer;">
            📄 رفع PDF محلياً
            <input type="file" id="sop-cv-pdf-input" accept=".pdf,application/pdf" class="sr-only" />
          </label>
          <button type="button" class="btn btn-ghost btn-sm" id="sop-toggle-cv-preview-btn">
            ${uiState.showCvPreview ? 'إخفاء نص الـ CV ▲' : 'عرض / لصق نص الـ CV ▼'}
          </button>
        </div>

        ${
          uiState.showCvPreview || (!hasStoredCv && !uiState.inputs.cvText)
            ? `<textarea
                id="sop-cv-textarea"
                class="cv-textarea ltr-text"
                style="min-height:130px;"
                placeholder="Paste your CV text here or import it with 1 click from CV Matcher..."
              >${escapeHtml(uiState.inputs.cvText)}</textarea>`
            : ''
        }
      </section>

      <!-- 2. Structured Projects Builder -->
      <section class="cv-card">
        <div class="cv-card-head">
          <div>
            <h2>2️⃣ أقوى 2–3 مشاريع / أبحاث (قلب الخطاب)</h2>
            <p>أدخل تفاصيل مشروع التخرج وأبرز مشاريع الميكاترونيكس بالأرقام (Google XYZ).</p>
          </div>
          ${
            uiState.inputs.projects.length < 4
              ? '<button type="button" class="btn btn-secondary btn-sm" id="sop-add-project-btn">+ إضافة مشروع</button>'
              : ''
          }
        </div>
        <div class="sop-projects-stack">
          ${projectCardsHtml}
        </div>
      </section>

      <!-- 3. Program Fit, Goals & Special Notes -->
      <section class="cv-card">
        <div class="cv-card-head">
          <div>
            <h2>3️⃣ توافق الجامعة والأهداف المستقبلية</h2>
            <p>اجتز اختبار Find-and-Replace بأسماء مختبرات ومقررات حقيقية.</p>
          </div>
        </div>

        <div class="af-field">
          <label for="sop-profs-input">🏛️ أسماء الدكاترة / المعامل / المقررات المستهدفة</label>
          <textarea
            id="sop-profs-input"
            class="notes-textarea"
            dir="auto"
            style="min-height:80px;"
            placeholder="اذكر 2–3 دكاترة أو معامل حقيقية أو مقررات محددة — لو سبتها فاضية هنحطلك مكانها [PLACEHOLDER] بدون اختراع أسماء."
          >${escapeHtml(uiState.inputs.targetProfessorsLabs)}</textarea>
        </div>

        <div class="af-field">
          <label for="sop-goals-input">🎯 أهدافك بعد التخرج (قصيرة وطويلة المدى)</label>
          <textarea
            id="sop-goals-input"
            class="notes-textarea"
            dir="auto"
            style="min-height:76px;"
            placeholder="مثال: المدى القصير (نشر بحث في ICRA/IROS أو مهندس R&D في الروبوتات) — المدى الطويل (قيادة تطوير أنظمة الأتمتة والروبوتات الصناعية)."
          >${escapeHtml(uiState.inputs.postGradGoals)}</textarea>
        </div>

        <div class="af-field">
          <label for="sop-notes-input">💡 ملاحظات إضافية (اختياري — مثلاً: شرح فجوة GPA أو معيار قيادة لمنحة)</label>
          <textarea
            id="sop-notes-input"
            class="notes-textarea"
            dir="auto"
            style="min-height:66px;"
            placeholder="اختياري: أي نقطة إضافية تريد إبرازها بشكل موضوعي بدون تبرير عاطفي..."
          >${escapeHtml(uiState.inputs.specialNotes)}</textarea>
        </div>
      </section>
    </div>
  `;
}

function renderLeftStudioColumn(cfg) {
  const Engine = getEngine();
  const docSpec = cfg.docSpec;
  const budgets = Engine.calculateSectionWordBudgets(docSpec, uiState.wordLimit);
  const byok = getBYOKConfig();
  const stats = Engine.analyzeDraftStats(uiState.draftText, uiState.wordLimit);

  // Proportional Blueprint Bar + Word Budget List
  const barHtml = budgets
    .map((b, idx) => {
      const color = SECTION_BAR_COLORS[idx % SECTION_BAR_COLORS.length];
      return `<div class="prop-bar-segment" style="width:${b.target_percent}%;background:${color};" title="${escapeHtml(b.name_ar)} (~${b.allocatedWords} كلمة)"><span>${b.target_percent}%</span></div>`;
    })
    .join('');

  const budgetRowsHtml = budgets
    .map((b, idx) => {
      const color = SECTION_BAR_COLORS[idx % SECTION_BAR_COLORS.length];
      return `
        <details class="sop-budget-item">
          <summary>
            <span class="sbi-main">
              <span class="prop-legend-dot" style="background:${color};"></span>
              <span>${b.order}. ${escapeHtml(b.name_ar)}</span>
            </span>
            <span class="sbi-words ltr-text">~${b.allocatedWords} كلمة (${b.target_percent}%)</span>
          </summary>
          <p class="sbi-tip">${escapeHtml(b.guidance_ar)}</p>
        </details>
      `;
    })
    .join('');

  const warningsHtml =
    uiState.readinessWarningsAr.length > 0
      ? `<div class="sop-warnings-box">
          <strong>⚠️ تنبيهات سريعة لتحسين جودة النتيجة:</strong>
          <ul>${uiState.readinessWarningsAr.map((w) => `<li>${escapeHtml(w)}</li>`).join('')}</ul>
        </div>`
      : '';

  // Generation Mode Body (Tab A Free Prompt vs Tab B BYOK Gemini)
  const genBodyHtml =
    uiState.genMode === 'prompt'
      ? `
        <div class="sop-gen-panel">
          <p class="sop-gen-intro">
            ولّد برومبت هندسي كامل ومضبوط بدقة على معايير <strong>${escapeHtml(docSpec.name_en)}</strong> (حد ${uiState.wordLimit} كلمة + أوزان الأقسام + منع الكليشيهات والاختلاق) ثم انسخه إلى Gemini أو ChatGPT مجاناً 100%.
          </p>
          <div class="sop-gen-actions">
            <button type="button" class="btn btn-primary" id="sop-build-prompt-btn">
              ⚡ ولّد البرومبت الهندسي بالمقاس
            </button>
            ${
              uiState.generatedPrompt
                ? `<button type="button" class="btn btn-secondary" id="sop-copy-prompt-btn">📋 نسخ البرومبت</button>`
                : ''
            }
          </div>

          ${warningsHtml}

          ${
            uiState.generatedPrompt
              ? `
                <div class="sop-prompt-output-wrap">
                  <div class="sop-prompt-out-head">
                    <span>البرومبت الجاهز للنسخ (English Prompt)</span>
                    <span class="count-pill ltr-text">${uiState.generatedPrompt.length} chars</span>
                  </div>
                  <pre class="sop-prompt-pre ltr-text" id="sop-prompt-output">${escapeHtml(uiState.generatedPrompt)}</pre>
                  <div class="sop-external-ai-row">
                    <span>افتح مساعدك المفضل والصق البرومبت ثم انقل الناتج للمحرر بالأسفل:</span>
                    <div style="display:inline-flex;gap:8px;flex-wrap:wrap;">
                      <a href="https://gemini.google.com/" target="_blank" rel="noopener noreferrer" class="btn btn-ghost btn-sm">Gemini ↗</a>
                      <a href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer" class="btn btn-ghost btn-sm">ChatGPT ↗</a>
                    </div>
                  </div>
                </div>
              `
              : ''
          }
        </div>
      `
      : `
        <div class="sop-gen-panel">
          <div class="cv-status-banner cv-status-info">
            🔒 <strong>أمان كامل (BYOK):</strong> مفتاح <span class="ltr-text">GEMINI_API_KEY</span> يُرسل مباشرة من متصفحك إلى خوادم Google الرسمية فقط ولا يمر عبر أي سيرفر وسيط.
            <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer" class="inline-scholar-link" style="margin-inline-start:6px;">احصل على مفتاح مجاني من Google AI Studio ↗</a>
          </div>

          <div class="sop-byok-grid">
            <div class="af-field" style="flex:1.5;min-width:210px;">
              <label for="sop-byok-key">مفتاح Google Gemini API</label>
              <div class="sop-key-input-wrap">
                <input
                  type="${uiState.showApiKey ? 'text' : 'password'}"
                  id="sop-byok-key"
                  class="af-select ltr-text"
                  placeholder="AIzaSy..."
                  autocomplete="off"
                  value="${escapeHtml(byok.apiKey)}"
                />
                <button type="button" class="btn btn-ghost btn-sm" id="sop-toggle-key-vis-btn" title="إظهار / إخفاء المفتاح">
                  ${uiState.showApiKey ? '🙈' : '👁️'}
                </button>
              </div>
            </div>

            <div class="af-field" style="flex:0.8;min-width:155px;">
              <label for="sop-byok-model">نموذج Gemini</label>
              <select id="sop-byok-model" class="af-select ltr-text">
                <option value="gemini-3.5-flash-lite" ${byok.model === 'gemini-3.5-flash-lite' ? 'selected' : ''}>gemini-3.5-flash-lite (سريع ومجاني — الافتراضي)</option>
                <option value="gemini-helium" ${byok.model === 'gemini-helium' ? 'selected' : ''}>gemini-helium (جودة أعلى للكتابة — مجاني)</option>
                <option value="gemini-3.8-flash" ${byok.model === 'gemini-3.8-flash' ? 'selected' : ''}>gemini-3.8-flash (متوازن — مجاني)</option>
              </select>
            </div>
          </div>

          <div class="sop-byok-options-row">
            <label class="wf-check-row">
              <input type="checkbox" id="sop-byok-persist" ${byok.persist ? 'checked' : ''} />
              <span>احفظ المفتاح محلياً في متصفحي فقط (localStorage)</span>
            </label>
            <button type="button" class="btn btn-ghost btn-sm cv-clear-btn" id="sop-clear-byok-btn">🗑️ مسح المفتاح</button>
          </div>

          ${uiState.aiErrorAr ? `<div class="cv-status-banner cv-status-error">${escapeHtml(uiState.aiErrorAr)}</div>` : ''}

          <div class="sop-gen-actions">
            <button type="button" class="btn btn-primary" id="sop-run-byok-btn" ${uiState.isGeneratingAi ? 'disabled' : ''}>
              ${uiState.isGeneratingAi ? '⏳ جاري صياغة المسودة بواسطة Gemini...' : '🚀 اكتب المسودة الأولى الآن بـ Gemini'}
            </button>
          </div>
        </div>
      `;

  return `
    <div class="sop-col-studio">
      <!-- 1. Dynamic Section Word Budget Blueprint -->
      <section class="cv-card">
        <div class="cv-card-head">
          <div>
            <h2>📐 مخطط توزيع الكلمات (${uiState.wordLimit} كلمة — ${escapeHtml(docSpec.short_code)})</h2>
            <p>اضغط على أي قسم لعرض الإرشاد الهندسي المعتمد من معايير الكتابة.</p>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" id="sop-toggle-blueprint-btn">
            ${uiState.showBlueprint ? 'إخفاء ▲' : 'عرض ▼'}
          </button>
        </div>

        ${
          uiState.showBlueprint
            ? `
              <div class="prop-bar-track" style="margin:4px 0 6px;" aria-label="توزيع أوزان أقسام الخطاب">${barHtml}</div>
              <div class="sop-budget-list">${budgetRowsHtml}</div>
            `
            : ''
        }
      </section>

      <!-- 2. Dual Generation Mode -->
      <section class="cv-card">
        <div class="sop-gen-tabs" role="tablist" aria-label="وضع توليد الخطاب">
          <button
            type="button"
            role="tab"
            aria-selected="${uiState.genMode === 'prompt' ? 'true' : 'false'}"
            class="sop-gen-tab-btn ${uiState.genMode === 'prompt' ? 'is-active' : ''}"
            data-gen-mode="prompt"
          >
            ✨ وضع البرومبت الاحترافي (مجاني 100%)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected="${uiState.genMode === 'byok' ? 'true' : 'false'}"
            class="sop-gen-tab-btn ${uiState.genMode === 'byok' ? 'is-active' : ''}"
            data-gen-mode="byok"
          >
            🤖 التوليد المباشر (BYOK Gemini API)
          </button>
        </div>

        ${genBodyHtml}
      </section>

      <!-- 3. Live Academic Draft Editor (LTR) -->
      <section class="cv-card sop-editor-card">
        <div class="sop-editor-head">
          <div>
            <h2>📝 محرر المسودة الحي (Live Draft Editor)</h2>
            <span class="save-indicator" id="sop-autosave-indicator">تم الحفظ تلقائياً ✓</span>
          </div>
          <div class="sop-editor-actions">
            <button type="button" class="btn btn-secondary btn-sm" id="sop-copy-draft-btn">📋 نسخ النص</button>
            <button type="button" class="btn btn-primary btn-sm" id="sop-save-draft-btn">💾 حفظ المسودة</button>
            <button type="button" class="btn btn-ghost btn-sm" id="sop-clear-draft-btn">🗑️ تفريغ</button>
          </div>
        </div>

        <div class="sop-editor-stats-bar">
          <span class="sop-word-pill sop-wc-${stats.limitStatus}" id="sop-live-stats-pill">
            <span class="ltr-text">${stats.wordCount} / ${stats.targetWordLimit}</span> كلمة — ${escapeHtml(stats.statusLabelAr)}
          </span>
          <span class="count-pill" id="sop-live-meta-counts">${stats.paragraphCount} فقرة · ~${stats.estimatedPages} صفحة</span>
        </div>

        <textarea
          id="sop-draft-editor"
          class="sop-draft-textarea"
          dir="ltr"
          lang="en"
          spellcheck="true"
          placeholder="Start drafting your ${escapeHtml(docSpec.name_en)} here, or paste the output from Gemini / ChatGPT after copying the tailored prompt above..."
        >${escapeHtml(uiState.draftText)}</textarea>

        <!-- Dedicated Phase 11 Extension Slot (Automated Red-Flag Rubric Checker + .docx/PDF Export) -->
        <div
          id="sop-phase11-tools-slot"
          class="sop-phase11-slot"
          data-scholarship-id="${escapeHtml(uiState.scholarshipId)}"
          data-doc-type="${escapeHtml(uiState.docType)}"
          data-word-limit="${uiState.wordLimit}"
          data-word-count="${stats.wordCount}"
        ></div>
      </section>
    </div>
  `;
}

function renderFullView() {
  if (!activeMountEl || !activeContext || !cachedStandards) return;
  const cfg = getResolvedConfig();
  if (!cfg) return;

  const hasCurrentSaved = Boolean(getSOPDraft(currentDraftKey()));

  activeMountEl.innerHTML = `
    <div class="container page-enter sop-studio-page">
      <!-- Breadcrumbs -->
      <div class="breadcrumb-bar">
        <nav class="breadcrumbs" aria-label="مسار التصفح">
          <a href="#/">الرئيسية</a>
          <span aria-hidden="true">‹</span>
          <span class="crumb-current">استوديو كتابة الخطابات الأكاديمية</span>
        </nav>
        <a href="#/" class="btn btn-ghost btn-sm">→ العودة للرئيسية</a>
      </div>

      <!-- Studio Hero & Saved Drafts Bar -->
      <section class="analysis-hero">
        <div>
          <h1>✍️ استوديو كتابة الخطابات الأكاديمية (SOP / LOM / LOI)</h1>
          <p class="analysis-hero-sub">جهّز خطاباتك الـ 6 بالمقاس لكل منحة وفق معايير MIT CommKit و WriteIvy و DAAD — بدون اختلاق أي معلومة.</p>
        </div>
        <div class="home-hero-meta">
          <button type="button" class="btn btn-primary btn-sm" id="sop-load-demo-btn">
            🧪 جرّب ببيانات ميكاترونيكس تجريبية
          </button>
          <div class="sop-drafts-switcher">
            <select id="sop-saved-drafts-select" class="af-select sop-drafts-select" aria-label="التبديل بين المسودات المحفوظة">
              ${buildSavedDraftsOptionsHtml()}
            </select>
            <button
              type="button"
              class="btn btn-ghost btn-sm cv-clear-btn"
              id="sop-delete-draft-btn"
              title="حذف المسودة الحالية"
              ${hasCurrentSaved ? '' : 'disabled'}
            >
              🗑️
            </button>
          </div>
        </div>
      </section>

      <!-- Step 1: Target Scholarship & 6-Document Selector -->
      ${renderTopConfigurationCard(cfg)}

      <!-- Step 2: 2-Column Interactive Studio Workspace -->
      <section class="sop-workspace-grid" aria-label="مساحة عمل استوديو الخطابات">
        ${renderRightInputsColumn()}
        ${renderLeftStudioColumn(cfg)}
      </section>
    </div>
  `;

  bindStudioEvents(cfg);

  // Mount Phase 11 Live Rubric Checker & Academic Exporter inside dedicated slot
  const phase11Slot = document.getElementById('sop-phase11-tools-slot');
  if (phase11Slot && typeof window !== 'undefined' && window.ScholarshipsSOPToolsUI) {
    window.ScholarshipsSOPToolsUI.mount(phase11Slot, buildPhase11Context(cfg));
  }
}

/* ==========================================================================
   Event Wiring
   ========================================================================== */

function bindStudioEvents(cfg) {
  if (!activeMountEl || !activeContext) return;
  const Engine = getEngine();

  // Demo Button
  document.getElementById('sop-load-demo-btn')?.addEventListener('click', () => {
    if (!Engine) return;
    // If on custom target, default demo to KAUST so user sees real scholarship intelligence
    if (uiState.scholarshipId === 'custom' && activeContext.scholarshipsById?.has('sa-kaust-ms-phd')) {
      applySelectionAndRestoreDraft('sa-kaust-ms-phd', 'sop');
    }
    const demo = Engine.DEMO_SOP_INPUTS;
    uiState.degreeLevel = demo.degreeLevel;
    uiState.inputs = {
      ...uiState.inputs,
      cvText: demo.cvText,
      projects: demo.projects.map((p) => ({ ...p })),
      targetProfessorsLabs: demo.targetProfessorsLabs,
      postGradGoals: demo.postGradGoals,
      specialNotes: demo.specialNotes,
    };
    uiState.showCvPreview = true;
    persistCurrentDraft(true);
    renderFullView();
    activeContext.showToast?.('تم تحميل بيانات ومشاريع الميكاترونيكس التجريبية 🧪');
  });

  // Saved Drafts Switcher
  document.getElementById('sop-saved-drafts-select')?.addEventListener('change', (e) => {
    const key = e.target.value;
    if (!key) return;
    const d = getSOPDraft(key);
    if (!d) return;
    applySelectionAndRestoreDraft(d.scholarshipId, d.docType);
    renderFullView();
    activeContext.showToast?.(`تم فتح مسودة: ${d.scholarshipTitle}`);
  });

  document.getElementById('sop-delete-draft-btn')?.addEventListener('click', () => {
    const key = currentDraftKey();
    deleteSOPDraft(key);
    uiState.draftText = '';
    renderFullView();
    activeContext.showToast?.('تم حذف المسودة الحالية 🗑️');
  });

  // Searchable Scholarship Selector
  document.getElementById('sop-scholarship-search')?.addEventListener('input', (e) => {
    uiState.scholarshipSearch = e.target.value;
    const sel = document.getElementById('sop-scholarship-select');
    if (sel) sel.innerHTML = buildScholarshipOptionsHtml(uiState.scholarshipSearch);
  });

  document.getElementById('sop-scholarship-select')?.addEventListener('change', (e) => {
    const nextId = e.target.value;
    applySelectionAndRestoreDraft(nextId, null);
    renderFullView();
  });

  // Custom University/Program Inputs
  document.getElementById('sop-custom-univ')?.addEventListener('input', (e) => {
    uiState.inputs.customUniversityName = e.target.value;
    updateLiveEditorStatsUi();
    scheduleAutoSave();
  });
  document.getElementById('sop-custom-prog')?.addEventListener('input', (e) => {
    uiState.inputs.customProgramName = e.target.value;
    updateLiveEditorStatsUi();
    scheduleAutoSave();
  });

  // 6 Document Type Selectors (and secondary doc buttons)
  activeMountEl.querySelectorAll('[data-pick-doc]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextDoc = btn.dataset.pickDoc;
      if (!nextDoc || nextDoc === uiState.docType) return;
      applySelectionAndRestoreDraft(uiState.scholarshipId, nextDoc);
      renderFullView();
    });
  });

  // Degree Level Toggle
  activeMountEl.querySelectorAll('[data-degree-level]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.degreeLevel;
      if (next === uiState.degreeLevel) return;
      uiState.degreeLevel = next;
      scheduleAutoSave();
      renderFullView();
    });
  });

  // Editable Word Limit
  document.getElementById('sop-word-limit-input')?.addEventListener('change', (e) => {
    const val = parseInt(e.target.value, 10);
    if (!Number.isNaN(val) && val >= 100 && val <= 3000) {
      uiState.wordLimit = val;
      scheduleAutoSave();
      renderFullView();
    }
  });
  document.getElementById('sop-reset-wordlimit-btn')?.addEventListener('click', () => {
    uiState.wordLimit = cfg.targetWordLimit;
    scheduleAutoSave();
    renderFullView();
  });

  // Right Column: Import Saved CV, Upload PDF, Paste CV
  document.getElementById('sop-import-stored-cv-btn')?.addEventListener('click', () => {
    const saved = getCVProfile();
    if (!saved?.cvText) return;
    uiState.inputs.cvText = saved.cvText;
    uiState.showCvPreview = true;
    scheduleAutoSave();
    renderFullView();
    activeContext.showToast?.('تم استيراد الـ CV المحفوظ بنجاح 📥');
  });

  document.getElementById('sop-cv-pdf-input')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await extractTextFromPdfLocal(file);
      if (text.length < 80) {
        activeContext.showToast?.('⚠️ ملف PDF يبدو مصوّراً (Image-Only) — يرجى لصق النص يدوياً');
      } else {
        uiState.inputs.cvText = text;
        uiState.showCvPreview = true;
        scheduleAutoSave();
        renderFullView();
        activeContext.showToast?.(`تم استخراج الـ CV من «${file.name}» محلياً ✅`);
      }
    } catch (err) {
      console.error('SOP Studio PDF read error:', err);
      activeContext.showToast?.('تعذر قراءة ملف PDF — جرّب لصق نص الـ CV مباشرة');
    }
  });

  document.getElementById('sop-toggle-cv-preview-btn')?.addEventListener('click', () => {
    uiState.showCvPreview = !uiState.showCvPreview;
    renderFullView();
  });

  document.getElementById('sop-cv-textarea')?.addEventListener('input', (e) => {
    uiState.inputs.cvText = e.target.value;
    const pill = document.getElementById('sop-cv-wc-pill');
    if (pill && Engine) pill.textContent = `${Engine.countWords(e.target.value)} words`;
    scheduleAutoSave();
  });

  // Structured Projects Builder
  document.getElementById('sop-add-project-btn')?.addEventListener('click', () => {
    if (uiState.inputs.projects.length >= 4) return;
    uiState.inputs.projects.push(createEmptyProject());
    renderFullView();
  });

  activeMountEl.querySelectorAll('[data-remove-project]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.removeProject);
      if (uiState.inputs.projects.length <= 1 || Number.isNaN(idx)) return;
      uiState.inputs.projects.splice(idx, 1);
      scheduleAutoSave();
      renderFullView();
    });
  });

  activeMountEl.querySelectorAll('[data-proj-field]').forEach((input) => {
    input.addEventListener('input', () => {
      const idx = Number(input.dataset.projIdx);
      const field = input.dataset.projField;
      if (uiState.inputs.projects[idx]) {
        uiState.inputs.projects[idx][field] = input.value;
        scheduleAutoSave();
      }
    });
  });

  document.getElementById('sop-profs-input')?.addEventListener('input', (e) => {
    uiState.inputs.targetProfessorsLabs = e.target.value;
    updateLiveEditorStatsUi();
    scheduleAutoSave();
  });
  document.getElementById('sop-goals-input')?.addEventListener('input', (e) => {
    uiState.inputs.postGradGoals = e.target.value;
    scheduleAutoSave();
  });
  document.getElementById('sop-notes-input')?.addEventListener('input', (e) => {
    uiState.inputs.specialNotes = e.target.value;
    scheduleAutoSave();
  });

  // Left Column: Blueprint Collapse & Dual Generation Mode Tabs
  document.getElementById('sop-toggle-blueprint-btn')?.addEventListener('click', () => {
    uiState.showBlueprint = !uiState.showBlueprint;
    renderFullView();
  });

  activeMountEl.querySelectorAll('[data-gen-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.genMode;
      if (next === uiState.genMode) return;
      uiState.genMode = next;
      uiState.aiErrorAr = '';
      renderFullView();
    });
  });

  // Tab A: Build Master Prompt & Copy
  document.getElementById('sop-build-prompt-btn')?.addEventListener('click', () => {
    if (!Engine) return;
    const built = Engine.buildMasterPrompt(
      {
        degreeLevel: uiState.degreeLevel,
        wordLimit: uiState.wordLimit,
        ...uiState.inputs,
      },
      cfg.docSpec,
      cfg.scholarshipContext
    );
    uiState.generatedPrompt = built.prompt;
    uiState.readinessWarningsAr = built.readinessWarningsAr;
    persistCurrentDraft(true);
    renderFullView();
    activeContext.showToast?.('تم توليد البرومبت الهندسي بالمقاس ⚡');
  });

  document.getElementById('sop-copy-prompt-btn')?.addEventListener('click', async () => {
    if (!uiState.generatedPrompt) return;
    const ok = await copyTextToClipboard(uiState.generatedPrompt);
    if (ok) {
      activeContext.showToast?.('تم نسخ البرومبت الاحترافي بنجاح 📋');
    } else {
      activeContext.showToast?.('تعذر النسخ التلقائي — يمكنك التحديد والنسخ يدوياً');
    }
  });

  // Tab B: BYOK Gemini Controls
  const saveByokInputs = () => {
    const keyVal = document.getElementById('sop-byok-key')?.value || '';
    const modelVal = document.getElementById('sop-byok-model')?.value || 'gemini-3.5-flash-lite';
    const persistVal = Boolean(document.getElementById('sop-byok-persist')?.checked);
    saveBYOKConfig({ apiKey: keyVal, model: modelVal, persist: persistVal });
  };

  document.getElementById('sop-byok-key')?.addEventListener('input', saveByokInputs);
  document.getElementById('sop-byok-model')?.addEventListener('change', saveByokInputs);
  document.getElementById('sop-byok-persist')?.addEventListener('change', saveByokInputs);

  document.getElementById('sop-toggle-key-vis-btn')?.addEventListener('click', () => {
    saveByokInputs();
    uiState.showApiKey = !uiState.showApiKey;
    renderFullView();
  });

  document.getElementById('sop-clear-byok-btn')?.addEventListener('click', () => {
    clearBYOKConfig();
    uiState.aiErrorAr = '';
    renderFullView();
    activeContext.showToast?.('تم مسح مفتاح Gemini API من متصفحك 🗑️');
  });

  document.getElementById('sop-run-byok-btn')?.addEventListener('click', async () => {
    if (!Engine) return;
    saveByokInputs();
    const byok = getBYOKConfig();
    if (!byok.apiKey) {
      uiState.aiErrorAr =
        '⚠️ يرجى إدخال مفتاح Google Gemini API أولاً (أو التبديل إلى وضع البرومبت الاحترافي المجاني 100% بدون مفتاح).';
      renderFullView();
      return;
    }

    const built = Engine.buildMasterPrompt(
      {
        degreeLevel: uiState.degreeLevel,
        wordLimit: uiState.wordLimit,
        ...uiState.inputs,
      },
      cfg.docSpec,
      cfg.scholarshipContext
    );
    uiState.generatedPrompt = built.prompt;
    uiState.readinessWarningsAr = built.readinessWarningsAr;
    uiState.isGeneratingAi = true;
    uiState.aiErrorAr = '';
    renderFullView();

    try {
      const draft = await callGeminiBYOK(byok.apiKey, byok.model, built.prompt);
      uiState.draftText = draft;
      uiState.isGeneratingAi = false;
      persistCurrentDraft(true);
      renderFullView();
      activeContext.showToast?.('تم توليد المسودة الأولى وإدراجها في المحرر 🚀');
      requestAnimationFrame(() => {
        document.getElementById('sop-draft-editor')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    } catch (err) {
      uiState.isGeneratingAi = false;
      uiState.aiErrorAr = err?.message || 'حدث خطأ أثناء الاتصال بـ Gemini API.';
      renderFullView();
    }
  });

  // Live Draft Editor (Synchronous stats update + debounced auto-save without losing cursor focus)
  document.getElementById('sop-draft-editor')?.addEventListener('input', (e) => {
    uiState.draftText = e.target.value;
    updateLiveEditorStatsUi();
    scheduleAutoSave();
  });

  document.getElementById('sop-copy-draft-btn')?.addEventListener('click', async () => {
    if (!uiState.draftText.trim()) {
      activeContext.showToast?.('المحرر فارغ حالياً — اكتب أو الصق مسودتك أولاً');
      return;
    }
    const ok = await copyTextToClipboard(uiState.draftText);
    activeContext.showToast?.(ok ? 'تم نسخ نص الخطاب بنجاح 📋' : 'تعذر النسخ التلقائي');
  });

  document.getElementById('sop-save-draft-btn')?.addEventListener('click', () => {
    persistCurrentDraft(false);
  });

  document.getElementById('sop-clear-draft-btn')?.addEventListener('click', () => {
    uiState.draftText = '';
    const ed = document.getElementById('sop-draft-editor');
    if (ed) ed.value = '';
    updateLiveEditorStatsUi();
    scheduleAutoSave();
    activeContext.showToast?.('تم تفريغ نص المسودة 🗑️');
  });
}

/* ==========================================================================
   Public Module API
   ========================================================================== */

export const ScholarshipsSOPStudio = {
  getStudioContext() {
    return buildPhase11Context();
  },
  async render(containerEl, context) {
    const token = ++renderSeq;
    activeMountEl = containerEl;
    activeContext = context;

    if (!cachedStandards) {
      containerEl.innerHTML = `
        <div class="container">
          <div class="loading-state">
            <div class="spinner" aria-hidden="true"></div>
            <p>جاري تجهيز استوديو كتابة الخطابات ومعايير الكتابة العالمية...</p>
          </div>
        </div>
      `;
    }

    try {
      await ensureWritingStandards();
      if (token !== renderSeq) return;

      if (context?.scholarshipIdParam) {
        applySelectionAndRestoreDraft(context.scholarshipIdParam, context.docTypeParam || null);
      } else if (context?.docTypeParam) {
        applySelectionAndRestoreDraft(uiState.scholarshipId, context.docTypeParam);
      } else {
        // Initialize cleanly on first visit
        applySelectionAndRestoreDraft(uiState.scholarshipId, uiState.docType);
      }

      renderFullView();
    } catch (err) {
      console.error('Failed to load writing_standards.json for SOP Studio:', err);
      if (token !== renderSeq) return;
      containerEl.innerHTML = `
        <div class="container">
          <div class="empty-state-box" style="margin-top:36px;">
            <span class="empty-state-icon">⚠️</span>
            <h3>تعذر تحميل معايير كتابة الخطابات</h3>
            <p>تحقق من الاتصال بالخادم المحلي ثم أعد المحاولة.</p>
          </div>
        </div>
      `;
    }
  },
};

if (typeof window !== 'undefined') {
  window.ScholarshipsSOPStudio = ScholarshipsSOPStudio;
}
