/**
 * storage.js — Persistent localStorage layer for Theme & Personal Scholarship Tracker
 */

const THEME_KEY = 'scholarships_app_theme';
const TRACKER_KEY = 'scholarships_app_tracker_v1';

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
