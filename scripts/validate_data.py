#!/usr/bin/env python3
"""
validate_data.py — Standalone Data Integrity Validator for Scholarships_App.

Validates docs/data/scholarships.json strictly against docs/data/SCHEMA.md
and cross-validates `structured` document types against docs/data/writing_standards.json
using Python 3 standard library only (zero external dependencies).

Exit codes:
  0 — All checks passed
  1 — One or more validation errors detected
"""

from __future__ import annotations

import datetime
import json
import re
import sys
from collections import Counter
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

SCRIPT_DIR = Path(__file__).resolve().parent
ROOT_DIR = SCRIPT_DIR.parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from scoring_utils import (  # noqa: E402
    ALLOWED_GRE_REQUIREMENTS,
    ALLOWED_RANKING_TIERS,
    ALLOWED_REQUIRED_TAGS,
    derive_ranking_tier,
    load_valid_doc_types,
    tier_for_ease_score,
)

DATA_PATH = ROOT_DIR / "docs" / "data" / "scholarships.json"

ALLOWED_TRACKS = {
    "general_engineering",
    "automation",
    "mechatronics",
    "robotics",
    "biomechatronics",
}
ALLOWED_TYPES = {"university", "embassy"}
ALLOWED_FUNDING = {"full", "partial"}
ALLOWED_STATUSES = {"open", "upcoming", "closed"}
ALLOWED_SOURCE_TYPES = {"official", "linkedin"}
ALLOWED_REQUIRED_TAGS_SET = set(ALLOWED_REQUIRED_TAGS)

ISO_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
SEMVER_RE = re.compile(r"^\d+\.\d+\.\d+$")
SLUG_SNAKE_RE = re.compile(r"^[a-z0-9]+(?:_[a-z0-9]+)*$")
SLUG_KEBAB_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
PLACEHOLDER_HOSTS = {"example.com", "example.org", "placeholder.com", "localhost", "127.0.0.1"}


def is_valid_iso_date(value: Any) -> bool:
    if not isinstance(value, str) or not ISO_DATE_RE.match(value):
        return False
    try:
        datetime.date.fromisoformat(value)
        return True
    except ValueError:
        return False


def is_valid_https_url(value: Any) -> bool:
    if not isinstance(value, str) or not value.strip():
        return False
    parsed = urlparse(value.strip())
    if parsed.scheme != "https" or not parsed.netloc or "." not in parsed.netloc:
        return False
    host = parsed.netloc.lower().split(":")[0]
    if any(host == bad or host.endswith(f".{bad}") for bad in PLACEHOLDER_HOSTS):
        return False
    return True


def is_non_empty_str(value: Any) -> bool:
    return isinstance(value, str) and bool(value.strip())


def is_non_empty_str_list(value: Any) -> bool:
    return isinstance(value, list) and len(value) > 0 and all(is_non_empty_str(x) for x in value)


def _is_number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _is_int(value: Any) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _validate_global_ranking(
    gr: Any,
    entry_type: str,
    label: str,
    errors: list[str],
) -> None:
    if not isinstance(gr, dict):
        errors.append(f"{label}: structured.global_ranking must be an object.")
        return

    req_keys = (
        "qs_world_rank_num",
        "qs_world_rank_display",
        "qs_eng_tech_rank_num",
        "qs_eng_tech_rank_display",
        "ranking_tier",
        "ranking_source",
        "ranking_note_ar",
    )
    for k in req_keys:
        if k not in gr:
            errors.append(f"{label}: structured.global_ranking.{k} is missing.")

    world_num = gr.get("qs_world_rank_num")
    world_disp = gr.get("qs_world_rank_display")
    if world_num is not None:
        if not _is_int(world_num) or world_num < 1:
            errors.append(f"{label}: global_ranking.qs_world_rank_num must be positive int or null (got {world_num!r}).")
        if not is_non_empty_str(world_disp) or not world_disp.strip().startswith("#"):
            errors.append(f"{label}: global_ranking.qs_world_rank_display must start with '#' when qs_world_rank_num is set.")
    elif world_disp is not None:
        errors.append(f"{label}: global_ranking.qs_world_rank_display must be null when qs_world_rank_num is null.")

    eng_num = gr.get("qs_eng_tech_rank_num")
    eng_disp = gr.get("qs_eng_tech_rank_display")
    if eng_num is not None:
        if not _is_int(eng_num) or eng_num < 1:
            errors.append(f"{label}: global_ranking.qs_eng_tech_rank_num must be positive int or null (got {eng_num!r}).")
        if not is_non_empty_str(eng_disp) or not eng_disp.strip().startswith("#"):
            errors.append(f"{label}: global_ranking.qs_eng_tech_rank_display must start with '#' when qs_eng_tech_rank_num is set.")
    elif eng_disp is not None:
        errors.append(f"{label}: global_ranking.qs_eng_tech_rank_display must be null when qs_eng_tech_rank_num is null.")

    tier = gr.get("ranking_tier")
    if tier not in ALLOWED_RANKING_TIERS:
        errors.append(f"{label}: global_ranking.ranking_tier invalid ({tier!r}).")
    else:
        if entry_type == "embassy":
            if tier != "multi_university":
                errors.append(f"{label}: embassy scholarship must have ranking_tier='multi_university' (got {tier!r}).")
            if world_num is not None or eng_num is not None:
                errors.append(f"{label}: embassy scholarship must not carry a single university QS rank.")
        elif _is_int(world_num) and world_num >= 1:
            expected_tier = derive_ranking_tier("university", world_num)
            if tier != expected_tier:
                errors.append(
                    f"{label}: global_ranking.ranking_tier ({tier!r}) does not match qs_world_rank_num {world_num} (expected {expected_tier!r})."
                )
        else:
            if tier not in ("specialized_research", "multi_university"):
                errors.append(
                    f"{label}: unranked university must have ranking_tier 'specialized_research' or 'multi_university' (got {tier!r})."
                )

    if not is_non_empty_str(gr.get("ranking_source")):
        errors.append(f"{label}: global_ranking.ranking_source must be a non-empty string.")

    note = gr.get("ranking_note_ar")
    if note is not None and not is_non_empty_str(note):
        errors.append(f"{label}: global_ranking.ranking_note_ar must be a non-empty string or null.")


def _validate_structured(
    st: Any,
    entry_type: str,
    label: str,
    valid_doc_types: set[str],
    errors: list[str],
) -> None:
    if not isinstance(st, dict):
        errors.append(f"{label}: 'structured' must be an object.")
        return

    required_keys = (
        "min_gpa_4",
        "min_gpa_percent",
        "ielts_min",
        "toefl_ibt_min",
        "english_waiver_possible",
        "gre_requirement",
        "recommendation_letters_count",
        "requires_research_proposal",
        "requires_supervisor_contact",
        "primary_doc_type",
        "secondary_doc_types",
        "doc_word_limit",
        "required_tags",
        "preferred_skill_keywords",
        "ease_score",
        "ease_tier",
        "ease_reasons_ar",
        "global_ranking",
    )
    for k in required_keys:
        if k not in st:
            errors.append(f"{label}: structured.{k} is missing.")

    # Numeric optional ranges
    gpa4 = st.get("min_gpa_4")
    if gpa4 is not None and (not _is_number(gpa4) or not (0.0 <= float(gpa4) <= 4.0)):
        errors.append(f"{label}: structured.min_gpa_4 must be 0.0..4.0 or null (got {gpa4!r}).")

    gpap = st.get("min_gpa_percent")
    if gpap is not None and (not _is_int(gpap) or not (0 <= gpap <= 100)):
        errors.append(f"{label}: structured.min_gpa_percent must be int 0..100 or null (got {gpap!r}).")

    ielts = st.get("ielts_min")
    if ielts is not None and (not _is_number(ielts) or not (4.0 <= float(ielts) <= 9.0)):
        errors.append(f"{label}: structured.ielts_min must be 4.0..9.0 or null (got {ielts!r}).")

    toefl = st.get("toefl_ibt_min")
    if toefl is not None and (not _is_int(toefl) or not (40 <= toefl <= 120)):
        errors.append(f"{label}: structured.toefl_ibt_min must be int 40..120 or null (got {toefl!r}).")

    # Booleans & enums
    for bfield in ("english_waiver_possible", "requires_research_proposal", "requires_supervisor_contact"):
        if not isinstance(st.get(bfield), bool):
            errors.append(f"{label}: structured.{bfield} must be boolean.")

    if st.get("gre_requirement") not in ALLOWED_GRE_REQUIREMENTS:
        errors.append(f"{label}: structured.gre_requirement invalid ({st.get('gre_requirement')!r}).")

    recs = st.get("recommendation_letters_count")
    if not _is_int(recs) or not (0 <= recs <= 5):
        errors.append(f"{label}: structured.recommendation_letters_count must be int 0..5 (got {recs!r}).")

    # Cross-validate document types against writing_standards.json
    primary_doc = st.get("primary_doc_type")
    if primary_doc not in valid_doc_types:
        errors.append(f"{label}: structured.primary_doc_type {primary_doc!r} not in writing_standards.json ({sorted(valid_doc_types)}).")

    sec_docs = st.get("secondary_doc_types")
    if not isinstance(sec_docs, list):
        errors.append(f"{label}: structured.secondary_doc_types must be an array.")
    else:
        for d in sec_docs:
            if d not in valid_doc_types:
                errors.append(f"{label}: structured.secondary_doc_types contains unknown doc type {d!r}.")
            if d == primary_doc:
                errors.append(f"{label}: structured.secondary_doc_types must not duplicate primary_doc_type {primary_doc!r}.")
        if len(set(sec_docs)) != len(sec_docs):
            errors.append(f"{label}: structured.secondary_doc_types contains duplicates.")

    wlim = st.get("doc_word_limit")
    if wlim is not None and (not _is_int(wlim) or wlim <= 0):
        errors.append(f"{label}: structured.doc_word_limit must be positive int or null (got {wlim!r}).")

    # Canonical tags & keywords
    tags = st.get("required_tags")
    if not isinstance(tags, list) or len(tags) == 0:
        errors.append(f"{label}: structured.required_tags must be a non-empty array.")
    else:
        invalid_tags = [t for t in tags if t not in ALLOWED_REQUIRED_TAGS_SET]
        if invalid_tags:
            errors.append(f"{label}: structured.required_tags has invalid tag(s): {invalid_tags}.")
        if len(set(tags)) != len(tags):
            errors.append(f"{label}: structured.required_tags contains duplicate tags.")

    kws = st.get("preferred_skill_keywords")
    if not is_non_empty_str_list(kws) or len(kws) < 3:
        errors.append(f"{label}: structured.preferred_skill_keywords must have at least 3 non-empty strings.")
    elif len(set(k.lower() for k in kws)) != len(kws):
        errors.append(f"{label}: structured.preferred_skill_keywords contains duplicate entries.")

    # Ease score, tier parity, and Arabic reasons
    ease_score = st.get("ease_score")
    if not _is_int(ease_score) or not (1 <= ease_score <= 100):
        errors.append(f"{label}: structured.ease_score must be int 1..100 (got {ease_score!r}).")
    else:
        expected_tier = tier_for_ease_score(ease_score)
        if st.get("ease_tier") != expected_tier:
            errors.append(
                f"{label}: structured.ease_tier ({st.get('ease_tier')!r}) does not match ease_score {ease_score} (expected {expected_tier!r})."
            )

    reasons = st.get("ease_reasons_ar")
    if not is_non_empty_str_list(reasons) or len(reasons) < 2:
        errors.append(f"{label}: structured.ease_reasons_ar must have at least 2 non-empty Arabic strings.")

    _validate_global_ranking(st.get("global_ranking"), entry_type, label, errors)


def validate_dataset(path: Path) -> tuple[list[str], list[str], dict[str, Any] | None]:
    errors: list[str] = []
    warnings: list[str] = []

    if not path.exists():
        return [f"Dataset file not found: {path}"], warnings, None

    raw_bytes = path.read_bytes()

    # 1. UTF-8 without BOM check
    if raw_bytes.startswith(b"\xef\xbb\xbf"):
        errors.append("File contains a UTF-8 BOM; must be clean UTF-8 without BOM.")
    if raw_bytes.startswith((b"\xff\xfe", b"\xfe\xff")):
        errors.append("File appears to be UTF-16 encoded; must be UTF-8 without BOM.")

    try:
        text = raw_bytes.decode("utf-8")
    except UnicodeDecodeError as exc:
        return [f"Invalid UTF-8 encoding: {exc}"], warnings, None

    try:
        data = json.loads(text)
    except json.JSONDecodeError as exc:
        return [f"Invalid JSON syntax at line {exc.lineno}, col {exc.colno}: {exc.msg}"], warnings, None

    if not isinstance(data, dict):
        return ["Top-level JSON value must be an object."], warnings, None

    for top_key in ("metadata", "continents", "countries", "scholarships"):
        if top_key not in data:
            errors.append(f"Missing required top-level key: '{top_key}'")

    if errors:
        return errors, warnings, data

    valid_doc_types = load_valid_doc_types()

    # 2. Validate metadata
    meta = data["metadata"]
    if not isinstance(meta, dict):
        errors.append("'metadata' must be an object.")
    else:
        if not is_valid_iso_date(meta.get("last_updated")):
            errors.append("metadata.last_updated must be a valid YYYY-MM-DD date.")
        if not isinstance(meta.get("version"), str) or not SEMVER_RE.match(meta["version"]):
            errors.append("metadata.version must follow SemVer (e.g. '1.2.0').")

    # 3. Validate continents
    continents = data["continents"]
    continent_ids: set[str] = set()
    if not isinstance(continents, list) or len(continents) == 0:
        errors.append("'continents' must be a non-empty array.")
    else:
        for idx, cont in enumerate(continents):
            prefix = f"continents[{idx}]"
            if not isinstance(cont, dict):
                errors.append(f"{prefix} must be an object.")
                continue
            cid = cont.get("id")
            if not isinstance(cid, str) or not SLUG_SNAKE_RE.match(cid):
                errors.append(f"{prefix}.id must be a valid snake_case string (got {cid!r}).")
            elif cid in continent_ids:
                errors.append(f"Duplicate continent id: '{cid}'")
            else:
                continent_ids.add(cid)

            if not is_non_empty_str(cont.get("name_ar")):
                errors.append(f"{prefix}.name_ar must be a non-empty string.")
            order = cont.get("order")
            if not _is_int(order) or order < 1:
                errors.append(f"{prefix}.order must be a positive integer.")

    # 4. Validate countries
    countries = data["countries"]
    country_ids: set[str] = set()
    if not isinstance(countries, list) or len(countries) == 0:
        errors.append("'countries' must be a non-empty array.")
    else:
        for idx, country in enumerate(countries):
            prefix = f"countries[{idx}]"
            if not isinstance(country, dict):
                errors.append(f"{prefix} must be an object.")
                continue
            cid = country.get("id")
            if not isinstance(cid, str) or not SLUG_SNAKE_RE.match(cid):
                errors.append(f"{prefix}.id must be a valid snake_case string (got {cid!r}).")
            elif cid in country_ids:
                errors.append(f"Duplicate country id: '{cid}'")
            else:
                country_ids.add(cid)

            cont_id = country.get("continent_id")
            if cont_id not in continent_ids:
                errors.append(f"{prefix} ('{cid}'): unknown continent_id '{cont_id}'.")

            for field in ("name_ar", "name_en", "flag"):
                if not is_non_empty_str(country.get(field)):
                    errors.append(f"{prefix} ('{cid}'): '{field}' must be a non-empty string.")

            tier = country.get("priority_tier")
            if not _is_int(tier) or not (1 <= tier <= 5):
                errors.append(f"{prefix} ('{cid}'): priority_tier must be an integer 1..5.")

            if not isinstance(country.get("is_priority"), bool):
                errors.append(f"{prefix} ('{cid}'): is_priority must be a boolean.")

    # 5. Validate scholarships
    scholarships = data["scholarships"]
    scholarship_ids: set[str] = set()
    if not isinstance(scholarships, list) or len(scholarships) == 0:
        errors.append("'scholarships' must be a non-empty array.")
    else:
        for idx, item in enumerate(scholarships):
            prefix = f"scholarships[{idx}]"
            if not isinstance(item, dict):
                errors.append(f"{prefix} must be an object.")
                continue

            sid = item.get("id")
            if not isinstance(sid, str) or not SLUG_KEBAB_RE.match(sid):
                errors.append(f"{prefix}.id must be a valid kebab-case string (got {sid!r}).")
            elif sid in scholarship_ids:
                errors.append(f"Duplicate scholarship id: '{sid}'")
            else:
                scholarship_ids.add(sid)

            label = f"scholarships[{idx}] ('{sid}')"

            # Referential integrity
            country_id = item.get("country_id")
            if country_id not in country_ids:
                errors.append(f"{label}: unknown country_id '{country_id}'.")

            # Enum checks
            if item.get("type") not in ALLOWED_TYPES:
                errors.append(f"{label}: invalid type {item.get('type')!r}.")
            if item.get("funding_type") not in ALLOWED_FUNDING:
                errors.append(f"{label}: invalid funding_type {item.get('funding_type')!r}.")
            if item.get("status") not in ALLOWED_STATUSES:
                errors.append(f"{label}: invalid status {item.get('status')!r}.")
            if item.get("source_type") not in ALLOWED_SOURCE_TYPES:
                errors.append(f"{label}: invalid source_type {item.get('source_type')!r}.")

            # Strings & arrays
            for field in ("name_ar", "name_en", "program_name", "arabic_summary"):
                if not is_non_empty_str(item.get(field)):
                    errors.append(f"{label}: '{field}' must be a non-empty string.")

            if not is_non_empty_str_list(item.get("funding_details")):
                errors.append(f"{label}: 'funding_details' must be a non-empty array of strings.")

            tracks = item.get("tracks")
            if not isinstance(tracks, list) or len(tracks) == 0:
                errors.append(f"{label}: 'tracks' must be a non-empty array.")
            else:
                invalid_tracks = [t for t in tracks if t not in ALLOWED_TRACKS]
                if invalid_tracks:
                    errors.append(f"{label}: invalid track IDs {invalid_tracks}.")
                if len(set(tracks)) != len(tracks):
                    errors.append(f"{label}: duplicate track IDs in 'tracks'.")

            # Dates & status logic checks
            deadline = item.get("deadline")
            if deadline is not None and not is_valid_iso_date(deadline):
                errors.append(f"{label}: 'deadline' must be YYYY-MM-DD or null (got {deadline!r}).")

            expected_opening = item.get("expected_opening")
            if not is_non_empty_str(expected_opening):
                errors.append(f"{label}: 'expected_opening' must be a non-empty string.")

            status = item.get("status")
            deadline_valid = is_valid_iso_date(deadline)
            if status == "open":
                if deadline is None and not is_non_empty_str(expected_opening):
                    errors.append(f"{label}: open scholarship must have a valid deadline or note.")
                elif deadline_valid:
                    year = int(deadline[:4])
                    if year < 2026:
                        errors.append(f"{label}: stale open deadline year ({deadline}).")
            elif status in ("closed", "upcoming"):
                if not is_non_empty_str(expected_opening):
                    errors.append(f"{label}: {status} scholarship must include a non-empty expected_opening.")
                if deadline_valid and int(deadline[:4]) < 2026:
                    errors.append(f"{label}: stale deadline year ({deadline}).")

            last_checked = item.get("last_checked")
            if not is_valid_iso_date(last_checked):
                errors.append(f"{label}: 'last_checked' must be a valid YYYY-MM-DD date.")
            elif int(str(last_checked)[:4]) < 2026:
                errors.append(f"{label}: stale last_checked date ({last_checked}).")

            # URL checks
            if not is_valid_https_url(item.get("apply_url")):
                errors.append(f"{label}: 'apply_url' must be a valid real https:// URL (got {item.get('apply_url')!r}).")

            source_url = item.get("source_url")
            if source_url is not None and not is_valid_https_url(source_url):
                errors.append(f"{label}: 'source_url' must be a valid https:// URL or null (got {source_url!r}).")

            # Requirements object
            req = item.get("requirements")
            if not isinstance(req, dict):
                errors.append(f"{label}: 'requirements' must be an object.")
            else:
                for field in ("degree_required", "min_gpa", "language_tests"):
                    if not is_non_empty_str(req.get(field)):
                        errors.append(f"{label}: requirements.{field} must be a non-empty string.")
                for field in ("skills_and_qualifications", "required_documents"):
                    if not is_non_empty_str_list(req.get(field)):
                        errors.append(f"{label}: requirements.{field} must be a non-empty array of strings.")

            # Structured enrichment object (Phase 6 + Phase 7 global_ranking)
            _validate_structured(item.get("structured"), str(item.get("type", "")), label, valid_doc_types, errors)

    # Cross-check: warn if any country has zero scholarships
    counts_by_country = Counter(s.get("country_id") for s in scholarships if isinstance(s, dict))
    for cid in country_ids:
        if counts_by_country[cid] == 0:
            warnings.append(f"Country '{cid}' currently has 0 scholarships.")

    return errors, warnings, data


def print_summary(data: dict[str, Any]) -> None:
    continents = data["continents"]
    countries = data["countries"]
    scholarships = data["scholarships"]
    total = len(scholarships)
    countries_by_id = {c["id"]: c for c in countries}

    tier_counts: Counter[int] = Counter()
    priority_counts: Counter[str] = Counter()
    status_counts: Counter[str] = Counter()
    funding_counts: Counter[str] = Counter()
    type_counts: Counter[str] = Counter()
    track_counts: Counter[str] = Counter()
    doc_type_counts: Counter[str] = Counter()
    tag_counts: Counter[str] = Counter()
    ease_tier_counts: Counter[str] = Counter()
    gpa_buckets: Counter[str] = Counter()
    non_null_gpas: list[tuple[float, str]] = []
    open_free_countries: set[str] = set()

    for s in scholarships:
        c = countries_by_id[s["country_id"]]
        st = s["structured"]
        tier_counts[c["priority_tier"]] += 1
        priority_counts["priority" if c["is_priority"] else "extra"] += 1
        status_counts[s["status"]] += 1
        funding_counts[s["funding_type"]] += 1
        type_counts[s["type"]] += 1
        for t in s["tracks"]:
            track_counts[t] += 1
        if s["status"] == "open" and s["funding_type"] == "full":
            open_free_countries.add(s["country_id"])

        doc_type_counts[st["primary_doc_type"]] += 1
        ease_tier_counts[st["ease_tier"]] += 1
        for tag in st["required_tags"]:
            tag_counts[tag] += 1

        g4 = st["min_gpa_4"]
        if g4 is None:
            gpa_buckets["holistic (null)"] += 1
        else:
            non_null_gpas.append((float(g4), s["id"]))
            if g4 <= 2.8:
                gpa_buckets["<= 2.8"] += 1
            elif g4 < 3.2:
                gpa_buckets["3.0 - 3.19"] += 1
            elif g4 < 3.5:
                gpa_buckets["3.2 - 3.49"] += 1
            else:
                gpa_buckets[">= 3.5"] += 1

    print("=" * 68)
    print("Scholarships_App — Data Integrity Report")
    print("=" * 68)
    print(f"Dataset File   : {DATA_PATH}")
    print(f"Schema Version : {data['metadata']['version']} | Last Updated: {data['metadata']['last_updated']}")
    print(f"Continents     : {len(continents)}")
    print(f"Countries      : {len(countries)} ({sum(1 for c in countries if c['is_priority'])} priority, {sum(1 for c in countries if not c['is_priority'])} extra)")
    print(f"Scholarships   : {total} ({type_counts['embassy']} embassy/gov, {type_counts['university']} university)")
    print(f"Urgent (!)     : {len(open_free_countries)} countries with open fully-funded scholarships")
    print("-" * 68)
    print("Breakdown by Priority Tier:")
    for tier in range(1, 6):
        print(f"  Tier {tier} : {tier_counts[tier]:2d} scholarships")
    print(f"  (Priority Countries: {priority_counts['priority']} | Additional Countries: {priority_counts['extra']})")
    print("-" * 68)
    print("Breakdown by Status & Funding:")
    print(f"  open     : {status_counts['open']:2d}   | full    : {funding_counts['full']:2d}")
    print(f"  upcoming : {status_counts['upcoming']:2d}   | partial : {funding_counts['partial']:2d}")
    print(f"  closed   : {status_counts['closed']:2d}")
    print("-" * 68)
    print("Breakdown by Specialization Track (Multi-Track Tagging):")
    for tid in ("general_engineering", "automation", "mechatronics", "robotics", "biomechatronics"):
        print(f"  {tid:20s} : {track_counts[tid]:2d} scholarships")
    print("=" * 68)
    print("Analytics Preview (Phase 6 Structured Metadata)")
    print("=" * 68)

    if non_null_gpas:
        min_gpa_val, min_gpa_id = min(non_null_gpas, key=lambda x: (x[0], x[1]))
        max_gpa_val, _ = max(non_null_gpas, key=lambda x: x[0])
        print(f"GPA Spread (4.0 scale) : lowest = {min_gpa_val:g} ({min_gpa_id}), highest = {max_gpa_val:g}")
    for bucket in ("<= 2.8", "3.0 - 3.19", "3.2 - 3.49", ">= 3.5", "holistic (null)"):
        if gpa_buckets[bucket]:
            print(f"  GPA {bucket:16s} : {gpa_buckets[bucket]:2d} ({gpa_buckets[bucket] / total * 100:4.1f}%)")

    print("-" * 68)
    scores = [s["structured"]["ease_score"] for s in scholarships]
    print(
        f"Ease Score Spread      : min = {min(scores)}, max = {max(scores)} | "
        f"accessible={ease_tier_counts['accessible']}, moderate={ease_tier_counts['moderate']}, competitive={ease_tier_counts['competitive']}"
    )
    print("Top 10 Most Accessible Scholarships (by ease_score):")
    top_easy = sorted(
        scholarships,
        key=lambda s: (-s["structured"]["ease_score"], countries_by_id[s["country_id"]]["priority_tier"], s["id"]),
    )[:10]
    for rank, s in enumerate(top_easy, 1):
        st = s["structured"]
        gpa_lbl = f"GPA {st['min_gpa_4']:g}" if st["min_gpa_4"] is not None else "Holistic"
        ielts_lbl = f"IELTS {st['ielts_min']:g}" if st["ielts_min"] is not None else ("TOEFL " + str(st["toefl_ibt_min"]) if st["toefl_ibt_min"] else "No IELTS")
        print(f"  {rank:2d}. [{st['ease_score']:2d} | {st['ease_tier']:11s}] {s['id']:28s} ({gpa_lbl}, {ielts_lbl}, GRE:{st['gre_requirement']})")

    print("-" * 68)
    print("Breakdown by primary_doc_type:")
    for dtype, count in doc_type_counts.most_common():
        print(f"  {dtype:20s} : {count:2d} ({count / total * 100:4.1f}%)")

    print("-" * 68)
    print("Most-Requested required_tags across all scholarships:")
    for tag, count in tag_counts.most_common():
        print(f"  {tag:24s} : {count:2d}/{total} ({count / total * 100:5.1f}%)")

    # Phase 7: Global University Rankings Summary
    rank_tier_counts: Counter[str] = Counter()
    eng_ranked = 0
    for s in scholarships:
        gr = s["structured"]["global_ranking"]
        rank_tier_counts[gr["ranking_tier"]] += 1
        if gr["qs_eng_tech_rank_num"] is not None:
            eng_ranked += 1
    top_10 = rank_tier_counts["top_10"]
    top_50_cum = top_10 + rank_tier_counts["top_50"]
    top_100_cum = top_50_cum + rank_tier_counts["top_100"]
    print("-" * 68)
    print("Global University Rankings (Phase 7 — QS 2026):")
    print(
        f"  Top 10: {top_10:2d} | Top 50 (cum): {top_50_cum:2d} | Top 100 (cum): {top_100_cum:2d} | "
        f"Specialized Research: {rank_tier_counts['specialized_research']:2d} | Multi-Univ: {rank_tier_counts['multi_university']:2d}"
    )
    print(f"  Universities with verified QS Eng & Tech 2026 Subject Rank: {eng_ranked}")
    print("=" * 68)


def main() -> int:
    errors, warnings, data = validate_dataset(DATA_PATH)

    if warnings:
        print(f"[WARNINGS] ({len(warnings)}):")
        for w in warnings:
            print(f"  - {w}")
        print()

    if errors:
        print(f"[FAILED] Validation failed with {len(errors)} error(s):")
        for err in errors:
            print(f"  x {err}")
        return 1

    assert data is not None
    print_summary(data)
    print("[OK] All schema, structured metadata, encoding, URL, and referential integrity checks PASSED.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
