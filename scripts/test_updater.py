#!/usr/bin/env python3
"""
test_updater.py — Offline unittest suite for scripts/daily_updater.py & scripts/scoring_utils.py.

Verifies all core safety & business rules using mocks and temporary directories
with ZERO external API calls:
  1. Deterministic date rollover flips expired open scholarships to closed.
  2. Deduplication prevents duplicate normalized URLs & near-duplicate (country_id, name_en) entries.
  3. Invalid AI output is rejected cleanly by the validation gate without corrupting scholarships.json.
  4. Daily query rotation respects the 8-10/day Serper budget and prioritizes Tier 1 & 2 over Tiers 3-5.
  5. End-to-end --skip-network --dry-run executes cleanly with exit code 0 without touching live files.
  6. compute_ease_score produces deterministic, bounded scores with matching ease_tier & ease_reasons_ar.
  7. Newly discovered AI scholarships receive valid `structured` metadata and pass validate_data.py.
  8. Status updates preserve existing `structured` metadata intact without wiping fields.
"""

from __future__ import annotations

import copy
import datetime
import json
import sys
import tempfile
import unittest
from collections import Counter
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
ROOT_DIR = SCRIPT_DIR.parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import daily_updater as updater  # noqa: E402
from scoring_utils import (  # noqa: E402
    build_global_ranking,
    build_structured_for_scholarship,
    compute_ease_score,
    derive_ranking_tier,
    tier_for_ease_score,
)
from validate_data import validate_dataset  # noqa: E402


def make_minimal_dataset() -> dict:
    ds = {
        "metadata": {
            "last_updated": "2026-12-31",
            "version": "1.2.0",
        },
        "continents": [
            {"id": "asia", "name_ar": "آسيا", "order": 1},
            {"id": "europe", "name_ar": "أوروبا", "order": 2},
        ],
        "countries": [
            {
                "id": "saudi_arabia",
                "continent_id": "asia",
                "name_ar": "السعودية",
                "name_en": "Saudi Arabia",
                "flag": "🇸🇦",
                "priority_tier": 1,
                "is_priority": True,
            },
            {
                "id": "germany",
                "continent_id": "europe",
                "name_ar": "ألمانيا",
                "name_en": "Germany",
                "flag": "🇩🇪",
                "priority_tier": 3,
                "is_priority": True,
            },
        ],
        "scholarships": [
            {
                "id": "sa-kaust-ms-phd",
                "country_id": "saudi_arabia",
                "type": "university",
                "name_ar": "جامعة الملك عبدالله للعلوم والتقنية (كاوست)",
                "name_en": "KAUST — King Abdullah University of Science and Technology",
                "program_name": "M.S. in Mechanical Engineering / Robotics",
                "tracks": ["mechatronics", "robotics"],
                "funding_type": "full",
                "funding_details": ["إعفاء كامل من الرسوم الدراسية", "راتب سنوي مجزي"],
                "status": "open",
                "deadline": "2027-01-10",
                "expected_opening": "",
                "apply_url": "https://admissions.kaust.edu.sa/",
                "source_url": "https://www.kaust.edu.sa/en/study/applying-to-kaust",
                "source_type": "official",
                "requirements": {
                    "degree_required": "بكالوريوس هندسة ميكاترونيكس",
                    "min_gpa": "3.5 / 4.0",
                    "language_tests": "IELTS 6.5",
                    "skills_and_qualifications": ["ROS 2", "Embedded C++"],
                    "required_documents": ["CV", "SOP", "Transcript"],
                },
                "arabic_summary": "منحة بحثية ممولة بالكامل في الروبوتات والميكاترونيكس.",
                "last_checked": "2026-12-31",
            },
            {
                "id": "de-daad-epos",
                "country_id": "germany",
                "type": "embassy",
                "name_ar": "منحة DAAD الألمانية",
                "name_en": "DAAD Development-Related Postgraduate Courses (EPOS)",
                "program_name": "M.Sc. Engineering in Germany",
                "tracks": ["automation", "mechatronics"],
                "funding_type": "full",
                "funding_details": ["راتب شهري 992 يورو"],
                "status": "open",
                "deadline": "2027-03-01",
                "expected_opening": "أغسطس - مارس سنوياً",
                "apply_url": "https://www2.daad.de/deutschland/stipendium/datenbank/en/21148-scholarship-database/",
                "source_url": "https://www.daad.de/en/",
                "source_type": "official",
                "requirements": {
                    "degree_required": "بكالوريوس هندسة",
                    "min_gpa": "جيد جداً فأعلى",
                    "language_tests": "IELTS 6.5",
                    "skills_and_qualifications": ["خبرة عملية"],
                    "required_documents": ["CV", "Motivation Letter"],
                },
                "arabic_summary": "منحة حكومية ألمانية ممولة بالكامل.",
                "last_checked": "2026-12-31",
            },
        ],
    }
    for s in ds["scholarships"]:
        s["structured"] = build_structured_for_scholarship(s)
    return ds


def make_valid_discovery(**overrides) -> dict:
    base = {
        "country_id": "germany",
        "type": "university",
        "name_ar": "زمالة مختبر الروبوتات في ميونخ",
        "name_en": "Munich Robotics Research Lab Fellowship",
        "program_name": "Funded M.Sc. / RA in Autonomous Robotics",
        "tracks": ["robotics", "mechatronics"],
        "funding_type": "full",
        "funding_details": ["إعفاء كامل من الرسوم", "راتب بحثي شهري"],
        "status": "open",
        "deadline": "2027-04-15",
        "expected_opening": "مفتوح حالياً لدورة 2027",
        "apply_url": "https://www.linkedin.com/posts/munich-robotics-lab-funded-2027",
        "source_url": None,
        "source_type": "linkedin",
        "requirements": {
            "degree_required": "بكالوريوس هندسة ميكاترونيكس أو روبوتات",
            "min_gpa": "3.2 / 4.0",
            "language_tests": "IELTS 6.5",
            "skills_and_qualifications": ["ROS 2", "C++", "Control Systems"],
            "required_documents": ["CV", "Transcript", "GitHub Portfolio"],
        },
        "arabic_summary": "فرصة بحثية ممولة بالكامل تم رصدها عبر لينكد إن في الروبوتات.",
    }
    base.update(overrides)
    return base


class TestDailyUpdater(unittest.TestCase):
    # ------------------------------------------------------------------
    # Test 1: Deterministic Date Rollover
    # ------------------------------------------------------------------
    def test_date_rollover_flips_expired_open_to_closed(self) -> None:
        dataset = make_minimal_dataset()
        today = datetime.date(2027, 1, 15)  # Past KAUST's 2027-01-10, before DAAD's 2027-03-01

        expired = updater.rollover_expired_scholarships(dataset, today)

        self.assertEqual(expired, ["sa-kaust-ms-phd"])
        kaust = dataset["scholarships"][0]
        daad = dataset["scholarships"][1]

        self.assertEqual(kaust["status"], "closed")
        self.assertEqual(kaust["last_checked"], "2027-01-15")
        self.assertTrue(kaust["expected_opening"].strip())
        self.assertIn("2028", kaust["expected_opening"])
        self.assertEqual(daad["status"], "open")

    # ------------------------------------------------------------------
    # Test 2: Deduplication (Normalized URL + Fuzzy University Name)
    # ------------------------------------------------------------------
    def test_deduplication_blocks_duplicate_urls_and_fuzzy_names(self) -> None:
        dataset = make_minimal_dataset()
        today = datetime.date(2027, 1, 5)

        dup_url_candidate = make_valid_discovery(
            country_id="saudi_arabia",
            name_en="Completely Different Title",
            apply_url="https://www.admissions.kaust.edu.sa/?utm_source=linkedin&ref=post",
        )
        dup_fuzzy_candidate = make_valid_discovery(
            country_id="saudi_arabia",
            name_en="KAUST King Abdullah University of Science & Technology",
            apply_url="https://kaust-robotics.edu.sa/fellowship-2027",
        )
        genuinely_new = make_valid_discovery()

        stats = updater.merge_ai_extractions(
            dataset,
            [{"status_updates": [], "new_discoveries": [dup_url_candidate, dup_fuzzy_candidate, genuinely_new]}],
            today=today,
        )

        self.assertEqual(len(stats["new_ids"]), 1)
        self.assertEqual(len(dataset["scholarships"]), 3)
        added = dataset["scholarships"][-1]
        self.assertEqual(added["source_type"], "linkedin")
        self.assertTrue(added["id"].startswith("de-"))

    # ------------------------------------------------------------------
    # Test 3: Validation Gate Rejects Invalid AI Output Without Corrupting Live File
    # ------------------------------------------------------------------
    def test_validation_gate_rejects_invalid_dataset_and_preserves_live_file(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp_root = Path(tmpdir)
            live_path = tmp_root / "scholarships.json"
            temp_path = tmp_root / "scholarships.tmp.json"

            original = make_minimal_dataset()
            original["scholarships"][0]["expected_opening"] = "سبتمبر - يناير سنوياً"
            original_text = json.dumps(original, ensure_ascii=False, indent=2) + "\n"
            live_path.write_text(original_text, encoding="utf-8", newline="\n")

            corrupted = copy.deepcopy(original)
            corrupted["scholarships"].append(
                {
                    "id": "bad_slug_underscore",
                    "country_id": "nonexistent_country",
                    "type": "university",
                    "name_ar": "",
                    "name_en": "Spam Entry",
                    "program_name": "Invalid",
                    "tracks": ["invalid_track"],
                    "funding_type": "full",
                    "funding_details": [],
                    "status": "open",
                    "deadline": "not-a-date",
                    "expected_opening": "",
                    "apply_url": "http://example.com/fake",
                    "source_url": None,
                    "source_type": "official",
                    "requirements": {},
                    "arabic_summary": "",
                    "last_checked": "2024-01-01",
                }
            )

            ok, errors = updater.validate_and_commit_atomic(
                candidate_dataset=corrupted,
                data_path=live_path,
                tmp_path=temp_path,
                dry_run=False,
            )

            self.assertFalse(ok)
            self.assertGreater(len(errors), 0)
            self.assertFalse(temp_path.exists())
            self.assertEqual(live_path.read_text(encoding="utf-8"), original_text)

    # ------------------------------------------------------------------
    # Test 4: Daily Query Rotation Budget & Tier 1/2 Priority Weighting
    # ------------------------------------------------------------------
    def test_daily_query_rotation_budget_and_tier12_priority(self) -> None:
        config = updater.load_json_file(updater.CONFIG_PATH)

        day_plan = updater.select_queries(config, mode="daily", today=datetime.date(2027, 1, 10))
        self.assertGreaterEqual(len(day_plan), 8)
        self.assertLessEqual(len(day_plan), 10)

        linkedin_items = [q for q in day_plan if q["kind"] == "linkedin"]
        official_items = [q for q in day_plan if q["kind"] == "official"]
        self.assertIn(len(linkedin_items), (2, 3))
        self.assertIn(len(official_items), (6, 7))
        self.assertTrue(all(q.get("tbs") == "qdr:w" for q in linkedin_items))

        official_hits: Counter[str] = Counter()
        start_day = datetime.date(2027, 1, 1)
        for offset in range(14):
            plan = updater.select_queries(config, mode="daily", today=start_day + datetime.timedelta(days=offset))
            for q in plan:
                if q["kind"] == "official":
                    official_hits[q["query"]] += 1

        all_official = config["serper_queries"]["official_deadlines"]
        t12_queries = [q["query"] for q in all_official if q["priority_tier"] <= 2]
        t35_queries = [q["query"] for q in all_official if q["priority_tier"] >= 3]

        avg_t12 = sum(official_hits[q] for q in t12_queries) / len(t12_queries)
        avg_t35 = sum(official_hits[q] for q in t35_queries) / len(t35_queries)

        self.assertGreater(avg_t12, avg_t35 * 2.0)
        self.assertTrue(all(official_hits[q] >= 1 for q in t35_queries))

        full_plan = updater.select_queries(config, mode="full", today=start_day)
        expected_full = len(all_official) + len(config["serper_queries"]["linkedin_public_posts"])
        self.assertEqual(len(full_plan), expected_full)

    # ------------------------------------------------------------------
    # Test 5: End-to-End --skip-network --dry-run
    # ------------------------------------------------------------------
    def test_skip_network_dry_run_end_to_end(self) -> None:
        live_before = updater.DATA_PATH.read_bytes()
        report_existed_before = updater.REPORT_PATH.exists()

        exit_code = updater.main(["--skip-network", "--dry-run", "--today", "2026-12-31"])

        self.assertEqual(exit_code, 0)
        self.assertEqual(updater.DATA_PATH.read_bytes(), live_before)
        self.assertFalse(updater.TMP_DATA_PATH.exists())
        self.assertEqual(updater.REPORT_PATH.exists(), report_existed_before)

    # ------------------------------------------------------------------
    # Test 6 (Phase 6): Deterministic Ease Score, Bounds, Tiers & Reasons
    # ------------------------------------------------------------------
    def test_compute_ease_score_deterministic_bounds_and_tiers(self) -> None:
        easy_entry = {
            "funding_type": "full",
            "type": "embassy",
            "structured": {
                "min_gpa_4": 2.5,
                "ielts_min": None,
                "toefl_ibt_min": None,
                "english_waiver_possible": True,
                "gre_requirement": "not_required",
                "requires_research_proposal": False,
                "requires_supervisor_contact": False,
                "recommendation_letters_count": 1,
            },
        }
        hard_entry = {
            "funding_type": "partial",
            "type": "university",
            "structured": {
                "min_gpa_4": 3.8,
                "ielts_min": 7.5,
                "toefl_ibt_min": 105,
                "english_waiver_possible": False,
                "gre_requirement": "required",
                "requires_research_proposal": True,
                "requires_supervisor_contact": True,
                "recommendation_letters_count": 3,
            },
        }
        toefl_only_entry = {
            "funding_type": "full",
            "type": "university",
            "structured": {
                "min_gpa_4": 3.0,
                "ielts_min": None,
                "toefl_ibt_min": 80,
                "english_waiver_possible": False,
                "gre_requirement": "required",
                "requires_research_proposal": False,
                "requires_supervisor_contact": False,
                "recommendation_letters_count": 2,
            },
        }

        s_easy, t_easy, r_easy = compute_ease_score(easy_entry)
        s_easy_repeat, t_easy_repeat, r_easy_repeat = compute_ease_score(easy_entry)
        self.assertEqual((s_easy, t_easy, r_easy), (s_easy_repeat, t_easy_repeat, r_easy_repeat))
        self.assertGreaterEqual(s_easy, 70)
        self.assertLessEqual(s_easy, 98)
        self.assertEqual(t_easy, "accessible")
        self.assertTrue(2 <= len(r_easy) <= 4)

        s_hard, t_hard, r_hard = compute_ease_score(hard_entry)
        self.assertGreaterEqual(s_hard, 10)
        self.assertLess(s_hard, 45)
        self.assertEqual(t_hard, "competitive")
        self.assertTrue(2 <= len(r_hard) <= 4)

        # TOEFL-only should NOT claim IELTS/TOEFL is non-mandatory
        s_toefl, t_toefl, r_toefl = compute_ease_score(toefl_only_entry)
        self.assertEqual(t_toefl, tier_for_ease_score(s_toefl))
        self.assertFalse(any("غير إلزامية" in r for r in r_toefl))

    # ------------------------------------------------------------------
    # Test 7 (Phase 6): AI Discovery Gets Valid Structured Data & Passes Validator
    # ------------------------------------------------------------------
    def test_new_discovery_receives_valid_structured_and_passes_validator(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp_root = Path(tmpdir)
            live_path = tmp_root / "scholarships.json"
            temp_path = tmp_root / "scholarships.tmp.json"

            dataset = make_minimal_dataset()
            dataset["scholarships"][0]["expected_opening"] = "سبتمبر - يناير سنوياً"

            # Omit optional numeric fields inside `structured` to simulate partial Gemini output
            ai_discovery = make_valid_discovery(
                structured={
                    "min_gpa_4": 3.2,
                    "ielts_min": 6.5,
                    "gre_requirement": "not_required",
                    "primary_doc_type": "lom",
                    "doc_word_limit": 600,
                }
            )

            stats = updater.merge_ai_extractions(
                dataset,
                [{"status_updates": [], "new_discoveries": [ai_discovery]}],
                today=datetime.date(2027, 1, 5),
            )
            self.assertEqual(len(stats["new_ids"]), 1)

            added = dataset["scholarships"][-1]
            self.assertIn("structured", added)
            st = added["structured"]
            self.assertEqual(st["primary_doc_type"], "lom")
            self.assertEqual(st["doc_word_limit"], 600)
            self.assertEqual(st["ease_tier"], tier_for_ease_score(st["ease_score"]))
            self.assertGreaterEqual(len(st["preferred_skill_keywords"]), 4)
            self.assertGreaterEqual(len(st["ease_reasons_ar"]), 2)

            ok, errors = updater.validate_and_commit_atomic(
                candidate_dataset=dataset,
                data_path=live_path,
                tmp_path=temp_path,
                dry_run=False,
            )
            self.assertTrue(ok, f"Validation failed unexpectedly: {errors}")
            val_errors, _, _ = validate_dataset(live_path)
            self.assertEqual(val_errors, [])

    # ------------------------------------------------------------------
    # Test 8 (Phase 6): Status Updates Preserve Existing Structured Metadata
    # ------------------------------------------------------------------
    def test_status_update_preserves_existing_structured_data(self) -> None:
        dataset = make_minimal_dataset()
        kaust = dataset["scholarships"][0]
        kaust["status"] = "upcoming"
        kaust["structured"]["doc_word_limit"] = 750
        kaust["structured"]["primary_doc_type"] = "sop"
        original_keywords = list(kaust["structured"]["preferred_skill_keywords"])

        stats = updater.merge_ai_extractions(
            dataset,
            [
                {
                    "status_updates": [
                        {
                            "id": "sa-kaust-ms-phd",
                            "status": "open",
                            "deadline": "2027-02-20",
                            "evidence_note": "Verified official KAUST deadline extension",
                        }
                    ],
                    "new_discoveries": [],
                }
            ],
            today=datetime.date(2027, 1, 5),
        )

        self.assertEqual(stats["updated_ids"], ["sa-kaust-ms-phd"])
        self.assertEqual(stats["newly_opened_ids"], ["sa-kaust-ms-phd"])
        self.assertEqual(kaust["status"], "open")
        self.assertEqual(kaust["deadline"], "2027-02-20")
        # Existing `structured` object must stay intact
        self.assertEqual(kaust["structured"]["doc_word_limit"], 750)
        self.assertEqual(kaust["structured"]["primary_doc_type"], "sop")
        self.assertEqual(kaust["structured"]["preferred_skill_keywords"], original_keywords)
        self.assertIn("global_ranking", kaust["structured"])

    # ------------------------------------------------------------------
    # Test 9 (Phase 7): Global Ranking Tier Derivation, Safety & Preservation
    # ------------------------------------------------------------------
    def test_global_ranking_derivation_and_defaults(self) -> None:
        self.assertEqual(derive_ranking_tier("university", 1), "top_10")
        self.assertEqual(derive_ranking_tier("university", 10), "top_10")
        self.assertEqual(derive_ranking_tier("university", 22), "top_50")
        self.assertEqual(derive_ranking_tier("university", 67), "top_100")
        self.assertEqual(derive_ranking_tier("university", 143), "top_250")
        self.assertEqual(derive_ranking_tier("university", 323), "top_500")
        self.assertEqual(derive_ranking_tier("university", 711), "ranked_500_plus")
        self.assertEqual(derive_ranking_tier("embassy", 5), "multi_university")
        self.assertEqual(
            derive_ranking_tier("university", None, "specialized_research"),
            "specialized_research",
        )
        self.assertEqual(derive_ranking_tier("university", None), "multi_university")

        # Embassy ignores fabricated numeric rank
        emb_rank = build_global_ranking(
            {"type": "embassy"},
            {"qs_world_rank_num": 5, "qs_world_rank_display": "#5"},
        )
        self.assertIsNone(emb_rank["qs_world_rank_num"])
        self.assertEqual(emb_rank["ranking_tier"], "multi_university")

        # Unranked AI university discovery defaults safely without fabricating numbers
        ai_rank = build_global_ranking({"type": "university"}, None)
        self.assertIsNone(ai_rank["qs_world_rank_num"])
        self.assertIsNone(ai_rank["qs_world_rank_display"])
        self.assertEqual(ai_rank["ranking_tier"], "multi_university")
        self.assertTrue(ai_rank["ranking_source"])

        # Verified ranked university preserves both World and Eng & Tech ranks
        eth_rank = build_global_ranking(
            {"type": "university"},
            {
                "qs_world_rank_num": 7,
                "qs_world_rank_display": "#7",
                "qs_eng_tech_rank_num": 3,
                "qs_eng_tech_rank_display": "#3",
            },
        )
        self.assertEqual(eth_rank["ranking_tier"], "top_10")
        self.assertEqual(eth_rank["qs_world_rank_display"], "#7")
        self.assertEqual(eth_rank["qs_eng_tech_rank_display"], "#3")

    # ------------------------------------------------------------------
    # Test 10 (Phase 13): Always Refreshes metadata.last_updated & Writes Report
    # ------------------------------------------------------------------
    def test_always_refreshes_last_updated_and_writes_report_on_zero_changes(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp_root = Path(tmpdir)
            live_path = tmp_root / "scholarships.json"
            temp_path = tmp_root / "scholarships.tmp.json"
            report_path = tmp_root / "last_run_report.json"

            dataset = make_minimal_dataset()
            dataset["metadata"]["last_updated"] = "2026-12-31"
            dataset["scholarships"][0]["deadline"] = "2027-02-15"
            dataset["scholarships"][0]["expected_opening"] = "سبتمبر - فبراير سنوياً"
            live_path.write_text(json.dumps(dataset, ensure_ascii=False, indent=2), encoding="utf-8")

            exit_code = updater.run_pipeline(
                mode="daily",
                dry_run=False,
                skip_network=True,
                data_path=live_path,
                tmp_path=temp_path,
                report_path=report_path,
                today=datetime.date(2027, 1, 2),
            )
            self.assertEqual(exit_code, 0)
            updated = json.loads(live_path.read_text(encoding="utf-8"))
            self.assertEqual(updated["metadata"]["last_updated"], "2027-01-02")
            self.assertTrue(report_path.exists())
            rep = json.loads(report_path.read_text(encoding="utf-8"))
            self.assertEqual(rep["run_date"], "2027-01-02")
            self.assertEqual(rep["new_added_count"], 0)


if __name__ == "__main__":
    unittest.main(verbosity=2)
