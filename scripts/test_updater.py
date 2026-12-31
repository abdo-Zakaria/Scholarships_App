#!/usr/bin/env python3
"""
test_updater.py — Offline unittest suite for scripts/daily_updater.py.

Verifies all core safety & business rules using mocks and temporary directories
with ZERO external API calls:
  1. Deterministic date rollover flips expired open scholarships to closed.
  2. Deduplication prevents duplicate normalized URLs & near-duplicate (country_id, name_en) entries.
  3. Invalid AI output is rejected cleanly by the validation gate without corrupting scholarships.json.
  4. Daily query rotation respects the 8-10/day Serper budget and prioritizes Tier 1 & 2 over Tiers 3-5.
  5. End-to-end --skip-network --dry-run executes cleanly with exit code 0 without touching live files.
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


def make_minimal_dataset() -> dict:
    return {
        "metadata": {
            "last_updated": "2026-12-31",
            "version": "1.1.0",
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
        # Empty expected_opening must be populated with a recurring Arabic cycle note
        self.assertTrue(kaust["expected_opening"].strip())
        self.assertIn("2028", kaust["expected_opening"])

        # Non-expired scholarship stays open
        self.assertEqual(daad["status"], "open")

    # ------------------------------------------------------------------
    # Test 2: Deduplication (Normalized URL + Fuzzy University Name)
    # ------------------------------------------------------------------
    def test_deduplication_blocks_duplicate_urls_and_fuzzy_names(self) -> None:
        dataset = make_minimal_dataset()
        today = datetime.date(2027, 1, 5)

        # Case A: Same apply_url differing only by www., trailing slash, and query params
        dup_url_candidate = make_valid_discovery(
            country_id="saudi_arabia",
            name_en="Completely Different Title",
            apply_url="https://www.admissions.kaust.edu.sa/?utm_source=linkedin&ref=post",
        )

        # Case B: Different URL but near-duplicate university name in the same country
        dup_fuzzy_candidate = make_valid_discovery(
            country_id="saudi_arabia",
            name_en="KAUST King Abdullah University of Science & Technology",
            apply_url="https://kaust-robotics.edu.sa/fellowship-2027",
        )

        # Case C: Genuinely new distinct scholarship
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
            # Ensure original passes cleanly by giving KAUST a non-empty expected_opening
            original["scholarships"][0]["expected_opening"] = "سبتمبر - يناير سنوياً"
            original_text = json.dumps(original, ensure_ascii=False, indent=2) + "\n"
            live_path.write_text(original_text, encoding="utf-8", newline="\n")

            # Inject invalid AI-corrupted entry (placeholder host, empty summary, invalid track)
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
            # Temp file must be cleaned up on rejection
            self.assertFalse(temp_path.exists())
            # Live file on disk must be byte-for-byte unchanged
            self.assertEqual(live_path.read_text(encoding="utf-8"), original_text)

    # ------------------------------------------------------------------
    # Test 4: Daily Query Rotation Budget & Tier 1/2 Priority Weighting
    # ------------------------------------------------------------------
    def test_daily_query_rotation_budget_and_tier12_priority(self) -> None:
        config = updater.load_json_file(updater.CONFIG_PATH)

        # Single-day budget check (8-10 requests/day)
        day_plan = updater.select_queries(config, mode="daily", today=datetime.date(2027, 1, 10))
        self.assertGreaterEqual(len(day_plan), 8)
        self.assertLessEqual(len(day_plan), 10)

        linkedin_items = [q for q in day_plan if q["kind"] == "linkedin"]
        official_items = [q for q in day_plan if q["kind"] == "official"]
        self.assertIn(len(linkedin_items), (2, 3))
        self.assertIn(len(official_items), (6, 7))
        self.assertTrue(all(q.get("tbs") == "qdr:w" for q in linkedin_items))

        # 14-day rotation frequency: Tier 1 & 2 queries must run significantly more often per query than Tier 3-5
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
        # Every single Tier 3-5 query should be visited at least once over 14 days
        self.assertTrue(all(official_hits[q] >= 1 for q in t35_queries))

        # Full mode runs all official + all LinkedIn queries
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


if __name__ == "__main__":
    unittest.main(verbosity=2)
