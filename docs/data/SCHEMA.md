# Scholarships_App — Data Schema Specification

This document defines the production JSON schema for `docs/data/scholarships.json`.
All Phase 2–4 automation pipelines (Python scrapers, Serper/Gemini extraction, validation scripts, and GitHub Actions) **must** emit data strictly conforming to this contract so the static frontend in `/docs` renders cleanly with zero build steps.

---

## Top-Level Structure

```json
{
  "metadata": { ... },
  "continents": [ ... ],
  "countries": [ ... ],
  "scholarships": [ ... ]
}
```

---

## 1. `metadata` (Object)

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `last_updated` | `string` (ISO 8601 date `YYYY-MM-DD`) | Yes | Date of the most recent automated/manual dataset update. |
| `version` | `string` (SemVer) | Yes | Schema version (currently `"1.3.0"` with Phase 6 `structured` enrichment + Phase 7 `global_ranking`). |

---

## 2. `continents` (Array of Objects)

Defines the top navigation continent tabs in display order.

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `id` | `string` (snake_case) | Yes | Unique continent key: `"asia"`, `"europe"`, `"north_america"`, `"oceania"`. |
| `name_ar` | `string` | Yes | Arabic label shown in the navigation bar and breadcrumbs. |
| `order` | `integer` | Yes | Ascending sort order (`1` = first tab from the right in RTL). |

---

## 3. `countries` (Array of Objects)

Defines countries inside continent dropdowns and the Country Priority Grid.

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `id` | `string` (snake_case) | Yes | Unique URL slug used in `#/country/<country_id>` (e.g., `"saudi_arabia"`). |
| `continent_id` | `string` | Yes | Foreign key referencing `continents[].id`. |
| `name_ar` | `string` | Yes | Arabic country name. |
| `name_en` | `string` | Yes | English country name (used for search & secondary display). |
| `flag` | `string` (Unicode emoji) | Yes | Flag emoji (e.g., `"🇸🇦"`). |
| `priority_tier` | `integer` (`1`..`5`) | Yes | User preference tier (`1` = highest priority, `5` = lowest priority). Countries in dropdowns and home KPIs sort strictly by `priority_tier` ascending, then `is_priority` descending. |
| `is_priority` | `boolean` | Yes | Whether to display the `⭐` indicator and include in the Home Page Priority Grid. |

---

## 4. `scholarships` (Array of Objects)

Each entry represents a single university or national/embassy scholarship. Multi-track programs are stored **once** and linked to multiple tabs via the `tracks` array.

| Field | Type | Required | Allowed Values / Format | Description |
| --- | --- | --- | --- | --- |
| `id` | `string` (kebab-case) | Yes | Unique slug (e.g., `"sa-kaust-ms-phd"`) | Used in `#/scholarship/<id>` and `localStorage` tracker keys. **Must remain stable across pipeline runs** so user checklists and notes persist. |
| `country_id` | `string` | Yes | Must match `countries[].id` | Country owning this scholarship. |
| `type` | `string` | Yes | `"university"` \| `"embassy"` | `"embassy"` entries render in the top Country Banner (`🏛️ منح السفارة والحكومة`); `"university"` entries render inside the 5 specialization tabs. |
| `name_ar` | `string` | Yes | Arabic string | Primary display title of the university or government program. |
| `name_en` | `string` | Yes | English string | Official English name (preserves acronyms like KAUST, DAAD, KAIST). |
| `program_name` | `string` | Yes | String (Arabic/English) | Specific degree or scholarship track name. |
| `tracks` | `string[]` | Yes | Subset of the 5 allowed track IDs | Determines which Country Page specialization tabs include this entry. |
| `funding_type` | `string` | Yes | `"full"` \| `"partial"` | Controls funding badges and urgent `!` alerts (urgent `!` triggers **only** when `status === "open"` AND `funding_type === "full"`). |
| `funding_details` | `string[]` | Yes | Array of Arabic bullet points | Concrete financial coverage items (tuition, stipend, housing, flights, insurance). |
| `status` | `string` | Yes | `"open"` \| `"upcoming"` \| `"closed"` | Current application cycle status. |
| `deadline` | `string \| null` | Yes | `YYYY-MM-DD` or `null` | Exact submission deadline for the active or most recent cycle. Set to `null` if not yet announced. |
| `expected_opening` | `string` | Yes | Arabic human-readable string | Expected opening window (e.g., `"أكتوبر 2027"`, `"يناير - فبراير سنوياً"`). Used for `upcoming` cards and next-cycle hints on `closed` cards. |
| `apply_url` | `string` (HTTPS URL) | Yes | Valid URL | Direct official application portal or announcement link. |
| `source_url` | `string \| null` | No | Valid URL or `null` | Optional secondary link to the official source/announcement if different from `apply_url`. |
| `source_type` | `string` | Yes | `"official"` \| `"linkedin"` | Provenance of the listing (official university/government portal vs. LinkedIn lab/RA announcement). |
| `requirements` | `object` | Yes | See Section 4.1 | Structured academic, language, skill, and document requirements. |
| `arabic_summary` | `string` | Yes | Arabic paragraph | Concise executive summary tailored for a Mechatronics Engineering graduate. |
| `last_checked` | `string` (`YYYY-MM-DD`) | Yes | ISO date string | Last date the pipeline or human verified this scholarship's status and deadline. |
| `structured` | `object` | Yes | See Section 4.2 | Normalized machine-readable admission thresholds, document types, tags, keywords, and deterministic ease score powering Phases 7–11. |

### 4.1 `requirements` Object

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `degree_required` | `string` | Yes | Eligible prior degree(s), e.g. `"بكالوريوس هندسة ميكاترونيكس أو ميكانيكا أو كهرباء"`. |
| `min_gpa` | `string` | Yes | Minimum GPA / grade requirement in clear Arabic + numerical scale. |
| `language_tests` | `string` | Yes | Required English or local language tests (IELTS, TOEFL, GRE, TestDaF, etc.). |
| `skills_and_qualifications` | `string[]` | Yes | Bulleted technical/research skills (ROS2, Embedded C/C++, CAD, MATLAB, publications, etc.). |
| `required_documents` | `string[]` | Yes | Bulleted document checklist. **Used directly by the frontend to generate the user's interactive Document Readiness Checklist in `localStorage`.** |

### 4.2 `structured` Object (Phase 6 Enrichment)

Every scholarship includes a normalized `structured` object aligned with `docs/data/writing_standards.json` and `docs/data/cv_ats_standards.json`:

| Field | Type | Allowed Values / Range | Description |
| --- | --- | --- | --- |
| `min_gpa_4` | `number \| null` | `0.0`..`4.0` or `null` | Normalized GPA threshold on a 4.0 scale (`null` if holistic / no published floor). |
| `min_gpa_percent` | `integer \| null` | `0`..`100` or `null` | Equivalent percentage grade floor (`null` if not published). |
| `ielts_min` | `number \| null` | `4.0`..`9.0` or `null` | Minimum IELTS Academic band (`null` if optional, waived by prep year, or TOEFL-only). |
| `toefl_ibt_min` | `integer \| null` | `40`..`120` or `null` | Minimum TOEFL iBT score (`null` if optional or IELTS/prep only). |
| `english_waiver_possible` | `boolean` | `true` \| `false` | `true` if English-taught B.Sc. MOI letter, internal university exam, or preparatory language year can satisfy/waive IELTS/TOEFL. |
| `gre_requirement` | `string` | `"required"` \| `"optional"` \| `"not_required"` | Standardized GRE exam requirement. |
| `recommendation_letters_count` | `integer` | `0`..`5` | Number of required academic/professional recommendation letters. |
| `requires_research_proposal` | `boolean` | `true` \| `false` | Whether a formal Research Proposal / Study Plan is required. |
| `requires_supervisor_contact` | `boolean` | `true` \| `false` | Whether contacting a professor / obtaining pre-acceptance is required or strongly decisive. |
| `primary_doc_type` | `string` | Valid ID in `writing_standards.json` (`sop`, `lom`, `loi`, `personal_statement`, `research_proposal`, `cold_email`) | Primary admissions document requested by this scholarship/region. |
| `secondary_doc_types` | `string[]` | Valid IDs in `writing_standards.json` (excluding `primary_doc_type`) | Supporting documents (e.g., `["cold_email"]`, `["research_proposal"]`, `["personal_statement"]`). |
| `doc_word_limit` | `integer \| null` | Positive integer or `null` | Target/maximum word limit (e.g., `750` for KAUST SOP, `550`–`650` for German LOM, `1000` for US SOP). |
| `required_tags` | `string[]` | Subset of canonical enum below | Normalized tags powering Phase 7 Requirements Analytics charts. |
| `preferred_skill_keywords` | `string[]` | 4–10 engineering keywords (min 3) | High-signal Mechatronics/Robotics skills aligned with `docs/data/cv_ats_standards.json`. |
| `ease_score` | `integer` | `1`..`100` (clamped `10`..`98`) | Deterministic accessibility score (higher = fewer admission barriers). |
| `ease_tier` | `string` | `"accessible"` (`>= 70`) \| `"moderate"` (`45`..`69`) \| `"competitive"` (`< 45`) | Accessibility bucket derived strictly from `ease_score`. |
| `ease_reasons_ar` | `string[]` | 2–4 concise Arabic strings | Deterministic Arabic bullet explanations summarizing the main accessibility drivers and barriers. |
| `global_ranking` | `object` | See Section 4.2.1 | Verified global university rankings (`QS World University Rankings 2026` & `QS Subject: Engineering & Technology 2026`) powering the Analytics Leaderboard and university ranking badges. |

#### 4.2.1 `structured.global_ranking` Object (Phase 7 Enrichment)

| Field | Type | Allowed Values / Format | Description |
| --- | --- | --- | --- |
| `qs_world_rank_num` | `integer \| null` | Positive integer (`>= 1`) or `null` | Numeric lower bound for accurate sorting (e.g., `1` for MIT, `7` for ETH Zurich, `711` for `#711-720`). `null` for embassies, multi-university fellowships, or specialized graduate-only research institutes excluded from general undergraduate-weighted QS overall tables. |
| `qs_world_rank_display` | `string \| null` | Starts with `"#"` (e.g., `"#1"`, `"#711-720"`) or `null` | Human-readable rank string; must be non-null iff `qs_world_rank_num` is non-null. |
| `qs_eng_tech_rank_num` | `integer \| null` | Positive integer (`>= 1`) or `null` | Numeric lower bound for **QS World University Rankings by Subject 2026: Engineering & Technology** when verified, else `null`. |
| `qs_eng_tech_rank_display` | `string \| null` | Starts with `"#"` (e.g., `"#1"`, `"#78"`) or `null` | Human-readable Engineering & Technology subject rank string; non-null iff `qs_eng_tech_rank_num` is non-null. |
| `ranking_tier` | `string` | `"top_10"` \| `"top_50"` \| `"top_100"` \| `"top_250"` \| `"top_500"` \| `"ranked_500_plus"` \| `"specialized_research"` \| `"multi_university"` | Derived strictly from `type` and `qs_world_rank_num`: `1–10` → `top_10`, `11–50` → `top_50`, `51–100` → `top_100`, `101–250` → `top_250`, `251–500` → `top_500`, `> 500` → `ranked_500_plus`; embassies/national/Erasmus programs → `multi_university`; graduate-only/specialized research institutes without general QS overall rank (e.g. KAUST, HBKU, Sant'Anna, KAIST, MBZUAI) → `specialized_research`. |
| `ranking_source` | `string` | Non-empty string (currently `"QS World University Rankings 2026"`) | Citation for the exact verified ranking edition. |
| `ranking_note_ar` | `string \| null` | Arabic string or `null` | Short honest Arabic note when helpful (especially for `specialized_research` or `multi_university`). |

#### Canonical `required_tags` Enum
`"sop_or_lom"`, `"ielts_or_toefl"`, `"gre"`, `"recommendation_letters"`, `"cv"`, `"transcript"`, `"research_proposal"`, `"supervisor_acceptance"`, `"passport"`, `"english_waiver_or_prep"`, `"portfolio_or_projects"`, `"work_or_research_exp"`.

#### Deterministic `ease_score` Formula (`scripts/scoring_utils.py`)
Computed identically across `enrich_scholarships.py` and `daily_updater.py`:
- **Base score**: `76`
- **GPA strictness**: `min_gpa_4 >= 3.5` (`-18`), `3.2 <= min_gpa_4 < 3.5` (`-10`), `3.0 <= min_gpa_4 < 3.2` (`-5`), `min_gpa_4 <= 2.8` or `null` (`+5`)
- **English barrier**: effective IELTS `>= 7.0` (`-12`), `6.5` (`-6`), `<= 6.0` (`-2`), neither IELTS nor TOEFL required (`+6`); plus `english_waiver_possible == true` (`+6`)
- **GRE**: `"required"` (`-14`), `"optional"` (`-3`), `"not_required"` (`+4`)
- **Research proposal required**: `-8`
- **Supervisor contact/acceptance required**: `-10`
- **Recommendation letters**: `>= 3` (`-4`), `<= 1` (`+2`)
- **Funding & embassy accessibility**: `funding_type == "full"` (`+4`), `type == "embassy"` (`+3`)
- **Clamping**: `max(10, min(98, score))` -> `"accessible"` (`>= 70`), `"moderate"` (`45`..`69`), `"competitive"` (`< 45`).

---

## 5. Canonical Track IDs (`tracks[]`)

Only the following 5 IDs are recognized by the Country Page tabs:

| Track ID | Tab Order | Arabic Label | Subtitle / Scope |
| --- | --- | --- | --- |
| `general_engineering` | 1 | هندسة وعلوم عامة | Software, Mechanical Design, Electrical, Embedded, AI |
| `automation` | 2 | أوتوميشن | Automation & Control |
| `mechatronics` | 3 | ميكاترونيكس | Mechatronics |
| `robotics` | 4 | روبوتيكس | Robotics |
| `biomechatronics` | 5 | بايو ميكاترونيكس | Bio-Mechatronics |

---

## 6. Frontend Business Rules Coupled to Schema

1. **Urgent Alert Badge (`!`) in Continent Dropdowns & Country Cards**:
   Shown **only** when a country has at least one scholarship matching:
   ```js
   s.status === "open" && s.funding_type === "full"
   ```
2. **Home Page "Open Free Scholarships" Sort Order**:
   1. `country.priority_tier` ascending (`1` → `5`)
   2. `deadline` ascending (nearest deadline first; `null` last)
3. **Country Page University Tab Sort Order**:
   1. `status`: `"open"` → `"upcoming"` → `"closed"`
   2. `funding_type`: `"full"` before `"partial"`
   3. `deadline`: ascending (`null` last)
4. **Checklist Persistence Stability**:
   The frontend hashes or indexes checklist items by exact document string (normalized) under each scholarship `id`. Phase 2–3 scrapers should avoid gratuitously changing `id` values or rewriting unchanged `required_documents` strings.
