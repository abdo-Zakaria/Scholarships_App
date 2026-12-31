# Scholarships_App — Knowledge Base Standards Schema (`Phase 5`)

This specification defines the authoritative JSON contracts for:
1. `docs/data/writing_standards.json` — Graduate Admissions Letters & Supervisor Outreach Standards
2. `docs/data/cv_ats_standards.json` — Engineering ATS & Graduate Academic CV Auditing Standards
3. `docs/data/prep_guide.json` — Exam Registration (Egypt/Global), MOI Waivers, Recommendation Letters, Supervisor Outreach, Attestation (`uni-assist`/`WES`/MOFA), and 6-Month Roadmap (Phase 8)

Both files align strictly with the 5 canonical track IDs defined in `docs/data/SCHEMA.md` (`general_engineering`, `automation`, `mechatronics`, `robotics`, `biomechatronics`), use clean UTF-8 without BOM, and are validated by `scripts/validate_standards.py`.

---

## 1. `docs/data/writing_standards.json`

Encodes the structural, stylistic, and machine-checkable rubric standards for all **6 selectable graduate admissions documents**:
`sop`, `lom`, `loi`, `personal_statement`, `research_proposal`, `cold_email`.

### Top-Level Structure
| Key | Type | Description |
| --- | --- | --- |
| `metadata` | `object` | `{ version, last_updated, language_support: ["ar", "en"], sources_summary }` |
| `comparison_matrix` | `array` | 6-row side-by-side comparison matching the exact 6 `document_types[].id` values (`id`, `name_ar`, `name_en`, `typical_regions`, `typical_word_range`, `tone_ar`, `format_style`, `primary_focus_ar`). |
| `document_types` | `array` | Full specifications for each of the 6 document types. |
| `authoritative_resources` | `array` | Verified `https://` reference guides (`title`, `organization`, `category`, `description_ar`, `url`). |

### `document_types[]` Specification
| Field | Type | Constraints |
| --- | --- | --- |
| `id` | `string` | One of `sop`, `lom`, `loi`, `personal_statement`, `research_proposal`, `cold_email`. |
| `short_code` | `string` | Short UI badge (`SOP`, `LOM`, `LOI`, `PS`, `RP`, `EMAIL`). |
| `name_en`, `name_ar` | `string` | Bilingual display names. |
| `where_used_ar` | `string[]` | Regions and flagship scholarships/universities requesting this document. |
| `when_to_choose_ar` | `string` | Clear Arabic decision rule for choosing this document type. |
| `core_questions_answered_ar` | `string[]` | Core admissions committee questions the draft must answer. |
| `word_count` | `object` | `{ min, max, ideal, special_cases_ar: string[] }` (`min <= ideal <= max`). |
| `formatting_rules` | `object` | `{ font_recommendations: string[], font_size_pt, line_spacing, max_pages, layout_style_ar, include_formal_letter_header: boolean }`. |
| `taught_vs_research_guidance_ar` | `object` | `{ taught_msc_ar, research_msc_phd_ar }`. |
| `sections` | `array` | Ordered sections (`id`, `order`, `name_en`, `name_ar`, `weight_percent_min`, `weight_percent_max`, `target_percent`, `guidance_ar`, `before_weak_example_en`, `after_strong_example_en`). **Invariant: `sum(target_percent) === 100` for every document type.** |
| `best_practices` | `array` | `{ id, title_ar, explanation_ar }`. |
| `red_flags` | `array` | Machine-checkable rules `{ id, title_ar, explanation_ar, severity: "high"\|"medium", fix_tip_ar, regex_patterns: string[] }`. All regexes MUST compile in both Python `re` and JavaScript `RegExp(..., 'i')`. |
| `prompt_blueprint` | `object` | `{ system_role_en, required_user_inputs: string[], structural_instructions_en, strict_constraints_en }` enforcing zero fabrication of CV facts. |

---

## 2. `docs/data/cv_ats_standards.json`

Encodes the 100-point Engineering ATS + Graduate Academic CV scoring rubric, domain keyword banks, regional CV norms, and Google XYZ before/after rewrites.

### Top-Level Structure
| Key | Type | Description |
| --- | --- | --- |
| `metadata` | `object` | `{ version, last_updated, total_points: 100, standards_basis }` |
| `scoring_rubric` | `array` | Exactly **6 auditable pillars** whose `max_points` MUST sum strictly to `100`. |
| `regional_cv_norms` | `object` | Keyed by `usa_canada_uk`, `germany_europe`, `gulf_saudi_qatar`, `east_asia` (`region_name_ar`, `preferred_length_ar`, `photo_policy_ar`, `key_expectations_ar`). |
| `before_after_bullets` | `array` | Authentic Mechatronics Google XYZ rewrites (`track`, `before_en`, `after_en`, `explanation_ar`). |
| `authoritative_resources` | `array` | Verified `https://` CV/ATS guides (`title`, `organization`, `category`, `description_ar`, `url`). |

### The 6 Auditable Scoring Pillars (`scoring_rubric[]`)
| Pillar ID | Max Points | Primary Audit Signals |
| --- | --- | --- |
| `ats_parseability` | `20` | Text extraction density, standard ATS headings (`education`, `experience`, `projects`, `skills`, `publications`, `certifications`, `awards`), contact links (email, phone, LinkedIn, GitHub/Portfolio), and PDF layout warnings. |
| `quantified_impact` | `20` | Google XYZ / STAR ratio + 8 measurable engineering metric regex groups (`%`, `Hz/kHz`, `ms`, `RMSE/F1/mAP`, `DOF/Nm/V/mm`, `2x/10x`, scale counts, cost reductions). |
| `action_verbs_and_language` | `15` | 90+ strong engineering action verbs, weak passive/filler phrases (`responsible for`, `worked on`, etc.), and first-person pronoun detector (`I/me/my`). |
| `mechatronics_domain_keywords` | `20` | Mapped strictly to the 5 canonical track IDs (`general_engineering`, `automation`, `mechatronics`, `robotics`, `biomechatronics`). Each track defines `core_keywords` and `bonus_keywords` as `{ label, aliases: string[], pattern: string }` for zero-false-positive matching. |
| `academic_scholarship_readiness` | `15` | Regex extractors for GPA/grades (4.0, %, Arabic/Honors), degree & graduation year, graduation projects/publications/competitions (IEEE, Formula Student, MATE ROV, RoboCup), standardized tests (IELTS, TOEFL, GRE, TestDaF, JLPT, TOPIK), and proof links (GitHub, Scholar, ORCID). |
| `structure_and_length` | `10` | Optimal word count (`300` min, `400–950` ideal, `1300` max for 1–2 page new-grad CV), bullet ratio, reverse-chronological date patterns, and regional personal-info ATS flags (DOB, marital status, religion/military, national ID). |

---

## 3. Downstream Phase Consumption Map

| Upcoming Phase | Consumed Files & Keys | Purpose |
| --- | --- | --- |
| **Phase 8 — Prep Guide Hub** | `writing_standards.comparison_matrix`, `writing_standards.document_types`, `writing_standards.authoritative_resources`, `cv_ats_standards.regional_cv_norms`, `cv_ats_standards.before_after_bullets`, `cv_ats_standards.authoritative_resources` | Powers the interactive Arabic reference guide comparing all 6 letter types, MIT-style before/after transformations, regional CV rules, and verified external guides. |
| **Phase 9 — Client-Side CV ATS Checker** | `cv_ats_standards.scoring_rubric` (all 6 pillars, keyword regexes, extractors, thresholds) + `regional_cv_norms` | Runs 100% in-browser on extracted PDF/DOCX/text CVs to produce a transparent 0–100 breakdown, detected track match, missing domain keywords, and structured CV profile stored in `localStorage`. |
| **Phase 10 — Guided SOP / Letter Studio** | `writing_standards.document_types[].{sections, word_count, formatting_rules, taught_vs_research_guidance_ar, prompt_blueprint}` | Lets the user pick any of the 6 document types + target scholarship, fills structured prompts from their parsed CV profile, and generates standard-compliant copy-ready AI prompts or drafts without inventing facts. |
| **Phase 11 — Automated Rubric Checker** | `writing_standards.document_types[].{word_count, sections, red_flags}` + `cv_ats_standards.scoring_rubric[quantified_impact, mechatronics_domain_keywords]` | Evaluates user letter drafts in real time using `new RegExp(pattern, 'i')` to flag clichés, generic flattery, apologetic tone, word-count drift, and missing program-specific hooks. |
