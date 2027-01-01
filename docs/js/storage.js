/**
 * storage.js — Persistent localStorage layer for Theme & Personal Scholarship Tracker
 */

const THEME_KEY = 'scholarships_app_theme';
const TRACKER_KEY = 'scholarships_app_tracker_v1';
const ROADMAP_KEY = 'scholarships_app_prep_roadmap_v1';
const CV_PROFILE_KEY = 'scholarships_app_cv_profile_v1';
const SOP_DRAFTS_KEY = 'scholarships_app_sop_drafts_v1';
const BYOK_KEY = 'scholarships_app_byok_v1';
const HOME_UNIVERSITY_KEY = 'scholarships_app_home_university_v1';

// In-memory session fallback when user chooses NOT to persist Gemini API key in localStorage
let sessionByokConfig = null;

export const TRACKER_STATUSES = [
  { id: 'none', label: 'غير متابع', shortLabel: 'غير متابع' },
  { id: 'interested', label: '⭐ مهتم', shortLabel: '⭐ مهتم' },
  { id: 'preparing', label: '📝 بجهّز الأوراق', shortLabel: '📝 بجهّز الأوراق' },
  { id: 'applied', label: '✅ تم التقديم', shortLabel: '✅ تم التقديم' },
];

const VALID_STATUS_IDS = new Set(TRACKER_STATUSES.map((s) => s.id));

/* ---------- Theme Persistence ---------- */

export function getTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === 'light' || saved === 'dark' ? saved : 'dark';
  } catch {
    return 'dark';
  }
}

export function setTheme(theme) {
  const next = theme === 'light' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch {
    // Ignore storage quota or privacy-mode errors gracefully
  }
  return next;
}

export function toggleTheme() {
  return setTheme(getTheme() === 'dark' ? 'light' : 'dark');
}

/* ---------- Tracker Persistence ---------- */

function readTrackerStore() {
  try {
    const raw = localStorage.getItem(TRACKER_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeTrackerStore(store) {
  try {
    localStorage.setItem(TRACKER_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage errors gracefully
  }
}

function normalizeEntry(entry) {
  if (!entry || typeof entry !== 'object') {
    return { status: 'none', checkedDocs: [], notes: '', updatedAt: null };
  }
  const status = VALID_STATUS_IDS.has(entry.status) ? entry.status : 'none';
  const checkedDocs = Array.isArray(entry.checkedDocs)
    ? Array.from(new Set(entry.checkedDocs.filter((x) => typeof x === 'string')))
    : [];
  const notes = typeof entry.notes === 'string' ? entry.notes : '';
  const updatedAt = typeof entry.updatedAt === 'string' ? entry.updatedAt : null;
  return { status, checkedDocs, notes, updatedAt };
}

function pruneIfEmpty(store, scholarshipId) {
  const entry = store[scholarshipId];
  if (!entry) return;
  if (entry.status === 'none' && entry.checkedDocs.length === 0 && entry.notes.trim() === '') {
    delete store[scholarshipId];
  }
}

export function getAllTrackerEntries() {
  const store = readTrackerStore();
  const normalized = {};
  for (const [id, raw] of Object.entries(store)) {
    normalized[id] = normalizeEntry(raw);
  }
  return normalized;
}

export function getTrackerEntry(scholarshipId) {
  const store = readTrackerStore();
  return normalizeEntry(store[scholarshipId]);
}

export function setTrackerStatus(scholarshipId, status) {
  if (!VALID_STATUS_IDS.has(status)) return getTrackerEntry(scholarshipId);
  const store = readTrackerStore();
  const current = normalizeEntry(store[scholarshipId]);
  current.status = status;
  current.updatedAt = new Date().toISOString();
  store[scholarshipId] = current;
  pruneIfEmpty(store, scholarshipId);
  writeTrackerStore(store);
  return current;
}

export function toggleDocumentCheck(scholarshipId, docLabel, checked) {
  const store = readTrackerStore();
  const current = normalizeEntry(store[scholarshipId]);
  const set = new Set(current.checkedDocs);
  if (checked) {
    set.add(docLabel);
  } else {
    set.delete(docLabel);
  }
  current.checkedDocs = Array.from(set);
  current.updatedAt = new Date().toISOString();
  store[scholarshipId] = current;
  pruneIfEmpty(store, scholarshipId);
  writeTrackerStore(store);
  return current;
}

export function setTrackerNotes(scholarshipId, notes) {
  const store = readTrackerStore();
  const current = normalizeEntry(store[scholarshipId]);
  current.notes = typeof notes === 'string' ? notes : '';
  current.updatedAt = new Date().toISOString();
  store[scholarshipId] = current;
  pruneIfEmpty(store, scholarshipId);
  writeTrackerStore(store);
  return current;
}

export function getTrackedCount(validIdsSet = null) {
  const entries = getAllTrackerEntries();
  let count = 0;
  for (const [id, entry] of Object.entries(entries)) {
    if (entry.status !== 'none' && (!validIdsSet || validIdsSet.has(id))) {
      count += 1;
    }
  }
  return count;
}

export function getDocumentProgress(scholarshipId, requiredDocuments = []) {
  const docs = Array.isArray(requiredDocuments) ? requiredDocuments : [];
  const total = docs.length;
  if (total === 0) return { completed: 0, total: 0, percent: 0 };
  const entry = getTrackerEntry(scholarshipId);
  const checkedSet = new Set(entry.checkedDocs);
  const completed = docs.filter((doc) => checkedSet.has(doc)).length;
  const percent = Math.round((completed / total) * 100);
  return { completed, total, percent };
}

/* ---------- 6-Month Prep Roadmap Persistence (Phase 8) ---------- */

export function getRoadmapCheckedIds() {
  try {
    const raw = localStorage.getItem(ROADMAP_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return Array.from(new Set(parsed.filter((x) => typeof x === 'string' && x.trim())));
  } catch {
    return [];
  }
}

export function toggleRoadmapStep(stepId, checked) {
  const set = new Set(getRoadmapCheckedIds());
  if (checked) {
    set.add(stepId);
  } else {
    set.delete(stepId);
  }
  const next = Array.from(set);
  try {
    localStorage.setItem(ROADMAP_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota or privacy-mode errors gracefully
  }
  return next;
}

export function resetRoadmapSteps() {
  try {
    localStorage.removeItem(ROADMAP_KEY);
  } catch {
    // Ignore storage errors gracefully
  }
  return [];
}

export function getRoadmapProgress(validStepIds = []) {
  const validList = Array.isArray(validStepIds) ? validStepIds : [];
  const total = validList.length;
  if (total === 0) return { completed: 0, total: 0, percent: 0 };
  const checkedSet = new Set(getRoadmapCheckedIds());
  const completed = validList.filter((id) => checkedSet.has(id)).length;
  const percent = Math.round((completed / total) * 100);
  return { completed, total, percent };
}

/* ---------- CV & Applicant Profile Persistence (Phase 9 & Phase 10 SOP Studio) ---------- */

const DEFAULT_CV_PROFILE = {
  applicantName: '',
  cvText: '',
  fileName: '',
  lastAnalyzedAt: null,
  gpaScale: '4.0', // '4.0' | 'percent' | 'egypt_grade'
  gpaValue: 3.0,
  gpa4Normalized: 3.0,
  englishType: 'none', // 'none' | 'ielts' | 'toefl'
  ieltsScore: null,
  toeflScore: null,
  hasMoi: false,
  hasGre: false,
  greQuant: null,
  hasResearchOrPubs: false,
  targetTrack: 'all',
  targetRegion: 'usa_canada_uk',
};

function normalizeCVProfile(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const validScales = new Set(['4.0', 'percent', 'egypt_grade']);
  const validEnglish = new Set(['none', 'ielts', 'toefl']);
  const validRegions = new Set(['usa_canada_uk', 'germany_europe', 'gulf_saudi_qatar', 'east_asia']);

  return {
    applicantName: typeof raw.applicantName === 'string' ? raw.applicantName : '',
    cvText: typeof raw.cvText === 'string' ? raw.cvText : '',
    fileName: typeof raw.fileName === 'string' ? raw.fileName : '',
    lastAnalyzedAt: typeof raw.lastAnalyzedAt === 'string' ? raw.lastAnalyzedAt : null,
    gpaScale: validScales.has(raw.gpaScale) ? raw.gpaScale : DEFAULT_CV_PROFILE.gpaScale,
    gpaValue: raw.gpaValue !== undefined && raw.gpaValue !== null ? raw.gpaValue : DEFAULT_CV_PROFILE.gpaValue,
    gpa4Normalized:
      typeof raw.gpa4Normalized === 'number' && !Number.isNaN(raw.gpa4Normalized)
        ? Math.max(0, Math.min(4, Math.round(raw.gpa4Normalized * 100) / 100))
        : DEFAULT_CV_PROFILE.gpa4Normalized,
    englishType: validEnglish.has(raw.englishType) ? raw.englishType : 'none',
    ieltsScore:
      typeof raw.ieltsScore === 'number' && !Number.isNaN(raw.ieltsScore) ? raw.ieltsScore : null,
    toeflScore:
      typeof raw.toeflScore === 'number' && !Number.isNaN(raw.toeflScore) ? raw.toeflScore : null,
    hasMoi: Boolean(raw.hasMoi),
    hasGre: Boolean(raw.hasGre),
    greQuant: typeof raw.greQuant === 'number' && !Number.isNaN(raw.greQuant) ? raw.greQuant : null,
    hasResearchOrPubs: Boolean(raw.hasResearchOrPubs),
    targetTrack: typeof raw.targetTrack === 'string' && raw.targetTrack.trim() ? raw.targetTrack : 'all',
    targetRegion: validRegions.has(raw.targetRegion) ? raw.targetRegion : 'usa_canada_uk',
  };
}

export function getCVProfile() {
  try {
    const raw = localStorage.getItem(CV_PROFILE_KEY);
    if (!raw) return null;
    return normalizeCVProfile(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveCVProfile(profileObj) {
  const existing = getCVProfile() || { ...DEFAULT_CV_PROFILE };
  const merged = normalizeCVProfile({ ...existing, ...profileObj });
  try {
    localStorage.setItem(CV_PROFILE_KEY, JSON.stringify(merged));
  } catch {
    // Ignore storage quota or privacy-mode errors gracefully
  }
  return merged;
}

export function clearCVProfile() {
  try {
    localStorage.removeItem(CV_PROFILE_KEY);
  } catch {
    // Ignore storage errors gracefully
  }
}

/* ---------- SOP Studio Multi-Draft Persistence (Phase 10) ---------- */

function readSOPDraftsStore() {
  try {
    const raw = localStorage.getItem(SOP_DRAFTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeSOPDraftsStore(store) {
  try {
    localStorage.setItem(SOP_DRAFTS_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function getSOPDrafts() {
  return readSOPDraftsStore();
}

export function getSOPDraft(draftKey) {
  if (!draftKey || typeof draftKey !== 'string') return null;
  const store = readSOPDraftsStore();
  return store[draftKey] || null;
}

export function saveSOPDraft(draftKey, draftObj) {
  if (!draftKey || typeof draftKey !== 'string' || !draftObj || typeof draftObj !== 'object') {
    return null;
  }
  const store = readSOPDraftsStore();
  const normalized = {
    draftKey,
    scholarshipId: draftObj.scholarshipId || 'custom',
    scholarshipTitle: typeof draftObj.scholarshipTitle === 'string' ? draftObj.scholarshipTitle : 'جامعة / برنامج مخصص',
    docType: typeof draftObj.docType === 'string' ? draftObj.docType : 'sop',
    degreeLevel: draftObj.degreeLevel === 'taught_msc' ? 'taught_msc' : 'research_phd',
    wordLimit: typeof draftObj.wordLimit === 'number' && draftObj.wordLimit > 0 ? Math.round(draftObj.wordLimit) : 850,
    inputs: draftObj.inputs && typeof draftObj.inputs === 'object' ? draftObj.inputs : {},
    draftText: typeof draftObj.draftText === 'string' ? draftObj.draftText : '',
    updatedAt: new Date().toISOString(),
  };
  store[draftKey] = normalized;
  writeSOPDraftsStore(store);
  return normalized;
}

export function deleteSOPDraft(draftKey) {
  if (!draftKey || typeof draftKey !== 'string') return;
  const store = readSOPDraftsStore();
  if (draftKey in store) {
    delete store[draftKey];
    writeSOPDraftsStore(store);
  }
}

/* ---------- BYOK Gemini API Config (Client-Side Only — Never Logged/Exported) ---------- */

const DEFAULT_BYOK_MODEL = 'gemini-3.5-flash-lite';
const ALLOWED_BYOK_MODELS = new Set([
  'gemini-3.5-flash-lite',
  'gemini-helium',
  'gemini-3.8-flash',
]);
const DEPRECATED_BYOK_MODELS = new Set(['gemini-2.5-flash', 'gemini-2.5-pro']);

function normalizeBYOKModel(model) {
  if (typeof model === 'string' && ALLOWED_BYOK_MODELS.has(model)) {
    return model;
  }
  return DEFAULT_BYOK_MODEL;
}

export function getBYOKConfig() {
  try {
    const raw = localStorage.getItem(BYOK_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        const apiKey = typeof parsed.apiKey === 'string' ? parsed.apiKey : '';
        const model = normalizeBYOKModel(parsed.model);
        // Auto-migrate deprecated Gemini 2.5 models in localStorage to active default
        if (DEPRECATED_BYOK_MODELS.has(parsed.model) || parsed.model !== model) {
          try {
            localStorage.setItem(BYOK_KEY, JSON.stringify({ apiKey, model }));
          } catch {
            // Ignore write-back error gracefully
          }
        }
        return {
          apiKey,
          model,
          persist: true,
        };
      }
    }
  } catch {
    // Ignore storage read errors
  }
  if (sessionByokConfig) {
    return {
      ...sessionByokConfig,
      model: normalizeBYOKModel(sessionByokConfig.model),
    };
  }
  return { apiKey: '', model: DEFAULT_BYOK_MODEL, persist: false };
}

export function saveBYOKConfig({ apiKey = '', model = DEFAULT_BYOK_MODEL, persist = false } = {}) {
  const clean = {
    apiKey: typeof apiKey === 'string' ? apiKey.trim() : '',
    model: normalizeBYOKModel(model),
    persist: Boolean(persist),
  };
  sessionByokConfig = clean;
  try {
    if (clean.persist && clean.apiKey) {
      localStorage.setItem(BYOK_KEY, JSON.stringify({ apiKey: clean.apiKey, model: clean.model }));
    } else {
      localStorage.removeItem(BYOK_KEY);
    }
  } catch {
    // Ignore storage errors gracefully
  }
  return clean;
}

export function clearBYOKConfig() {
  sessionByokConfig = null;
  try {
    localStorage.removeItem(BYOK_KEY);
  } catch {
    // Ignore storage errors gracefully
  }
}

/* ---------- Home University (Egypt Engineering Faculty) Persistence (Phase 12) ---------- */

export const DEFAULT_HOME_UNIVERSITY = {
  id: 'eg-ain-shams-eng',
  is_default: true,
  isCustom: false,
  name_ar: 'كلية الهندسة — جامعة عين شمس',
  name_en: 'Faculty of Engineering, Ain Shams University',
  short_name_ar: 'هندسة عين شمس',
  country_ar: 'مصر',
  country_code: 'EG',
  sector_ar: 'حكومية',
  qs_eng_tech_rank_num: 245,
  qs_eng_tech_rank_display: '#=245',
  qs_world_rank_num: 542,
  qs_world_rank_display: '#=542',
  sub_subjects_ar: 'الهندسة الكهربائية والإلكترونية: 201–250 | الهندسة الميكانيكية والتصنيع: 251–300',
  ranking_source: 'QS World University Rankings 2026',
  note_ar: 'ثاني أعلى كلية هندسة في مصر بتصنيف QS للهندسة والتكنولوجيا 2026 (#=245 عالمياً).',
};

function normalizeHomeUniversity(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const engNum =
    typeof raw.qs_eng_tech_rank_num === 'number' &&
    !Number.isNaN(raw.qs_eng_tech_rank_num) &&
    raw.qs_eng_tech_rank_num > 0
      ? Math.round(raw.qs_eng_tech_rank_num)
      : null;
  const worldNum =
    typeof raw.qs_world_rank_num === 'number' &&
    !Number.isNaN(raw.qs_world_rank_num) &&
    raw.qs_world_rank_num > 0
      ? Math.round(raw.qs_world_rank_num)
      : null;

  const nameAr = typeof raw.name_ar === 'string' && raw.name_ar.trim() ? raw.name_ar.trim() : '';
  const nameEn = typeof raw.name_en === 'string' && raw.name_en.trim() ? raw.name_en.trim() : nameAr;
  if (!nameAr && !nameEn) return null;

  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : 'custom-egypt-eng',
    is_default: Boolean(raw.is_default),
    isCustom: Boolean(raw.isCustom),
    name_ar: nameAr || nameEn,
    name_en: nameEn || nameAr,
    short_name_ar:
      typeof raw.short_name_ar === 'string' && raw.short_name_ar.trim()
        ? raw.short_name_ar.trim()
        : nameAr || nameEn,
    country_ar: typeof raw.country_ar === 'string' && raw.country_ar.trim() ? raw.country_ar.trim() : 'مصر',
    country_code: typeof raw.country_code === 'string' && raw.country_code.trim() ? raw.country_code.trim() : 'EG',
    sector_ar: typeof raw.sector_ar === 'string' ? raw.sector_ar : '',
    qs_eng_tech_rank_num: engNum,
    qs_eng_tech_rank_display:
      engNum !== null
        ? (typeof raw.qs_eng_tech_rank_display === 'string' && raw.qs_eng_tech_rank_display.trim()
            ? raw.qs_eng_tech_rank_display.trim()
            : `#${engNum}`)
        : null,
    qs_world_rank_num: worldNum,
    qs_world_rank_display:
      worldNum !== null
        ? (typeof raw.qs_world_rank_display === 'string' && raw.qs_world_rank_display.trim()
            ? raw.qs_world_rank_display.trim()
            : `#${worldNum}`)
        : null,
    sub_subjects_ar: typeof raw.sub_subjects_ar === 'string' ? raw.sub_subjects_ar : null,
    ranking_source:
      typeof raw.ranking_source === 'string' && raw.ranking_source.trim()
        ? raw.ranking_source.trim()
        : 'QS World University Rankings 2026',
    note_ar: typeof raw.note_ar === 'string' ? raw.note_ar : null,
  };
}

export function getHomeUniversity() {
  try {
    const raw = localStorage.getItem(HOME_UNIVERSITY_KEY);
    if (!raw) {
      // Default out-of-the-box: Faculty of Engineering, Ain Shams University
      return { ...DEFAULT_HOME_UNIVERSITY };
    }
    const parsed = JSON.parse(raw);
    if (parsed && parsed.__cleared === true) {
      return null;
    }
    return normalizeHomeUniversity(parsed) || { ...DEFAULT_HOME_UNIVERSITY };
  } catch {
    return { ...DEFAULT_HOME_UNIVERSITY };
  }
}

export function saveHomeUniversity(uniObj) {
  const clean = normalizeHomeUniversity(uniObj);
  if (!clean) return getHomeUniversity();
  try {
    localStorage.setItem(HOME_UNIVERSITY_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage errors gracefully
  }
  return clean;
}

export function clearHomeUniversity() {
  try {
    localStorage.setItem(HOME_UNIVERSITY_KEY, JSON.stringify({ __cleared: true }));
  } catch {
    // Ignore storage errors gracefully
  }
  return null;
}

export function resetDefaultHomeUniversity() {
  try {
    localStorage.removeItem(HOME_UNIVERSITY_KEY);
  } catch {
    // Ignore storage errors gracefully
  }
  return { ...DEFAULT_HOME_UNIVERSITY };
}
