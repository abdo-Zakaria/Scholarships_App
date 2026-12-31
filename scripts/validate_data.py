#!/usr/bin/env python3
"""
validate_data.py — Standalone Data Integrity Validator for Scholarships_App.

Validates docs/data/scholarships.json strictly against docs/data/SCHEMA.md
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

ROOT_DIR = Path(__file__).resolve().parent.parent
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

    # 2. Validate metadata
    meta = data["metadata"]
    if not isinstance(meta, dict):
        errors.append("'metadata' must be an object.")
    else:
        if not is_valid_iso_date(meta.get("last_updated")):
            errors.append("metadata.last_updated must be a valid YYYY-MM-DD date.")
        if not isinstance(meta.get("version"), str) or not SEMVER_RE.match(meta["version"]):
            errors.append("metadata.version must follow SemVer (e.g. '1.0.0').")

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
            if not isinstance(order, int) or isinstance(order, bool) or order < 1:
                errors.append(f"{prefix}.order must be a positive integer.")

    # 4. Validate countries
    countries = data["countries"]
    country_ids: set[str] = set()
    countries_by_id: dict[str, dict[str, Any]] = {}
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
                countries_by_id[cid] = country

            cont_id = country.get("continent_id")
            if cont_id not in continent_ids:
                errors.append(f"{prefix} ('{cid}'): unknown continent_id '{cont_id}'.")

            for field in ("name_ar", "name_en", "flag"):
                if not is_non_empty_str(country.get(field)):
                    errors.append(f"{prefix} ('{cid}'): '{field}' must be a non-empty string.")

            tier = country.get("priority_tier")
            if not isinstance(tier, int) or isinstance(tier, bool) or not (1 <= tier <= 5):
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
    countries_by_id = {c["id"]: c for c in countries}

    tier_counts: Counter[int] = Counter()
    priority_counts: Counter[str] = Counter()
    status_counts: Counter[str] = Counter()
    funding_counts: Counter[str] = Counter()
    type_counts: Counter[str] = Counter()
    track_counts: Counter[str] = Counter()
    open_free_countries: set[str] = set()

    for s in scholarships:
        c = countries_by_id[s["country_id"]]
        tier_counts[c["priority_tier"]] += 1
        priority_counts["priority" if c["is_priority"] else "extra"] += 1
        status_counts[s["status"]] += 1
        funding_counts[s["funding_type"]] += 1
        type_counts[s["type"]] += 1
        for t in s["tracks"]:
            track_counts[t] += 1
        if s["status"] == "open" and s["funding_type"] == "full":
            open_free_countries.add(s["country_id"])

    print("=" * 64)
    print("Scholarships_App — Data Integrity Report")
    print("=" * 64)
    print(f"Dataset File   : {DATA_PATH}")
    print(f"Schema Version : {data['metadata']['version']} | Last Updated: {data['metadata']['last_updated']}")
    print(f"Continents     : {len(continents)}")
    print(f"Countries      : {len(countries)} ({sum(1 for c in countries if c['is_priority'])} priority, {sum(1 for c in countries if not c['is_priority'])} extra)")
    print(f"Scholarships   : {len(scholarships)} ({type_counts['embassy']} embassy/gov, {type_counts['university']} university)")
    print(f"Urgent (!)     : {len(open_free_countries)} countries with open fully-funded scholarships")
    print("-" * 64)
    print("Breakdown by Priority Tier:")
    for tier in range(1, 6):
        print(f"  Tier {tier} : {tier_counts[tier]:2d} scholarships")
    print(f"  (Priority Countries: {priority_counts['priority']} | Additional Countries: {priority_counts['extra']})")
    print("-" * 64)
    print("Breakdown by Status & Funding:")
    print(f"  open     : {status_counts['open']:2d}   | full    : {funding_counts['full']:2d}")
    print(f"  upcoming : {status_counts['upcoming']:2d}   | partial : {funding_counts['partial']:2d}")
    print(f"  closed   : {status_counts['closed']:2d}")
    print("-" * 64)
    print("Breakdown by Specialization Track (Multi-Track Tagging):")
    for tid in ("general_engineering", "automation", "mechatronics", "robotics", "biomechatronics"):
        print(f"  {tid:20s} : {track_counts[tid]:2d} scholarships")
    print("=" * 64)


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
    print("[OK] All schema, encoding, URL, and referential integrity checks PASSED.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
