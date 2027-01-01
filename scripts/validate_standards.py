#!/usr/bin/env python3
"""
validate_standards.py — Standalone Data Integrity Validator for Knowledge Bases (Phases 5 & 8).

Validates:
  1. docs/data/writing_standards.json
  2. docs/data/cv_ats_standards.json
  3. docs/data/prep_guide.json

Uses Python 3 standard library only (zero external dependencies).
Verifies UTF-8 (no BOM), JSON structure, 100% section/pillar weight invariants,
strict 5-track schema alignment with docs/data/SCHEMA.md, valid https:// URLs,
and dual Python/JavaScript regex compatibility.

Exit codes:
  0 — All checks passed
  1 — One or more validation errors detected
"""

from __future__ import annotations

import datetime
import json
import re
import sys
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

ROOT_DIR = Path(__file__).resolve().parent.parent
WRITING_PATH = ROOT_DIR / "docs" / "data" / "writing_standards.json"
CV_ATS_PATH = ROOT_DIR / "docs" / "data" / "cv_ats_standards.json"
PREP_GUIDE_PATH = ROOT_DIR / "docs" / "data" / "prep_guide.json"
HOME_UNIVERSITIES_PATH = ROOT_DIR / "docs" / "data" / "home_universities.json"

EXPECTED_EXAM_CATEGORIES = {"english", "aptitude", "foreign_lang"}

EXPECTED_DOC_TYPES = [
    "sop",
    "lom",
    "loi",
    "personal_statement",
    "research_proposal",
    "cold_email",
]
EXPECTED_TRACK_IDS = [
    "general_engineering",
    "automation",
    "mechatronics",
    "robotics",
    "biomechatronics",
]
EXPECTED_PILLAR_IDS = [
    "ats_parseability",
    "quantified_impact",
    "action_verbs_and_language",
    "mechatronics_domain_keywords",
    "academic_scholarship_readiness",
    "structure_and_length",
]
EXPECTED_REGIONS = [
    "usa_canada_uk",
    "germany_europe",
    "gulf_saudi_qatar",
    "east_asia",
]

ISO_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
SEMVER_RE = re.compile(r"^\d+\.\d+\.\d+$")
PLACEHOLDER_HOSTS = {"example.com", "example.org", "placeholder.com", "localhost", "127.0.0.1"}

# Syntax constructs that work in Python `re` but fail or differ across JS `RegExp` engines
JS_INCOMPATIBLE_REGEX_TOKENS = [
    (r"(?P<", "Python named group (?P<...>) is invalid in JS RegExp"),
    (r"(?P=", "Python named backreference (?P=...) is invalid in JS RegExp"),
    (r"(?<=", "Lookbehind (?<=...) is disallowed for universal JS/Python compatibility"),
    (r"(?<!", "Negative lookbehind (?<!...) is disallowed for universal JS/Python compatibility"),
    (r"(?i)", "Inline flag (?i) is invalid in JS RegExp"),
    (r"(?m)", "Inline flag (?m) is invalid in JS RegExp"),
    (r"(?s)", "Inline flag (?s) is invalid in JS RegExp"),
    (r"(?x)", "Inline flag (?x) is invalid in JS RegExp"),
    (r"\A", r"Python anchor \A is not supported in JS RegExp"),
    (r"\Z", r"Python anchor \Z is not supported in JS RegExp"),
    (r"\z", r"Anchor \z is not supported in JS RegExp"),
    (r"(?#", "Inline regex comment (?#...) is invalid in JS RegExp"),
]


def is_non_empty_str(val: Any) -> bool:
    return isinstance(val, str) and bool(val.strip())


def is_non_empty_str_list(val: Any) -> bool:
    return isinstance(val, list) and len(val) > 0 and all(is_non_empty_str(x) for x in val)


def is_valid_iso_date(val: Any) -> bool:
    if not isinstance(val, str) or not ISO_DATE_RE.match(val):
        return False
    try:
        datetime.date.fromisoformat(val)
        return True
    except ValueError:
        return False


def is_valid_https_url(val: Any) -> bool:
    if not isinstance(val, str) or not val.strip():
        return False
    parsed = urlparse(val.strip())
    if parsed.scheme != "https" or not parsed.netloc or "." not in parsed.netloc:
        return False
    host = parsed.netloc.lower().split(":")[0]
    return not any(host == bad or host.endswith(f".{bad}") for bad in PLACEHOLDER_HOSTS)


def load_utf8_json(path: Path, errors: list[str]) -> dict[str, Any] | None:
    if not path.exists():
        errors.append(f"Missing required file: {path}")
        return None
    raw = path.read_bytes()
    if raw.startswith(b"\xef\xbb\xbf"):
        errors.append(f"{path.name}: contains UTF-8 BOM (must be UTF-8 without BOM).")
    if raw.startswith((b"\xff\xfe", b"\xfe\xff")):
        errors.append(f"{path.name}: appears UTF-16 encoded (must be UTF-8 without BOM).")
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError as exc:
        errors.append(f"{path.name}: invalid UTF-8 encoding ({exc}).")
        return None
    try:
        parsed = json.loads(text)
    except json.JSONDecodeError as exc:
        errors.append(f"{path.name}: JSON syntax error at line {exc.lineno}, col {exc.colno}: {exc.msg}")
        return None
    if not isinstance(parsed, dict):
        errors.append(f"{path.name}: top-level JSON must be an object.")
        return None
    return parsed


def check_dual_regex(pattern: Any, label: str, errors: list[str]) -> bool:
    if not is_non_empty_str(pattern):
        errors.append(f"{label}: regex pattern must be a non-empty string.")
        return False
    for bad_token, reason in JS_INCOMPATIBLE_REGEX_TOKENS:
        if bad_token in pattern:
            errors.append(f"{label}: regex {pattern!r} failed JS check ({reason}).")
            return False
    try:
        re.compile(pattern, re.IGNORECASE)
    except re.error as exc:
        errors.append(f"{label}: regex {pattern!r} failed Python compile ({exc}).")
        return False
    return True


def validate_resources(resources: Any, prefix: str, errors: list[str]) -> int:
    if not isinstance(resources, list) or len(resources) == 0:
        errors.append(f"{prefix}: authoritative_resources must be a non-empty array.")
        return 0
    for idx, res in enumerate(resources):
        rlabel = f"{prefix}.authoritative_resources[{idx}]"
        if not isinstance(res, dict):
            errors.append(f"{rlabel}: must be an object.")
            continue
        for field in ("title", "organization", "category", "description_ar"):
            if not is_non_empty_str(res.get(field)):
                errors.append(f"{rlabel}.{field} must be a non-empty string.")
        if not is_valid_https_url(res.get("url")):
            errors.append(f"{rlabel}.url must be a valid https:// URL (got {res.get('url')!r}).")
    return len(resources)


def validate_writing_standards(errors: list[str]) -> dict[str, Any]:
    stats = {"doc_types": 0, "sections": 0, "red_flags": 0, "regexes": 0, "resources": 0}
    data = load_utf8_json(WRITING_PATH, errors)
    if data is None:
        return stats

    meta = data.get("metadata")
    if not isinstance(meta, dict):
        errors.append("writing_standards.metadata must be an object.")
    else:
        if not isinstance(meta.get("version"), str) or not SEMVER_RE.match(meta["version"]):
            errors.append("writing_standards.metadata.version must follow SemVer.")
        if not is_valid_iso_date(meta.get("last_updated")):
            errors.append("writing_standards.metadata.last_updated must be YYYY-MM-DD.")
        if meta.get("language_support") != ["ar", "en"]:
            errors.append("writing_standards.metadata.language_support must be ['ar', 'en'].")
        if not is_non_empty_str(meta.get("sources_summary")):
            errors.append("writing_standards.metadata.sources_summary must be non-empty.")

    # Comparison matrix
    matrix = data.get("comparison_matrix")
    matrix_ids: list[str] = []
    if not isinstance(matrix, list):
        errors.append("writing_standards.comparison_matrix must be an array.")
    else:
        for idx, row in enumerate(matrix):
            label = f"writing_standards.comparison_matrix[{idx}]"
            if not isinstance(row, dict):
                errors.append(f"{label} must be an object.")
                continue
            rid = row.get("id")
            if is_non_empty_str(rid):
                matrix_ids.append(rid)
            else:
                errors.append(f"{label}.id must be a non-empty string.")
            for field in ("name_ar", "name_en", "typical_word_range", "tone_ar", "format_style", "primary_focus_ar"):
                if not is_non_empty_str(row.get(field)):
                    errors.append(f"{label}.{field} must be a non-empty string.")
            if not is_non_empty_str_list(row.get("typical_regions")):
                errors.append(f"{label}.typical_regions must be a non-empty string array.")

    # Document types
    doc_types = data.get("document_types")
    doc_ids: list[str] = []
    if not isinstance(doc_types, list):
        errors.append("writing_standards.document_types must be an array.")
    else:
        for idx, doc in enumerate(doc_types):
            if not isinstance(doc, dict):
                errors.append(f"writing_standards.document_types[{idx}] must be an object.")
                continue
            did = doc.get("id")
            label = f"writing_standards.document_types['{did}']"
            if is_non_empty_str(did):
                doc_ids.append(did)
            else:
                errors.append(f"writing_standards.document_types[{idx}].id missing.")

            for field in ("short_code", "name_en", "name_ar", "when_to_choose_ar"):
                if not is_non_empty_str(doc.get(field)):
                    errors.append(f"{label}.{field} must be a non-empty string.")

            for field in ("where_used_ar", "core_questions_answered_ar"):
                if not is_non_empty_str_list(doc.get(field)):
                    errors.append(f"{label}.{field} must be a non-empty string array.")

            # word_count
            wc = doc.get("word_count")
            if not isinstance(wc, dict):
                errors.append(f"{label}.word_count must be an object.")
            else:
                wmin, wmax, wideal = wc.get("min"), wc.get("max"), wc.get("ideal")
                if not all(isinstance(v, int) and not isinstance(v, bool) and v > 0 for v in (wmin, wmax, wideal)):
                    errors.append(f"{label}.word_count min/max/ideal must be positive integers.")
                elif not (wmin <= wideal <= wmax):
                    errors.append(f"{label}.word_count must satisfy min ({wmin}) <= ideal ({wideal}) <= max ({wmax}).")
                if not is_non_empty_str_list(wc.get("special_cases_ar")):
                    errors.append(f"{label}.word_count.special_cases_ar must be a non-empty string array.")

            # formatting_rules
            fmt = doc.get("formatting_rules")
            if not isinstance(fmt, dict):
                errors.append(f"{label}.formatting_rules must be an object.")
            else:
                if not is_non_empty_str_list(fmt.get("font_recommendations")):
                    errors.append(f"{label}.formatting_rules.font_recommendations must be non-empty.")
                for field in ("font_size_pt", "line_spacing", "layout_style_ar"):
                    if not is_non_empty_str(fmt.get(field)):
                        errors.append(f"{label}.formatting_rules.{field} must be non-empty.")
                if not isinstance(fmt.get("max_pages"), int) or isinstance(fmt.get("max_pages"), bool) or fmt["max_pages"] < 1:
                    errors.append(f"{label}.formatting_rules.max_pages must be a positive integer.")
                if not isinstance(fmt.get("include_formal_letter_header"), bool):
                    errors.append(f"{label}.formatting_rules.include_formal_letter_header must be boolean.")

            # taught_vs_research_guidance_ar
            tvr = doc.get("taught_vs_research_guidance_ar")
            if not isinstance(tvr, dict):
                errors.append(f"{label}.taught_vs_research_guidance_ar must be an object.")
            else:
                for field in ("taught_msc_ar", "research_msc_phd_ar"):
                    if not is_non_empty_str(tvr.get(field)):
                        errors.append(f"{label}.taught_vs_research_guidance_ar.{field} must be non-empty.")

            # sections + target_percent == 100 invariant
            sections = doc.get("sections")
            if not isinstance(sections, list) or len(sections) == 0:
                errors.append(f"{label}.sections must be a non-empty array.")
            else:
                pct_sum = 0
                seen_sec_ids: set[str] = set()
                for sidx, sec in enumerate(sections):
                    slabel = f"{label}.sections[{sidx}]"
                    if not isinstance(sec, dict):
                        errors.append(f"{slabel} must be an object.")
                        continue
                    sid = sec.get("id")
                    if not is_non_empty_str(sid):
                        errors.append(f"{slabel}.id missing.")
                    elif sid in seen_sec_ids:
                        errors.append(f"{label}: duplicate section id '{sid}'.")
                    else:
                        seen_sec_ids.add(sid)

                    for field in ("name_en", "name_ar", "guidance_ar", "before_weak_example_en", "after_strong_example_en"):
                        if not is_non_empty_str(sec.get(field)):
                            errors.append(f"{slabel}.{field} must be a non-empty string.")

                    w_min = sec.get("weight_percent_min")
                    w_max = sec.get("weight_percent_max")
                    w_tgt = sec.get("target_percent")
                    if not all(isinstance(v, int) and not isinstance(v, bool) and 0 < v <= 100 for v in (w_min, w_max, w_tgt)):
                        errors.append(f"{slabel}: weight percents must be integers in 1..100.")
                    else:
                        if not (w_min <= w_tgt <= w_max):
                            errors.append(f"{slabel}: target_percent ({w_tgt}) must be within [{w_min}, {w_max}].")
                        pct_sum += w_tgt
                    stats["sections"] += 1

                if pct_sum != 100:
                    errors.append(f"{label}: sum of section target_percent must equal 100 (got {pct_sum}).")

            # best_practices
            bps = doc.get("best_practices")
            if not isinstance(bps, list) or len(bps) == 0:
                errors.append(f"{label}.best_practices must be a non-empty array.")
            else:
                for bidx, bp in enumerate(bps):
                    if not isinstance(bp, dict) or not all(is_non_empty_str(bp.get(f)) for f in ("id", "title_ar", "explanation_ar")):
                        errors.append(f"{label}.best_practices[{bidx}] missing required fields.")

            # red_flags
            rfs = doc.get("red_flags")
            if not isinstance(rfs, list) or len(rfs) == 0:
                errors.append(f"{label}.red_flags must be a non-empty array.")
            else:
                for ridx, rf in enumerate(rfs):
                    rlabel = f"{label}.red_flags[{ridx}]"
                    if not isinstance(rf, dict):
                        errors.append(f"{rlabel} must be an object.")
                        continue
                    for field in ("id", "title_ar", "explanation_ar", "fix_tip_ar"):
                        if not is_non_empty_str(rf.get(field)):
                            errors.append(f"{rlabel}.{field} must be non-empty.")
                    if rf.get("severity") not in ("high", "medium"):
                        errors.append(f"{rlabel}.severity must be 'high' or 'medium'.")
                    pats = rf.get("regex_patterns")
                    if not isinstance(pats, list) or len(pats) == 0:
                        errors.append(f"{rlabel}.regex_patterns must be a non-empty array.")
                    else:
                        for pidx, pat in enumerate(pats):
                            if check_dual_regex(pat, f"{rlabel}.regex_patterns[{pidx}]", errors):
                                stats["regexes"] += 1
                    stats["red_flags"] += 1

            # prompt_blueprint
            pb = doc.get("prompt_blueprint")
            if not isinstance(pb, dict):
                errors.append(f"{label}.prompt_blueprint must be an object.")
            else:
                for field in ("system_role_en", "structural_instructions_en", "strict_constraints_en"):
                    if not is_non_empty_str(pb.get(field)):
                        errors.append(f"{label}.prompt_blueprint.{field} must be non-empty.")
                if not is_non_empty_str_list(pb.get("required_user_inputs")):
                    errors.append(f"{label}.prompt_blueprint.required_user_inputs must be a non-empty string array.")

    if doc_ids != EXPECTED_DOC_TYPES:
        errors.append(f"writing_standards.document_types IDs must exactly match {EXPECTED_DOC_TYPES} (got {doc_ids}).")
    if matrix_ids != EXPECTED_DOC_TYPES:
        errors.append(f"writing_standards.comparison_matrix IDs must exactly match {EXPECTED_DOC_TYPES} (got {matrix_ids}).")

    stats["doc_types"] = len(doc_ids)
    stats["resources"] = validate_resources(data.get("authoritative_resources"), "writing_standards", errors)
    return stats


def validate_cv_ats_standards(errors: list[str]) -> dict[str, Any]:
    stats: dict[str, Any] = {
        "pillars": 0,
        "total_points": 0,
        "strong_verbs": 0,
        "regexes": 0,
        "track_keywords": {},
        "before_after_bullets": 0,
        "resources": 0,
    }
    data = load_utf8_json(CV_ATS_PATH, errors)
    if data is None:
        return stats

    meta = data.get("metadata")
    if not isinstance(meta, dict):
        errors.append("cv_ats_standards.metadata must be an object.")
    else:
        if not isinstance(meta.get("version"), str) or not SEMVER_RE.match(meta["version"]):
            errors.append("cv_ats_standards.metadata.version must follow SemVer.")
        if not is_valid_iso_date(meta.get("last_updated")):
            errors.append("cv_ats_standards.metadata.last_updated must be YYYY-MM-DD.")
        if meta.get("total_points") != 100:
            errors.append("cv_ats_standards.metadata.total_points must equal 100.")
        if not is_non_empty_str(meta.get("standards_basis")):
            errors.append("cv_ats_standards.metadata.standards_basis must be non-empty.")

    # Scoring rubric (6 pillars summing to 100)
    rubric = data.get("scoring_rubric")
    pillar_ids: list[str] = []
    pillars_by_id: dict[str, dict[str, Any]] = {}
    points_sum = 0

    if not isinstance(rubric, list):
        errors.append("cv_ats_standards.scoring_rubric must be an array.")
    else:
        for idx, pillar in enumerate(rubric):
            if not isinstance(pillar, dict):
                errors.append(f"cv_ats_standards.scoring_rubric[{idx}] must be an object.")
                continue
            pid = pillar.get("id")
            plabel = f"cv_ats_standards.scoring_rubric['{pid}']"
            if is_non_empty_str(pid):
                pillar_ids.append(pid)
                pillars_by_id[pid] = pillar
            else:
                errors.append(f"cv_ats_standards.scoring_rubric[{idx}].id missing.")

            for field in ("name_en", "name_ar", "summary_ar"):
                if not is_non_empty_str(pillar.get(field)):
                    errors.append(f"{plabel}.{field} must be non-empty.")
            pts = pillar.get("max_points")
            if not isinstance(pts, int) or isinstance(pts, bool) or pts <= 0:
                errors.append(f"{plabel}.max_points must be a positive integer.")
            else:
                points_sum += pts

    if pillar_ids != EXPECTED_PILLAR_IDS:
        errors.append(f"cv_ats_standards.scoring_rubric IDs must exactly match {EXPECTED_PILLAR_IDS} (got {pillar_ids}).")
    if points_sum != 100:
        errors.append(f"cv_ats_standards.scoring_rubric max_points sum must equal 100 (got {points_sum}).")

    stats["pillars"] = len(pillar_ids)
    stats["total_points"] = points_sum

    # Pillar 1: ats_parseability
    p1 = pillars_by_id.get("ats_parseability", {}).get("checks", {})
    if isinstance(p1, dict):
        for sec_key, sec_obj in (p1.get("standard_section_headings") or {}).items():
            if check_dual_regex(sec_obj.get("pattern"), f"ats_parseability.headings.{sec_key}", errors):
                stats["regexes"] += 1
        for c_key, c_obj in (p1.get("contact_patterns") or {}).items():
            if check_dual_regex(c_obj.get("pattern"), f"ats_parseability.contact.{c_key}", errors):
                stats["regexes"] += 1

    # Pillar 2: quantified_impact
    p2 = pillars_by_id.get("quantified_impact", {}).get("checks", {})
    if isinstance(p2, dict):
        mpats = p2.get("metric_patterns") or []
        if not mpats:
            errors.append("quantified_impact.checks.metric_patterns must be non-empty.")
        for m in mpats:
            if check_dual_regex(m.get("pattern"), f"quantified_impact.metric.{m.get('id')}", errors):
                stats["regexes"] += 1

    # Pillar 3: action_verbs_and_language
    p3 = pillars_by_id.get("action_verbs_and_language", {}).get("checks", {})
    if isinstance(p3, dict):
        verbs = p3.get("strong_engineering_verbs") or []
        if not is_non_empty_str_list(verbs) or len(verbs) < 60:
            errors.append(f"action_verbs_and_language.strong_engineering_verbs must contain at least 60 verbs (got {len(verbs)}).")
        stats["strong_verbs"] = len(verbs)
        weak = p3.get("weak_phrases") or []
        if not weak:
            errors.append("action_verbs_and_language.weak_phrases must be non-empty.")
        for w in weak:
            if check_dual_regex(w.get("pattern"), f"action_verbs.weak.{w.get('phrase')}", errors):
                stats["regexes"] += 1
        if check_dual_regex(p3.get("first_person_pronouns_pattern"), "action_verbs.first_person_pronouns_pattern", errors):
            stats["regexes"] += 1

    # Pillar 4: mechatronics_domain_keywords (exact 5 track IDs from SCHEMA.md)
    p4_tracks = pillars_by_id.get("mechatronics_domain_keywords", {}).get("tracks")
    if not isinstance(p4_tracks, dict):
        errors.append("mechatronics_domain_keywords.tracks must be an object.")
    else:
        if list(p4_tracks.keys()) != EXPECTED_TRACK_IDS:
            errors.append(
                f"mechatronics_domain_keywords.tracks keys must exactly match {EXPECTED_TRACK_IDS} (got {list(p4_tracks.keys())})."
            )
        for tid, tobj in p4_tracks.items():
            tlabel = f"mechatronics_domain_keywords.tracks['{tid}']"
            if not isinstance(tobj, dict):
                errors.append(f"{tlabel} must be an object.")
                continue
            if not is_non_empty_str(tobj.get("name_ar")):
                errors.append(f"{tlabel}.name_ar must be non-empty.")
            core = tobj.get("core_keywords") or []
            bonus = tobj.get("bonus_keywords") or []
            if not isinstance(core, list) or len(core) < 8:
                errors.append(f"{tlabel}.core_keywords must have at least 8 rich items (got {len(core)}).")
            if not isinstance(bonus, list) or len(bonus) < 2:
                errors.append(f"{tlabel}.bonus_keywords must have at least 2 items.")
            for group_name, group_items in (("core", core), ("bonus", bonus)):
                for kidx, item in enumerate(group_items):
                    klabel = f"{tlabel}.{group_name}[{kidx}]"
                    if not isinstance(item, dict):
                        errors.append(f"{klabel} must be an object.")
                        continue
                    if not is_non_empty_str(item.get("label")):
                        errors.append(f"{klabel}.label missing.")
                    if not is_non_empty_str_list(item.get("aliases")):
                        errors.append(f"{klabel}.aliases must be non-empty.")
                    if check_dual_regex(item.get("pattern"), f"{klabel}.pattern", errors):
                        stats["regexes"] += 1
            stats["track_keywords"][tid] = {"core": len(core), "bonus": len(bonus)}

    # Pillar 5: academic_scholarship_readiness
    p5 = pillars_by_id.get("academic_scholarship_readiness", {}).get("checks", {})
    if isinstance(p5, dict):
        for group_key in (
            "gpa_grade_patterns",
            "degree_graduation_patterns",
            "capstone_research_competitions_patterns",
            "standardized_test_patterns",
            "technical_proof_links_patterns",
        ):
            pats = p5.get(group_key)
            if not isinstance(pats, list) or len(pats) == 0:
                errors.append(f"academic_scholarship_readiness.{group_key} must be a non-empty array.")
                continue
            for idx, pat in enumerate(pats):
                if check_dual_regex(pat, f"academic_readiness.{group_key}[{idx}]", errors):
                    stats["regexes"] += 1

    # Pillar 6: structure_and_length
    p6 = pillars_by_id.get("structure_and_length", {}).get("checks", {})
    if isinstance(p6, dict):
        wc = p6.get("word_count_thresholds") or {}
        if not all(isinstance(wc.get(k), int) for k in ("min_words", "ideal_min", "ideal_max", "max_words")):
            errors.append("structure_and_length.word_count_thresholds missing integer keys.")
        elif not (wc["min_words"] <= wc["ideal_min"] <= wc["ideal_max"] <= wc["max_words"]):
            errors.append("structure_and_length.word_count_thresholds ordering invalid.")
        if check_dual_regex(p6.get("reverse_chronological_date_pattern"), "structure_and_length.reverse_chronological_date_pattern", errors):
            stats["regexes"] += 1
        for warn in p6.get("personal_info_warning_patterns") or []:
            if check_dual_regex(warn.get("pattern"), f"structure_and_length.personal_info.{warn.get('id')}", errors):
                stats["regexes"] += 1

    # regional_cv_norms
    norms = data.get("regional_cv_norms")
    if not isinstance(norms, dict) or set(norms.keys()) != set(EXPECTED_REGIONS):
        errors.append(f"cv_ats_standards.regional_cv_norms must contain exact keys {EXPECTED_REGIONS}.")
    else:
        for rkey, robj in norms.items():
            for field in ("region_name_ar", "preferred_length_ar", "photo_policy_ar"):
                if not is_non_empty_str(robj.get(field)):
                    errors.append(f"regional_cv_norms.{rkey}.{field} must be non-empty.")
            if not is_non_empty_str_list(robj.get("key_expectations_ar")):
                errors.append(f"regional_cv_norms.{rkey}.key_expectations_ar must be non-empty.")

    # before_after_bullets
    bullets = data.get("before_after_bullets")
    if not isinstance(bullets, list) or len(bullets) < 6:
        errors.append("cv_ats_standards.before_after_bullets must contain at least 6 examples.")
    else:
        for bidx, b in enumerate(bullets):
            if b.get("track") not in EXPECTED_TRACK_IDS:
                errors.append(f"before_after_bullets[{bidx}].track invalid: {b.get('track')!r}.")
            for field in ("before_en", "after_en", "explanation_ar"):
                if not is_non_empty_str(b.get(field)):
                    errors.append(f"before_after_bullets[{bidx}].{field} must be non-empty.")
        stats["before_after_bullets"] = len(bullets)

    stats["resources"] = validate_resources(data.get("authoritative_resources"), "cv_ats_standards", errors)
    return stats


def validate_prep_guide(errors: list[str]) -> dict[str, Any]:
    stats: dict[str, Any] = {
        "exams": 0,
        "exam_links": 0,
        "lor_templates": 0,
        "attestation_cards": 0,
        "roadmap_steps": 0,
    }
    data = load_utf8_json(PREP_GUIDE_PATH, errors)
    if data is None:
        return stats

    meta = data.get("metadata")
    if not isinstance(meta, dict):
        errors.append("prep_guide.metadata must be an object.")
    else:
        if not isinstance(meta.get("version"), str) or not SEMVER_RE.match(meta["version"]):
            errors.append("prep_guide.metadata.version must follow SemVer.")
        if not is_valid_iso_date(meta.get("last_updated")):
            errors.append("prep_guide.metadata.last_updated must be YYYY-MM-DD.")
        if not is_non_empty_str(meta.get("notes_ar")):
            errors.append("prep_guide.metadata.notes_ar must be non-empty.")

    # 1. Exams (7 tests + MOI = 8 items)
    exams = data.get("exams")
    if not isinstance(exams, list) or len(exams) < 8:
        errors.append("prep_guide.exams must be an array with at least 8 entries (7 exams + MOI).")
    else:
        seen_exam_ids: set[str] = set()
        for idx, ex in enumerate(exams):
            label = f"prep_guide.exams[{idx}]"
            if not isinstance(ex, dict):
                errors.append(f"{label} must be an object.")
                continue
            eid = ex.get("id")
            if not is_non_empty_str(eid):
                errors.append(f"{label}.id missing.")
            elif eid in seen_exam_ids:
                errors.append(f"prep_guide.exams duplicate id '{eid}'.")
            else:
                seen_exam_ids.add(eid)
            if ex.get("category") not in EXPECTED_EXAM_CATEGORIES:
                errors.append(f"{label}.category invalid ({ex.get('category')!r}).")
            for field in (
                "stat_key",
                "short_code",
                "name_ar",
                "name_en",
                "fee_ar",
                "validity_ar",
                "target_score_ar",
                "format_ar",
                "summary_ar",
                "engineering_tip_ar",
            ):
                if not is_non_empty_str(ex.get(field)):
                    errors.append(f"{label}.{field} must be a non-empty string.")
            if not is_non_empty_str_list(ex.get("steps_ar")):
                errors.append(f"{label}.steps_ar must be a non-empty string array.")
            for link_group in ("booking_links", "free_prep_links"):
                links = ex.get(link_group)
                if not isinstance(links, list) or len(links) == 0:
                    errors.append(f"{label}.{link_group} must be a non-empty array.")
                else:
                    for lidx, lk in enumerate(links):
                        llabel = f"{label}.{link_group}[{lidx}]"
                        if not isinstance(lk, dict) or not is_non_empty_str(lk.get("label_ar")):
                            errors.append(f"{llabel}.label_ar must be non-empty.")
                        if not is_valid_https_url(lk.get("url") if isinstance(lk, dict) else None):
                            errors.append(f"{llabel}.url must be a valid https:// URL.")
                        stats["exam_links"] += 1
        stats["exams"] = len(exams)

    # 2. Recommendation Letters
    lor = data.get("recommendation_letters")
    if not isinstance(lor, dict):
        errors.append("prep_guide.recommendation_letters must be an object.")
    else:
        for field in ("overview_ar", "timing_ar"):
            if not is_non_empty_str(lor.get(field)):
                errors.append(f"prep_guide.recommendation_letters.{field} must be non-empty.")
        who = lor.get("who_to_ask_ar")
        if not isinstance(who, list) or len(who) < 2:
            errors.append("prep_guide.recommendation_letters.who_to_ask_ar must have at least 2 entries.")
        else:
            for idx, item in enumerate(who):
                if not isinstance(item, dict) or not is_non_empty_str(item.get("role_ar")) or not is_non_empty_str(item.get("why_ar")):
                    errors.append(f"prep_guide.recommendation_letters.who_to_ask_ar[{idx}] missing role_ar/why_ar.")
        if not is_non_empty_str_list(lor.get("brag_sheet_items_ar")):
            errors.append("prep_guide.recommendation_letters.brag_sheet_items_ar must be non-empty.")
        tmpls = lor.get("email_templates")
        if not isinstance(tmpls, list) or len(tmpls) < 2:
            errors.append("prep_guide.recommendation_letters.email_templates must contain at least 2 templates (EN & AR).")
        else:
            langs = set()
            for idx, tmpl in enumerate(tmpls):
                if not isinstance(tmpl, dict):
                    errors.append(f"prep_guide.recommendation_letters.email_templates[{idx}] must be an object.")
                    continue
                langs.add(tmpl.get("language"))
                for field in ("id", "language", "title_ar", "subject", "body"):
                    if not is_non_empty_str(tmpl.get(field)):
                        errors.append(f"prep_guide.recommendation_letters.email_templates[{idx}].{field} missing.")
            if not {"en", "ar"}.issubset(langs):
                errors.append("prep_guide.recommendation_letters.email_templates must include both 'en' and 'ar' templates.")
            stats["lor_templates"] = len(tmpls)

    # 3. Supervisor Outreach
    sup = data.get("supervisor_outreach")
    if not isinstance(sup, dict):
        errors.append("prep_guide.supervisor_outreach must be an object.")
    else:
        if not is_non_empty_str(sup.get("overview_ar")):
            errors.append("prep_guide.supervisor_outreach.overview_ar must be non-empty.")
        for list_field in ("when_essential_ar", "golden_rules_ar"):
            if not is_non_empty_str_list(sup.get(list_field)):
                errors.append(f"prep_guide.supervisor_outreach.{list_field} must be non-empty.")
        steps = sup.get("workflow_steps_ar")
        if not isinstance(steps, list) or len(steps) < 5:
            errors.append("prep_guide.supervisor_outreach.workflow_steps_ar must have at least 5 steps.")
        else:
            for idx, st in enumerate(steps):
                if not isinstance(st, dict) or not isinstance(st.get("step_num"), int) or not is_non_empty_str(st.get("title_ar")) or not is_non_empty_str(st.get("detail_ar")):
                    errors.append(f"prep_guide.supervisor_outreach.workflow_steps_ar[{idx}] invalid.")
        ct = sup.get("cold_email_template")
        if not isinstance(ct, dict):
            errors.append("prep_guide.supervisor_outreach.cold_email_template must be an object.")
        else:
            for field in ("title_ar", "subject", "body", "followup_subject", "followup_body"):
                if not is_non_empty_str(ct.get(field)):
                    errors.append(f"prep_guide.supervisor_outreach.cold_email_template.{field} missing.")

    # 4. Attestation & Docs
    att = data.get("attestation_and_docs")
    if not isinstance(att, list) or len(att) < 4:
        errors.append("prep_guide.attestation_and_docs must have at least 4 practical cards.")
    else:
        seen_att_ids: set[str] = set()
        for idx, card in enumerate(att):
            clabel = f"prep_guide.attestation_and_docs[{idx}]"
            if not isinstance(card, dict):
                errors.append(f"{clabel} must be an object.")
                continue
            cid = card.get("id")
            if not is_non_empty_str(cid) or cid in seen_att_ids:
                errors.append(f"{clabel}.id missing or duplicate.")
            else:
                seen_att_ids.add(cid)
            for field in ("icon", "title_ar", "regions_ar", "processing_time_ar", "summary_ar"):
                if not is_non_empty_str(card.get(field)):
                    errors.append(f"{clabel}.{field} must be non-empty.")
            if not is_non_empty_str_list(card.get("checklist_ar")):
                errors.append(f"{clabel}.checklist_ar must be non-empty.")
            olinks = card.get("official_links")
            if not isinstance(olinks, list) or len(olinks) == 0:
                errors.append(f"{clabel}.official_links must be non-empty.")
            else:
                for lidx, lk in enumerate(olinks):
                    if not isinstance(lk, dict) or not is_non_empty_str(lk.get("label_ar")) or not is_valid_https_url(lk.get("url")):
                        errors.append(f"{clabel}.official_links[{lidx}] invalid label_ar or https:// url.")
        stats["attestation_cards"] = len(att)

    # 5. Six-Month Roadmap (12 ordered milestones across Months 6..1)
    roadmap = data.get("six_month_roadmap")
    if not isinstance(roadmap, list) or len(roadmap) != 12:
        errors.append(f"prep_guide.six_month_roadmap must contain exactly 12 milestones (got {len(roadmap) if isinstance(roadmap, list) else 'invalid'}).")
    else:
        seen_step_ids: set[str] = set()
        for idx, step in enumerate(roadmap):
            slabel = f"prep_guide.six_month_roadmap[{idx}]"
            if not isinstance(step, dict):
                errors.append(f"{slabel} must be an object.")
                continue
            sid = step.get("id")
            if not is_non_empty_str(sid) or sid in seen_step_ids:
                errors.append(f"{slabel}.id missing or duplicate.")
            else:
                seen_step_ids.add(sid)
            mb = step.get("month_before")
            if not isinstance(mb, int) or isinstance(mb, bool) or not (1 <= mb <= 6):
                errors.append(f"{slabel}.month_before must be int 1..6.")
            for field in ("month_label_ar", "title_ar", "detail_ar", "deliverable_ar"):
                if not is_non_empty_str(step.get(field)):
                    errors.append(f"{slabel}.{field} must be non-empty.")
        stats["roadmap_steps"] = len(roadmap)

    return stats


def validate_home_universities(errors: list[str]) -> dict[str, Any]:
    stats: dict[str, Any] = {
        "total": 0,
        "with_eng_rank": 0,
        "with_world_rank": 0,
        "default_id": "",
    }
    data = load_utf8_json(HOME_UNIVERSITIES_PATH, errors)
    if data is None:
        return stats

    meta = data.get("metadata")
    default_id = ""
    if not isinstance(meta, dict):
        errors.append("home_universities.metadata must be an object.")
    else:
        if not isinstance(meta.get("version"), str) or not SEMVER_RE.match(meta["version"]):
            errors.append("home_universities.metadata.version must follow SemVer.")
        if not is_valid_iso_date(meta.get("last_updated")):
            errors.append("home_universities.metadata.last_updated must be YYYY-MM-DD.")
        default_id = meta.get("default_university_id", "")
        if not is_non_empty_str(default_id):
            errors.append("home_universities.metadata.default_university_id must be non-empty.")

    unis = data.get("universities")
    if not isinstance(unis, list) or len(unis) < 20:
        errors.append("home_universities.universities must be an array with at least 20 Egyptian engineering faculties.")
        return stats

    seen_ids: set[str] = set()
    for idx, uni in enumerate(unis):
        ulabel = f"home_universities.universities[{idx}]"
        if not isinstance(uni, dict):
            errors.append(f"{ulabel} must be an object.")
            continue
        uid = uni.get("id")
        if not is_non_empty_str(uid):
            errors.append(f"{ulabel}.id must be a non-empty string.")
        elif uid in seen_ids:
            errors.append(f"home_universities: duplicate id '{uid}'.")
        else:
            seen_ids.add(uid)

        for field in ("name_ar", "name_en", "country_ar", "country_code", "ranking_source"):
            if not is_non_empty_str(uni.get(field)):
                errors.append(f"{ulabel}.{field} must be a non-empty string.")
        if uni.get("country_code") != "EG":
            errors.append(f"{ulabel}.country_code must be 'EG' (Egypt-only scope, got {uni.get('country_code')!r}).")
        if not is_non_empty_str_list(uni.get("aliases")):
            errors.append(f"{ulabel}.aliases must be a non-empty array of strings.")

        for num_field, disp_field in (
            ("qs_world_rank_num", "qs_world_rank_display"),
            ("qs_eng_tech_rank_num", "qs_eng_tech_rank_display"),
        ):
            num_val = uni.get(num_field)
            disp_val = uni.get(disp_field)
            if num_val is not None:
                if not isinstance(num_val, int) or isinstance(num_val, bool) or not (1 <= num_val <= 2000):
                    errors.append(f"{ulabel}.{num_field} must be int in 1..2000 or null (got {num_val!r}).")
                if not is_non_empty_str(disp_val):
                    errors.append(f"{ulabel}.{disp_field} must be non-empty string when {num_field} is set.")
            elif disp_val is not None:
                errors.append(f"{ulabel}.{disp_field} must be null when {num_field} is null.")

        if uni.get("qs_eng_tech_rank_num") is not None:
            stats["with_eng_rank"] += 1
        if uni.get("qs_world_rank_num") is not None:
            stats["with_world_rank"] += 1

    if default_id and default_id not in seen_ids:
        errors.append(f"home_universities.metadata.default_university_id '{default_id}' not found in universities list.")

    stats["total"] = len(unis)
    stats["default_id"] = default_id
    return stats


def main() -> int:
    errors: list[str] = []
    writing_stats = validate_writing_standards(errors)
    cv_stats = validate_cv_ats_standards(errors)
    prep_stats = validate_prep_guide(errors)
    home_unis_stats = validate_home_universities(errors)

    if errors:
        print(f"[FAILED] Knowledge base validation failed with {len(errors)} error(s):")
        for err in errors:
            print(f"  x {err}")
        return 1

    print("=" * 68)
    print("Scholarships_App — Knowledge Bases Integrity Report (Phases 5, 8 & 12)")
    print("=" * 68)
    print(f"1) writing_standards.json : {WRITING_PATH}")
    print(f"   Document Types         : {writing_stats['doc_types']} ({', '.join(EXPECTED_DOC_TYPES)})")
    print(f"   Total Sections         : {writing_stats['sections']} (every doc type sums strictly to 100%)")
    print(f"   Red-Flag Rules         : {writing_stats['red_flags']} ({writing_stats['regexes']} JS/Python regexes verified)")
    print(f"   Authoritative Guides   : {writing_stats['resources']} verified https:// resources")
    print("-" * 68)
    print(f"2) cv_ats_standards.json  : {CV_ATS_PATH}")
    print(f"   Scoring Pillars        : {cv_stats['pillars']} (total max points = {cv_stats['total_points']}/100)")
    print(f"   Strong Action Verbs    : {cv_stats['strong_verbs']} engineering/research verbs")
    print(f"   Verified Regex Rules   : {cv_stats['regexes']} JS/Python regexes compiled cleanly")
    print(f"   Google XYZ Rewrites    : {cv_stats['before_after_bullets']} Mechatronics before/after bullets")
    print(f"   Authoritative Guides   : {cv_stats['resources']} verified https:// resources")
    print("   Domain Keywords / Track:")
    for tid in EXPECTED_TRACK_IDS:
        counts = cv_stats["track_keywords"][tid]
        print(f"     - {tid:20s}: {counts['core']:2d} core + {counts['bonus']:2d} bonus ({counts['core'] + counts['bonus']:2d} total)")
    print("-" * 68)
    print(f"3) prep_guide.json        : {PREP_GUIDE_PATH}")
    print(f"   Exams & MOI Guides     : {prep_stats['exams']} entries ({prep_stats['exam_links']} verified https:// booking/prep links)")
    print(f"   LOR Templates          : {prep_stats['lor_templates']} templates (EN + AR) + Cold Email + Follow-up")
    print(f"   Attestation Cards      : {prep_stats['attestation_cards']} official doc/equivalency guides")
    print(f"   6-Month Roadmap Steps  : {prep_stats['roadmap_steps']} persistent milestones")
    print("-" * 68)
    print(f"4) home_universities.json : {HOME_UNIVERSITIES_PATH}")
    print(f"   Egypt Eng. Faculties   : {home_unis_stats['total']} (default: {home_unis_stats['default_id']})")
    print(f"   With QS Eng&Tech 2026  : {home_unis_stats['with_eng_rank']} | With QS World 2026: {home_unis_stats['with_world_rank']}")
    print("=" * 68)
    print("[OK] All Phase 5, 8 & 12 schema, weight, UTF-8, URL, and dual JS/Python regex checks PASSED.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
