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
| `version` | `string` (SemVer) | Yes | Schema version (currently `"1.0.0"`). |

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

### 4.1 `requirements` Object

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `degree_required` | `string` | Yes | Eligible prior degree(s), e.g. `"بكالوريوس هندسة ميكاترونيكس أو ميكانيكا أو كهرباء"`. |
| `min_gpa` | `string` | Yes | Minimum GPA / grade requirement in clear Arabic + numerical scale. |
| `language_tests` | `string` | Yes | Required English or local language tests (IELTS, TOEFL, GRE, TestDaF, etc.). |
| `skills_and_qualifications` | `string[]` | Yes | Bulleted technical/research skills (ROS2, Embedded C/C++, CAD, MATLAB, publications, etc.). |
| `required_documents` | `string[]` | Yes | Bulleted document checklist. **Used directly by the frontend to generate the user's interactive Document Readiness Checklist in `localStorage`.** |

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
