/**
 * landing.js — Animated Interactive Landing Page (#/) + Egypt Engineering QS 2026 Comparator (Phase 12)
 * Dedicated ES6+ module for Scholarships_App (zero build step, Arabic RTL, prefers-reduced-motion safe).
 */

import {
  DEFAULT_HOME_UNIVERSITY,
  getHomeUniversity,
  saveHomeUniversity,
  clearHomeUniversity,
  resetDefaultHomeUniversity,
} from './storage.js';

let cachedHomeUniversities = null;
let homeUnisPromise = null;
let activeMountEl = null;
let activeContext = null;
let renderSeq = 0;

const uiState = {
  activeFeatureIdx: 0,
  searchQuery: '',
  showDropdown: false,
  showCustomForm: false,
  showEgyptTable: false,
};

/* ==========================================================================
   Exact Verbatim Arabic Features Specification (7 Interactive Features)
   ========================================================================== */

const PLATFORM_FEATURES = [
  {
    id: 'browse_search',
    icon: '🧭',
    title: 'تصفح وبحث مخصص',
    definition:
      'فرز المنح حسب القارة، الدولة، حالة التقديم (مفتوح، قريباً، مغلق)، نوع التمويل، والتخصص الهندسي، مع عرض تصنيف QS 2026 العالمي للجامعات.',
    ctaLabel: 'افتح دليل المنح ←',
    route: '#/scholarships',
    statFn: (ctx) => `${ctx.scholarships.length} منحة عبر ${ctx.countries.length} دولة و ${ctx.continents.length} قارات`,
  },
  {
    id: 'analytics_rankings',
    icon: '📊',
    title: 'لوحة التحليلات والمقارنات',
    definition:
      'عرض أقل معدل GPA مطلوب في كل قارة، قائمة أسهل 10 منح من حيث المتطلبات، إحصائيات أكثر الشروط طلباً، وجدول لترتيب الجامعات المانحة عالمياً وفي مجال الهندسة.',
    ctaLabel: 'انتقل إلى لوحة التحليلات ←',
    route: '#/analysis',
    statFn: (ctx) => {
      const unis = ctx.scholarships.filter((s) => s.type === 'university').length;
      return `تحليل ${unis} جامعة مصنفة + مقارنة القارات الـ 4`;
    },
  },
  {
    id: 'prep_guide',
    icon: '🎓',
    title: 'دليل التحضير والمتطلبات',
    definition:
      'شرح عملي لكل متطلب غير الشهادة الجامعية، يشمل روابط حجز ومصادر مذاكرة اختبارات IELTS وTOEFL وGRE، قوالب جاهزة لطلب التوصية ومراسلة المشرفين، وخريطة تحضير تفاعلية لمدة 6 شهور.',
    ctaLabel: 'افتح دليل التحضير ←',
    route: '#/prep-guide',
    statFn: () => '8 اختبارات وشهادات + قوالب جاهزة + خريطة 6 شهور',
  },
  {
    id: 'cv_matcher',
    icon: '📄',
    title: 'فاحص السيرة الذاتية ومطابقة المنح (CV Matcher)',
    definitionFn: (ctx) =>
      `رفع الـ CV بصيغة PDF لتقييمه من 100 نقطة وفق معايير ATS الأكاديمية، ثم مطابقته تلقائياً مع الـ ${ctx.scholarships.length} منحة لتحديد المنح المؤهل لها حالياً، والمنح التي ينقصك فيها شرط واحد، مع محاكي يوضح أثر إضافة اختبار لغة أو GRE على فرصك.`,
    ctaLabel: 'افحص سيرتك الذاتية الآن ←',
    route: '#/cv-matcher',
    statFn: () => 'تقييم ATS محلي 100% داخل متصفحك بدون رفع لسيرفر',
  },
  {
    id: 'sop_studio',
    icon: '✍️',
    title: 'استوديو الخطابات الأكاديمية (SOP / LOI / LOM)',
    definition:
      'أداة لكتابة 6 أنواع من خطابات القبول (منها خطاب الغرض، خطاب الدوافع، المقترح البحثي، وإيميل مراسلة الدكاترة) وفق حد الكلمات ومعايير كل جامعة، عبر وضعين: توليد برومبت احترافي مجاني أو الكتابة المباشرة باستخدام مفتاح Gemini API الخاص بك (لسه شغال علي الحته دي).',
    ctaLabel: 'افتح استوديو الخطابات ←',
    route: '#/sop-studio',
    statFn: () => '6 أنواع خطابات + تهيئة تلقائية لحد كلمات كل جامعة',
  },
  {
    id: 'rubric_export',
    icon: '🛡️',
    title: 'فحص الجودة والتصدير',
    definition:
      'مراجعة تلقائية لمسودة خطابك لاكتشاف الأخطاء الشائعة واختبار مدى تخصيصه للجامعة، مع إمكانية تحميله منسقاً وجاهزاً للتقديم بصيغة Word (.docx) أو PDF.',
    ctaLabel: 'جرّب فاحص الجودة والتصدير ←',
    route: '#/sop-studio',
    statFn: () => 'فحص 100 نقطة + تصدير فوري Word (.docx) و PDF',
  },
  {
    id: 'my_tracker',
    icon: '🔖',
    title: 'متابعة التقديم الشخصي',
    definition: 'حفظ المنح المستهدفة ومتابعة قائمة الأوراق المطلوبة لكل منحة على حدة.',
    ctaLabel: 'افتح قائمة متابعتي ←',
    route: '#/my-tracker',
    statFn: () => 'حفظ تلقائي محلي + قوائم أوراق وملاحظات لكل منحة',
  },
];

const QUICK_PICK_EGYPT_IDS = [
  'eg-ain-shams-eng',
  'eg-cairo-eng',
  'eg-alexandria-eng',
  'eg-mansoura-eng',
  'eg-auc-eng',
  'eg-guc-eng',
  'eg-ejust-eng',
];

/* ==========================================================================
   Helpers & Lazy Data Loader
   ========================================================================== */

function getCompareEngine() {
  return typeof window !== 'undefined' ? window.ScholarshipsUniversityCompare : null;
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

async function ensureHomeUniversities() {
  if (cachedHomeUniversities) return cachedHomeUniversities;
  if (homeUnisPromise) return homeUnisPromise;

  homeUnisPromise = fetch('./data/home_universities.json', { cache: 'no-cache' })
    .then(async (resp) => {
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const payload = await resp.json();
      cachedHomeUniversities = Array.isArray(payload.universities) ? payload.universities : [];
      return cachedHomeUniversities;
    })
    .catch((err) => {
      console.error('Failed to load home_universities.json:', err);
      cachedHomeUniversities = [DEFAULT_HOME_UNIVERSITY];
      return cachedHomeUniversities;
    })
    .finally(() => {
      homeUnisPromise = null;
    });

  return homeUnisPromise;
}

/* ==========================================================================
   Section Renderers
   ========================================================================== */

function renderHeroSection(ctx) {
  const totalCount = ctx.scholarships.length;
  const openCount = ctx.scholarships.filter((s) => s.status === 'open').length;
  const countriesCount = ctx.countries.length;
  const continentsCount = ctx.continents.length;

  return `
    <section class="landing-hero" aria-label="مقدمة المنصة">
      <div class="landing-hero-glow" aria-hidden="true"></div>
      <div class="landing-hero-grid-bg" aria-hidden="true"></div>
      <div class="landing-hero-inner">
        <div class="landing-eyebrow">
          <span class="landing-pulse-dot" aria-hidden="true"></span>
          <span>بوابة القبول الشاملة · الإصدار المحدّث QS 2026</span>
        </div>

        <h1 class="landing-hero-title">منصة تتبع منح الدراسات العليا لخريجي هندسة الميكاترونيكس والروبوتيكس</h1>

        <p class="landing-hero-sub">منصة ويب متكاملة مصممة لمساعدة خريجي هندسة الميكاترونيكس في الوصول لمنح الماجستير والدكتوراه وتجهيز ملف التقديم بالكامل في مكان واحد.</p>

        <div class="landing-stat-chips" aria-label="إحصائيات المنصة الحية">
          <span class="landing-stat-chip"><strong>${totalCount}</strong> منحة حقيقية</span>
          <span class="landing-stat-chip"><strong>${countriesCount}</strong> دولة</span>
          <span class="landing-stat-chip"><strong>${continentsCount}</strong> قارات</span>
          <span class="landing-stat-chip is-urgent"><span class="siren-pulse" aria-hidden="true">🚨</span> <strong>${openCount}</strong> منحة مفتوحة الآن</span>
        </div>

        <div class="landing-hero-ctas">
          <a href="#/scholarships" class="btn btn-primary landing-cta-main" id="landing-cta-scholarships">
            🎓 استكشف جميع المنح (${totalCount} منحة)
          </a>
          <a href="#/cv-matcher" class="btn btn-secondary" id="landing-cta-cv">
            📄 افحص سيرتك الذاتية الآن
          </a>
          <button type="button" class="btn btn-ghost" id="landing-scroll-comparator-btn">
            🏛️ قارن تصنيف جامعتك ↓
          </button>
        </div>
      </div>
    </section>
  `;
}

function renderHowItWorksSection(ctx) {
  const totalScholarships = ctx.scholarships.length;
  const totalCountries = ctx.countries.length;
  const totalContinents = ctx.continents.length;
  return `
    <section class="landing-section" aria-labelledby="how-it-works-title">
      <div class="landing-section-head">
        <span class="landing-section-kicker">⚙️ آلية العمل</span>
        <h2 id="how-it-works-title" class="landing-section-title">كيف تعمل المنصة</h2>
      </div>

      <div class="landing-how-grid">
        <article class="landing-how-card reveal-stagger-1">
          <div class="lhc-icon" aria-hidden="true">🌍</div>
          <div class="lhc-num ltr-text">01</div>
          <p class="lhc-text">تضم قاعدة بيانات لـ ${totalScholarships} منحة حقيقية عبر ${totalCountries} دولة في ${totalContinents} قارات، مقسمة بين منح السفارات والحكومات والجامعات الكبرى.</p>
        </article>

        <article class="landing-how-card reveal-stagger-2">
          <div class="lhc-icon" aria-hidden="true">🤖</div>
          <div class="lhc-num ltr-text">02</div>
          <p class="lhc-text">تعتمد على نظام تحديث يومي تلقائي لمراجعة المواعيد، إغلاق المنح المنتهية تلقائياً، ورصد الفرص الجديدة من البوابات الرسمية ومنصة LinkedIn.</p>
        </article>
      </div>
    </section>
  `;
}

function getFeatureDefinition(feat, ctx) {
  return typeof feat.definitionFn === 'function' ? feat.definitionFn(ctx) : feat.definition;
}

function renderFeatureStageHtml(feat, idx, ctx) {
  return `
    <div class="lfs-stage-inner" data-stage-feature="${escapeHtml(feat.id)}">
      <div class="lfs-stage-top">
        <span class="lfs-stage-icon" aria-hidden="true">${feat.icon}</span>
        <span class="badge badge-source ltr-text">0${idx + 1} / 0${PLATFORM_FEATURES.length}</span>
      </div>
      <h3 class="lfs-stage-title">${escapeHtml(feat.title)}</h3>
      <p class="lfs-stage-desc">${escapeHtml(getFeatureDefinition(feat, ctx))}</p>
      <div class="lfs-stage-stat">
        <span aria-hidden="true">✨</span>
        <span>${escapeHtml(feat.statFn(ctx))}</span>
      </div>
      <div class="lfs-stage-actions">
        <a href="${escapeHtml(feat.route)}" class="btn btn-primary">
          ${escapeHtml(feat.ctaLabel)}
        </a>
      </div>
    </div>
  `;
}

function renderInteractiveFeaturesSection(ctx) {
  const activeFeat = PLATFORM_FEATURES[uiState.activeFeatureIdx] || PLATFORM_FEATURES[0];

  const listItemsHtml = PLATFORM_FEATURES.map((feat, idx) => {
    const isActive = idx === uiState.activeFeatureIdx;
    return `
      <div class="lfe-item-wrap ${isActive ? 'is-active' : ''}" data-feature-wrap="${idx}">
        <button
          type="button"
          class="lfe-nav-btn ${isActive ? 'is-active' : ''}"
          role="tab"
          id="feature-tab-${idx}"
          aria-selected="${isActive ? 'true' : 'false'}"
          aria-controls="feature-mobile-panel-${idx}"
          data-feature-idx="${idx}"
        >
          <span class="lfe-num ltr-text">0${idx + 1}</span>
          <span class="lfe-icon" aria-hidden="true">${feat.icon}</span>
          <span class="lfe-title">${escapeHtml(feat.title)}</span>
          <span class="lfe-chevron" aria-hidden="true">‹</span>
        </button>

        <!-- Mobile inline expandable detail panel (visible <= 900px) -->
        <div
          class="lfe-mobile-panel ${isActive ? 'is-open' : ''}"
          id="feature-mobile-panel-${idx}"
          role="tabpanel"
          aria-labelledby="feature-tab-${idx}"
        >
          <div class="lfe-mobile-panel-inner">
            <p class="lfe-mobile-desc">${escapeHtml(getFeatureDefinition(feat, ctx))}</p>
            <div class="lfe-mobile-meta">✨ ${escapeHtml(feat.statFn(ctx))}</div>
            <a href="${escapeHtml(feat.route)}" class="btn btn-primary btn-sm">
              ${escapeHtml(feat.ctaLabel)}
            </a>
          </div>
        </div>
      </div>
    `;
  }).join('');

  return `
    <section class="landing-section" id="platform-features-section" aria-labelledby="features-explorer-title">
      <div class="landing-section-head">
        <span class="landing-section-kicker">✨ استكشف المنصة تفاعلياً</span>
        <h2 id="features-explorer-title" class="landing-section-title">أهم المميزات وما يمكنك فعله داخل المنصة</h2>
        <p class="landing-section-sub">اضغط على أي ميزة لعرض تفاصيلها والانتقال إليها مباشرة.</p>
      </div>

      <div class="lfe-grid">
        <!-- Right Column (RTL Start): Interactive 7-Feature List -->
        <div class="lfe-nav-list" role="tablist" aria-label="قائمة مميزات المنصة السبع">
          ${listItemsHtml}
        </div>

        <!-- Left Column (Desktop Live Animated Detail Stage) -->
        <div class="lfe-desktop-stage" id="landing-feature-stage" aria-live="polite">
          ${renderFeatureStageHtml(activeFeat, uiState.activeFeatureIdx, ctx)}
        </div>
      </div>
    </section>
  `;
}

function renderUniversityOptionRow(uni, activeId) {
  const isSel = activeId === uni.id;
  const engTag = uni.qs_eng_tech_rank_display
    ? `<span class="badge badge-rank-eng ltr-text">Eng ${escapeHtml(uni.qs_eng_tech_rank_display)}</span>`
    : '';
  const worldTag = uni.qs_world_rank_display
    ? `<span class="badge badge-rank-standard ltr-text">QS ${escapeHtml(uni.qs_world_rank_display)}</span>`
    : `<span class="badge badge-closed">غير مدرجة في QS العام</span>`;

  return `
    <button
      type="button"
      class="huc-option-item ${isSel ? 'is-selected' : ''}"
      data-select-home-uni="${escapeHtml(uni.id)}"
    >
      <div class="huc-opt-main">
        <div class="huc-opt-ar">
          ${escapeHtml(uni.name_ar)}
          ${uni.is_default ? '<span class="badge badge-priority" style="font-size:0.65rem;padding:1px 6px;">الافتراضي</span>' : ''}
        </div>
        <div class="huc-opt-en ltr-text">${escapeHtml(uni.name_en)}</div>
      </div>
      <div class="huc-opt-ranks">
        ${engTag}
        ${worldTag}
      </div>
    </button>
  `;
}

function renderComparatorDashboardHtml(homeUni, ctx) {
  const Compare = getCompareEngine();
  if (!Compare) return '';

  if (!homeUni) {
    return `
      <div class="huc-empty-dashboard">
        <div class="huc-empty-icon" aria-hidden="true">🏛️</div>
        <div>
          <strong>لم تختر كلية هندسة للمقارنة حالياً</strong>
          <p>اختر كلية الهندسة بجامعتك المصرية من القائمة أعلاه (أو استعد الافتراضي: كلية الهندسة — جامعة عين شمس) لمعرفة الجامعات المانحة الأعلى تصنيفاً منها في QS 2026.</p>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="huc-restore-default-btn">
          ↺ استعادة الافتراضي (هندسة عين شمس)
        </button>
      </div>
    `;
  }

  const summary = Compare.summarizePlatformAgainstHome(ctx.scholarships, homeUni);
  const isDefaultAinShams = homeUni.id === DEFAULT_HOME_UNIVERSITY.id;

  const topUpgradeCardsHtml =
    summary.topUpgrades.length > 0
      ? summary.topUpgrades
          .map(({ scholarship: s, comparison: cmp }) => {
            const c = ctx.countriesById.get(s.country_id);
            const gr = s.structured?.global_ranking || {};
            const rankDisp = gr.qs_eng_tech_rank_display
              ? `Eng ${gr.qs_eng_tech_rank_display}`
              : gr.qs_world_rank_display
                ? `QS ${gr.qs_world_rank_display}`
                : '';
            return `
              <a href="#/scholarship/${encodeURIComponent(s.id)}" class="huc-upgrade-card">
                <div class="huc-uc-top">
                  <span class="badge badge-rank-gold ltr-text">🏅 ${escapeHtml(rankDisp)}</span>
                  <span class="badge ${s.status === 'open' ? 'badge-open' : 'badge-upcoming'}">${s.status === 'open' ? '🚨 مفتوح الآن' : '🗓️ قريباً'}</span>
                </div>
                <div class="huc-uc-title">${escapeHtml(s.name_ar)}</div>
                <div class="huc-uc-meta">
                  <span class="flag-emoji">${escapeHtml(c?.flag || '🎓')}</span>
                  <span>${escapeHtml(c?.name_ar || '')}</span>
                  <span>·</span>
                  <span>${s.funding_type === 'full' ? '✨ تمويل كامل' : 'تمويل جزئي'}</span>
                </div>
                <div class="huc-uc-delta">${escapeHtml(cmp.tooltipAr)}</div>
              </a>
            `;
          })
          .join('')
      : '<div class="huc-empty-note">كل الجامعات المتاحة مقاربة أو أقل من تصنيفك المختار.</div>';

  return `
    <div class="huc-dashboard" id="huc-live-dashboard">
      <!-- Selected Home Faculty Banner -->
      <div class="huc-selected-banner">
        <div class="huc-sb-identity">
          <div class="huc-sb-top-row">
            <span class="flag-emoji" style="font-size:1.25rem;" aria-hidden="true">🇪🇬</span>
            <strong id="huc-selected-name-ar">${escapeHtml(homeUni.name_ar)}</strong>
            ${isDefaultAinShams ? '<span class="badge badge-priority">⭐ الافتراضي</span>' : ''}
            ${homeUni.isCustom ? '<span class="badge badge-source">إدخال يدوي</span>' : ''}
          </div>
          <div class="huc-sb-en ltr-text">${escapeHtml(homeUni.name_en)}</div>
          ${homeUni.sub_subjects_ar ? `<div class="huc-sb-sub">${escapeHtml(homeUni.sub_subjects_ar)}</div>` : ''}
          ${homeUni.note_ar ? `<div class="huc-sb-note">ℹ️ ${escapeHtml(homeUni.note_ar)}</div>` : ''}
        </div>

        <div class="huc-sb-ranks">
          <div class="huc-rank-pill is-eng">
            <span class="hrp-lbl">تصنيف الهندسة (QS Eng 2026)</span>
            <strong class="hrp-val ltr-text" id="huc-selected-eng-rank">${escapeHtml(homeUni.qs_eng_tech_rank_display || 'غير مدرج')}</strong>
          </div>
          <div class="huc-rank-pill is-world">
            <span class="hrp-lbl">التصنيف العالمي (QS World 2026)</span>
            <strong class="hrp-val ltr-text" id="huc-selected-world-rank">${escapeHtml(homeUni.qs_world_rank_display || 'غير مدرج')}</strong>
          </div>
        </div>
      </div>

      <!-- 4 Color-Coded Comparison KPI Cards -->
      <div class="huc-kpi-grid" aria-label="نتائج المقارنة مع جامعات المنصة">
        <article class="huc-kpi-card is-higher">
          <div class="hkc-label">⬆️ أعلى تصنيفاً من جامعتك</div>
          <div class="hkc-value ltr-text" id="huc-kpi-higher">${summary.higherCount}</div>
          <div class="hkc-sub">جامعة من أصل ${summary.totalUniversities} جامعة بالمنصة</div>
        </article>

        <article class="huc-kpi-card is-similar">
          <div class="hkc-label">↔️ مقاربة لتصنيف جامعتك</div>
          <div class="hkc-value ltr-text" id="huc-kpi-similar">${summary.similarCount}</div>
          <div class="hkc-sub">ضمن ±25 مركزاً في QS 2026</div>
        </article>

        <article class="huc-kpi-card is-lower">
          <div class="hkc-label">⬇️ أقل تصنيفاً من جامعتك</div>
          <div class="hkc-value ltr-text" id="huc-kpi-lower">${summary.lowerCount}</div>
          <div class="hkc-sub">أقل من ترتيب جامعتك في QS 2026</div>
        </article>

        <article class="huc-kpi-card is-specialized">
          <div class="hkc-label">🔬 جامعات بحثية متخصصة</div>
          <div class="hkc-value ltr-text" id="huc-kpi-specialized">${summary.specializedCount}</div>
          <div class="hkc-sub">مستوى عالمي (مثل KAUST و MBZUAI و KAIST)</div>
        </article>
      </div>

      <!-- Top 5 Open Higher-Ranked Opportunities -->
      <div class="huc-upgrades-section">
        <div class="huc-upgrades-head">
          <h3>🚀 أفضل 5 فرص مفتوحة لجامعات أعلى من تصنيف جامعتك</h3>
          <span class="count-pill">مرتبة بتصنيف الهندسة والعالمي</span>
        </div>
        <div class="huc-upgrades-grid">
          ${topUpgradeCardsHtml}
        </div>
      </div>

      <!-- Comparator Actions & Local Persistence Note -->
      <div class="huc-actions-bar">
        <div class="huc-actions-btns">
          <a href="#/scholarships?higher=1" class="btn btn-primary btn-sm" id="huc-view-higher-btn">
            ⬆️ عرض جميع المنح الأعلى من جامعتي (${summary.higherCount})
          </a>
          <a href="#/analysis" class="btn btn-secondary btn-sm">
            📊 فتح جدول تصنيف الجامعات الكامل
          </a>
          ${
            !isDefaultAinShams
              ? `<button type="button" class="btn btn-ghost btn-sm" id="huc-restore-default-btn">↺ استعادة هندسة عين شمس</button>`
              : ''
          }
          <button type="button" class="btn btn-ghost btn-sm cv-clear-btn" id="huc-clear-uni-btn">
            🗑️ إزالة المقارنة
          </button>
        </div>
        <div class="huc-persist-note">
          ✅ محفوظة محلياً في متصفحك — شارات المقارنة مع <strong>${escapeHtml(homeUni.short_name_ar || homeUni.name_ar)}</strong> تظهر الآن تلقائياً على بطاقات المنح وصفحات التفاصيل ولوحة التحليلات.
        </div>
      </div>
    </div>
  `;
}

function renderEgyptEngTableHtml(universities, activeId) {
  const rankedFirst = [...universities].sort((a, b) => {
    const ea = a.qs_eng_tech_rank_num ?? 99999;
    const eb = b.qs_eng_tech_rank_num ?? 99999;
    if (ea !== eb) return ea - eb;
    const wa = a.qs_world_rank_num ?? 99999;
    const wb = b.qs_world_rank_num ?? 99999;
    return wa - wb;
  });

  const rowsHtml = rankedFirst
    .map((u) => {
      const isSel = u.id === activeId;
      return `
        <tr class="${isSel ? 'is-selected-row' : ''}">
          <td>
            <button type="button" class="huc-table-pick-btn" data-select-home-uni="${escapeHtml(u.id)}">
              <strong>${escapeHtml(u.name_ar)}</strong>
              <span class="ltr-text" style="display:block;font-size:0.74rem;color:var(--text-muted);">${escapeHtml(u.name_en)}</span>
            </button>
          </td>
          <td>${u.qs_eng_tech_rank_display ? `<span class="badge badge-rank-eng ltr-text">${escapeHtml(u.qs_eng_tech_rank_display)}</span>` : '<span class="muted-dash">—</span>'}</td>
          <td>${u.qs_world_rank_display ? `<span class="badge badge-rank-standard ltr-text">${escapeHtml(u.qs_world_rank_display)}</span>` : '<span class="muted-dash">غير مدرجة</span>'}</td>
          <td><span class="spec-chip">${escapeHtml(u.sector_ar || 'مصرية')}</span></td>
        </tr>
      `;
    })
    .join('');

  return `
    <div class="huc-egypt-table-wrap">
      <table class="analysis-table">
        <thead>
          <tr>
            <th>كلية الهندسة والجامعة (مصر)</th>
            <th style="width:155px;">QS الهندسة والتكنولوجيا 2026</th>
            <th style="width:135px;">QS العالمي العام 2026</th>
            <th style="width:110px;">النوع</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
  `;
}

function renderComparatorSection(universities, ctx) {
  const homeUni = getHomeUniversity();
  const activeId = homeUni?.id || null;
  const Compare = getCompareEngine();
  const matchedList = Compare ? Compare.searchUniversities(universities, uiState.searchQuery) : universities;

  const quickChipsHtml = QUICK_PICK_EGYPT_IDS.map((id) => universities.find((u) => u.id === id))
    .filter(Boolean)
    .map(
      (u) => `
        <button
          type="button"
          class="filter-pill ${activeId === u.id ? 'is-active' : ''}"
          data-select-home-uni="${escapeHtml(u.id)}"
        >
          ${escapeHtml(u.short_name_ar || u.name_ar)}
          ${u.qs_eng_tech_rank_display ? `<span class="ltr-text" style="opacity:0.85;">(${escapeHtml(u.qs_eng_tech_rank_display)})</span>` : u.qs_world_rank_display ? `<span class="ltr-text" style="opacity:0.85;">(${escapeHtml(u.qs_world_rank_display)})</span>` : ''}
        </button>
      `
    )
    .join('');

  return `
    <section class="landing-section" id="home-university-comparator" aria-labelledby="comparator-title">
      <div class="huc-card">
        <div class="huc-card-head">
          <div>
            <span class="landing-section-kicker">🇪🇬 تصنيف كليات الهندسة بالجامعات المصرية · QS 2026</span>
            <h2 id="comparator-title" class="landing-section-title" style="margin-top:4px;">اعرف تصنيف جامعتك عالمياً وقارنها بمنح المنصة</h2>
            <p class="landing-section-sub" style="margin-top:4px;">أدخل اسم جامعتك المصرية (كلية الهندسة) لمعرفة ترتيبها في تصنيف QS 2026 للهندسة والتكنولوجيا والعالمي، وتحديد المنح التي تنقلك لجامعة أعلى تصنيفاً عند التقديم.</p>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" id="huc-toggle-egypt-table-btn">
            ${uiState.showEgyptTable ? 'إخفاء جدول كليات الهندسة بمصر ▲' : `📊 عرض جدول كليات الهندسة بمصر (${universities.length}) ▼`}
          </button>
        </div>

        <!-- Bilingual Searchable Selector -->
        <div class="huc-selector-area">
          <div class="huc-search-box-wrap">
            <label for="huc-uni-search-input" class="sr-only">ابحث عن كلية الهندسة بجامعتك المصرية</label>
            <span class="huc-search-icon" aria-hidden="true">🔍</span>
            <input
              type="search"
              id="huc-uni-search-input"
              class="af-select huc-search-input"
              dir="auto"
              placeholder="ابحث بالعربية أو الإنجليزية عن كلية الهندسة بمصر (مثال: عين شمس، القاهرة، الإسكندرية، GUC، Ain Shams، Cairo)..."
              autocomplete="off"
              value="${escapeHtml(uiState.searchQuery)}"
            />
            <div class="huc-autocomplete-popover ${uiState.showDropdown ? '' : 'hidden'}" id="huc-autocomplete-popover" role="listbox">
              ${
                matchedList.length > 0
                  ? matchedList.slice(0, 12).map((u) => renderUniversityOptionRow(u, activeId)).join('')
                  : '<div class="search-empty">لم نجد جامعة مصرية بهذا الاسم — استخدم زر الإدخال اليدوي بالأسفل.</div>'
              }
            </div>
          </div>

          <div class="huc-quick-row">
            <span class="huc-quick-label">اختيار سريع (كليات الهندسة بمصر):</span>
            <div class="filter-bar" role="group" aria-label="كليات الهندسة المصرية الأكثر بحثاً">
              ${quickChipsHtml}
              <button type="button" class="filter-pill ${uiState.showCustomForm ? 'is-active' : ''}" id="huc-toggle-custom-btn">
                ✏️ جامعتي غير موجودة بالقائمة (إدخال يدوي)
              </button>
            </div>
          </div>

          ${
            uiState.showCustomForm
              ? `
                <form class="huc-custom-form" id="huc-custom-uni-form">
                  <div class="af-field">
                    <label for="huc-custom-name">اسم الكلية / الجامعة المصرية</label>
                    <input type="text" id="huc-custom-name" class="af-select" dir="auto" required placeholder="مثال: كلية الهندسة — جامعة دمياط" />
                  </div>
                  <div class="af-field">
                    <label for="huc-custom-eng-rank">ترتيب QS للهندسة 2026 (اختياري)</label>
                    <input type="number" id="huc-custom-eng-rank" class="af-select ltr-text" min="1" max="1500" placeholder="اتركه فارغاً إن لم تكن مدرجة" />
                  </div>
                  <div class="af-field">
                    <label for="huc-custom-world-rank">ترتيب QS العالمي 2026 (اختياري)</label>
                    <input type="number" id="huc-custom-world-rank" class="af-select ltr-text" min="1" max="1600" placeholder="اتركه فارغاً إن لم تكن مدرجة" />
                  </div>
                  <div class="huc-custom-submit">
                    <button type="submit" class="btn btn-primary btn-sm">💾 حفظ ومقارنة</button>
                  </div>
                </form>
              `
              : ''
          }
        </div>

        ${uiState.showEgyptTable ? renderEgyptEngTableHtml(universities, activeId) : ''}

        <!-- Live Comparison Dashboard -->
        ${renderComparatorDashboardHtml(homeUni, ctx)}
      </div>
    </section>
  `;
}

/* ==========================================================================
   Main View Render & Event Wiring
   ========================================================================== */

function renderFullLanding(universities) {
  if (!activeMountEl || !activeContext) return;
  const ctx = activeContext;

  activeMountEl.innerHTML = `
    <div class="container page-enter landing-page">
      ${renderHeroSection(ctx)}
      ${renderHowItWorksSection(ctx)}
      ${renderInteractiveFeaturesSection(ctx)}
      ${renderComparatorSection(universities, ctx)}
    </div>
  `;

  bindLandingEvents(universities);
}

function updateActiveFeatureUi(nextIdx) {
  if (nextIdx < 0 || nextIdx >= PLATFORM_FEATURES.length) return;
  uiState.activeFeatureIdx = nextIdx;
  const feat = PLATFORM_FEATURES[nextIdx];

  // Update list buttons & mobile inline panels cleanly without re-rendering whole page
  activeMountEl?.querySelectorAll('[data-feature-wrap]').forEach((wrap) => {
    const idx = Number(wrap.dataset.featureWrap);
    const active = idx === nextIdx;
    wrap.classList.toggle('is-active', active);
    const btn = wrap.querySelector('.lfe-nav-btn');
    if (btn) {
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    }
    const mobilePanel = wrap.querySelector('.lfe-mobile-panel');
    if (mobilePanel) {
      mobilePanel.classList.toggle('is-open', active);
    }
  });

  // Animate desktop detail stage cleanly
  const stage = document.getElementById('landing-feature-stage');
  if (stage && activeContext) {
    stage.innerHTML = renderFeatureStageHtml(feat, nextIdx, activeContext);
  }
}

function bindLandingEvents(universities) {
  if (!activeMountEl || !activeContext) return;
  const Compare = getCompareEngine();

  // Smooth scroll CTA to Home University Comparator
  document.getElementById('landing-scroll-comparator-btn')?.addEventListener('click', () => {
    document.getElementById('home-university-comparator')?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
  });

  // Interactive 7-Feature Explorer (click + keyboard ArrowUp/ArrowDown)
  activeMountEl.querySelectorAll('.lfe-nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      updateActiveFeatureUi(Number(btn.dataset.featureIdx));
    });
    btn.addEventListener('keydown', (e) => {
      const idx = Number(btn.dataset.featureIdx);
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        const next = (idx + 1) % PLATFORM_FEATURES.length;
        updateActiveFeatureUi(next);
        document.getElementById(`feature-tab-${next}`)?.focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const prev = (idx - 1 + PLATFORM_FEATURES.length) % PLATFORM_FEATURES.length;
        updateActiveFeatureUi(prev);
        document.getElementById(`feature-tab-${prev}`)?.focus();
      }
    });
  });

  // Toggle full Egypt Faculties of Engineering QS 2026 table
  document.getElementById('huc-toggle-egypt-table-btn')?.addEventListener('click', () => {
    uiState.showEgyptTable = !uiState.showEgyptTable;
    renderFullLanding(universities);
  });

  // Toggle manual custom university form
  document.getElementById('huc-toggle-custom-btn')?.addEventListener('click', () => {
    uiState.showCustomForm = !uiState.showCustomForm;
    renderFullLanding(universities);
  });

  // Searchable autocomplete for Egyptian Faculties of Engineering
  const searchInput = document.getElementById('huc-uni-search-input');
  const popover = document.getElementById('huc-autocomplete-popover');

  const refreshAutocomplete = () => {
    if (!popover) return;
    const matched = Compare ? Compare.searchUniversities(universities, uiState.searchQuery) : universities;
    const activeId = getHomeUniversity()?.id || null;
    popover.innerHTML =
      matched.length > 0
        ? matched.slice(0, 12).map((u) => renderUniversityOptionRow(u, activeId)).join('')
        : '<div class="search-empty">لم نجد جامعة مصرية بهذا الاسم — استخدم الإدخال اليدوي بالأسفل.</div>';
    popover.classList.remove('hidden');
    uiState.showDropdown = true;
    wireOptionSelectButtons(popover, universities);
  };

  searchInput?.addEventListener('focus', () => {
    refreshAutocomplete();
  });

  searchInput?.addEventListener('input', (e) => {
    uiState.searchQuery = e.target.value;
    refreshAutocomplete();
  });

  // Close autocomplete when clicking outside search wrap
  activeMountEl.addEventListener('click', (e) => {
    if (popover && !e.target.closest('.huc-search-box-wrap')) {
      popover.classList.add('hidden');
      uiState.showDropdown = false;
    }
  });

  // Quick-pick chips & table pick buttons
  wireOptionSelectButtons(activeMountEl, universities);

  // Custom Manual University Form
  document.getElementById('huc-custom-uni-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const nameVal = document.getElementById('huc-custom-name')?.value?.trim();
    if (!nameVal) return;
    const engRaw = document.getElementById('huc-custom-eng-rank')?.value?.trim();
    const worldRaw = document.getElementById('huc-custom-world-rank')?.value?.trim();
    const engNum = engRaw ? parseInt(engRaw, 10) : null;
    const worldNum = worldRaw ? parseInt(worldRaw, 10) : null;

    saveHomeUniversity({
      id: 'custom-egypt-eng',
      isCustom: true,
      is_default: false,
      name_ar: nameVal,
      name_en: nameVal,
      short_name_ar: nameVal,
      country_ar: 'مصر',
      country_code: 'EG',
      qs_eng_tech_rank_num: Number.isFinite(engNum) && engNum > 0 ? engNum : null,
      qs_eng_tech_rank_display: Number.isFinite(engNum) && engNum > 0 ? `#${engNum}` : null,
      qs_world_rank_num: Number.isFinite(worldNum) && worldNum > 0 ? worldNum : null,
      qs_world_rank_display: Number.isFinite(worldNum) && worldNum > 0 ? `#${worldNum}` : null,
      note_ar:
        !engNum && !worldNum
          ? 'جامعة مدخلة يدوياً (غير مدرجة في تصنيف QS العالمي العام 2026).'
          : 'تصنيف مدخل يدوياً للمقارنة الفورية عبر المنصة.',
    });
    uiState.showCustomForm = false;
    uiState.searchQuery = '';
    uiState.showDropdown = false;
    activeContext.showToast?.(`تم حفظ «${nameVal}» وتحديث المقارنات عبر المنصة 🏛️`);
    renderFullLanding(universities);
  });

  // Clear / Restore Default Home University buttons
  document.getElementById('huc-clear-uni-btn')?.addEventListener('click', () => {
    clearHomeUniversity();
    activeContext.showToast?.('تم إزالة جامعة المقارنة من متصفحك 🗑️');
    renderFullLanding(universities);
  });

  document.getElementById('huc-restore-default-btn')?.addEventListener('click', () => {
    resetDefaultHomeUniversity();
    uiState.searchQuery = '';
    activeContext.showToast?.('تم استعادة الافتراضي: كلية الهندسة — جامعة عين شمس 🇪🇬');
    renderFullLanding(universities);
  });
}

function wireOptionSelectButtons(scopeEl, universities) {
  scopeEl.querySelectorAll('[data-select-home-uni]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.dataset.selectHomeUni;
      const chosen = universities.find((u) => u.id === id);
      if (!chosen) return;
      saveHomeUniversity(chosen);
      uiState.searchQuery = '';
      uiState.showDropdown = false;
      activeContext?.showToast?.(`تم اختيار «${chosen.short_name_ar || chosen.name_ar}» وتفعيل المقارنة عبر المنصة ✅`);
      renderFullLanding(universities);
    });
  });
}

/* ==========================================================================
   Public Module API
   ========================================================================== */

export const ScholarshipsLanding = {
  async render(containerEl, context) {
    const token = ++renderSeq;
    activeMountEl = containerEl;
    activeContext = context;

    // Render immediately with default Ain Shams Engineering if JSON isn't cached yet, then hydrate full 36-faculty list cleanly
    const initialList = cachedHomeUniversities || [DEFAULT_HOME_UNIVERSITY];
    renderFullLanding(initialList);

    if (!cachedHomeUniversities) {
      const loaded = await ensureHomeUniversities();
      if (token !== renderSeq) return;
      renderFullLanding(loaded);
    }
  },
};

if (typeof window !== 'undefined') {
  window.ScholarshipsLanding = ScholarshipsLanding;
}
