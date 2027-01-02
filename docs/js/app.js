/**
 * app.js — Client-Side Hash Router, State Management, Navigation & View Renderer
 * Zero-build-step Vanilla ES6+ SPA for GitHub Pages (/docs)
 */

import {
  TRACKER_STATUSES,
  getTheme,
  toggleTheme,
  getAllTrackerEntries,
  getTrackerEntry,
  setTrackerStatus,
  toggleDocumentCheck,
  setTrackerNotes,
  getTrackedCount,
  getDocumentProgress,
  getHomeUniversity,
} from './storage.js';
import { ScholarshipsLanding } from './landing.js';
import { ScholarshipsAnalysis } from './analysis.js';
import { ScholarshipsPrepGuide } from './prep_guide.js';
import { ScholarshipsCVMatcher } from './cv_matcher.js';
import { ScholarshipsSOPStudio } from './sop_studio.js';

/* ==========================================================================
   Canonical Specialization Tracks (5 Exact Country Page Tabs)
   ========================================================================== */
const TRACKS = [
  {
    id: 'general_engineering',
    label_ar: 'هندسة وعلوم عامة',
    subtitle: 'Software, Mechanical Design, Electrical, Embedded, AI',
  },
  {
    id: 'automation',
    label_ar: 'أوتوميشن',
    subtitle: 'Automation & Control',
  },
  {
    id: 'mechatronics',
    label_ar: 'ميكاترونيكس',
    subtitle: 'Mechatronics',
  },
  {
    id: 'robotics',
    label_ar: 'روبوتيكس',
    subtitle: 'Robotics',
  },
  {
    id: 'biomechatronics',
    label_ar: 'بايو ميكاترونيكس',
    subtitle: 'Bio-Mechatronics',
  },
];

const TRACKS_BY_ID = new Map(TRACKS.map((t) => [t.id, t]));
const STATUS_ORDER = { open: 0, upcoming: 1, closed: 2 };
const URGENT_TOOLTIP = 'توجد منحة مجانية مفتوحة للتقديم الآن!';
const DIRECTORY_PAGE_SIZE = 24;

/* ==========================================================================
   Application State
   ========================================================================== */
const state = {
  metadata: null,
  continents: [],
  countries: [],
  scholarships: [],
  continentsById: new Map(),
  countriesById: new Map(),
  scholarshipsById: new Map(),
  validScholarshipIds: new Set(),

  currentRoute: { name: 'landing', param: null },
  hasNavigatedInternally: false,

  // Directory & Country page interactive state
  directoryFilter: 'all', // 'all' | 'open' | 'full' | 'higher'
  directoryContinent: 'all', // 'all' | continent_id
  directoryVisibleCounts: {
    urgent: DIRECTORY_PAGE_SIZE,
    upcoming: DIRECTORY_PAGE_SIZE,
    higher: DIRECTORY_PAGE_SIZE,
  },
  countryFilter: 'all', // 'all' | 'open' | 'full' | 'higher'
  activeTabByCountry: new Map(),
};

function resetDirectoryPagination() {
  state.directoryVisibleCounts.urgent = DIRECTORY_PAGE_SIZE;
  state.directoryVisibleCounts.upcoming = DIRECTORY_PAGE_SIZE;
  state.directoryVisibleCounts.higher = DIRECTORY_PAGE_SIZE;
}

/* ==========================================================================
   DOM References
   ========================================================================== */
const dom = {
  appMain: document.getElementById('app-main'),
  continentsNav: document.getElementById('continents-nav'),
  footerMeta: document.getElementById('footer-meta'),
  toolsDropdownItem: document.getElementById('tools-dropdown-item'),
  toolsDropdownTrigger: document.getElementById('tools-dropdown-trigger'),
  toolsAnalysisLink: document.getElementById('tools-analysis-link'),
  toolsPrepGuideLink: document.getElementById('tools-prep-guide-link'),
  toolsCvMatcherLink: document.getElementById('tools-cv-matcher-link'),
  toolsSopStudioLink: document.getElementById('tools-sop-studio-link'),
  mobileAnalysisLink: document.getElementById('mobile-analysis-link'),
  mobilePrepGuideLink: document.getElementById('mobile-prep-guide-link'),
  mobileCvMatcherLink: document.getElementById('mobile-cv-matcher-link'),
  mobileSopStudioLink: document.getElementById('mobile-sop-studio-link'),
  mobileLandingLink: document.getElementById('mobile-landing-link'),
  mobileScholarshipsLink: document.getElementById('mobile-scholarships-link'),
  trackerNavBtn: document.getElementById('tracker-nav-btn'),
  trackerCountBadge: document.getElementById('tracker-count-badge'),
  mobileTrackerCount: document.getElementById('mobile-tracker-count'),
  themeToggleBtn: document.getElementById('theme-toggle-btn'),
  globalSearchInput: document.getElementById('global-search-input'),
  searchClearBtn: document.getElementById('search-clear-btn'),
  searchPopover: document.getElementById('search-results-popover'),
  desktopSearchWrapper: document.getElementById('desktop-search-wrapper'),
  mobileMenuBtn: document.getElementById('mobile-menu-btn'),
  mobileCloseBtn: document.getElementById('mobile-close-btn'),
  mobileDrawer: document.getElementById('mobile-drawer'),
  mobileBackdrop: document.getElementById('mobile-backdrop'),
  mobileAccordions: document.getElementById('mobile-accordions'),
  mobileSearchInput: document.getElementById('mobile-search-input'),
  mobileSearchResults: document.getElementById('mobile-search-results'),
  toastContainer: document.getElementById('toast-container'),
};

/* ==========================================================================
   Pure Formatting & Security Helpers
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
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return '#';
}

function formatArabicCount(count) {
  if (count === 0) return '0 منح';
  if (count === 1) return 'منحة واحدة';
  if (count === 2) return 'منحتان';
  if (count >= 3 && count <= 10) return `${count} منح`;
  return `${count} منحة`;
}

function parseIsoDateLocal(isoDate) {
  if (!isoDate || typeof isoDate !== 'string') return null;
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

function getDaysRemaining(isoDate) {
  const target = parseIsoDateLocal(isoDate);
  if (!target) return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffMs = target.getTime() - today.getTime();
  return Math.round(diffMs / 86400000);
}

function formatArabicDate(isoDate) {
  const date = parseIsoDateLocal(isoDate);
  if (!date) return 'غير محدد';
  try {
    return new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(date);
  } catch {
    return isoDate;
  }
}

function formatCountdownLabel(days) {
  if (days === null) return '';
  if (days < 0) return 'يرجى التحقق من الموقع';
  if (days === 0) return 'آخر يوم اليوم!';
  if (days === 1) return 'متبقي يوم واحد!';
  if (days === 2) return 'متبقي يومان';
  if (days <= 10) return `متبقي ${days} أيام`;
  return `متبقي ${days} يوماً`;
}

function showToast(message) {
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.textContent = message;
  dom.toastContainer.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(6px)';
    toast.style.transition = 'opacity 180ms ease, transform 180ms ease';
    setTimeout(() => toast.remove(), 200);
  }, 2400);
}

/* ==========================================================================
   Domain Data Queries & Sorting Rules
   ========================================================================== */

function getScholarshipsByCountry(countryId) {
  return state.scholarships.filter((s) => s.country_id === countryId);
}

function countryHasUrgentOpenFree(countryId) {
  return state.scholarships.some(
    (s) => s.country_id === countryId && s.status === 'open' && s.funding_type === 'full'
  );
}

function continentHasUrgentOpenFree(continentId) {
  return state.countries
    .filter((c) => c.continent_id === continentId)
    .some((c) => countryHasUrgentOpenFree(c.id));
}

function sortCountriesByPriority(countries) {
  const indexMap = new Map(state.countries.map((c, idx) => [c.id, idx]));
  return [...countries].sort((a, b) => {
    if (a.priority_tier !== b.priority_tier) {
      return a.priority_tier - b.priority_tier;
    }
    if (a.is_priority !== b.is_priority) {
      return a.is_priority ? -1 : 1;
    }
    return (indexMap.get(a.id) ?? 999) - (indexMap.get(b.id) ?? 999);
  });
}

function compareDeadlinesAsc(a, b) {
  const da = parseIsoDateLocal(a.deadline);
  const db = parseIsoDateLocal(b.deadline);
  if (da && db) return da.getTime() - db.getTime();
  if (da && !db) return -1;
  if (!da && db) return 1;
  return a.name_ar.localeCompare(b.name_ar, 'ar');
}

function sortOpenUrgentScholarships(list) {
  return [...list].sort((a, b) => {
    const ca = state.countriesById.get(a.country_id);
    const cb = state.countriesById.get(b.country_id);
    const tierA = ca ? ca.priority_tier : 99;
    const tierB = cb ? cb.priority_tier : 99;
    if (tierA !== tierB) return tierA - tierB;
    const prioA = ca?.is_priority ? 0 : 1;
    const prioB = cb?.is_priority ? 0 : 1;
    if (prioA !== prioB) return prioA - prioB;
    return compareDeadlinesAsc(a, b);
  });
}

function sortCountryTabScholarships(list) {
  return [...list].sort((a, b) => {
    const statusDiff = (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9);
    if (statusDiff !== 0) return statusDiff;
    if (a.funding_type !== b.funding_type) {
      return a.funding_type === 'full' ? -1 : 1;
    }
    return compareDeadlinesAsc(a, b);
  });
}

function getTrackerStatusMeta(statusId) {
  return TRACKER_STATUSES.find((s) => s.id === statusId) || TRACKER_STATUSES[0];
}

/* ==========================================================================
   Shared UI Snippet Builders
   ========================================================================== */

function renderUrgentBang(tooltip = URGENT_TOOLTIP) {
  return `<span class="urgent-bang" role="img" aria-label="${escapeHtml(tooltip)}" title="${escapeHtml(tooltip)}" data-tooltip="${escapeHtml(tooltip)}">!</span>`;
}

function renderFundingBadge(fundingType) {
  if (fundingType === 'full') {
    return `<span class="badge badge-full">✨ تمويل كامل مجاني</span>`;
  }
  return `<span class="badge badge-partial">تمويل جزئي</span>`;
}

function renderTrackerBadge(scholarshipId) {
  const entry = getTrackerEntry(scholarshipId);
  if (entry.status === 'none') return '';
  const meta = getTrackerStatusMeta(entry.status);
  return `<span class="badge badge-tracker-${escapeHtml(entry.status)}">${escapeHtml(meta.shortLabel)}</span>`;
}

function renderRankingBadge(scholarship, { verbose = false } = {}) {
  const gr = scholarship?.structured?.global_ranking;
  if (!gr || gr.ranking_tier === 'multi_university') return '';

  const tooltipParts = [gr.ranking_source || 'QS World University Rankings 2026'];
  if (gr.qs_eng_tech_rank_display) {
    tooltipParts.push(`الهندسة والتكنولوجيا: QS ${gr.qs_eng_tech_rank_display}`);
  }
  if (gr.ranking_note_ar) {
    tooltipParts.push(gr.ranking_note_ar);
  }
  const titleAttr = escapeHtml(tooltipParts.join(' — '));

  if (gr.qs_world_rank_display) {
    const tierClass =
      gr.ranking_tier === 'top_10'
        ? 'badge-rank-gold'
        : gr.ranking_tier === 'top_50'
          ? 'badge-rank-silver'
          : gr.ranking_tier === 'top_100'
            ? 'badge-rank-bronze'
            : 'badge-rank-standard';
    const engChip =
      verbose && gr.qs_eng_tech_rank_display
        ? `<span class="badge badge-rank-eng" title="${titleAttr}">⚙️ الهندسة <span class="ltr-text">QS ${escapeHtml(gr.qs_eng_tech_rank_display)}</span></span>`
        : '';
    return `<span class="badge ${tierClass}" title="${titleAttr}">🏅 <span class="ltr-text">QS ${escapeHtml(gr.qs_world_rank_display)}</span> عالمياً</span>${engChip}`;
  }

  if (gr.ranking_tier === 'specialized_research') {
    const engSub =
      gr.qs_eng_tech_rank_display
        ? ` · <span class="ltr-text">Eng ${escapeHtml(gr.qs_eng_tech_rank_display)}</span>`
        : '';
    return `<span class="badge badge-rank-research" title="${titleAttr}">🏅 جامعة بحثية متخصصة${verbose ? engSub : ''}</span>`;
  }

  return '';
}

function getScholarshipHomeComparison(scholarship) {
  const Compare = typeof window !== 'undefined' ? window.ScholarshipsUniversityCompare : null;
  if (!Compare) return null;
  const homeUni = getHomeUniversity();
  if (!homeUni) return null;
  return Compare.compareTargetToHome(scholarship, homeUni);
}

function renderHomeComparisonBadge(scholarship) {
  const cmp = getScholarshipHomeComparison(scholarship);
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
}

function renderDetailsHomeComparisonBanner(scholarship) {
  const homeUni = getHomeUniversity();
  if (!homeUni) {
    return `
      <div class="details-compare-callout is-unset">
        <span>🏛️ حدد كلية الهندسة / جامعتك من الصفحة الرئيسية لمقارنة تصنيف هذه المنحة في QS 2026 تلقائياً.</span>
        <a href="#/" class="btn btn-ghost btn-sm">اختيار جامعتك ←</a>
      </div>
    `;
  }

  const cmp = getScholarshipHomeComparison(scholarship);
  if (!cmp) return '';
  const homeRankStr = homeUni.qs_eng_tech_rank_display
    ? `QS Eng ${homeUni.qs_eng_tech_rank_display}${homeUni.qs_world_rank_display ? ` · World ${homeUni.qs_world_rank_display}` : ''}`
    : homeUni.qs_world_rank_display
      ? `QS ${homeUni.qs_world_rank_display}`
      : 'غير مدرجة في QS العام';

  const toneCls =
    cmp.status === 'higher'
      ? 'is-higher'
      : cmp.status === 'similar'
        ? 'is-similar'
        : cmp.status === 'lower'
          ? 'is-lower'
          : cmp.status === 'specialized'
            ? 'is-specialized'
            : 'is-multi';

  return `
    <div class="details-compare-callout ${toneCls}" id="details-home-compare-banner">
      <div class="dcc-main">
        <div class="dcc-head">
          <span class="flag-emoji" aria-hidden="true">🇪🇬</span>
          <span>مقارنة بجامعتك (<strong>${escapeHtml(homeUni.name_ar)}</strong> — <span class="ltr-text">${escapeHtml(homeRankStr)}</span>):</span>
          <strong class="dcc-verdict">${escapeHtml(cmp.labelAr)}</strong>
        </div>
        <div class="dcc-detail">${escapeHtml(cmp.detailAr)}</div>
      </div>
      <a href="#/" class="btn btn-ghost btn-sm">تغيير جامعتك ←</a>
    </div>
  `;
}

function renderStatusStrip(scholarship) {
  if (scholarship.status === 'open') {
    const days = getDaysRemaining(scholarship.deadline);
    const countdown = formatCountdownLabel(days);
    const isSoon = days !== null && days >= 0 && days <= 30;
    const deadlineFormatted = scholarship.deadline ? formatArabicDate(scholarship.deadline) : 'التقديم مستمر';
    return `
      <div class="card-status-strip status-strip-open">
        <span class="status-strip-main">
          <span class="siren-pulse" aria-hidden="true">🚨</span>
          <span>مفتوح الآن — الحق قدّم!</span>
        </span>
        <span class="deadline-countdown ${isSoon ? 'is-soon' : ''}" title="آخر موعد: ${escapeHtml(deadlineFormatted)}">
          ${countdown ? escapeHtml(countdown) : escapeHtml(deadlineFormatted)}
        </span>
      </div>
    `;
  }

  if (scholarship.status === 'upcoming') {
    return `
      <div class="card-status-strip status-strip-upcoming">
        <span class="status-strip-main">
          <span aria-hidden="true">🗓️</span>
          <span>يفتح التسجيل في: ${escapeHtml(scholarship.expected_opening || 'قريباً')}</span>
        </span>
      </div>
    `;
  }

  return `
    <div class="card-status-strip status-strip-closed">
      <span class="status-strip-main">
        <span aria-hidden="true">🔒</span>
        <span>التسجيل مغلق حالياً</span>
      </span>
      ${
        scholarship.expected_opening
          ? `<span style="font-size:0.74rem;font-weight:600;">الدورة القادمة: ${escapeHtml(scholarship.expected_opening)}</span>`
          : ''
      }
    </div>
  `;
}

function renderScholarshipCard(scholarship, options = {}) {
  const { showCountry = true, showPriority = false, highlightUrgent = false } = options;
  const country = state.countriesById.get(scholarship.country_id);
  const trackerEntry = getTrackerEntry(scholarship.id);
  const progress = getDocumentProgress(scholarship.id, scholarship.requirements?.required_documents);
  const isEmbassy = scholarship.type === 'embassy';
  const isUrgentCard = highlightUrgent || (scholarship.status === 'open' && scholarship.funding_type === 'full');

  const cardClasses = [
    'scholarship-card',
    isUrgentCard ? 'card-urgent' : '',
    isEmbassy ? 'card-embassy' : '',
    scholarship.status === 'closed' ? 'card-closed' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const deadlineText =
    scholarship.status === 'open' && scholarship.deadline
      ? `آخر موعد: ${formatArabicDate(scholarship.deadline)}`
      : scholarship.status === 'closed' && scholarship.deadline
        ? `أُغلقت في: ${formatArabicDate(scholarship.deadline)}`
        : `تحديث: ${formatArabicDate(scholarship.last_checked)}`;

  const trackBadges = scholarship.tracks
    .slice(0, 4)
    .map((tid) => {
      const t = TRACKS_BY_ID.get(tid);
      return t ? `<span class="badge badge-track">${escapeHtml(t.label_ar)}</span>` : '';
    })
    .join('');

  return `
    <a href="#/scholarship/${encodeURIComponent(scholarship.id)}" class="${cardClasses}">
      <div class="card-top-row">
        <div class="card-badges-right">
          ${isEmbassy ? `<span class="badge badge-embassy">🏛️ سفارة / حكومة</span>` : ''}
          ${renderFundingBadge(scholarship.funding_type)}
          ${renderRankingBadge(scholarship)}
          ${renderHomeComparisonBadge(scholarship)}
          ${
            scholarship.source_type === 'linkedin'
              ? `<span class="badge badge-source">🔗 جديد من لينكد إن</span>`
              : ''
          }
          ${
            showPriority && country?.is_priority
              ? `<span class="badge badge-priority">⭐ أولوية ${country.priority_tier}</span>`
              : ''
          }
        </div>
        <div class="card-badges-left">
          ${renderTrackerBadge(scholarship.id)}
        </div>
      </div>

      ${
        showCountry && country
          ? `
        <div class="card-country-line">
          <span class="flag-emoji" aria-hidden="true">${escapeHtml(country.flag)}</span>
          <span>${escapeHtml(country.name_ar)}</span>
        </div>
      `
          : ''
      }

      <div class="card-titles">
        <h3 class="card-title-ar">${escapeHtml(scholarship.name_ar)}</h3>
        <div class="card-title-en">${escapeHtml(scholarship.name_en)}</div>
      </div>

      <div class="card-program">${escapeHtml(scholarship.program_name)}</div>

      ${renderStatusStrip(scholarship)}

      <div class="card-tracks">${trackBadges}</div>

      <div class="card-footer-row">
        <span>
          ${
            trackerEntry.status !== 'none' && progress.total > 0
              ? `الأوراق: ${progress.completed}/${progress.total}`
              : escapeHtml(deadlineText)
          }
        </span>
        <span class="card-cta-hint">التفاصيل والمتطلبات ←</span>
      </div>
    </a>
  `;
}

/* ==========================================================================
   Navigation Bar & Mobile Drawer Rendering
   ========================================================================== */

function renderNavigation() {
  const sortedContinents = [...state.continents].sort((a, b) => a.order - b.order);
  const activeCountryId = state.currentRoute.name === 'country' ? state.currentRoute.param : null;
  const activeCountry = activeCountryId ? state.countriesById.get(activeCountryId) : null;
  const activeContinentId = activeCountry ? activeCountry.continent_id : null;

  // Desktop Continents Hover Dropdowns + Compact Scholarships Directory Link
  const isDirectoryRoute = state.currentRoute.name === 'scholarships';
  const dirLinkHtml = `
    <a href="#/scholarships" class="nav-directory-link ${isDirectoryRoute ? 'is-active' : ''}" id="nav-scholarships-link">
      <span>دليل المنح</span>
    </a>
  `;

  dom.continentsNav.innerHTML =
    dirLinkHtml +
    sortedContinents
    .map((continent) => {
      const countries = sortCountriesByPriority(
        state.countries.filter((c) => c.continent_id === continent.id)
      );
      const hasUrgentContinent = continentHasUrgentOpenFree(continent.id);
      const isContinentActive = activeContinentId === continent.id;

      const countryRowsHtml = countries
        .map((country) => {
          const count = getScholarshipsByCountry(country.id).length;
          const hasUrgent = countryHasUrgentOpenFree(country.id);
          const isCurrentCountry = activeCountryId === country.id;
          return `
            <li>
              <a
                href="#/country/${encodeURIComponent(country.id)}"
                class="dropdown-country-link ${isCurrentCountry ? 'is-active' : ''}"
                data-nav-country
              >
                <span class="dropdown-country-main">
                  <span class="flag-emoji dropdown-country-flag" aria-hidden="true">${escapeHtml(country.flag)}</span>
                  <span class="dropdown-country-name">
                    ${escapeHtml(country.name_ar)}
                    ${country.is_priority ? `<span class="priority-star" title="دولة أولوية — الفئة ${country.priority_tier}">⭐</span>` : ''}
                  </span>
                </span>
                <span class="dropdown-country-meta">
                  <span class="count-pill">${escapeHtml(formatArabicCount(count))}</span>
                  ${hasUrgent ? renderUrgentBang() : ''}
                </span>
              </a>
            </li>
          `;
        })
        .join('');

      return `
        <div class="continent-item" data-continent-item="${escapeHtml(continent.id)}">
          <button
            type="button"
            class="continent-trigger ${isContinentActive ? 'is-active' : ''}"
            aria-haspopup="true"
            aria-expanded="false"
          >
            <span>${escapeHtml(continent.name_ar)}</span>
            ${hasUrgentContinent ? `<span class="continent-urgent-dot" title="${escapeHtml(URGENT_TOOLTIP)}" aria-hidden="true"></span>` : ''}
            <svg class="continent-chevron" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M4 6L8 10L12 6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </button>
          <div class="dropdown-bridge">
            <div class="dropdown-panel" role="menu">
              <div class="dropdown-header">
                <span>دول ${escapeHtml(continent.name_ar)} (مرتبة بالأولوية)</span>
                <span>${countries.length} دول</span>
              </div>
              <ul class="dropdown-list">
                ${countryRowsHtml}
              </ul>
            </div>
          </div>
        </div>
      `;
    })
    .join('');

  // Mobile Drawer Accordions
  dom.mobileAccordions.innerHTML = sortedContinents
    .map((continent, index) => {
      const countries = sortCountriesByPriority(
        state.countries.filter((c) => c.continent_id === continent.id)
      );
      const hasUrgentContinent = continentHasUrgentOpenFree(continent.id);
      const defaultOpen = activeContinentId ? activeContinentId === continent.id : index === 0;

      const itemsHtml = countries
        .map((country) => {
          const count = getScholarshipsByCountry(country.id).length;
          const hasUrgent = countryHasUrgentOpenFree(country.id);
          return `
            <li>
              <a href="#/country/${encodeURIComponent(country.id)}" class="dropdown-country-link" data-close-drawer>
                <span class="dropdown-country-main">
                  <span class="flag-emoji dropdown-country-flag" aria-hidden="true">${escapeHtml(country.flag)}</span>
                  <span class="dropdown-country-name">
                    ${escapeHtml(country.name_ar)}
                    ${country.is_priority ? `<span class="priority-star">⭐</span>` : ''}
                  </span>
                </span>
                <span class="dropdown-country-meta">
                  <span class="count-pill">${escapeHtml(formatArabicCount(count))}</span>
                  ${hasUrgent ? renderUrgentBang() : ''}
                </span>
              </a>
            </li>
          `;
        })
        .join('');

      return `
        <div class="mobile-acc-item ${defaultOpen ? 'is-open' : ''}">
          <button type="button" class="mobile-acc-trigger" aria-expanded="${defaultOpen ? 'true' : 'false'}">
            <span class="mobile-acc-trigger-label">
              <span>${escapeHtml(continent.name_ar)}</span>
              ${hasUrgentContinent ? `<span class="continent-urgent-dot" aria-hidden="true"></span>` : ''}
            </span>
            <svg class="mobile-acc-chevron" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M4 6L8 10L12 6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </button>
          <div class="mobile-acc-panel">
            <ul class="dropdown-list">${itemsHtml}</ul>
          </div>
        </div>
      `;
    })
    .join('');

  // Highlight Admissions Tools dropdown & My Tracker active states
  const isAnalysis = state.currentRoute.name === 'analysis';
  const isPrepGuide = state.currentRoute.name === 'prep-guide';
  const isCvMatcher = state.currentRoute.name === 'cv-matcher';
  const isSopStudio = state.currentRoute.name === 'sop-studio';
  const isAnyTool = isAnalysis || isPrepGuide || isCvMatcher || isSopStudio;
  dom.toolsDropdownTrigger?.classList.toggle('is-active', isAnyTool);
  dom.toolsAnalysisLink?.classList.toggle('is-active', isAnalysis);
  dom.toolsPrepGuideLink?.classList.toggle('is-active', isPrepGuide);
  dom.toolsCvMatcherLink?.classList.toggle('is-active', isCvMatcher);
  dom.toolsSopStudioLink?.classList.toggle('is-active', isSopStudio);
  dom.mobileAnalysisLink?.classList.toggle('is-active', isAnalysis);
  dom.mobilePrepGuideLink?.classList.toggle('is-active', isPrepGuide);
  dom.mobileCvMatcherLink?.classList.toggle('is-active', isCvMatcher);
  dom.mobileSopStudioLink?.classList.toggle('is-active', isSopStudio);
  dom.mobileLandingLink?.classList.toggle('is-active', state.currentRoute.name === 'landing');
  dom.mobileScholarshipsLink?.classList.toggle('is-active', state.currentRoute.name === 'scholarships');
  dom.trackerNavBtn.classList.toggle('is-active', state.currentRoute.name === 'my-tracker');
  updateTrackerBadgeUI();
}

function updateTrackerBadgeUI() {
  const count = getTrackedCount(state.validScholarshipIds);
  dom.trackerCountBadge.textContent = String(count);
  dom.trackerCountBadge.classList.toggle('has-items', count > 0);
  dom.mobileTrackerCount.textContent = String(count);
  dom.mobileTrackerCount.classList.toggle('has-items', count > 0);
}

function closeAllDesktopDropdowns() {
  dom.continentsNav.querySelectorAll('.continent-item.is-open').forEach((el) => {
    el.classList.remove('is-open');
    const trigger = el.querySelector('.continent-trigger');
    if (trigger) trigger.setAttribute('aria-expanded', 'false');
  });
  if (dom.toolsDropdownItem) {
    dom.toolsDropdownItem.classList.remove('is-open');
    dom.toolsDropdownTrigger?.setAttribute('aria-expanded', 'false');
  }
  if (
    document.activeElement &&
    (dom.continentsNav.contains(document.activeElement) ||
      dom.toolsDropdownItem?.contains(document.activeElement))
  ) {
    document.activeElement.blur();
  }
}

/* ==========================================================================
   Global Quick Search
   ========================================================================== */

function runGlobalSearch(rawQuery) {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return { countries: [], scholarships: [] };

  const matchedCountries = sortCountriesByPriority(
    state.countries.filter(
      (c) => c.name_ar.toLowerCase().includes(q) || c.name_en.toLowerCase().includes(q)
    )
  ).slice(0, 4);

  const matchedScholarships = state.scholarships
    .filter((s) => {
      const country = state.countriesById.get(s.country_id);
      const trackText = s.tracks
        .map((id) => {
          const t = TRACKS_BY_ID.get(id);
          return t ? `${t.label_ar} ${t.subtitle}` : id;
        })
        .join(' ');
      const skillsText = (s.requirements?.skills_and_qualifications || []).join(' ');
      const haystack = [
        s.name_ar,
        s.name_en,
        s.program_name,
        s.arabic_summary,
        country?.name_ar || '',
        country?.name_en || '',
        trackText,
        skillsText,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    })
    .slice(0, 7);

  return { countries: matchedCountries, scholarships: matchedScholarships };
}

function renderSearchResultsHtml(query, isMobile = false) {
  const { countries, scholarships } = runGlobalSearch(query);
  if (countries.length === 0 && scholarships.length === 0) {
    return `<div class="search-empty">لا توجد نتائج مطابقة لـ «${escapeHtml(query)}»</div>`;
  }

  const closeAttr = isMobile ? 'data-close-drawer' : 'data-close-search';
  let html = '';

  if (countries.length > 0) {
    html += `<div class="search-group-label">الدول (${countries.length})</div>`;
    html += countries
      .map((c) => {
        const count = getScholarshipsByCountry(c.id).length;
        return `
          <a href="#/country/${encodeURIComponent(c.id)}" class="search-result-item" ${closeAttr}>
            <div>
              <div class="search-result-title">
                <span class="flag-emoji">${escapeHtml(c.flag)}</span> ${escapeHtml(c.name_ar)}
                ${c.is_priority ? '⭐' : ''}
              </div>
              <div class="search-result-sub ltr-text">${escapeHtml(c.name_en)}</div>
            </div>
            <span class="count-pill">${escapeHtml(formatArabicCount(count))}</span>
          </a>
        `;
      })
      .join('');
  }

  if (scholarships.length > 0) {
    html += `<div class="search-group-label">المنح والجامعات (${scholarships.length})</div>`;
    html += scholarships
      .map((s) => {
        const c = state.countriesById.get(s.country_id);
        const statusTag =
          s.status === 'open'
            ? `<span class="badge badge-open" style="font-size:0.68rem;">🚨 مفتوح</span>`
            : s.status === 'upcoming'
              ? `<span class="badge badge-upcoming" style="font-size:0.68rem;">🗓️ قريباً</span>`
              : `<span class="badge badge-closed" style="font-size:0.68rem;">🔒 مغلق</span>`;
        return `
          <a href="#/scholarship/${encodeURIComponent(s.id)}" class="search-result-item" ${closeAttr}>
            <div style="min-width:0;">
              <div class="search-result-title">${escapeHtml(s.name_ar)}</div>
              <div class="search-result-sub">
                ${c ? `<span class="flag-emoji">${escapeHtml(c.flag)}</span> ${escapeHtml(c.name_ar)} · ` : ''}
                <span class="ltr-text">${escapeHtml(s.name_en)}</span>
              </div>
            </div>
            ${statusTag}
          </a>
        `;
      })
      .join('');
  }

  return html;
}

/* ==========================================================================
   VIEW 1: SCHOLARSHIPS DIRECTORY PAGE (#/scholarships)
   ========================================================================== */

function isHigherThanHome(scholarship) {
  const cmp = getScholarshipHomeComparison(scholarship);
  return Boolean(cmp && cmp.status === 'higher');
}

function renderDirectoryLoadMoreBar(sectionKey, shownCount, totalCount) {
  const remaining = totalCount - shownCount;
  if (remaining <= 0) return '';
  return `
    <div class="load-more-bar" data-load-more-bar="${escapeHtml(sectionKey)}">
      <span class="load-more-status">عرض <strong>${shownCount}</strong> من أصل <strong>${totalCount}</strong> منحة</span>
      <div class="load-more-actions">
        <button type="button" class="btn btn-primary btn-sm" data-load-more="${escapeHtml(sectionKey)}">
          عرض المزيد (يتبقى ${remaining} منحة)
        </button>
        <button type="button" class="btn btn-secondary btn-sm" data-load-all="${escapeHtml(sectionKey)}">
          عرض الكل (${totalCount})
        </button>
      </div>
    </div>
  `;
}

function renderScholarshipsDirectoryPage() {
  const homeUni = getHomeUniversity();
  const totalCount = state.scholarships.length;
  const openAll = state.scholarships.filter((s) => s.status === 'open');
  const openFreeAll = sortOpenUrgentScholarships(
    state.scholarships.filter((s) => s.status === 'open' && s.funding_type === 'full')
  );
  const upcomingAll = sortOpenUrgentScholarships(
    state.scholarships.filter((s) => s.status === 'upcoming')
  );
  const higherUniAll = state.scholarships.filter((s) => s.type === 'university' && isHigherThanHome(s));

  if (state.directoryFilter === 'higher' && !homeUni) {
    state.directoryFilter = 'all';
  }

  const applyDirFilter = (list) => {
    let out = list;
    if (state.directoryContinent !== 'all') {
      out = out.filter((s) => {
        const c = state.countriesById.get(s.country_id);
        return c && c.continent_id === state.directoryContinent;
      });
    }
    if (state.directoryFilter === 'open') out = out.filter((s) => s.status === 'open');
    else if (state.directoryFilter === 'full') out = out.filter((s) => s.funding_type === 'full');
    else if (state.directoryFilter === 'higher') out = out.filter((s) => s.type === 'university' && isHigherThanHome(s));
    return out;
  };

  const openFree = applyDirFilter(openFreeAll);
  const upcomingList = applyDirFilter(upcomingAll);
  const priorityCountries = sortCountriesByPriority(
    state.countries.filter((c) => c.is_priority)
  );
  const sortedContinents = [...state.continents].sort((a, b) => a.order - b.order);

  // Build paginated grid datasets (preserving full dataset totals in KPIs and badges)
  let sortedHigher = [];
  let mainSectionsHtml = '';
  if (state.directoryFilter === 'higher' && homeUni) {
    sortedHigher = applyDirFilter(higherUniAll).sort((a, b) => {
      const statusDiff = (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9);
      if (statusDiff !== 0) return statusDiff;
      const ra = a.structured?.global_ranking?.qs_eng_tech_rank_num ?? a.structured?.global_ranking?.qs_world_rank_num ?? 99999;
      const rb = b.structured?.global_ranking?.qs_eng_tech_rank_num ?? b.structured?.global_ranking?.qs_world_rank_num ?? 99999;
      return ra - rb;
    });
    const visibleHigher = sortedHigher.slice(0, state.directoryVisibleCounts.higher);
    const cardsHtml =
      visibleHigher.length > 0
        ? visibleHigher
            .map((s) => renderScholarshipCard(s, { showCountry: true, showPriority: true }))
            .join('')
        : `<div class="empty-state-box"><span class="empty-state-icon">🏅</span><h3>لا توجد جامعات أعلى من تصنيف جامعتك المختارة في هذا النطاق</h3></div>`;

    mainSectionsHtml = `
      <section class="section-block" id="higher-than-home-section">
        <div class="section-header">
          <div>
            <h2 class="section-title">⬆️ جميع الجامعات الأعلى تصنيفاً من ${escapeHtml(homeUni.short_name_ar || homeUni.name_ar)}</h2>
            <p class="section-subtitle">مرتبة حسب حالة التقديم (المفتوح الآن أولاً) ثم الترتيب العالمي في QS 2026.</p>
          </div>
          <span class="badge badge-cmp-higher">${sortedHigher.length} جامعة أعلى تصنيفاً</span>
        </div>
        <div class="cards-grid" id="dir-grid-higher">${cardsHtml}</div>
        <div id="dir-more-higher">${renderDirectoryLoadMoreBar('higher', visibleHigher.length, sortedHigher.length)}</div>
      </section>
    `;
  } else {
    const visibleUrgent = openFree.slice(0, state.directoryVisibleCounts.urgent);
    const urgentCardsHtml =
      visibleUrgent.length > 0
        ? visibleUrgent
            .map((s) => renderScholarshipCard(s, { showCountry: true, showPriority: true, highlightUrgent: true }))
            .join('')
        : `<div class="empty-state-box"><span class="empty-state-icon">🎯</span><h3>لا توجد منح مجانية مفتوحة مطابقة للفلتر الحالي</h3><p>جرّب إعادة ضبط الفلتر أو متابعة قسم المنح القادمة قريباً.</p></div>`;

    const visibleUpcoming = upcomingList.slice(0, state.directoryVisibleCounts.upcoming);
    const upcomingCardsHtml =
      visibleUpcoming.length > 0
        ? visibleUpcoming
            .map((s) => renderScholarshipCard(s, { showCountry: true, showPriority: true }))
            .join('')
        : `<div class="empty-state-box"><span class="empty-state-icon">🗓️</span><h3>لا توجد منح قادمة مطابقة للفلتر الحالي</h3></div>`;

    mainSectionsHtml = `
      <!-- Urgent Section: Free Open Scholarships -->
      <section class="section-block" id="urgent-open-section">
        <div class="section-header">
          <div>
            <h2 class="section-title"><span class="siren-pulse" aria-hidden="true">🚨</span> منح مجانية مفتوحة للتقديم الآن</h2>
            <p class="section-subtitle">مرتبة تلقائياً حسب فئة الأولوية (الفئة 1 ← الفئة 5) ثم أقرب موعد إغلاق.</p>
          </div>
          <span class="badge badge-open">${escapeHtml(formatArabicCount(openFree.length))} عاجلة</span>
        </div>
        <div class="cards-grid" id="dir-grid-urgent">${urgentCardsHtml}</div>
        <div id="dir-more-urgent">${renderDirectoryLoadMoreBar('urgent', visibleUrgent.length, openFree.length)}</div>
      </section>

      <!-- Upcoming Section -->
      <section class="section-block" id="upcoming-section">
        <div class="section-header">
          <div>
            <h2 class="section-title"><span aria-hidden="true">⏳</span> منح هتفتح قريباً</h2>
            <p class="section-subtitle">فرص عالية القيمة يمكنك تجهيز أوراقها واختبارات اللغة من الآن.</p>
          </div>
          <span class="badge badge-upcoming">${escapeHtml(formatArabicCount(upcomingList.length))} قادمة</span>
        </div>
        <div class="cards-grid" id="dir-grid-upcoming">${upcomingCardsHtml}</div>
        <div id="dir-more-upcoming">${renderDirectoryLoadMoreBar('upcoming', visibleUpcoming.length, upcomingList.length)}</div>
      </section>
    `;
  }

  const priorityGridHtml = priorityCountries
    .map((country) => {
      const list = getScholarshipsByCountry(country.id);
      const openCount = list.filter((s) => s.status === 'open').length;
      const hasUrgent = countryHasUrgentOpenFree(country.id);
      return `
        <a href="#/country/${encodeURIComponent(country.id)}" class="country-tile">
          <div class="country-tile-top">
            <div class="country-tile-identity">
              <span class="flag-emoji country-tile-flag" aria-hidden="true">${escapeHtml(country.flag)}</span>
              <div>
                <div class="country-tile-name">${escapeHtml(country.name_ar)}</div>
                <span class="badge badge-priority" style="font-size:0.68rem;padding:1px 7px;">⭐ الفئة ${country.priority_tier}</span>
              </div>
            </div>
            ${hasUrgent ? renderUrgentBang() : ''}
          </div>
          <div class="country-tile-stats">
            <span>${escapeHtml(formatArabicCount(list.length))}</span>
            <span style="color:${openCount > 0 ? 'var(--status-open)' : 'var(--text-muted)'};font-weight:700;">
              ${openCount > 0 ? `🚨 ${openCount} مفتوحة` : 'تصفح التفاصيل ←'}
            </span>
          </div>
        </a>
      `;
    })
    .join('');

  const homeUniChipHtml = homeUni
    ? `<a href="#/" class="meta-chip home-uni-active-chip" title="تغيير جامعتك المصرية من الصفحة الرئيسية">
        <span class="flag-emoji">🇪🇬</span>
        <span>المقارنة مع: <strong>${escapeHtml(homeUni.short_name_ar || homeUni.name_ar)}</strong></span>
        ${homeUni.qs_eng_tech_rank_display ? `<span class="ltr-text">(${escapeHtml(homeUni.qs_eng_tech_rank_display)})</span>` : homeUni.qs_world_rank_display ? `<span class="ltr-text">(${escapeHtml(homeUni.qs_world_rank_display)})</span>` : ''}
      </a>`
    : `<a href="#/" class="meta-chip">🏛️ حدد جامعتك للمقارنة في QS 2026 ←</a>`;

  dom.appMain.innerHTML = `
    <div class="container page-enter">
      <!-- Executive Hero -->
      <section class="home-hero">
        <div>
          <h1>دليل منح هندسة الميكاترونيكس العالمية (${totalCount} منحة)</h1>
          <p>تغطية شاملة لأفضل منح الماجستير والبحث العلمي في الميكاترونيكس، الروبوتات، الأوتوميشن، والبايو ميكاترونيكس — مرتبة حسب أولوية الدول والمواعيد العاجلة وتصنيف QS 2026.</p>
        </div>
        <div class="home-hero-meta">
          <span class="meta-chip" title="${escapeHtml(formatArabicDate(state.metadata?.last_updated))}">🔄 آخر تحديث تلقائي: <span class="ltr-text">${escapeHtml(state.metadata?.last_updated || '—')}</span></span>
          ${homeUniChipHtml}
          <a href="#/analysis" class="btn btn-secondary btn-sm">📊 التحليلات وتصنيف الجامعات</a>
          <a href="#/cv-matcher" class="btn btn-secondary btn-sm">📄 فاحص الـ CV والمطابقة</a>
          <a href="#/my-tracker" class="btn btn-secondary btn-sm">🔖 قائمة متابعتي (${getTrackedCount(state.validScholarshipIds)})</a>
        </div>
      </section>

      <!-- Top KPI Summary Strip -->
      <section class="kpi-grid" aria-label="ملخص المؤشرات">
        <a href="#priority-countries-section" class="kpi-card">
          <div class="kpi-top">
            <span class="kpi-label">إجمالي المنح المتابعة</span>
            <span aria-hidden="true">🎓</span>
          </div>
          <div class="kpi-value">${totalCount}</div>
          <div class="kpi-hint">في ${state.countries.length} دولة عبر 4 قارات</div>
        </a>

        <a href="#urgent-open-section" class="kpi-card">
          <div class="kpi-top">
            <span class="kpi-label">مفتوحة للتقديم الآن</span>
            <span aria-hidden="true">🚨</span>
          </div>
          <div class="kpi-value">${openAll.length}</div>
          <div class="kpi-hint">تشمل التمويل الكامل والجزئي</div>
        </a>

        <a href="#urgent-open-section" class="kpi-card kpi-card-urgent">
          <div class="kpi-top">
            <span class="kpi-label">منح مجانية مفتوحة الآن</span>
            ${renderUrgentBang('منح ممولة بالكامل مفتوحة للتقديم الآن!')}
          </div>
          <div class="kpi-value">${openFreeAll.length}</div>
          <div class="kpi-hint">تمويل كامل — الحق جهّز وقدّم!</div>
        </a>

        <a href="#upcoming-section" class="kpi-card">
          <div class="kpi-top">
            <span class="kpi-label">تفتح قريباً</span>
            <span aria-hidden="true">🗓️</span>
          </div>
          <div class="kpi-value">${upcomingAll.length}</div>
          <div class="kpi-hint">جهّز أوراقك قبل فتح الباب</div>
        </a>
      </section>

      <!-- Quick Directory Filter Bar (including ⬆️ أعلى من جامعتي فقط + القارة) -->
      <div class="directory-filter-strip" role="group" aria-label="تصفية دليل المنح">
        <span class="dfs-label">🔍 تصفية سريعة:</span>
        <div class="filter-bar">
          <button type="button" class="filter-pill ${state.directoryFilter === 'all' ? 'is-active' : ''}" data-dir-filter="all">
            الكل (${totalCount})
          </button>
          <button type="button" class="filter-pill ${state.directoryFilter === 'open' ? 'is-active' : ''}" data-dir-filter="open">
            🚨 مفتوح الآن فقط
          </button>
          <button type="button" class="filter-pill ${state.directoryFilter === 'full' ? 'is-active' : ''}" data-dir-filter="full">
            ✨ تمويل كامل فقط
          </button>
          ${
            homeUni
              ? `<button type="button" class="filter-pill filter-pill-higher ${state.directoryFilter === 'higher' ? 'is-active' : ''}" data-dir-filter="higher" id="dir-higher-only-btn">
                  ⬆️ أعلى من جامعتي فقط (${higherUniAll.length})
                </button>`
              : ''
          }
          <label for="dir-continent-select" class="sr-only">تصفية حسب القارة</label>
          <select id="dir-continent-select" class="af-select dir-continent-select" aria-label="تصفية حسب القارة">
            <option value="all" ${state.directoryContinent === 'all' ? 'selected' : ''}>🌍 كل القارات (${sortedContinents.length})</option>
            ${sortedContinents
              .map(
                (cont) =>
                  `<option value="${escapeHtml(cont.id)}" ${state.directoryContinent === cont.id ? 'selected' : ''}>${escapeHtml(cont.name_ar)}</option>`
              )
              .join('')}
          </select>
        </div>
      </div>

      ${mainSectionsHtml}

      <!-- Quick Country Priority Grid -->
      <section class="section-block" id="priority-countries-section">
        <div class="section-header">
          <div>
            <h2 class="section-title"><span aria-hidden="true">🌍</span> دول الأولوية السريعة</h2>
            <p class="section-subtitle">انتقل مباشرة لتبويبات التخصصات ومنح السفارات لكل دولة — علامة <strong>!</strong> تعني وجود منحة مجانية مفتوحة الآن.</p>
          </div>
        </div>
        <div class="country-priority-grid">${priorityGridHtml}</div>
      </section>
    </div>
  `;

  // Directory filter buttons (reset pagination to 24 cleanly on any filter change)
  dom.appMain.querySelectorAll('[data-dir-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.directoryFilter = btn.dataset.dirFilter;
      resetDirectoryPagination();
      renderScholarshipsDirectoryPage();
    });
  });

  // Continent filter dropdown
  document.getElementById('dir-continent-select')?.addEventListener('change', (e) => {
    state.directoryContinent = e.target.value || 'all';
    resetDirectoryPagination();
    renderScholarshipsDirectoryPage();
  });

  // In-place Load-More & Show-All handlers (append next batch smoothly without scroll jump)
  const sectionDatasets = {
    urgent: { list: openFree, highlightUrgent: true },
    upcoming: { list: upcomingList, highlightUrgent: false },
    higher: { list: sortedHigher, highlightUrgent: false },
  };

  function updateSectionGridInPlace(sectionKey, nextLimit) {
    const cfg = sectionDatasets[sectionKey];
    if (!cfg) return;
    const gridEl = document.getElementById(`dir-grid-${sectionKey}`);
    const moreEl = document.getElementById(`dir-more-${sectionKey}`);
    if (!gridEl || !moreEl) return;

    const prevCount = gridEl.children.length;
    const clampedLimit = Math.min(nextLimit, cfg.list.length);
    state.directoryVisibleCounts[sectionKey] = clampedLimit;

    if (clampedLimit > prevCount) {
      const fragmentHtml = cfg.list
        .slice(prevCount, clampedLimit)
        .map((s) =>
          renderScholarshipCard(s, {
            showCountry: true,
            showPriority: true,
            highlightUrgent: cfg.highlightUrgent,
          })
        )
        .join('');
      gridEl.insertAdjacentHTML('beforeend', fragmentHtml);
    }
    moreEl.innerHTML = renderDirectoryLoadMoreBar(sectionKey, clampedLimit, cfg.list.length);
    bindLoadMoreContainer(moreEl);
  }

  function bindLoadMoreContainer(rootEl) {
    rootEl.querySelectorAll('[data-load-more]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.loadMore;
        const nextLimit = (state.directoryVisibleCounts[key] || DIRECTORY_PAGE_SIZE) + DIRECTORY_PAGE_SIZE;
        updateSectionGridInPlace(key, nextLimit);
      });
    });
    rootEl.querySelectorAll('[data-load-all]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.loadAll;
        const total = sectionDatasets[key]?.list?.length || DIRECTORY_PAGE_SIZE;
        updateSectionGridInPlace(key, total);
      });
    });
  }

  bindLoadMoreContainer(dom.appMain);

  // Smooth anchor scrolling for KPI cards without breaking hash routing
  dom.appMain.querySelectorAll('.kpi-card').forEach((card) => {
    card.addEventListener('click', (e) => {
      const targetId = card.getAttribute('href');
      if (targetId && targetId.startsWith('#') && !targetId.startsWith('#/')) {
        e.preventDefault();
        const el = document.querySelector(targetId);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  });
}

/* ==========================================================================
   VIEW 2: COUNTRY PAGE (#/country/<country_id>)
   ========================================================================== */

function applyCountryFilter(list, filterMode) {
  if (filterMode === 'open') return list.filter((s) => s.status === 'open');
  if (filterMode === 'full') return list.filter((s) => s.funding_type === 'full');
  if (filterMode === 'higher') return list.filter((s) => s.type === 'university' && isHigherThanHome(s));
  return list;
}

function renderCountryPage(countryId) {
  const country = state.countriesById.get(countryId);
  if (!country) {
    renderNotFoundPage('الدولة المطلوبة غير موجودة في قاعدة البيانات.');
    return;
  }

  const continent = state.continentsById.get(country.continent_id);
  const allCountryScholarships = getScholarshipsByCountry(country.id);
  const openCount = allCountryScholarships.filter((s) => s.status === 'open').length;
  const openFreeCount = allCountryScholarships.filter(
    (s) => s.status === 'open' && s.funding_type === 'full'
  ).length;

  const filteredAll = applyCountryFilter(allCountryScholarships, state.countryFilter);
  const embassyList = sortCountryTabScholarships(filteredAll.filter((s) => s.type === 'embassy'));
  const allEmbassyUnfiltered = allCountryScholarships.filter((s) => s.type === 'embassy');
  const universityList = filteredAll.filter((s) => s.type === 'university');

  // Determine active tab (preserve user choice per country, else pick first tab with universities, else Tab 1)
  let activeTabId = state.activeTabByCountry.get(country.id);
  if (!activeTabId || !TRACKS_BY_ID.has(activeTabId)) {
    const firstNonEmpty = TRACKS.find((t) =>
      allCountryScholarships.some((s) => s.type === 'university' && s.tracks.includes(t.id))
    );
    activeTabId = firstNonEmpty ? firstNonEmpty.id : TRACKS[0].id;
    state.activeTabByCountry.set(country.id, activeTabId);
  }

  const activeTabObj = TRACKS_BY_ID.get(activeTabId);
  const activeTabUniversities = sortCountryTabScholarships(
    universityList.filter((s) => s.tracks.includes(activeTabId))
  );

  // Embassy Banner HTML
  let embassyContentHtml = '';
  if (embassyList.length > 0) {
    embassyContentHtml = `<div class="cards-grid">${embassyList
      .map((s) => renderScholarshipCard(s, { showCountry: false }))
      .join('')}</div>`;
  } else if (allEmbassyUnfiltered.length > 0) {
    embassyContentHtml = `
      <div class="embassy-empty-note">
        لا توجد منح سفارة/حكومة مطابقة للفلتر الحالي.
        <button type="button" class="btn btn-ghost btn-sm" data-reset-filter style="margin-inline-start:8px;">عرض الكل</button>
      </div>
    `;
  } else {
    embassyContentHtml = `
      <div class="embassy-empty-note">
        لا توجد منح سفارة أو حكومة مسجلة حالياً لـ ${escapeHtml(country.name_ar)} — تصفح منح الجامعات المباشرة في التبويبات أدناه.
      </div>
    `;
  }

  // 5 Specialization Tabs HTML
  const tabsHtml = TRACKS.map((track) => {
    const tabItems = universityList.filter((s) => s.tracks.includes(track.id));
    const hasOpenFreeInTab = tabItems.some((s) => s.status === 'open' && s.funding_type === 'full');
    const isActive = track.id === activeTabId;
    return `
      <button
        type="button"
        class="spec-tab ${isActive ? 'is-active' : ''}"
        role="tab"
        aria-selected="${isActive ? 'true' : 'false'}"
        data-track-tab="${escapeHtml(track.id)}"
      >
        <span class="spec-tab-top">
          <span class="spec-tab-title">${escapeHtml(track.label_ar)}</span>
          <span class="spec-tab-count">
            ${hasOpenFreeInTab ? `<span class="continent-urgent-dot" aria-hidden="true"></span>` : ''}
            ${tabItems.length}
          </span>
        </span>
        <span class="spec-tab-sub">${escapeHtml(track.subtitle)}</span>
      </button>
    `;
  }).join('');

  // Universities in Active Tab HTML
  let tabPanelHtml = '';
  if (activeTabUniversities.length > 0) {
    tabPanelHtml = `<div class="cards-grid">${activeTabUniversities
      .map((s) => renderScholarshipCard(s, { showCountry: false }))
      .join('')}</div>`;
  } else {
    const unfilteredInTab = allCountryScholarships.filter(
      (s) => s.type === 'university' && s.tracks.includes(activeTabId)
    ).length;

    tabPanelHtml = `
      <div class="empty-state-box">
        <span class="empty-state-icon">${unfilteredInTab > 0 ? '🔍' : '📭'}</span>
        <h3>${
          unfilteredInTab > 0
            ? `لا توجد جامعات مطابقة للفلتر في تبويب «${escapeHtml(activeTabObj.label_ar)}»`
            : `لا توجد منح جامعية مسجلة حالياً في تخصص «${escapeHtml(activeTabObj.label_ar)}»`
        }</h3>
        <p>${
          unfilteredInTab > 0
            ? 'جرّب تغيير الفلتر العلوي إلى «الكل» لرؤية جميع الجامعات في هذا التخصص.'
            : allEmbassyUnfiltered.length > 0
              ? 'يمكنك التقديم على هذا التخصص عبر منح السفارة والحكومة الموضحة في القسم العلوي، أو استكشاف التبويبات الأخرى.'
              : 'سيتم تغطية المزيد من الجامعات في هذا المسار تلقائياً مع تشغيل محرك البحث في المراحل القادمة.'
        }</p>
        ${
          unfilteredInTab > 0
            ? `<button type="button" class="btn btn-secondary btn-sm" data-reset-filter>إعادة ضبط الفلتر</button>`
            : ''
        }
      </div>
    `;
  }

  dom.appMain.innerHTML = `
    <div class="container page-enter">
      <!-- Breadcrumbs -->
      <div class="breadcrumb-bar">
        <nav class="breadcrumbs" aria-label="مسار التصفح">
          <a href="#/">الرئيسية</a>
          <span aria-hidden="true">‹</span>
          <span>${escapeHtml(continent?.name_ar || '')}</span>
          <span aria-hidden="true">‹</span>
          <span class="crumb-current">${escapeHtml(country.name_ar)}</span>
        </nav>
        <a href="#/" class="btn btn-ghost btn-sm">→ العودة للرئيسية</a>
      </div>

      <!-- Country Hero Header & Quick Filter Bar -->
      <section class="country-hero">
        <div class="country-hero-main">
          <div class="country-hero-flag">
            <span class="flag-emoji" aria-hidden="true">${escapeHtml(country.flag)}</span>
          </div>
          <div>
            <h1 class="country-hero-title">
              <span>${escapeHtml(country.name_ar)}</span>
              ${country.is_priority ? `<span class="badge badge-priority">⭐ أولوية الفئة ${country.priority_tier}</span>` : ''}
              ${openFreeCount > 0 ? renderUrgentBang() : ''}
            </h1>
            <div class="country-hero-en">${escapeHtml(country.name_en)}</div>
            <div class="country-hero-stats">
              <span class="count-pill">إجمالي: ${escapeHtml(formatArabicCount(allCountryScholarships.length))}</span>
              <span class="badge ${openCount > 0 ? 'badge-open' : 'badge-closed'}">
                ${openCount > 0 ? `🚨 مفتوح الآن: ${openCount}` : 'لا توجد منح مفتوحة حالياً'}
              </span>
              ${openFreeCount > 0 ? `<span class="badge badge-full">✨ مجانية مفتوحة: ${openFreeCount}</span>` : ''}
            </div>
          </div>
        </div>

        <div class="filter-bar" role="group" aria-label="تصفية منح الدولة">
          <button type="button" class="filter-pill ${state.countryFilter === 'all' ? 'is-active' : ''}" data-country-filter="all">
            الكل (${allCountryScholarships.length})
          </button>
          <button type="button" class="filter-pill ${state.countryFilter === 'open' ? 'is-active' : ''}" data-country-filter="open">
            🚨 مفتوح الآن فقط
          </button>
          <button type="button" class="filter-pill ${state.countryFilter === 'full' ? 'is-active' : ''}" data-country-filter="full">
            ✨ تمويل كامل فقط
          </button>
          ${
            getHomeUniversity()
              ? `<button type="button" class="filter-pill filter-pill-higher ${state.countryFilter === 'higher' ? 'is-active' : ''}" data-country-filter="higher">
                  ⬆️ أعلى من جامعتي فقط
                </button>`
              : ''
          }
        </div>
      </section>

      <!-- Dedicated Top Banner: Embassy & Government Scholarships -->
      <section class="embassy-section" aria-label="منح السفارة والحكومة">
        <div class="embassy-section-head">
          <h2><span aria-hidden="true">🏛️</span> منح السفارة والحكومة</h2>
          <span class="badge badge-embassy">${escapeHtml(formatArabicCount(embassyList.length))}</span>
        </div>
        ${embassyContentHtml}
      </section>

      <!-- 5 Specialization Tabs + University List -->
      <section class="tabs-section" aria-label="منح الجامعات حسب التخصص">
        <div class="section-header">
          <div>
            <h2 class="section-title"><span aria-hidden="true">🎓</span> منح الجامعات حسب التخصص</h2>
            <p class="section-subtitle">الجامعات مرتبة تلقائياً: المفتوح الآن ← يفتح قريباً ← المغلق حالياً (المنح متعددة التخصصات تظهر في كل تبويب مطابق).</p>
          </div>
        </div>

        <div class="tabs-bar" role="tablist" aria-label="تخصصات هندسة الميكاترونيكس">
          ${tabsHtml}
        </div>

        <div role="tabpanel" aria-label="${escapeHtml(activeTabObj.label_ar)}">
          ${tabPanelHtml}
        </div>
      </section>
    </div>
  `;

  // Bind filter clicks
  dom.appMain.querySelectorAll('[data-country-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.countryFilter = btn.dataset.countryFilter;
      renderCountryPage(countryId);
    });
  });

  // Bind reset filter buttons
  dom.appMain.querySelectorAll('[data-reset-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.countryFilter = 'all';
      renderCountryPage(countryId);
    });
  });

  // Bind 5 specialization tabs
  dom.appMain.querySelectorAll('[data-track-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeTabByCountry.set(country.id, btn.dataset.trackTab);
      renderCountryPage(countryId);
    });
  });
}

/* ==========================================================================
   VIEW 3: FULL SCHOLARSHIP / UNIVERSITY DETAILS PAGE (#/scholarship/<id>)
   ========================================================================== */

function renderDetailsHeroStatusBox(scholarship) {
  if (scholarship.status === 'open') {
    const days = getDaysRemaining(scholarship.deadline);
    const countdown = formatCountdownLabel(days);
    const isSoon = days !== null && days >= 0 && days <= 30;
    return `
      <div class="hero-status-box hero-status-open">
        <div>
          <div class="hero-status-title">
            <span class="siren-pulse" aria-hidden="true">🚨</span>
            <span>مفتوح للتقديم الآن</span>
          </div>
          <div class="hero-status-sub">
            آخر موعد للتقديم: <strong>${escapeHtml(formatArabicDate(scholarship.deadline))}</strong>
            ${scholarship.deadline ? ` (<span class="ltr-text">${escapeHtml(scholarship.deadline)}</span>)` : ''}
          </div>
        </div>
        ${countdown ? `<span class="deadline-countdown ${isSoon ? 'is-soon' : ''}" style="font-size:0.86rem;padding:5px 13px;">${escapeHtml(countdown)}</span>` : ''}
      </div>
    `;
  }

  if (scholarship.status === 'upcoming') {
    return `
      <div class="hero-status-box hero-status-upcoming">
        <div>
          <div class="hero-status-title">
            <span aria-hidden="true">🗓️</span>
            <span>التسجيل لم يبدأ بعد</span>
          </div>
          <div class="hero-status-sub">
            الموعد المتوقع لفتح التقديم: <strong>${escapeHtml(scholarship.expected_opening || 'سيتم الإعلان قريباً')}</strong>
          </div>
        </div>
        <span class="badge badge-upcoming">استعد وجهّز أوراقك</span>
      </div>
    `;
  }

  return `
    <div class="hero-status-box hero-status-closed">
      <div>
        <div class="hero-status-title">
          <span aria-hidden="true">🔒</span>
          <span>انتهى التسجيل لهذه الدورة</span>
        </div>
        <div class="hero-status-sub">
          ${scholarship.deadline ? `آخر موعد في الدورة السابقة: <strong>${escapeHtml(formatArabicDate(scholarship.deadline))}</strong> · ` : ''}
          الدورة القادمة المتوقعة: <strong>${escapeHtml(scholarship.expected_opening || 'العام القادم')}</strong>
        </div>
      </div>
      <span class="badge badge-closed">دورة مغلقة</span>
    </div>
  `;
}

function renderScholarshipDetailsPage(scholarshipId) {
  const s = state.scholarshipsById.get(scholarshipId);
  if (!s) {
    renderNotFoundPage('المنحة أو الجامعة المطلوبة غير موجودة.');
    return;
  }

  const country = state.countriesById.get(s.country_id);
  const continent = country ? state.continentsById.get(country.continent_id) : null;
  const req = s.requirements || {};
  const docs = Array.isArray(req.required_documents) ? req.required_documents : [];
  const skills = Array.isArray(req.skills_and_qualifications) ? req.skills_and_qualifications : [];
  const fundingDetails = Array.isArray(s.funding_details) ? s.funding_details : [];

  const trackerEntry = getTrackerEntry(s.id);
  const checkedSet = new Set(trackerEntry.checkedDocs);
  const progress = getDocumentProgress(s.id, docs);

  const trackTagsHtml = s.tracks
    .map((tid) => {
      const t = TRACKS_BY_ID.get(tid);
      return t ? `<span class="badge badge-track">${escapeHtml(t.label_ar)}</span>` : '';
    })
    .join('');

  const hasDistinctSource = s.source_url && s.source_url !== s.apply_url;

  const statusPillsHtml = TRACKER_STATUSES.map(
    (st) => `
      <button
        type="button"
        class="status-pill-btn ${trackerEntry.status === st.id ? 'is-selected' : ''}"
        data-status="${escapeHtml(st.id)}"
      >
        ${escapeHtml(st.label)}
      </button>
    `
  ).join('');

  const checklistHtml = docs
    .map((docLabel, idx) => {
      const isChecked = checkedSet.has(docLabel);
      return `
        <li>
          <label class="doc-check-item ${isChecked ? 'is-checked' : ''}">
            <input type="checkbox" data-doc-index="${idx}" ${isChecked ? 'checked' : ''} />
            <span class="doc-check-text">${escapeHtml(docLabel)}</span>
          </label>
        </li>
      `;
    })
    .join('');

  dom.appMain.innerHTML = `
    <div class="container page-enter">
      <!-- Breadcrumbs + Back Button -->
      <div class="breadcrumb-bar">
        <nav class="breadcrumbs" aria-label="مسار التصفح">
          <a href="#/">الرئيسية</a>
          <span aria-hidden="true">‹</span>
          <span>${escapeHtml(continent?.name_ar || '')}</span>
          <span aria-hidden="true">‹</span>
          ${
            country
              ? `<a href="#/country/${encodeURIComponent(country.id)}">${escapeHtml(country.name_ar)}</a><span aria-hidden="true">‹</span>`
              : ''
          }
          <span class="crumb-current">${escapeHtml(s.name_ar)}</span>
        </nav>
        <button type="button" class="btn btn-ghost btn-sm" id="details-back-btn">→ رجوع</button>
      </div>

      <div class="details-layout">
        <!-- Main Column -->
        <div class="details-main">
          <!-- Hero Status Header -->
          <section class="details-hero">
            <div class="details-hero-badges">
              ${
                s.type === 'embassy'
                  ? `<span class="badge badge-embassy">🏛️ منحة حكومية / سفارة</span>`
                  : `<span class="badge badge-source">🎓 منحة جامعية</span>`
              }
              ${renderFundingBadge(s.funding_type)}
              ${renderRankingBadge(s, { verbose: true })}
              ${
                country
                  ? `<a href="#/country/${encodeURIComponent(country.id)}" class="count-pill" style="gap:6px;">
                      <span class="flag-emoji">${escapeHtml(country.flag)}</span>
                      <span>${escapeHtml(country.name_ar)}</span>
                      ${country.is_priority ? '⭐' : ''}
                    </a>`
                  : ''
              }
              ${
                s.source_type === 'linkedin'
                  ? `<span class="badge badge-source">إعلان عبر LinkedIn</span>`
                  : `<span class="badge badge-track">مصدر رسمي</span>`
              }
            </div>

            <div>
              <h1 class="details-title-ar">${escapeHtml(s.name_ar)}</h1>
              <div class="details-title-en">${escapeHtml(s.name_en)}</div>
            </div>

            <div class="details-program">${escapeHtml(s.program_name)}</div>

            <div class="card-tracks">${trackTagsHtml}</div>

            ${renderDetailsHomeComparisonBanner(s)}

            ${renderDetailsHeroStatusBox(s)}

            <div class="details-cta-row">
              <a
                href="${escapeHtml(safeUrl(s.apply_url))}"
                target="_blank"
                rel="noopener noreferrer"
                class="btn btn-primary details-cta-primary"
              >
                الذهاب لرابط التقديم الرسمي ↗
              </a>
              <a
                href="#/sop-studio/${encodeURIComponent(s.id)}"
                class="btn btn-secondary"
                id="details-sop-studio-btn"
              >
                ✍️ جهّز خطاب ${escapeHtml(
                  {
                    sop: 'SOP',
                    lom: 'LOM',
                    loi: 'LOI',
                    personal_statement: 'Personal Statement',
                    research_proposal: 'Research Proposal',
                    cold_email: 'Cold Email',
                  }[s.structured?.primary_doc_type] || 'SOP'
                )} للمنحة دي
              </a>
              ${
                hasDistinctSource
                  ? `<a
                      href="${escapeHtml(safeUrl(s.source_url))}"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="btn btn-secondary"
                    >
                      صفحة المصدر / الإعلان ↗
                    </a>`
                  : ''
              }
            </div>
          </section>

          <!-- Arabic Summary -->
          <section class="summary-card">
            <h2>📌 نبذة عن المنحة لمهندس الميكاترونيكس</h2>
            <p>${escapeHtml(s.arabic_summary)}</p>
          </section>

          <!-- Structured Requirements Grid -->
          <section class="requirements-grid" aria-label="المتطلبات وتفاصيل التمويل">
            <article class="req-card">
              <h3 class="req-card-title"><span aria-hidden="true">🎓</span> الدرجة العلمية المطلوبة</h3>
              <p class="req-card-text">${escapeHtml(req.degree_required || 'غير محدد')}</p>
            </article>

            <article class="req-card">
              <h3 class="req-card-title"><span aria-hidden="true">📊</span> التقدير المطلوب</h3>
              <p class="req-card-text">${escapeHtml(req.min_gpa || 'غير محدد')}</p>
            </article>

            <article class="req-card req-card-wide">
              <h3 class="req-card-title"><span aria-hidden="true">🌍</span> متطلبات اللغة والاختبارات</h3>
              <p class="req-card-text">${escapeHtml(req.language_tests || 'غير محدد')}</p>
            </article>

            <article class="req-card req-card-wide">
              <h3 class="req-card-title"><span aria-hidden="true">💰</span> تفاصيل التمويل</h3>
              <ul class="req-list funding-list">
                ${fundingDetails.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}
              </ul>
            </article>

            <article class="req-card">
              <h3 class="req-card-title"><span aria-hidden="true">🛠️</span> المهارات والمؤهلات المطلوبة</h3>
              <ul class="req-list">
                ${skills.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}
              </ul>
            </article>

            <article class="req-card">
              <h3 class="req-card-title"><span aria-hidden="true">📄</span> الأوراق المطلوبة</h3>
              <ul class="req-list">
                ${docs.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}
              </ul>
            </article>
          </section>

          <!-- Footer Metadata -->
          <div class="details-footer-meta">
            <span>🕒 آخر مراجعة للبيانات: <strong>${escapeHtml(formatArabicDate(s.last_checked))}</strong> (<span class="ltr-text">${escapeHtml(s.last_checked)}</span>)</span>
            <span>المصدر: <strong>${s.source_type === 'linkedin' ? 'LinkedIn Lab/Academic Post' : 'الموقع الرسمي للجامعة / الجهة المانحة'}</strong></span>
          </div>
        </div>

        <!-- Sticky Personal Application Tracker Panel -->
        <aside class="tracker-panel" aria-label="لوحة متابعة التقديم الشخصي">
          <div class="tracker-panel-head">
            <h2>🔖 متابعة تقديمي</h2>
            <span class="save-indicator" id="tracker-save-indicator">تم الحفظ تلقائياً ✓</span>
          </div>

          <!-- Status Selector Pills -->
          <div>
            <span class="tracker-sub-label">حالة المتابعة</span>
            <div class="status-pills-grid" id="tracker-status-pills">
              ${statusPillsHtml}
            </div>
          </div>

          <!-- Document Readiness Checklist -->
          <div>
            <span class="tracker-sub-label">قائمة جاهزية الأوراق المطلوبة</span>
            <div class="progress-header">
              <span id="doc-progress-label">جهّزت ${progress.completed} من ${progress.total} أوراق</span>
              <span class="ltr-text" id="doc-progress-percent">${progress.percent}%</span>
            </div>
            <div class="progress-track" role="progressbar" aria-valuenow="${progress.percent}" aria-valuemin="0" aria-valuemax="100" id="doc-progress-bar-wrap">
              <div class="progress-fill" id="doc-progress-fill" style="width:${progress.percent}%;"></div>
            </div>
            <ul class="doc-checklist" id="doc-checklist">
              ${checklistHtml}
            </ul>
          </div>

          <!-- Personal Notes -->
          <div>
            <label class="tracker-sub-label" for="personal-notes-input">ملاحظاتي الشخصية (مشرفين، مواعيد، روابط...)</label>
            <textarea
              id="personal-notes-input"
              class="notes-textarea"
              placeholder="اكتب ملاحظاتك هنا — مثلاً: اسم الدكتور المستهدف، درجة IELTS المطلوبة، أو رابط نموذج التقديم..."
            >${escapeHtml(trackerEntry.notes)}</textarea>
          </div>
        </aside>
      </div>
    </div>
  `;

  // Back button behavior
  const backBtn = document.getElementById('details-back-btn');
  backBtn?.addEventListener('click', () => {
    if (state.hasNavigatedInternally && window.history.length > 1) {
      window.history.back();
    } else if (country) {
      window.location.hash = `#/country/${encodeURIComponent(country.id)}`;
    } else {
      window.location.hash = '#/';
    }
  });

  // Save indicator flash helper
  const saveIndicator = document.getElementById('tracker-save-indicator');
  let saveFlashTimer = null;
  function flashSaved() {
    if (!saveIndicator) return;
    saveIndicator.classList.add('is-visible');
    clearTimeout(saveFlashTimer);
    saveFlashTimer = setTimeout(() => saveIndicator.classList.remove('is-visible'), 1600);
  }

  // Status selector interactions
  const pillsWrap = document.getElementById('tracker-status-pills');
  pillsWrap?.querySelectorAll('.status-pill-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextStatus = btn.dataset.status;
      setTrackerStatus(s.id, nextStatus);
      pillsWrap.querySelectorAll('.status-pill-btn').forEach((b) => {
        b.classList.toggle('is-selected', b.dataset.status === nextStatus);
      });
      updateTrackerBadgeUI();
      flashSaved();
      const meta = getTrackerStatusMeta(nextStatus);
      showToast(`تم تحديث الحالة إلى: ${meta.label}`);
    });
  });

  // Interactive Document Readiness Checklist
  const checklistEl = document.getElementById('doc-checklist');
  const progressLabel = document.getElementById('doc-progress-label');
  const progressPercent = document.getElementById('doc-progress-percent');
  const progressFill = document.getElementById('doc-progress-fill');
  const progressWrap = document.getElementById('doc-progress-bar-wrap');

  checklistEl?.querySelectorAll('input[type="checkbox"]').forEach((checkbox) => {
    checkbox.addEventListener('change', () => {
      const idx = Number(checkbox.dataset.docIndex);
      const docText = docs[idx];
      if (!docText) return;
      toggleDocumentCheck(s.id, docText, checkbox.checked);
      checkbox.closest('.doc-check-item')?.classList.toggle('is-checked', checkbox.checked);

      const updatedProgress = getDocumentProgress(s.id, docs);
      if (progressLabel) {
        progressLabel.textContent = `جهّزت ${updatedProgress.completed} من ${updatedProgress.total} أوراق`;
      }
      if (progressPercent) {
        progressPercent.textContent = `${updatedProgress.percent}%`;
      }
      if (progressFill) {
        progressFill.style.width = `${updatedProgress.percent}%`;
      }
      if (progressWrap) {
        progressWrap.setAttribute('aria-valuenow', String(updatedProgress.percent));
      }
      flashSaved();
    });
  });

  // Personal Notes auto-save (debounced)
  const notesInput = document.getElementById('personal-notes-input');
  let notesDebounce = null;
  notesInput?.addEventListener('input', () => {
    clearTimeout(notesDebounce);
    notesDebounce = setTimeout(() => {
      setTrackerNotes(s.id, notesInput.value);
      flashSaved();
    }, 320);
  });
}

/* ==========================================================================
   VIEW 4: PERSONAL TRACKER PAGE (#/my-tracker)
   ========================================================================== */

function renderMyTrackerPage() {
  const entries = getAllTrackerEntries();
  const trackedItems = [];

  for (const [id, entry] of Object.entries(entries)) {
    if (entry.status === 'none') continue;
    const scholarship = state.scholarshipsById.get(id);
    if (!scholarship) continue;
    trackedItems.push({ scholarship, entry });
  }

  const groupsConfig = [
    { status: 'preparing', title: '📝 بجهّز الأوراق', badgeClass: 'badge-tracker-preparing' },
    { status: 'interested', title: '⭐ مهتم', badgeClass: 'badge-tracker-interested' },
    { status: 'applied', title: '✅ تم التقديم', badgeClass: 'badge-tracker-applied' },
  ];

  const counts = {
    total: trackedItems.length,
    preparing: trackedItems.filter((x) => x.entry.status === 'preparing').length,
    interested: trackedItems.filter((x) => x.entry.status === 'interested').length,
    applied: trackedItems.filter((x) => x.entry.status === 'applied').length,
  };

  let bodyHtml = '';
  if (trackedItems.length === 0) {
    bodyHtml = `
      <div class="empty-state-box" style="margin-top:24px;">
        <span class="empty-state-icon">🔖</span>
        <h3>قائمة متابعتك فارغة حالياً</h3>
        <p>افتح أي منحة أو جامعة وحدد حالتها («⭐ مهتم» أو «📝 بجهّز الأوراق» أو «✅ تم التقديم») لمتابعة مواعيدها وتجهيز أوراقك هنا.</p>
        <a href="#/scholarships" class="btn btn-primary" style="margin-top:6px;">استكشف المنح المفتوحة الآن</a>
      </div>
    `;
  } else {
    bodyHtml = groupsConfig
      .map((group) => {
        const items = trackedItems
          .filter((x) => x.entry.status === group.status)
          .sort((a, b) => compareDeadlinesAsc(a.scholarship, b.scholarship));

        if (items.length === 0) return '';

        const cardsHtml = items
          .map(({ scholarship: s, entry }) => {
            const country = state.countriesById.get(s.country_id);
            const docs = s.requirements?.required_documents || [];
            const progress = getDocumentProgress(s.id, docs);

            return `
              <article class="tracker-card">
                <div class="card-top-row">
                  <div class="card-country-line">
                    ${country ? `<span class="flag-emoji">${escapeHtml(country.flag)}</span> <span>${escapeHtml(country.name_ar)}</span>` : ''}
                  </div>
                  <div class="card-badges-right">
                    ${renderFundingBadge(s.funding_type)}
                    ${renderRankingBadge(s)}
                    ${renderHomeComparisonBadge(s)}
                  </div>
                </div>

                <div class="card-titles">
                  <a href="#/scholarship/${encodeURIComponent(s.id)}" class="card-title-ar" style="text-decoration:none;">
                    ${escapeHtml(s.name_ar)}
                  </a>
                  <div class="card-title-en">${escapeHtml(s.name_en)}</div>
                </div>

                ${renderStatusStrip(s)}

                <!-- Document Readiness Progress -->
                <div>
                  <div class="progress-header">
                    <span>جاهزية الأوراق: ${progress.completed} من ${progress.total}</span>
                    <span class="ltr-text">${progress.percent}%</span>
                  </div>
                  <div class="progress-track">
                    <div class="progress-fill" style="width:${progress.percent}%;"></div>
                  </div>
                </div>

                ${
                  entry.notes.trim()
                    ? `<div class="tracker-card-note">${escapeHtml(entry.notes.trim())}</div>`
                    : ''
                }

                <div class="tracker-card-actions">
                  <a href="#/scholarship/${encodeURIComponent(s.id)}" class="btn btn-secondary btn-sm">
                    فتح القائمة والتفاصيل ←
                  </a>
                  <div style="display:inline-flex;gap:6px;flex-wrap:wrap;">
                    ${
                      group.status !== 'preparing'
                        ? `<button type="button" class="btn btn-ghost btn-sm" data-quick-status="preparing" data-id="${escapeHtml(s.id)}">📝 تجهيز</button>`
                        : ''
                    }
                    ${
                      group.status !== 'applied'
                        ? `<button type="button" class="btn btn-ghost btn-sm" data-quick-status="applied" data-id="${escapeHtml(s.id)}">✅ تم التقديم</button>`
                        : ''
                    }
                    <button type="button" class="btn btn-ghost btn-sm" data-quick-status="none" data-id="${escapeHtml(s.id)}" title="إزالة من قائمة المتابعة">
                      إزالة
                    </button>
                  </div>
                </div>
              </article>
            `;
          })
          .join('');

        return `
          <section class="tracker-group">
            <div class="tracker-group-header">
              <h2>${escapeHtml(group.title)}</h2>
              <span class="badge ${group.badgeClass}">${items.length}</span>
            </div>
            <div class="cards-grid">${cardsHtml}</div>
          </section>
        `;
      })
      .join('');
  }

  dom.appMain.innerHTML = `
    <div class="container page-enter">
      <div class="breadcrumb-bar">
        <nav class="breadcrumbs" aria-label="مسار التصفح">
          <a href="#/">الرئيسية</a>
          <span aria-hidden="true">‹</span>
          <span class="crumb-current">متابعة تقديمي</span>
        </nav>
        <a href="#/" class="btn btn-ghost btn-sm">→ العودة للرئيسية</a>
      </div>

      <section class="home-hero" style="margin-bottom:20px;">
        <div>
          <h1>🔖 متابعة تقديمي والمنح المحفوظة</h1>
          <p>تُحفظ حالاتك وقوائم تجهيز الأوراق وملاحظاتك تلقائياً في متصفحك (localStorage) لسهولة الرجوع إليها في أي وقت.</p>
        </div>
      </section>

      <section class="kpi-grid" aria-label="ملخص المتابعة الشخصية">
        <div class="kpi-card">
          <div class="kpi-top"><span class="kpi-label">إجمالي المحفوظ</span><span>🔖</span></div>
          <div class="kpi-value">${counts.total}</div>
          <div class="kpi-hint">منح تحت المتابعة</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-top"><span class="kpi-label">بجهّز الأوراق</span><span>📝</span></div>
          <div class="kpi-value">${counts.preparing}</div>
          <div class="kpi-hint">قيد التجهيز النشط</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-top"><span class="kpi-label">مهتم</span><span>⭐</span></div>
          <div class="kpi-value">${counts.interested}</div>
          <div class="kpi-hint">للمراجعة والتخطيط</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-top"><span class="kpi-label">تم التقديم</span><span>✅</span></div>
          <div class="kpi-value">${counts.applied}</div>
          <div class="kpi-hint">بانتظار النتيجة</div>
        </div>
      </section>

      ${bodyHtml}
    </div>
  `;

  dom.appMain.querySelectorAll('[data-quick-status]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.id;
      const nextStatus = btn.dataset.quickStatus;
      setTrackerStatus(id, nextStatus);
      updateTrackerBadgeUI();
      showToast(nextStatus === 'none' ? 'تمت الإزالة من قائمة المتابعة' : `تم النقل إلى: ${getTrackerStatusMeta(nextStatus).label}`);
      renderMyTrackerPage();
    });
  });
}

/* ==========================================================================
   404 / Error View
   ========================================================================== */

function renderNotFoundPage(message = 'الصفحة المطلوبة غير موجودة.') {
  dom.appMain.innerHTML = `
    <div class="container page-enter">
      <div class="empty-state-box" style="margin-top:36px;">
        <span class="empty-state-icon">🧭</span>
        <h3>لم يتم العثور على الصفحة</h3>
        <p>${escapeHtml(message)}</p>
        <a href="#/" class="btn btn-primary" style="margin-top:8px;">العودة إلى الصفحة الرئيسية</a>
      </div>
    </div>
  `;
}

/* ==========================================================================
   Client-Side Hash Router
   ========================================================================== */

function parseHashRoute() {
  const raw = window.location.hash.replace(/^#/, '');
  if (!raw || raw === '/' || raw === '') {
    return { name: 'landing', param: null, query: new URLSearchParams() };
  }
  const qIdx = raw.indexOf('?');
  const pathRaw = qIdx >= 0 ? raw.slice(0, qIdx) : raw;
  const queryStr = qIdx >= 0 ? raw.slice(qIdx + 1) : '';
  const query = new URLSearchParams(queryStr);

  const clean = pathRaw.startsWith('/') ? pathRaw.slice(1) : pathRaw;
  const parts = clean.split('/').map((p) => {
    try {
      return decodeURIComponent(p);
    } catch {
      return p;
    }
  });

  if (parts[0] === 'scholarships') {
    return { name: 'scholarships', param: null, query };
  }
  if (parts[0] === 'country' && parts[1]) {
    return { name: 'country', param: parts[1], query };
  }
  if (parts[0] === 'scholarship' && parts[1]) {
    return { name: 'scholarship', param: parts[1], query };
  }
  if (parts[0] === 'my-tracker') {
    return { name: 'my-tracker', param: null, query };
  }
  if (parts[0] === 'analysis') {
    return { name: 'analysis', param: null, query };
  }
  if (parts[0] === 'prep-guide') {
    return { name: 'prep-guide', param: parts[1] || null, query };
  }
  if (parts[0] === 'cv-matcher') {
    return { name: 'cv-matcher', param: parts[1] || null, query };
  }
  if (parts[0] === 'sop-studio') {
    return { name: 'sop-studio', param: parts[1] || null, query };
  }
  return { name: 'not-found', param: clean, query };
}

function handleRouteChange(isInitial = false) {
  if (!isInitial) {
    state.hasNavigatedInternally = true;
  }
  closeAllDesktopDropdowns();
  closeMobileDrawer();
  hideDesktopSearchPopover();

  // Always destroy active analytics charts on route leave / re-entry (zero memory leaks)
  ScholarshipsAnalysis.destroy();

  const route = parseHashRoute();
  state.currentRoute = route;

  // Reset country / directory filter when entering routes
  if (route.name === 'country') {
    state.countryFilter = 'all';
  }
  if (route.name === 'scholarships') {
    state.directoryFilter = route.query?.get('higher') === '1' && getHomeUniversity() ? 'higher' : 'all';
  }

  renderNavigation();

  switch (route.name) {
    case 'landing':
      document.title = 'بوابة المنح — منصة تتبع منح الدراسات العليا لخريجي هندسة الميكاترونيكس والروبوتيكس';
      ScholarshipsLanding.render(dom.appMain, {
        scholarships: state.scholarships,
        countries: state.countries,
        continents: state.continents,
        countriesById: state.countriesById,
        continentsById: state.continentsById,
        tracks: TRACKS,
        showToast,
      });
      break;
    case 'scholarships':
      document.title = 'دليل المنح العالمية — بوابة المنح';
      resetDirectoryPagination();
      renderScholarshipsDirectoryPage();
      break;
    case 'country': {
      const c = state.countriesById.get(route.param);
      document.title = c ? `منح ${c.name_ar} — بوابة المنح` : 'الدولة غير موجودة — بوابة المنح';
      renderCountryPage(route.param);
      break;
    }
    case 'scholarship': {
      const s = state.scholarshipsById.get(route.param);
      document.title = s ? `${s.name_ar} — بوابة المنح` : 'المنحة غير موجودة — بوابة المنح';
      renderScholarshipDetailsPage(route.param);
      break;
    }
    case 'my-tracker':
      document.title = 'متابعة تقديمي — بوابة المنح';
      renderMyTrackerPage();
      break;
    case 'analysis':
      document.title = 'التحليلات وتصنيف الجامعات — بوابة المنح';
      ScholarshipsAnalysis.render(dom.appMain, {
        scholarships: state.scholarships,
        countries: state.countries,
        continents: state.continents,
        countriesById: state.countriesById,
        continentsById: state.continentsById,
        tracks: TRACKS,
      });
      break;
    case 'prep-guide':
      document.title = 'دليل المتطلبات والتحضير الشامل — بوابة المنح';
      ScholarshipsPrepGuide.render(dom.appMain, {
        scholarships: state.scholarships,
        countries: state.countries,
        continents: state.continents,
        countriesById: state.countriesById,
        tracks: TRACKS,
        subTab: route.param,
        showToast,
      });
      break;
    case 'cv-matcher':
      document.title = 'فاحص الـ CV القياسي ومطابقة المنح — بوابة المنح';
      ScholarshipsCVMatcher.render(dom.appMain, {
        scholarships: state.scholarships,
        countries: state.countries,
        continents: state.continents,
        countriesById: state.countriesById,
        tracks: TRACKS,
        showToast,
      });
      break;
    case 'sop-studio':
      document.title = 'استوديو كتابة الخطابات الأكاديمية (SOP) — بوابة المنح';
      ScholarshipsSOPStudio.render(dom.appMain, {
        scholarships: state.scholarships,
        countries: state.countries,
        continents: state.continents,
        countriesById: state.countriesById,
        scholarshipsById: state.scholarshipsById,
        tracks: TRACKS,
        scholarshipIdParam: route.param,
        docTypeParam: route.query?.get('doc') || null,
        showToast,
      });
      break;
    default:
      document.title = 'صفحة غير موجودة — بوابة المنح';
      renderNotFoundPage();
  }

  window.scrollTo({ top: 0, behavior: 'instant' });
}

/* ==========================================================================
   Global UI Event Listeners (Theme, Dropdowns, Search, Mobile Drawer)
   ========================================================================== */

function openMobileDrawer() {
  dom.mobileDrawer.classList.add('is-open');
  dom.mobileDrawer.setAttribute('aria-hidden', 'false');
  dom.mobileBackdrop.classList.remove('hidden');
  dom.mobileMenuBtn.setAttribute('aria-expanded', 'true');
  document.body.style.overflow = 'hidden';
}

function closeMobileDrawer() {
  dom.mobileDrawer.classList.remove('is-open');
  dom.mobileDrawer.setAttribute('aria-hidden', 'true');
  dom.mobileBackdrop.classList.add('hidden');
  dom.mobileMenuBtn.setAttribute('aria-expanded', 'false');
  document.body.style.overflow = '';
}

function hideDesktopSearchPopover() {
  dom.searchPopover.classList.add('hidden');
}

function bindGlobalEvents() {
  // Theme toggle
  dom.themeToggleBtn.addEventListener('click', () => {
    const next = toggleTheme();
    if (state.currentRoute.name === 'analysis') {
      ScholarshipsAnalysis.onThemeChange(next);
    }
    showToast(next === 'dark' ? 'تم تفعيل الوضع الداكن 🌙' : 'تم تفعيل الوضع الفاتح ☀️');
  });

  // Continent dropdown click / keyboard support (complements smooth CSS hover bridge)
  dom.continentsNav.addEventListener('click', (e) => {
    const trigger = e.target.closest('.continent-trigger');
    if (trigger) {
      const item = trigger.closest('.continent-item');
      const wasOpen = item.classList.contains('is-open');
      closeAllDesktopDropdowns();
      if (!wasOpen) {
        item.classList.add('is-open');
        trigger.setAttribute('aria-expanded', 'true');
      }
      return;
    }

    if (e.target.closest('[data-nav-country]')) {
      closeAllDesktopDropdowns();
    }
  });

  // Admissions Tools dropdown click / keyboard support
  dom.toolsDropdownItem?.addEventListener('click', (e) => {
    const trigger = e.target.closest('#tools-dropdown-trigger');
    if (trigger) {
      const wasOpen = dom.toolsDropdownItem.classList.contains('is-open');
      closeAllDesktopDropdowns();
      if (!wasOpen) {
        dom.toolsDropdownItem.classList.add('is-open');
        trigger.setAttribute('aria-expanded', 'true');
      }
      return;
    }
    if (e.target.closest('[data-nav-tool]')) {
      closeAllDesktopDropdowns();
    }
  });

  // Close dropdowns & search popover when clicking outside
  document.addEventListener('click', (e) => {
    if (!dom.continentsNav.contains(e.target) && !dom.toolsDropdownItem?.contains(e.target)) {
      closeAllDesktopDropdowns();
    }
    if (!dom.desktopSearchWrapper.contains(e.target)) {
      hideDesktopSearchPopover();
    }
  });

  // Close overlays on Escape key
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeAllDesktopDropdowns();
      hideDesktopSearchPopover();
      closeMobileDrawer();
    }
  });

  // Desktop Quick Search
  dom.globalSearchInput.addEventListener('input', () => {
    const val = dom.globalSearchInput.value;
    dom.searchClearBtn.classList.toggle('hidden', val.length === 0);
    if (!val.trim()) {
      hideDesktopSearchPopover();
      return;
    }
    dom.searchPopover.innerHTML = renderSearchResultsHtml(val, false);
    dom.searchPopover.classList.remove('hidden');
  });

  dom.globalSearchInput.addEventListener('focus', () => {
    if (dom.globalSearchInput.value.trim()) {
      dom.searchPopover.innerHTML = renderSearchResultsHtml(dom.globalSearchInput.value, false);
      dom.searchPopover.classList.remove('hidden');
    }
  });

  dom.searchClearBtn.addEventListener('click', () => {
    dom.globalSearchInput.value = '';
    dom.searchClearBtn.classList.add('hidden');
    hideDesktopSearchPopover();
    dom.globalSearchInput.focus();
  });

  dom.searchPopover.addEventListener('click', (e) => {
    if (e.target.closest('[data-close-search]')) {
      hideDesktopSearchPopover();
      dom.globalSearchInput.value = '';
      dom.searchClearBtn.classList.add('hidden');
    }
  });

  // Mobile Drawer Controls
  dom.mobileMenuBtn.addEventListener('click', openMobileDrawer);
  dom.mobileCloseBtn.addEventListener('click', closeMobileDrawer);
  dom.mobileBackdrop.addEventListener('click', closeMobileDrawer);

  dom.mobileDrawer.addEventListener('click', (e) => {
    const accBtn = e.target.closest('.mobile-acc-trigger');
    if (accBtn) {
      const item = accBtn.closest('.mobile-acc-item');
      const willOpen = !item.classList.contains('is-open');
      item.classList.toggle('is-open', willOpen);
      accBtn.setAttribute('aria-expanded', String(willOpen));
      return;
    }
    if (e.target.closest('[data-close-drawer]')) {
      closeMobileDrawer();
    }
  });

  // Mobile Quick Search
  dom.mobileSearchInput.addEventListener('input', () => {
    const val = dom.mobileSearchInput.value;
    if (!val.trim()) {
      dom.mobileSearchResults.classList.add('hidden');
      dom.mobileSearchResults.innerHTML = '';
      return;
    }
    dom.mobileSearchResults.innerHTML = renderSearchResultsHtml(val, true);
    dom.mobileSearchResults.classList.remove('hidden');
  });

  // Hash Router Listener
  window.addEventListener('hashchange', () => handleRouteChange(false));
}

/* ==========================================================================
   Bootstrap Application
   ========================================================================== */

async function init() {
  // Ensure synced theme attribute
  document.documentElement.setAttribute('data-theme', getTheme());
  bindGlobalEvents();

  try {
    const response = await fetch('./data/scholarships.json', { cache: 'no-cache' });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const payload = await response.json();

    state.metadata = payload.metadata || { last_updated: '', version: '1.0.0' };
    state.continents = Array.isArray(payload.continents) ? payload.continents : [];
    state.countries = Array.isArray(payload.countries) ? payload.countries : [];
    state.scholarships = Array.isArray(payload.scholarships) ? payload.scholarships : [];

    state.continentsById = new Map(state.continents.map((c) => [c.id, c]));
    state.countriesById = new Map(state.countries.map((c) => [c.id, c]));
    state.scholarshipsById = new Map(state.scholarships.map((s) => [s.id, s]));
    state.validScholarshipIds = new Set(state.scholarships.map((s) => s.id));

    dom.footerMeta.innerHTML = `
      <span>🔄 آخر تحديث تلقائي: <span class="ltr-text">${escapeHtml(state.metadata.last_updated || '—')}</span> · الإصدار <span class="ltr-text">v${escapeHtml(state.metadata.version)}</span></span>
    `;

    handleRouteChange(true);
  } catch (err) {
    console.error('Failed to initialize Scholarships_App:', err);
    dom.appMain.innerHTML = `
      <div class="container">
        <div class="empty-state-box" style="margin-top:40px;">
          <span class="empty-state-icon">⚠️</span>
          <h3>تعذر تحميل ملف بيانات المنح</h3>
          <p>تأكد من تشغيل التطبيق عبر خادم HTTP محلي (أو GitHub Pages) وأن ملف <code class="ltr-text">data/scholarships.json</code> متاح.</p>
        </div>
      </div>
    `;
  }
}

init();
