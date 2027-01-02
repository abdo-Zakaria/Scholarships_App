# 🎓 Scholarships_App (V2) — بوابة منح وأدوات القبول لخريجي هندسة الميكاترونيكس

منصة ويب عربية بالكامل (`RTL`) ومجانية 100% بدون أي خطوة بناء (`Zero-Build Static SPA`) تعمل مباشرة على **GitHub Pages** من مجلد `/docs`، ومصممة خصيصاً لخريجي **هندسة الميكاترونيكس** للتخطيط، فحص الجاهزية، كتابة خطابات القبول، ومتابعة المنح العالمية (ماجستير / دكتوراه / زمالات بحثية) عبر 5 تخصصات أساسية:

- **هندسة وعلوم عامة** (`general_engineering` — Software, Mechanical Design, Electrical, Embedded, AI)
- **أوتوميشن** (`automation` — Automation & Control)
- **ميكاترونيكس** (`mechatronics`)
- **روبوتيكس** (`robotics`)
- **بايو ميكاترونيكس** (`biomechatronics`)

A complete **V2 Graduate Admissions Hub** (zero-build Arabic RTL SPA hosted from `/docs` + automated **Serper.dev + Gemini AI** daily update pipeline on GitHub Actions).

---

## ✨ Complete V2 Platform Features | مميزات المنصة الكاملة

### 1. Animated Landing Page, Global Scholarship Explorer & Priority Tracker (`#/`, `#/scholarships`, `#/country/<id>`, `#/scholarship/<id>`, `#/my-tracker`)
- **237 Verified Scholarships across 29 Countries & 4 Continents**: Covers national/embassy fellowships (Study in Saudi, Türkiye Bursları, TÜBİTAK 2215, DAAD, 8 Erasmus Mundus Joint Masters, MSCA Doctoral Networks, EIT Manufacturing & Digital, Stipendium Hungaricum, MAECI, Chevening, Fulbright Egypt, CSC, ANSO, HKPFS, Taiwan MOE/ICDF, SINGA, A*STAR ARAP, GKS, MEXT, Vanier, OGS, Australia Awards/RTP, CSIRO Data61, Manaaki New Zealand) and 199 flagship Mechatronics/Robotics/Bio-Mechatronics universities & elite European/Asian research institutes (IMPRS-IS, Fraunhofer IPA, DLR RMC, DFKI, IIT Genoa, Inria, LAAS-CNRS, OIST, UST Korea, UCAS, SMART MIT-Singapore).
- **Home University QS 2026 Comparator**: Compares all ranked international universities directly against Egyptian Faculties of Engineering (`home_universities.json`, defaulting to Faculty of Engineering, Ain Shams University) using QS 2026 Engineering & Technology + World Rankings.
- **Priority-First Continent Navigation**: Sticky hover dropdowns (`آسيا`, `أوروبا`, `أمريكا الشمالية`, `أستراليا وأوقيانوسيا`) strictly ordered by priority tiers (`Tier 1 ⭐` Saudi Arabia & Qatar → `Tier 2 ⭐` Turkey → `Tier 3 ⭐` Europe → `Tier 4 ⭐` USA & China → `Tier 5 ⭐` Asia-Pacific/Canada/Australia + extra destinations).
- **Verified QS 2026 University Rankings**: Every university scholarship carries verified **QS World University Rankings 2026** & **QS Engineering & Technology 2026** metadata (`global_ranking`), distinguishing specialized graduate-only research institutes honestly without fabricated ranks.
- **Urgent Free Alerts (`!`) & Personal Tracker (`localStorage`)**: Glowing `!` badge whenever a country has an open fully-funded scholarship; per-scholarship status tracking (`⭐ مهتم`, `📝 بجهّز الأوراق`, `✅ تم التقديم`), interactive document checklists, and auto-saved notes.

### 2. Interactive Analytics & University Rankings Dashboard (`#/analysis`)
- Live filtering across Priority Tier, Status, Funding Type, and Specialization Track.
- 6 Executive KPIs + **4-Continent Lowest-GPA Comparison**, **Top 10 Most Accessible Scholarships** (deterministic `ease_score`), **QS 2026 University Rankings Leaderboard**, and **6 Chart.js v4 Charts** (with offline CSS bar fallbacks and Dark/Light auto-retheming).

### 3. Comprehensive Requirements & Preparation Guide (`#/prep-guide`)
- **4 Interactive Sub-Tabs**:
  1. Official Standardized Tests & Egypt/Global Booking (`IELTS Academic`, `TOEFL iBT`, `GRE General`, `TestDaF/Goethe`, `JLPT`, `TOPIK`, `TYS`, plus `MOI` waiver guide).
  2. **6-Document Academic Writing Academy** (`SOP`, `LOM`, `LOI`, `Personal Statement`, `Research Proposal`, `Cold Email`) with MIT CommKit before/after examples, word budgets, and authoritative links.
  3. **ATS & Academic CV Engineering Playbook** (6 scoring pillars, Google XYZ formula, regional CV norms).
  4. Recommendation Letters, Professor Outreach Templates (one-click copy), Attestation/`uni-assist`/`WES` guides, and a persistent **6-Month Prep Roadmap** saved in `localStorage`.

### 4. Client-Side ATS CV Auditor & Dynamic Scholarship Gap Matcher (`#/cv-matcher`)
- **100% Browser-Local Privacy**: Extracts CV PDFs locally via `PDF.js` (never uploaded to any server).
- **Auditable 100-Point ATS + Academic Engineering Audit** across 6 pillars (`cv_ats_standards.json`), 5-track Mechatronics keyword radar, weak-phrase & regional norm warnings, and auto-profile extraction.
- **Full-Catalog Eligibility Matcher & What-If Simulator**: Dynamically partitions all 237+ scholarships into Eligible / Almost Eligible (with concrete fixable gaps) / Stretch, and simulates instant eligibility deltas (e.g., adding `IELTS 6.5` or `GRE`).

### 5. Academic Letters & SOP Studio + Live Rubric & Pure-JS `.docx`/PDF Exporter (`#/sop-studio`, `#/sop-studio/<id>`)
- **Full-Catalog Auto-Configuration**: Direct shortcuts from every Scholarship Details page (`#/scholarship/<id>`) and CV Matcher card auto-select the exact required document type (`SOP`, `LOM`, `LOI`, `PS`, `Research Proposal`, `Cold Email`), word limit (e.g., KAUST `750w`, German LOM `650w`), and preferred engineering keywords.
- **Dual Generation Mode**:
  - **100% Free Master Engineering Prompt Builder**: Generates anti-hallucination, section-budgeted English prompts ready for Gemini/ChatGPT.
  - **Optional Client-Side BYOK Gemini API**: Calls Google's official REST API directly from the browser (`gemini-3.5-flash-lite` / `gemini-helium` / `gemini-3.8-flash`) with zero hardcoded keys and instant key wipe.
- **Live 100-Point Rubric & Red-Flag Checker (`docs/js/sop_rubric.js`)**: Real-time evaluation across 5 pillars, regex-based cliché/Red-Flag detection from `writing_standards.json`, **Find-and-Replace Test**, unresolved `[INSERT ...]` placeholder blocker, and one-click **`🔎 حدد في المحرر`** exact text highlighting.
- **Zero-Dependency Pure-JS `.docx` & Print-Ready PDF Exporter (`docs/js/sop_exporter.js`)**: Generates genuine standards-compliant Office Open XML Word (`.docx`) files offline inside the browser (`Times New Roman`/`Arial`/`Calibri`, `1in` margins, `1.15` line spacing, optional European formal letter header), plus clean A4 Print-PDF and `.txt` export.

### 6. Automated Daily AI Update Pipeline (`scripts/daily_updater.py` & GitHub Actions)
- Zero-cost deterministic rollover of expired `open` deadlines → `closed`.
- Quota-smart Serper.dev rotation (~9 queries/day in `daily` mode) prioritizing Tier 1 & 2 plus recent LinkedIn public posts (`site:linkedin.com/posts`), paired with `google-genai` + Pydantic v2 structured extraction, deterministic `ease_score` recalculation, and an atomic `validate_data.py` gate before committing.

---

## 📁 Project Structure | هيكل المشروع

```text
Scholarships_App/
├── .github/workflows/daily_update.yml   # Daily 07:00 UTC (09:00 Cairo) CI/CD workflow
├── data/monitoring_config.json          # Priority Serper queries, LinkedIn queries & portal domains
├── docs/                                # GitHub Pages root (zero build step)
│   ├── index.html
│   ├── css/styles.css
│   ├── js/
│   │   ├── app.js                       # SPA hash router, navbar, directory/country/details/tracker views
│   │   ├── storage.js                   # localStorage layer (theme, tracker, roadmap, CV, SOP drafts, BYOK, home uni)
│   │   ├── university_compare.js        # Pure UMD Home University vs QS 2026 international comparator
│   │   ├── landing.js                   # #/ animated interactive landing page & Egypt Engineering QS comparator
│   │   ├── analysis.js                  # #/analysis interactive analytics & QS 2026 rankings dashboard
│   │   ├── prep_guide.js                # #/prep-guide exams, writing academy, ATS & 6-month roadmap
│   │   ├── cv_analyzer.js               # Pure UMD 100-pt ATS CV auditor & dynamic scholarship gap matcher
│   │   ├── cv_matcher.js                # #/cv-matcher PDF.js local uploader & What-If simulator UI
│   │   ├── sop_engine.js                # Pure UMD SOP config resolver, word-budget & prompt builder
│   │   ├── sop_studio.js                # #/sop-studio workspace, BYOK Gemini client & live LTR editor
│   │   ├── sop_rubric.js                # Pure UMD 100-pt letter rubric, Find-and-Replace & Red-Flag auditor
│   │   ├── sop_exporter.js              # Pure-JS zero-dependency OOXML (.docx), Print-PDF & .txt exporter
│   │   └── sop_tools_ui.js              # Live Rubric Inspector & Export Toolbar mounted in SOP Studio
│   └── data/
│       ├── scholarships.json            # Master live dataset (237 verified scholarships across 29 countries, QS 2026)
│       ├── home_universities.json       # Verified Egyptian Faculties of Engineering QS 2026 comparator catalog
│       ├── writing_standards.json       # Authoritative 6-document writing rules, examples & regexes
│       ├── cv_ats_standards.json        # 6-pillar 100-pt ATS rubric & 5-track Mechatronics keyword bank
│       ├── prep_guide.json              # Verified 2026–2027 exams, templates, attestation & 6-month roadmap
│       ├── last_run_report.json         # Generated by automated updater runs
│       ├── SCHEMA.md                    # Scholarships & structured metadata schema
│       └── STANDARDS_SCHEMA.md          # Writing, CV ATS & Prep Guide knowledge-base schema
├── scripts/
│   ├── daily_updater.py                 # Automated AI update engine (Serper + Gemini + validation gate)
│   ├── enrich_scholarships.py           # Idempotent structured metadata & QS 2026 ranking enricher
│   ├── phase13_metadata.py              # Verified Phase 13 expansion overrides & QS 2026 rankings
│   ├── phase14_metadata.py              # Verified Phase 14 Oceania/East Asia/EU Research overrides & QS 2026 rankings
│   ├── scoring_utils.py                 # Shared deterministic ease_score & global_ranking helpers
│   ├── validate_data.py                 # Zero-dependency validator for scholarships.json
│   ├── validate_standards.py            # Zero-dependency validator for writing/CV/prep/home_universities JSON
│   ├── test_updater.py                  # Python offline unit test suite (unittest + mocks)
│   ├── test_cv_analyzer.js              # Node.js zero-dependency tests for CV Auditor & Matcher
│   ├── test_sop_engine.js               # Node.js zero-dependency tests for SOP Studio Engine
│   ├── test_sop_rubric.js               # Node.js zero-dependency tests for SOP Rubric & .docx Exporter
│   └── test_university_compare.js       # Node.js zero-dependency tests for Home University QS Comparator
├── requirements.txt
├── .env.example
└── .gitignore
```

---

## 🚀 Local Preview & Complete Test Suite | التشغيل والاختبار محلياً

### 1. Preview the Web App Locally
```bash
python -m http.server 8000 --directory docs
```
Open `http://127.0.0.1:8000/` in your browser.

### 2. Run All Python Data & Pipeline Tests (Zero API Calls)
```bash
python scripts/validate_data.py
python scripts/validate_standards.py
python scripts/test_updater.py
python scripts/daily_updater.py --skip-network --dry-run
```

### 3. Run All Node.js Pure Engine Unit Tests (Zero npm Dependencies)
```bash
node scripts/test_cv_analyzer.js
node scripts/test_sop_engine.js
node scripts/test_sop_rubric.js
node scripts/test_university_compare.js
```

### 4. Optional Live AI Updater Dry-Run
```bash
python -m venv .venv
# Windows PowerShell: .\.venv\Scripts\Activate.ps1
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Edit .env with GEMINI_API_KEY and SERPER_API_KEY
python scripts/daily_updater.py --mode daily --dry-run
```

---

## 🔐 GitHub Pages & GitHub Actions Setup | إعداد النشر والتحديث التلقائي

### 1. Enable GitHub Pages
1. Open your repository on GitHub → **Settings** → **Pages**.
2. Under **Build and deployment**, select **Source: Deploy from a branch**.
3. Choose branch `main` and folder `/docs`, then click **Save**.

### 2. Configure Repository Secrets
Go to **Settings** → **Secrets and variables** → **Actions** → **New repository secret** and add:

| Secret Name | Required | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | **Yes** | Google AI Studio API key for Gemini structured extraction (`gemini-3.5-flash-lite`). |
| `SERPER_API_KEY` | **Yes** | Serper.dev API key for Google Search & public LinkedIn discovery. |
| `TELEGRAM_BOT_TOKEN` | Optional | Telegram Bot API token for Arabic update digests (skipped silently if unset). |
| `TELEGRAM_CHAT_ID` | Optional | Your personal Telegram chat ID (skipped silently if unset). |

*(Optional: set repository variable `GEMINI_MODEL` to override `gemini-3.5-flash-lite`.)*

### 3. Triggering Manual Runs (`daily` vs `full`)
The workflow runs automatically every day at **07:00 UTC (09:00 AM Cairo time)**.
To trigger a manual scan anytime:
1. Go to the **Actions** tab → **Daily Scholarships AI Update**.
2. Click **Run workflow** and choose `daily` (~9 Serper queries/day, Tier 1 & 2 prioritized + LinkedIn) or `full` (all queries in `data/monitoring_config.json`).
3. The workflow validates `docs/data/scholarships.json` before committing and writes a Markdown run summary directly to the Actions job page.
