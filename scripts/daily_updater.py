#!/usr/bin/env python3
"""
daily_updater.py — Automated AI Update Engine for Scholarships_App (Phases 3 & 4).

Pipeline stages:
  A. Safe load + in-memory backup of docs/data/scholarships.json & data/monitoring_config.json
  B. Deterministic date rollover (open scholarships with deadline < today -> closed)
  C. Quota-smart Serper.dev search rotation (~9 requests/day in daily mode; all in full mode)
  D. Structured AI extraction via google-genai SDK + Pydantic v2 response_schema
  E. Non-destructive merge, URL/fuzzy deduplication, and unique kebab-case slug assignment
  F. Atomic temporary write + strict validation gate via scripts/validate_data.py
  G. Daily run report (docs/data/last_run_report.json), $GITHUB_STEP_SUMMARY, and optional Telegram digest
"""

from __future__ import annotations

import argparse
import copy
import datetime
import difflib
import json
import logging
import os
import re
import sys
import time
from pathlib import Path
from typing import Any, Literal, Optional
from urllib.parse import urlparse

# Ensure sibling scripts/ directory is importable regardless of working directory
SCRIPT_DIR = Path(__file__).resolve().parent
ROOT_DIR = SCRIPT_DIR.parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from scoring_utils import (  # noqa: E402
    build_structured_for_scholarship,
    compute_ease_score,
    load_valid_doc_types,
)
from validate_data import (  # noqa: E402
    ALLOWED_FUNDING,
    ALLOWED_SOURCE_TYPES,
    ALLOWED_STATUSES,
    ALLOWED_TRACKS,
    ALLOWED_TYPES,
    is_valid_https_url,
    is_valid_iso_date,
    validate_dataset,
)

try:
    from dotenv import load_dotenv
except ImportError:  # pragma: no cover - optional in offline stdlib-only runs
    load_dotenv = None

try:
    import requests
except ImportError:  # pragma: no cover - optional in offline stdlib-only runs
    requests = None

try:
    from pydantic import BaseModel, Field

    PYDANTIC_AVAILABLE = True
except ImportError:  # pragma: no cover - optional in offline stdlib-only runs
    BaseModel = object  # type: ignore[assignment,misc]
    Field = None  # type: ignore[assignment]
    PYDANTIC_AVAILABLE = False

try:
    from google import genai
    from google.genai import types as genai_types

    GENAI_AVAILABLE = True
except ImportError:  # pragma: no cover - optional in offline stdlib-only runs
    genai = None  # type: ignore[assignment]
    genai_types = None  # type: ignore[assignment]
    GENAI_AVAILABLE = False


DATA_PATH = ROOT_DIR / "docs" / "data" / "scholarships.json"
TMP_DATA_PATH = ROOT_DIR / "docs" / "data" / "scholarships.tmp.json"
REPORT_PATH = ROOT_DIR / "docs" / "data" / "last_run_report.json"
CONFIG_PATH = ROOT_DIR / "data" / "monitoring_config.json"

SERPER_ENDPOINT = "https://google.serper.dev/search"
DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"

# Daily budget constants (target: 8-10 Serper requests/day -> 9 exact)
DAILY_LINKEDIN_QUOTA = 2
DAILY_TIER12_QUOTA = 3
DAILY_TIER35_QUOTA = 4

ARABIC_MONTHS = {
    1: "يناير",
    2: "فبراير",
    3: "مارس",
    4: "أبريل",
    5: "مايو",
    6: "يونيو",
    7: "يوليو",
    8: "أغسطس",
    9: "سبتمبر",
    10: "أكتوبر",
    11: "نوفمبر",
    12: "ديسمبر",
}

COUNTRY_PREFIX_MAP = {
    "saudi_arabia": "sa",
    "qatar": "qa",
    "turkey": "tr",
    "germany": "de",
    "netherlands": "nl",
    "switzerland": "ch",
    "hungary": "hu",
    "italy": "it",
    "uk": "uk",
    "france": "fr",
    "sweden": "se",
    "belgium": "be",
    "finland": "fi",
    "austria": "at",
    "denmark": "dk",
    "norway": "no",
    "spain": "es",
    "usa": "us",
    "china": "cn",
    "singapore": "sg",
    "south_korea": "kr",
    "japan": "jp",
    "canada": "ca",
    "australia": "au",
    "new_zealand": "nz",
    "hong_kong": "hk",
    "taiwan": "tw",
    "uae": "ae",
    "malaysia": "my",
}

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)
logger = logging.getLogger("daily_updater")


# ==============================================================================
# Pydantic v2 Structured Output Models (Gemini response_schema)
# ==============================================================================
if PYDANTIC_AVAILABLE:

    class ScholarshipRequirementsAI(BaseModel):
        degree_required: str = Field(..., description="Eligible prior degree(s) in clean Arabic.")
        min_gpa: str = Field(..., description="Minimum GPA/grade requirement in Arabic + numeric scale.")
        language_tests: str = Field(..., description="IELTS/TOEFL/GRE/local language test requirements.")
        skills_and_qualifications: list[str] = Field(
            ..., description="Bulleted Mechatronics/engineering skills & qualifications in Arabic."
        )
        required_documents: list[str] = Field(
            ..., description="Bulleted required application documents in Arabic."
        )

    class StatusUpdateItem(BaseModel):
        id: str = Field(..., description="Exact existing scholarship ID from tracked list.")
        status: Optional[Literal["open", "upcoming", "closed"]] = Field(
            None, description="Verified updated status if changed."
        )
        deadline: Optional[str] = Field(
            None, description="Verified YYYY-MM-DD deadline if announced/extended."
        )
        expected_opening: Optional[str] = Field(
            None, description="Updated Arabic expected opening window if verified."
        )
        apply_url: Optional[str] = Field(
            None, description="Updated official https:// application URL only if changed."
        )
        funding_type: Optional[Literal["full", "partial"]] = Field(
            None, description="Updated funding_type only if explicitly verified."
        )
        evidence_note: str = Field(
            ..., description="Short factual note citing the verified snippet evidence."
        )

    class GlobalRankingAI(BaseModel):
        qs_world_rank_num: Optional[int] = Field(
            None, description="Verified QS World University Rankings numeric lower bound, or null if unverified/embassy."
        )
        qs_world_rank_display: Optional[str] = Field(
            None, description="Display string like '#15' or '#501-510', or null."
        )
        qs_eng_tech_rank_num: Optional[int] = Field(
            None, description="Verified QS Subject Engineering & Technology numeric rank, or null."
        )
        qs_eng_tech_rank_display: Optional[str] = Field(
            None, description="Display string like '#12', or null."
        )
        ranking_note_ar: Optional[str] = Field(
            None, description="Optional short Arabic note if specialized research institute or multi-university."
        )

    class StructuredMetadataAI(BaseModel):
        min_gpa_4: Optional[float] = Field(
            None, description="Minimum GPA on 4.0 scale (0.0-4.0) or null if holistic/unpublished."
        )
        min_gpa_percent: Optional[int] = Field(
            None, description="Equivalent minimum percentage (0-100) or null."
        )
        ielts_min: Optional[float] = Field(
            None, description="Minimum IELTS Academic score (4.0-9.0) or null if optional/waived."
        )
        toefl_ibt_min: Optional[int] = Field(
            None, description="Minimum TOEFL iBT score (40-120) or null."
        )
        english_waiver_possible: bool = Field(
            False, description="True if English-taught MOI letter or prep year can waive IELTS/TOEFL."
        )
        gre_requirement: Literal["required", "optional", "not_required"] = "not_required"
        recommendation_letters_count: int = Field(
            2, description="Number of required recommendation letters (0-4)."
        )
        requires_research_proposal: bool = False
        requires_supervisor_contact: bool = False
        primary_doc_type: Literal[
            "sop", "lom", "loi", "personal_statement", "research_proposal", "cold_email"
        ] = "sop"
        secondary_doc_types: list[
            Literal["sop", "lom", "loi", "personal_statement", "research_proposal", "cold_email"]
        ] = Field(default_factory=list)
        doc_word_limit: Optional[int] = Field(
            None, description="Word limit if published (e.g. 750, 600, 1000) or null."
        )
        preferred_skill_keywords: list[str] = Field(
            default_factory=list,
            description="4-8 high-signal Mechatronics/Robotics technical keywords.",
        )
        global_ranking: Optional[GlobalRankingAI] = Field(
            None,
            description="Verified QS rank only if explicitly confirmed; leave null rather than guessing.",
        )

    class NewScholarshipDiscovery(BaseModel):
        country_id: str = Field(..., description="Valid country_id from the existing countries list.")
        type: Literal["university", "embassy"]
        name_ar: str = Field(..., description="Clean Arabic title of university/scholarship.")
        name_en: str = Field(..., description="Official English name.")
        program_name: str = Field(..., description="Specific degree/program track name.")
        tracks: list[
            Literal[
                "general_engineering",
                "automation",
                "mechatronics",
                "robotics",
                "biomechatronics",
            ]
        ]
        funding_type: Literal["full", "partial"]
        funding_details: list[str]
        status: Literal["open", "upcoming", "closed"]
        deadline: Optional[str] = Field(None, description="YYYY-MM-DD or null.")
        expected_opening: str = Field(..., description="Arabic expected opening or recurring cycle.")
        apply_url: str = Field(..., description="Real verified https:// URL.")
        source_url: Optional[str] = Field(None, description="Optional verified https:// source URL.")
        source_type: Literal["official", "linkedin"]
        requirements: ScholarshipRequirementsAI
        structured: Optional[StructuredMetadataAI] = Field(
            None, description="Normalized numeric requirements, doc type, and skill keywords."
        )
        arabic_summary: str = Field(
            ..., description="Concise Arabic summary tailored for a Mechatronics graduate."
        )

    class GeminiExtractionResponse(BaseModel):
        status_updates: list[StatusUpdateItem] = Field(default_factory=list)
        new_discoveries: list[NewScholarshipDiscovery] = Field(default_factory=list)


# ==============================================================================
# Environment & File Loading Helpers
# ==============================================================================

def load_environment() -> None:
    env_file = ROOT_DIR / ".env"
    if load_dotenv is not None:
        load_dotenv(env_file)
        return
    # Lightweight stdlib fallback for local .env parsing
    if env_file.exists():
        for raw_line in env_file.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, _, val = line.partition("=")
            key = key.strip()
            val = val.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = val


def load_json_file(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8"))


# ==============================================================================
# Stage B: Deterministic Date Rollover (Zero API Cost)
# ==============================================================================

def derive_recurring_opening_note(deadline_iso: str) -> str:
    try:
        dt = datetime.date.fromisoformat(deadline_iso)
        month_ar = ARABIC_MONTHS.get(dt.month, str(dt.month))
        return f"الدورة القادمة المتوقعة قبل {month_ar} {dt.year + 1} (تفتح سنوياً)"
    except ValueError:
        return "تفتح في الدورة السنوية القادمة"


def rollover_expired_scholarships(
    dataset: dict[str, Any],
    today: datetime.date,
) -> list[str]:
    """Flip open scholarships with deadline < today to closed without any API call."""
    expired_ids: list[str] = []
    today_iso = today.isoformat()

    for item in dataset.get("scholarships", []):
        if item.get("status") != "open":
            continue
        deadline = item.get("deadline")
        if not is_valid_iso_date(deadline):
            continue
        deadline_date = datetime.date.fromisoformat(deadline)
        if deadline_date < today:
            item["status"] = "closed"
            item["last_checked"] = today_iso
            if not isinstance(item.get("expected_opening"), str) or not item["expected_opening"].strip():
                item["expected_opening"] = derive_recurring_opening_note(deadline)
            expired_ids.append(item["id"])
            logger.info(
                "Date rollover: '%s' deadline %s < %s -> flipped open -> closed",
                item["id"],
                deadline,
                today_iso,
            )

    return expired_ids


# ==============================================================================
# Stage C: Quota-Smart Serper.dev Query Selection & Execution
# ==============================================================================

def _rotate_slice(items: list[dict[str, Any]], count: int, step_index: int) -> list[dict[str, Any]]:
    if not items or count <= 0:
        return []
    n = len(items)
    if count >= n:
        return list(items)
    start = (step_index * count) % n
    return [items[(start + i) % n] for i in range(count)]


def select_queries(
    monitoring_config: dict[str, Any],
    mode: str,
    today: datetime.date,
) -> list[dict[str, Any]]:
    """
    Build the ordered Serper search plan.
    - daily: 9 total queries/day (2 LinkedIn past-week + 3 Tier 1/2 + 4 Tier 3-5)
    - full : all official + all LinkedIn queries in monitoring_config.json
    """
    serper_cfg = monitoring_config.get("serper_queries", {})
    official_raw = list(serper_cfg.get("official_deadlines", []))
    linkedin_raw = list(serper_cfg.get("linkedin_public_posts", []))

    if mode == "full":
        selected: list[dict[str, Any]] = []
        for q in linkedin_raw:
            selected.append({**q, "kind": "linkedin", "tbs": "qdr:w"})
        for q in official_raw:
            selected.append({**q, "kind": "official", "tbs": None})
        return selected

    day_of_year = today.timetuple().tm_yday

    # High-frequency pool: Tier 1 (Saudi Arabia, Qatar) & Tier 2 (Turkey)
    tier12_official = [q for q in official_raw if int(q.get("priority_tier", 5)) <= 2]
    tier35_official = [q for q in official_raw if int(q.get("priority_tier", 5)) >= 3]

    chosen_linkedin = _rotate_slice(linkedin_raw, DAILY_LINKEDIN_QUOTA, day_of_year)
    chosen_tier12 = _rotate_slice(tier12_official, DAILY_TIER12_QUOTA, day_of_year)
    chosen_tier35 = _rotate_slice(tier35_official, DAILY_TIER35_QUOTA, day_of_year)

    plan: list[dict[str, Any]] = []
    for q in chosen_linkedin:
        plan.append({**q, "kind": "linkedin", "tbs": "qdr:w"})
    for q in chosen_tier12:
        plan.append({**q, "kind": "official", "tbs": None})
    for q in chosen_tier35:
        plan.append({**q, "kind": "official", "tbs": None})

    return plan


def execute_serper_query(
    query_item: dict[str, Any],
    api_key: str,
    max_retries: int = 3,
    timeout_sec: int = 20,
) -> tuple[list[dict[str, Any]], bool]:
    """Execute one Serper.dev search with exponential backoff on 429/5xx."""
    if requests is None:
        raise RuntimeError("The 'requests' package is required for live Serper queries.")

    headers = {
        "X-API-KEY": api_key,
        "Content-Type": "application/json",
    }
    payload: dict[str, Any] = {
        "q": query_item["query"],
        "num": 8,
    }
    if query_item.get("tbs"):
        payload["tbs"] = query_item["tbs"]

    backoff = 1.5
    for attempt in range(1, max_retries + 1):
        try:
            resp = requests.post(
                SERPER_ENDPOINT,
                headers=headers,
                json=payload,
                timeout=timeout_sec,
            )
            if resp.status_code == 200:
                body = resp.json()
                organic = body.get("organic", [])
                compact_results = [
                    {
                        "title": item.get("title", ""),
                        "link": item.get("link", ""),
                        "snippet": item.get("snippet", ""),
                        "date": item.get("date", ""),
                    }
                    for item in organic
                    if item.get("link")
                ]
                return compact_results, True

            if resp.status_code in (429, 500, 502, 503, 504) and attempt < max_retries:
                logger.warning(
                    "Serper HTTP %s on attempt %d/%d — retrying in %.1fs",
                    resp.status_code,
                    attempt,
                    max_retries,
                    backoff,
                )
                time.sleep(backoff)
                backoff *= 2
                continue

            logger.warning(
                "Serper query failed with HTTP %s: %s",
                resp.status_code,
                resp.text[:200],
            )
            return [], False
        except Exception as exc:  # noqa: BLE001
            if attempt < max_retries:
                logger.warning(
                    "Serper network error (%s) on attempt %d/%d — retrying in %.1fs",
                    exc,
                    attempt,
                    max_retries,
                    backoff,
                )
                time.sleep(backoff)
                backoff *= 2
                continue
            logger.warning("Serper query aborted after %d attempts: %s", max_retries, exc)
            return [], False

    return [], False


# ==============================================================================
# Stage D: AI Extraction & Verification (google-genai + Pydantic)
# ==============================================================================

def build_extraction_prompt(
    today: datetime.date,
    batch_results: list[dict[str, Any]],
    relevant_existing: list[dict[str, Any]],
    valid_country_ids: list[str],
) -> str:
    existing_json = json.dumps(relevant_existing, ensure_ascii=False, indent=2)
    results_json = json.dumps(batch_results, ensure_ascii=False, indent=2)
    countries_str = ", ".join(valid_country_ids)
    tracks_str = ", ".join(sorted(ALLOWED_TRACKS))

    return f"""You are a meticulous Scholarship Intelligence Analyst for an Egyptian Mechatronics Engineering graduate targeting M.Sc., M.Eng., MASc, Direct-PhD, and funded Research Assistantship scholarships worldwide.

Today's UTC date is: {today.isoformat()}

Allowed country_id values: [{countries_str}]
Allowed track IDs: [{tracks_str}]

EXISTING TRACKED SCHOLARSHIPS (subset matching these queries):
{existing_json}

FRESH SEARCH RESULTS (Serper.dev):
{results_json}

INSTRUCTIONS — STRICT FACTUAL ACCURACY:
1. `status_updates`:
   - Return updates ONLY for an exact existing scholarship `id` listed above AND ONLY when search results clearly confirm a status change (e.g. opened for 2027/2028 cycle), a verified new/extended YYYY-MM-DD deadline, or an official portal change.
   - NEVER guess, extrapolate, or hallucinate dates. If search results do not clearly prove a change, omit that scholarship from `status_updates`.
   - Do not mark an expired deadline (< {today.isoformat()}) as `open`.

2. `new_discoveries`:
   - Extract ONLY genuinely NEW, real scholarships or funded graduate lab/RA fellowships NOT already covered in EXISTING TRACKED SCHOLARSHIPS.
   - Must be relevant to a Mechatronics Engineering graduate (Mechatronics, Robotics, Automation & Control, Bio-Mechatronics / Biomedical Robotics, or Mechanical/Electrical/Embedded/AI engineering).
   - Must belong to one of the Allowed country_id values and have valid `tracks` from the Allowed track IDs.
   - Must have a real verified `https://` `apply_url` taken directly from the search results.
   - Set `source_type` to `"linkedin"` if discovered from a LinkedIn post, otherwise `"official"`.
   - Reject spam, expired opportunities, undergraduate-only grants, unrelated majors (business/medicine/arts), and regular commercial non-academic job postings.
   - Write natural, accurate Arabic for `name_ar`, `arabic_summary`, `funding_details`, `expected_opening`, and `requirements` while keeping technical English terms (IELTS, TOEFL, GRE, ROS 2, MATLAB, Embedded C/C++, CAD, KAUST, DAAD, etc.) clear.
   - Populate `structured` with verified numeric thresholds (min_gpa_4, ielts_min, toefl_ibt_min, gre_requirement, primary_doc_type, preferred_skill_keywords) when stated in the search results; leave numeric bounds `null` rather than guessing.
   - If nothing verified changed or was newly discovered, return empty lists `[]`.
"""


def extract_with_gemini(
    batch_results: list[dict[str, Any]],
    relevant_existing: list[dict[str, Any]],
    valid_country_ids: list[str],
    today: datetime.date,
    api_key: str,
    model_name: str,
    max_retries: int = 3,
) -> tuple[dict[str, Any], bool]:
    """Call Gemini with strict Pydantic structured output schema."""
    if not GENAI_AVAILABLE or not PYDANTIC_AVAILABLE:
        raise RuntimeError(
            "Both 'google-genai' and 'pydantic>=2.0' are required for AI extraction."
        )

    prompt = build_extraction_prompt(today, batch_results, relevant_existing, valid_country_ids)
    client = genai.Client(api_key=api_key)
    backoff = 2.0

    for attempt in range(1, max_retries + 1):
        try:
            response = client.models.generate_content(
                model=model_name,
                contents=prompt,
                config=genai_types.GenerateContentConfig(
                    response_mime_type="application/json",
                    response_schema=GeminiExtractionResponse,
                    temperature=0.1,
                ),
            )
            parsed = getattr(response, "parsed", None)
            if parsed is not None:
                return parsed.model_dump(), True

            raw_text = (getattr(response, "text", None) or "").strip()
            if raw_text:
                validated = GeminiExtractionResponse.model_validate_json(raw_text)
                return validated.model_dump(), True

            logger.warning("Gemini returned an empty response on attempt %d/%d", attempt, max_retries)
            return {"status_updates": [], "new_discoveries": []}, False
        except Exception as exc:  # noqa: BLE001
            if attempt < max_retries:
                logger.warning(
                    "Gemini extraction error (%s) on attempt %d/%d — retrying in %.1fs",
                    exc,
                    attempt,
                    max_retries,
                    backoff,
                )
                time.sleep(backoff)
                backoff *= 2
                continue
            logger.warning("Gemini extraction failed after %d attempts: %s", max_retries, exc)
            return {"status_updates": [], "new_discoveries": []}, False

    return {"status_updates": [], "new_discoveries": []}, False


# ==============================================================================
# Stage E: Safe Non-Destructive Merge & Deduplication
# ==============================================================================

def normalize_url(url: str) -> str:
    """Normalize URL for deduplication (lowercase host, strip www., query, fragment, trailing slash)."""
    if not isinstance(url, str) or not url.strip():
        return ""
    parsed = urlparse(url.strip())
    host = parsed.netloc.lower()
    if host.startswith("www."):
        host = host[4:]
    path = re.sub(r"/+", "/", parsed.path).rstrip("/").lower()
    return f"{host}{path}"


def _normalize_title_for_match(name: str) -> str:
    text = (name or "").lower()
    text = re.sub(r"\b(university|institute|of|the|scholarship|scholarships|fellowship|program|programme|master|msc|ms|phd|graduate)\b", " ", text)
    text = re.sub(r"[^a-z0-9]+", " ", text)
    return " ".join(text.split())


def is_duplicate_scholarship(
    candidate: dict[str, Any],
    existing_scholarships: list[dict[str, Any]],
    similarity_threshold: float = 0.80,
) -> tuple[bool, str]:
    """Detect exact URL duplicates or near-duplicate (country_id, name_en) entries."""
    cand_url = normalize_url(candidate.get("apply_url", ""))
    cand_src_url = normalize_url(candidate.get("source_url") or "")
    cand_country = candidate.get("country_id", "")
    cand_name_raw = (candidate.get("name_en") or "").strip().lower()
    cand_name_norm = _normalize_title_for_match(cand_name_raw)

    for existing in existing_scholarships:
        ex_url = normalize_url(existing.get("apply_url", ""))
        ex_src = normalize_url(existing.get("source_url") or "")
        if cand_url and cand_url in {ex_url, ex_src}:
            return True, f"duplicate apply_url matching '{existing['id']}'"
        if cand_src_url and cand_src_url in {ex_url, ex_src} and existing.get("country_id") == cand_country:
            return True, f"duplicate source_url matching '{existing['id']}'"

        if existing.get("country_id") != cand_country:
            continue

        ex_name_raw = (existing.get("name_en") or "").strip().lower()
        if cand_name_raw and ex_name_raw:
            raw_ratio = difflib.SequenceMatcher(None, cand_name_raw, ex_name_raw).ratio()
            if raw_ratio >= similarity_threshold:
                return True, f"fuzzy name_en match ({raw_ratio:.2f}) with '{existing['id']}'"

            ex_name_norm = _normalize_title_for_match(ex_name_raw)
            if cand_name_norm and ex_name_norm:
                norm_ratio = difflib.SequenceMatcher(None, cand_name_norm, ex_name_norm).ratio()
                if norm_ratio >= similarity_threshold:
                    return True, f"normalized name_en match ({norm_ratio:.2f}) with '{existing['id']}'"

    return False, ""


def generate_unique_id(country_id: str, name_en: str, existing_ids: set[str]) -> str:
    prefix = COUNTRY_PREFIX_MAP.get(country_id, country_id[:2].lower())
    raw_slug = re.sub(r"[^a-z0-9]+", "-", (name_en or "scholarship").lower()).strip("-")
    slug_parts = [p for p in raw_slug.split("-") if p][:5]
    base_slug = f"{prefix}-{'-'.join(slug_parts) or 'scholarship'}"
    base_slug = re.sub(r"-+", "-", base_slug).strip("-")

    candidate = base_slug
    counter = 2
    while candidate in existing_ids:
        candidate = f"{base_slug}-{counter}"
        counter += 1
    return candidate


def _sanitize_str_list(values: Any) -> list[str]:
    if not isinstance(values, list):
        return []
    return [str(v).strip() for v in values if isinstance(v, str) and v.strip()]


def merge_ai_extractions(
    dataset: dict[str, Any],
    extractions: list[dict[str, Any]],
    today: datetime.date,
) -> dict[str, Any]:
    """Safely merge verified AI status_updates and deduplicated new_discoveries."""
    today_iso = today.isoformat()
    valid_country_ids = {c["id"] for c in dataset.get("countries", [])}
    scholarships = dataset.get("scholarships", [])
    by_id = {s["id"]: s for s in scholarships}
    existing_ids = set(by_id.keys())

    updated_ids: list[str] = []
    newly_opened_ids: list[str] = []
    new_ids: list[str] = []
    rejected_count = 0

    for payload in extractions:
        # 1. Process status_updates
        for upd in payload.get("status_updates", []) or []:
            if not isinstance(upd, dict):
                continue
            sid = upd.get("id")
            if not sid or sid not in by_id:
                logger.warning("Ignoring status update for unknown scholarship id: %r", sid)
                rejected_count += 1
                continue

            target = by_id[sid]
            changed = False
            prev_status = target.get("status")

            new_status = upd.get("status")
            new_deadline = upd.get("deadline")

            # Reject marking expired deadline as open
            if new_deadline is not None and not is_valid_iso_date(new_deadline):
                logger.warning("Ignoring invalid deadline '%s' for '%s'", new_deadline, sid)
                new_deadline = None

            effective_deadline = new_deadline if new_deadline is not None else target.get("deadline")
            if new_status == "open" and is_valid_iso_date(effective_deadline):
                if datetime.date.fromisoformat(effective_deadline) < today:
                    logger.warning(
                        "Rejecting status='open' for '%s' because deadline %s is already past",
                        sid,
                        effective_deadline,
                    )
                    new_status = None

            if new_status in ALLOWED_STATUSES and new_status != target.get("status"):
                target["status"] = new_status
                changed = True
                if prev_status != "open" and new_status == "open":
                    newly_opened_ids.append(sid)

            if new_deadline is not None and new_deadline != target.get("deadline"):
                if int(new_deadline[:4]) >= 2026:
                    target["deadline"] = new_deadline
                    changed = True

            new_expected = upd.get("expected_opening")
            if isinstance(new_expected, str) and new_expected.strip() and new_expected.strip() != target.get("expected_opening"):
                target["expected_opening"] = new_expected.strip()
                changed = True

            new_url = upd.get("apply_url")
            if new_url is not None and is_valid_https_url(new_url) and new_url.strip() != target.get("apply_url"):
                target["apply_url"] = new_url.strip()
                changed = True

            new_funding = upd.get("funding_type")
            funding_changed = False
            if new_funding in ALLOWED_FUNDING and new_funding != target.get("funding_type"):
                target["funding_type"] = new_funding
                changed = True
                funding_changed = True

            if changed:
                # Preserve existing `structured` metadata intact; only refresh ease score if funding changed
                if funding_changed and isinstance(target.get("structured"), dict):
                    ease_score, ease_tier, ease_reasons = compute_ease_score(target)
                    target["structured"]["ease_score"] = ease_score
                    target["structured"]["ease_tier"] = ease_tier
                    target["structured"]["ease_reasons_ar"] = ease_reasons
                target["last_checked"] = today_iso
                if sid not in updated_ids:
                    updated_ids.append(sid)
                logger.info(
                    "Updated existing scholarship '%s' (%s)",
                    sid,
                    upd.get("evidence_note", "verified via search"),
                )

        # 2. Process new_discoveries
        for raw in payload.get("new_discoveries", []) or []:
            if not isinstance(raw, dict):
                rejected_count += 1
                continue

            country_id = raw.get("country_id")
            if country_id not in valid_country_ids:
                logger.warning("Skipping discovery with unknown country_id: %r", country_id)
                rejected_count += 1
                continue

            if not is_valid_https_url(raw.get("apply_url")):
                logger.warning("Skipping discovery with invalid apply_url: %r", raw.get("apply_url"))
                rejected_count += 1
                continue

            tracks = list(dict.fromkeys(t for t in (raw.get("tracks") or []) if t in ALLOWED_TRACKS))
            if not tracks:
                logger.warning("Skipping discovery '%s' with no valid tracks", raw.get("name_en"))
                rejected_count += 1
                continue

            status = raw.get("status")
            deadline = raw.get("deadline")
            if deadline is not None and not is_valid_iso_date(deadline):
                deadline = None
            if status == "open" and is_valid_iso_date(deadline) and datetime.date.fromisoformat(deadline) < today:
                logger.warning("Skipping expired discovery '%s' (deadline %s)", raw.get("name_en"), deadline)
                rejected_count += 1
                continue

            is_dup, reason = is_duplicate_scholarship(raw, scholarships)
            if is_dup:
                logger.info("Deduplicated discovery '%s': %s", raw.get("name_en"), reason)
                continue

            req_raw = raw.get("requirements") if isinstance(raw.get("requirements"), dict) else {}
            skills = _sanitize_str_list(req_raw.get("skills_and_qualifications"))
            docs = _sanitize_str_list(req_raw.get("required_documents"))
            funding_details = _sanitize_str_list(raw.get("funding_details"))

            source_url = raw.get("source_url")
            if source_url is not None and not is_valid_https_url(source_url):
                source_url = None

            source_type = raw.get("source_type")
            if source_type not in ALLOWED_SOURCE_TYPES:
                source_type = "linkedin" if "linkedin.com" in str(raw.get("apply_url", "")).lower() else "official"

            new_id = generate_unique_id(country_id, str(raw.get("name_en", "")), existing_ids)
            entry = {
                "id": new_id,
                "country_id": country_id,
                "type": raw.get("type") if raw.get("type") in ALLOWED_TYPES else "university",
                "name_ar": str(raw.get("name_ar", "")).strip(),
                "name_en": str(raw.get("name_en", "")).strip(),
                "program_name": str(raw.get("program_name", "")).strip(),
                "tracks": tracks,
                "funding_type": raw.get("funding_type") if raw.get("funding_type") in ALLOWED_FUNDING else "full",
                "funding_details": funding_details,
                "status": status if status in ALLOWED_STATUSES else "upcoming",
                "deadline": deadline,
                "expected_opening": str(raw.get("expected_opening", "")).strip() or "يرجى مراجعة الموقع الرسمي",
                "apply_url": str(raw.get("apply_url", "")).strip(),
                "source_url": source_url.strip() if isinstance(source_url, str) else None,
                "source_type": source_type,
                "requirements": {
                    "degree_required": str(req_raw.get("degree_required", "")).strip(),
                    "min_gpa": str(req_raw.get("min_gpa", "")).strip(),
                    "language_tests": str(req_raw.get("language_tests", "")).strip(),
                    "skills_and_qualifications": skills,
                    "required_documents": docs,
                },
                "arabic_summary": str(raw.get("arabic_summary", "")).strip(),
                "last_checked": today_iso,
            }
            # Always attach normalized `structured` metadata & deterministic ease score
            entry["structured"] = build_structured_for_scholarship(
                entry=entry,
                override=raw.get("structured") if isinstance(raw.get("structured"), dict) else None,
                valid_doc_types=load_valid_doc_types(),
            )

            scholarships.append(entry)
            by_id[new_id] = entry
            existing_ids.add(new_id)
            new_ids.append(new_id)
            if entry["status"] == "open":
                newly_opened_ids.append(new_id)
            logger.info("Added new verified discovery '%s' (%s)", new_id, entry["name_en"])

    return {
        "updated_ids": updated_ids,
        "newly_opened_ids": list(dict.fromkeys(newly_opened_ids)),
        "new_ids": new_ids,
        "rejected_count": rejected_count,
    }


# ==============================================================================
# Stage F: Atomic Validation Gate
# ==============================================================================

def validate_and_commit_atomic(
    candidate_dataset: dict[str, Any],
    data_path: Path = DATA_PATH,
    tmp_path: Path = TMP_DATA_PATH,
    dry_run: bool = False,
) -> tuple[bool, list[str]]:
    """
    Write candidate JSON to a temp file, validate via scripts/validate_data.py,
    and atomically replace data_path ONLY when 0 errors are returned.
    """
    serialized = json.dumps(candidate_dataset, ensure_ascii=False, indent=2) + "\n"
    tmp_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path.write_text(serialized, encoding="utf-8", newline="\n")

    errors, warnings, _ = validate_dataset(tmp_path)
    for w in warnings:
        logger.warning("Validator warning: %s", w)

    if errors:
        logger.error("Validation gate REJECTED candidate dataset (%d errors):", len(errors))
        for err in errors:
            logger.error("  x %s", err)
        try:
            tmp_path.unlink(missing_ok=True)
        except OSError:
            pass
        return False, errors

    if dry_run:
        logger.info("[DRY-RUN] Validation gate PASSED (0 errors). Discarding temp file; live data untouched.")
        try:
            tmp_path.unlink(missing_ok=True)
        except OSError:
            pass
        return True, []

    os.replace(tmp_path, data_path)
    logger.info("Validation gate PASSED (0 errors). Atomically updated %s", data_path)
    return True, []


# ==============================================================================
# Stage G: Daily Run Report, GitHub Step Summary & Optional Telegram Digest
# ==============================================================================

def write_github_step_summary(report: dict[str, Any], dataset: dict[str, Any]) -> None:
    summary_file = os.getenv("GITHUB_STEP_SUMMARY")
    if not summary_file:
        return

    by_id = {s["id"]: s for s in dataset.get("scholarships", [])}
    lines = [
        f"## Scholarships_App — Automated Update Summary ({report['run_date']})",
        "",
        "| Metric | Value |",
        "| --- | --- |",
        f"| Mode | `{report['mode']}` |",
        f"| Serper Queries Executed | `{report['queries_executed']}` |",
        f"| Expired Rolled Over (`open` → `closed`) | `{report['expired_closed_count']}` |",
        f"| Existing Scholarships Updated | `{report['updated_count']}` |",
        f"| New Scholarships Added | `{report['new_added_count']}` |",
        f"| Non-Fatal Errors | `{report['errors_count']}` |",
        "",
    ]

    if report["newly_opened_ids"]:
        lines.append("### Newly Opened Scholarships")
        for sid in report["newly_opened_ids"]:
            s = by_id.get(sid)
            if s:
                lines.append(f"- **{s['name_ar']}** (`{sid}`) — Deadline: `{s.get('deadline') or 'TBD'}` — [Apply]({s['apply_url']})")
        lines.append("")

    if report["new_ids"]:
        lines.append("### Newly Discovered Scholarships")
        for sid in report["new_ids"]:
            s = by_id.get(sid)
            if s:
                lines.append(f"- **{s['name_ar']}** (`{sid}`, `{s['source_type']}`) — [Apply]({s['apply_url']})")
        lines.append("")

    try:
        with open(summary_file, "a", encoding="utf-8") as fh:
            fh.write("\n".join(lines) + "\n")
    except OSError as exc:
        logger.warning("Could not write GITHUB_STEP_SUMMARY: %s", exc)


def send_telegram_digest_if_configured(report: dict[str, Any], dataset: dict[str, Any]) -> bool:
    token = (os.getenv("TELEGRAM_BOT_TOKEN") or "").strip()
    chat_id = (os.getenv("TELEGRAM_CHAT_ID") or "").strip()
    if not token or not chat_id:
        return False

    if report["new_added_count"] == 0 and not report["newly_opened_ids"]:
        logger.info("Telegram digest skipped (no newly opened or newly discovered scholarships).")
        return False

    if requests is None:
        logger.warning("Telegram configured, but 'requests' is not installed — skipping notification.")
        return False

    by_id = {s["id"]: s for s in dataset.get("scholarships", [])}
    countries_by_id = {c["id"]: c for c in dataset.get("countries", [])}

    lines = [
        f"🎓 *تحديث بوابة منح الميكاترونيكس* (`{report['run_date']}`)",
        "",
    ]
    if report["newly_opened_ids"]:
        lines.append("🚨 *منح فُتحت للتقديم الآن:*")
        for sid in report["newly_opened_ids"][:10]:
            s = by_id.get(sid)
            if not s:
                continue
            c = countries_by_id.get(s["country_id"], {})
            lines.append(
                f"• {c.get('flag', '')} {s['name_ar']} — آخر موعد: {s.get('deadline') or 'غير محدد'}\n  {s['apply_url']}"
            )
        lines.append("")

    only_new_not_listed = [sid for sid in report["new_ids"] if sid not in report["newly_opened_ids"]]
    if only_new_not_listed:
        lines.append("✨ *منح جديدة تمت إضافتها:*")
        for sid in only_new_not_listed[:10]:
            s = by_id.get(sid)
            if not s:
                continue
            c = countries_by_id.get(s["country_id"], {})
            lines.append(f"• {c.get('flag', '')} {s['name_ar']} ({s['status']})\n  {s['apply_url']}")

    message = "\n".join(lines).strip()
    url = f"https://api.telegram.org/bot{token}/sendMessage"
    try:
        resp = requests.post(
            url,
            json={"chat_id": chat_id, "text": message, "parse_mode": "Markdown", "disable_web_page_preview": True},
            timeout=15,
        )
        if resp.status_code == 200:
            logger.info("Sent Telegram digest notification successfully.")
            return True
        logger.warning("Telegram API returned HTTP %s: %s", resp.status_code, resp.text[:160])
        return False
    except Exception as exc:  # noqa: BLE001
        logger.warning("Telegram notification failed (non-fatal): %s", exc)
        return False


# ==============================================================================
# Main Pipeline Orchestrator
# ==============================================================================

def run_pipeline(
    mode: str = "daily",
    dry_run: bool = False,
    skip_network: bool = False,
    today: Optional[datetime.date] = None,
    data_path: Path = DATA_PATH,
    tmp_path: Path = TMP_DATA_PATH,
    report_path: Path = REPORT_PATH,
    config_path: Path = CONFIG_PATH,
) -> int:
    load_environment()
    run_date = today or datetime.datetime.now(datetime.timezone.utc).date()
    run_date_iso = run_date.isoformat()

    logger.info(
        "Starting Scholarships_App updater | date=%s | mode=%s | dry_run=%s | skip_network=%s",
        run_date_iso,
        mode,
        dry_run,
        skip_network,
    )

    # A. Load & keep safe in-memory backup
    original_dataset = load_json_file(data_path)
    monitoring_config = load_json_file(config_path)
    candidate_dataset = copy.deepcopy(original_dataset)

    errors_count = 0
    queries_executed = 0
    extractions: list[dict[str, Any]] = []

    # B. Deterministic Date Rollover
    expired_closed_ids = rollover_expired_scholarships(candidate_dataset, run_date)

    # C & D. Quota-Smart Serper Search + Gemini AI Extraction
    if not skip_network:
        serper_key = (os.getenv("SERPER_API_KEY") or "").strip()
        gemini_key = (os.getenv("GEMINI_API_KEY") or "").strip()
        gemini_model = (os.getenv("GEMINI_MODEL") or DEFAULT_GEMINI_MODEL).strip()

        if not serper_key or not gemini_key:
            logger.error(
                "Missing required API keys (SERPER_API_KEY and/or GEMINI_API_KEY). "
                "Set them in .env or GitHub Secrets, or pass --skip-network for offline validation."
            )
            return 1

        query_plan = select_queries(monitoring_config, mode=mode, today=run_date)
        logger.info("Planned %d Serper queries for mode='%s'", len(query_plan), mode)

        collected_bundles: list[dict[str, Any]] = []
        for idx, q_item in enumerate(query_plan, start=1):
            results, ok = execute_serper_query(q_item, api_key=serper_key)
            if ok:
                queries_executed += 1
                if results:
                    collected_bundles.append(
                        {
                            "kind": q_item["kind"],
                            "country_id": q_item.get("country_id"),
                            "focus": q_item.get("focus"),
                            "query": q_item["query"],
                            "results": results,
                        }
                    )
            else:
                errors_count += 1

            # Polite rate-limit pause in full mode
            if mode == "full" and idx < len(query_plan):
                time.sleep(0.35)

        valid_country_ids = [c["id"] for c in candidate_dataset.get("countries", [])]
        batch_size = 3
        for start in range(0, len(collected_bundles), batch_size):
            batch = collected_bundles[start : start + batch_size]
            batch_country_ids = {b["country_id"] for b in batch if b.get("country_id")}

            relevant_existing = [
                {
                    "id": s["id"],
                    "country_id": s["country_id"],
                    "name_en": s["name_en"],
                    "status": s["status"],
                    "deadline": s["deadline"],
                    "apply_url": s["apply_url"],
                }
                for s in candidate_dataset.get("scholarships", [])
                if not batch_country_ids or s["country_id"] in batch_country_ids
            ]

            extracted, ok = extract_with_gemini(
                batch_results=batch,
                relevant_existing=relevant_existing,
                valid_country_ids=valid_country_ids,
                today=run_date,
                api_key=gemini_key,
                model_name=gemini_model,
            )
            if ok:
                extractions.append(extracted)
            else:
                errors_count += 1

    # E. Non-Destructive Merge & Deduplication
    merge_stats = merge_ai_extractions(candidate_dataset, extractions, today=run_date)

    # Always refresh metadata.last_updated on every pipeline run so the live badge
    # reflects the latest automated verification date (even when 0 new items are discovered)
    candidate_dataset.setdefault("metadata", {})["last_updated"] = run_date_iso

    # F. Strict Validation Gate & Atomic Commit
    ok, validation_errors = validate_and_commit_atomic(
        candidate_dataset=candidate_dataset,
        data_path=data_path,
        tmp_path=tmp_path,
        dry_run=dry_run,
    )
    if not ok:
        logger.error("Aborting without altering live dataset (%d validation errors).", len(validation_errors))
        return 1

    # G. Build Daily Run Report
    report = {
        "run_date": run_date_iso,
        "mode": mode,
        "queries_executed": queries_executed,
        "expired_closed_count": len(expired_closed_ids),
        "updated_count": len(merge_stats["updated_ids"]),
        "new_added_count": len(merge_stats["new_ids"]),
        "newly_opened_ids": merge_stats["newly_opened_ids"],
        "new_ids": merge_stats["new_ids"],
        "errors_count": errors_count,
    }

    if dry_run:
        logger.info("[DRY-RUN] Proposed Run Report:\n%s", json.dumps(report, ensure_ascii=False, indent=2))
    else:
        report_path.parent.mkdir(parents=True, exist_ok=True)
        report_path.write_text(
            json.dumps(report, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
            newline="\n",
        )
        logger.info("Wrote daily run report -> %s", report_path)
        write_github_step_summary(report, candidate_dataset)
        if not skip_network:
            send_telegram_digest_if_configured(report, candidate_dataset)

    return 0


def parse_args(argv: Optional[list[str]] = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Automated AI Scholarship Updater for Scholarships_App"
    )
    parser.add_argument(
        "--mode",
        choices=("daily", "full"),
        default="daily",
        help="Scan mode: 'daily' (~9 Serper queries/day) or 'full' (all configured queries).",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Run pipeline & validation gate without modifying docs/data/scholarships.json.",
    )
    parser.add_argument(
        "--skip-network",
        action="store_true",
        help="Skip Serper/Gemini/Telegram network calls; run local date rollover & validation only.",
    )
    parser.add_argument(
        "--today",
        type=str,
        default=None,
        help="Optional override date (YYYY-MM-DD) for deterministic testing.",
    )
    return parser.parse_args(argv)


def main(argv: Optional[list[str]] = None) -> int:
    args = parse_args(argv)
    override_date = None
    if args.today:
        if not is_valid_iso_date(args.today):
            logger.error("Invalid --today date (expected YYYY-MM-DD): %s", args.today)
            return 1
        override_date = datetime.date.fromisoformat(args.today)

    return run_pipeline(
        mode=args.mode,
        dry_run=args.dry_run,
        skip_network=args.skip_network,
        today=override_date,
    )


if __name__ == "__main__":
    sys.exit(main())
