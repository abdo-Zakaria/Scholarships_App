#!/usr/bin/env python3
"""
scoring_utils.py — Shared Deterministic Enrichment, Tagging & Ease-Scoring Engine.

Imported by:
  - scripts/enrich_scholarships.py (Phase 6 seed enrichment)
  - scripts/daily_updater.py (Phase 3/4 AI-discovered scholarship normalization)
  - scripts/validate_data.py (Canonical enums & formula parity)
  - scripts/test_updater.py (Unit tests)

Python 3 standard library only (zero external dependencies).
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent.parent
WRITING_STANDARDS_PATH = ROOT_DIR / "docs" / "data" / "writing_standards.json"
CV_ATS_STANDARDS_PATH = ROOT_DIR / "docs" / "data" / "cv_ats_standards.json"

ALLOWED_GRE_REQUIREMENTS = ("required", "optional", "not_required")
ALLOWED_EASE_TIERS = ("accessible", "moderate", "competitive")
ALLOWED_RANKING_TIERS = (
    "top_10",
    "top_50",
    "top_100",
    "top_250",
    "top_500",
    "ranked_500_plus",
    "specialized_research",
    "multi_university",
)
DEFAULT_RANKING_SOURCE = "QS World University Rankings 2026"
ALLOWED_REQUIRED_TAGS = (
    "sop_or_lom",
    "ielts_or_toefl",
    "gre",
    "recommendation_letters",
    "cv",
    "transcript",
    "research_proposal",
    "supervisor_acceptance",
    "passport",
    "english_waiver_or_prep",
    "portfolio_or_projects",
    "work_or_research_exp",
)
ALLOWED_DOC_TYPES_DEFAULT = (
    "sop",
    "lom",
    "loi",
    "personal_statement",
    "research_proposal",
    "cold_email",
)

# Regional document conventions used as defaults when no override is supplied
EUROPEAN_LOM_COUNTRIES = {
    "germany",
    "netherlands",
    "switzerland",
    "hungary",
    "italy",
    "france",
    "sweden",
    "belgium",
    "finland",
    "austria",
    "denmark",
    "norway",
    "spain",
}
LOI_COUNTRIES = {"turkey", "canada"}

# High-signal canonical engineering skill keywords per track (aligned with cv_ats_standards.json)
TRACK_FALLBACK_SKILLS: dict[str, list[str]] = {
    "robotics": ["ROS 2", "SLAM", "C++", "Python", "Kinematics", "Path Planning"],
    "biomechatronics": ["Biomechatronics", "EMG", "Prosthetics", "Signal Processing", "Rehabilitation Robotics", "Python"],
    "automation": ["PLC", "TIA Portal", "SCADA", "PID Control", "State-Space", "MATLAB/Simulink"],
    "mechatronics": ["Mechatronics", "STM32", "Embedded C/C++", "Kalman Filter", "CAN Bus", "SolidWorks"],
    "general_engineering": ["C++", "Python", "Embedded Systems", "MATLAB/Simulink", "SolidWorks", "Control Theory"],
}

# Pattern -> clean skill keyword label extracted from scholarship text (aligned with cv_ats_standards.json)
TEXT_SKILL_MATCHERS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"\bros\s*2\b|\bros2\b", re.IGNORECASE), "ROS 2"),
    (re.compile(r"\bros\b", re.IGNORECASE), "ROS"),
    (re.compile(r"\bslam\b", re.IGNORECASE), "SLAM"),
    (re.compile(r"\bnav2\b|motion\s+planning|path\s+planning", re.IGNORECASE), "Path Planning"),
    (re.compile(r"\bcomputer\s+vision\b|رؤية\s+حاسوبية|رؤية\s+روبوتية", re.IGNORECASE), "Computer Vision"),
    (re.compile(r"\bdeep\s+learning\b|\bmachine\s+learning\b|تعلم\s+الآلة|ذكاء\s+اصطناعي", re.IGNORECASE), "Machine Learning"),
    (re.compile(r"\bembedded\b|مدمجة|\bstm32\b|\bfirmware\b", re.IGNORECASE), "Embedded Systems"),
    (re.compile(r"\bstm32\b", re.IGNORECASE), "STM32"),
    (re.compile(r"\bc\+\+\b|\bc/c\+\+\b", re.IGNORECASE), "C++"),
    (re.compile(r"\bpython\b", re.IGNORECASE), "Python"),
    (re.compile(r"\bmatlab\b|\bsimulink\b", re.IGNORECASE), "MATLAB/Simulink"),
    (re.compile(r"\bsolidworks\b|\bcad\b|تصميم\s+ميكانيكي", re.IGNORECASE), "SolidWorks/CAD"),
    (re.compile(r"\bansys\b|\bfem\b|\bfea\b", re.IGNORECASE), "ANSYS/FEA"),
    (re.compile(r"\bplc\b|\bscada\b|تحكم\s+صناعي", re.IGNORECASE), "PLC/SCADA"),
    (re.compile(r"\bcontrol\b|تحكم|أتمتة", re.IGNORECASE), "Control Theory"),
    (re.compile(r"\bkinematics\b|\bdynamics\b|نمذجة\s+ديناميكية", re.IGNORECASE), "Kinematics & Dynamics"),
    (re.compile(r"\bexoskeletons?\b|هياكل\s+خارجية|قابلة\s+للارتداء|wearable", re.IGNORECASE), "Exoskeletons"),
    (re.compile(r"\bprosthet|أطراف\s+صناعية|\bbionic", re.IGNORECASE), "Prosthetics"),
    (re.compile(r"\bsurgical\b|جراحية|طبية\s+حيوية|\bbiomedical\b", re.IGNORECASE), "Surgical & Medical Robotics"),
    (re.compile(r"\brehabilitation\b|تأهيلية|إعادة\s+التأهيل", re.IGNORECASE), "Rehabilitation Robotics"),
    (re.compile(r"\bhaptics?\b|لمسية", re.IGNORECASE), "Haptics"),
    (re.compile(r"\bsoft\s+robotics\b|روبوتات\s+لينة", re.IGNORECASE), "Soft Robotics"),
    (re.compile(r"\bneurobionics\b|هندسة\s+عصبية|\bemg\b|\beeg\b|إشارات\s+حيوية", re.IGNORECASE), "EMG & Neural Interfaces"),
    (re.compile(r"\bbio-?mechatronics?\b|بايو\s+ميكاترونيكس|بايو\s+روبوت", re.IGNORECASE), "Biomechatronics"),
    (re.compile(r"\brov\b|\bauv\b|بحرية|غاطسة", re.IGNORECASE), "Marine Robotics (ROV/AUV)"),
    (re.compile(r"\bautonomous\b|ذاتية\s+القيادة|درونز|طائرات\s+مسيرة", re.IGNORECASE), "Autonomous Systems"),
    (re.compile(r"\bhumanoid\b|شبيهة\s+بالبشر|\blegged\b|ذات\s+الأرجل", re.IGNORECASE), "Humanoid & Legged Robotics"),
    (re.compile(r"\bkuka\b|\babb\b|روبوتات\s+صناعية", re.IGNORECASE), "Industrial Robotics"),
    (re.compile(r"\bsignal\s+processing\b|معالجة\s+الإشارات", re.IGNORECASE), "Signal Processing"),
    (re.compile(r"\bmems\b|ميكاترونيكس\s+دقيق|precision", re.IGNORECASE), "Precision Mechatronics"),
]


def load_valid_doc_types(path: Path = WRITING_STANDARDS_PATH) -> set[str]:
    """Load canonical document type IDs directly from docs/data/writing_standards.json."""
    if path.exists():
        data = json.loads(path.read_text(encoding="utf-8"))
        doc_types = data.get("document_types", [])
        ids = {d["id"] for d in doc_types if isinstance(d, dict) and isinstance(d.get("id"), str)}
        if ids:
            return ids
    return set(ALLOWED_DOC_TYPES_DEFAULT)


def tier_for_ease_score(score: int) -> str:
    if score >= 70:
        return "accessible"
    if score >= 45:
        return "moderate"
    return "competitive"


def derive_ranking_tier(
    entry_type: str,
    qs_world_rank_num: int | None,
    requested_tier: str | None = None,
) -> str:
    """Derive canonical global_ranking.ranking_tier strictly from type & QS World rank."""
    if entry_type == "embassy":
        return "multi_university"
    if isinstance(qs_world_rank_num, int) and not isinstance(qs_world_rank_num, bool) and qs_world_rank_num >= 1:
        if qs_world_rank_num <= 10:
            return "top_10"
        if qs_world_rank_num <= 50:
            return "top_50"
        if qs_world_rank_num <= 100:
            return "top_100"
        if qs_world_rank_num <= 250:
            return "top_250"
        if qs_world_rank_num <= 500:
            return "top_500"
        return "ranked_500_plus"
    if requested_tier in ("specialized_research", "multi_university"):
        return requested_tier
    return "multi_university"


def build_global_ranking(
    entry: dict[str, Any],
    ranking_override: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """
    Build a schema-valid `structured.global_ranking` object.
    Never fabricates a QS rank number for embassies, multi-university fellowships,
    specialized graduate-only research institutes, or newly AI-discovered programs.
    """
    entry_type = str(entry.get("type", "university"))
    ov = ranking_override if isinstance(ranking_override, dict) else {}

    raw_source = ov.get("ranking_source")
    ranking_source = (
        raw_source.strip()
        if isinstance(raw_source, str) and raw_source.strip()
        else DEFAULT_RANKING_SOURCE
    )

    if entry_type == "embassy":
        raw_note = ov.get("ranking_note_ar")
        note = (
            raw_note.strip()
            if isinstance(raw_note, str) and raw_note.strip()
            else "منحة حكومية / دولية تغطي عدة جامعات مرموقة"
        )
        return {
            "qs_world_rank_num": None,
            "qs_world_rank_display": None,
            "qs_eng_tech_rank_num": None,
            "qs_eng_tech_rank_display": None,
            "ranking_tier": "multi_university",
            "ranking_source": ranking_source,
            "ranking_note_ar": note,
        }

    def _clean_rank(num_val: Any, disp_val: Any) -> tuple[int | None, str | None]:
        if isinstance(num_val, int) and not isinstance(num_val, bool) and num_val >= 1:
            if isinstance(disp_val, str) and disp_val.strip().startswith("#"):
                return num_val, disp_val.strip()
            return num_val, f"#{num_val}"
        return None, None

    world_num, world_disp = _clean_rank(
        ov.get("qs_world_rank_num"),
        ov.get("qs_world_rank_display"),
    )
    eng_num, eng_disp = _clean_rank(
        ov.get("qs_eng_tech_rank_num"),
        ov.get("qs_eng_tech_rank_display"),
    )

    tier = derive_ranking_tier(
        entry_type=entry_type,
        qs_world_rank_num=world_num,
        requested_tier=ov.get("ranking_tier") if isinstance(ov.get("ranking_tier"), str) else None,
    )

    raw_note = ov.get("ranking_note_ar")
    note_ar: str | None = raw_note.strip() if isinstance(raw_note, str) and raw_note.strip() else None
    if note_ar is None and world_num is None and tier == "multi_university":
        note_ar = "تصنيف الجامعة العالمي قيد المراجعة ضمن التحديث الدوري"

    return {
        "qs_world_rank_num": world_num,
        "qs_world_rank_display": world_disp,
        "qs_eng_tech_rank_num": eng_num,
        "qs_eng_tech_rank_display": eng_disp,
        "ranking_tier": tier,
        "ranking_source": ranking_source,
        "ranking_note_ar": note_ar,
    }


def compute_ease_score(scholarship_entry: dict[str, Any]) -> tuple[int, str, list[str]]:
    """
    Transparent, deterministic accessibility/ease scorer (10..98) for an Egyptian
    Mechatronics Engineering graduate. Higher score = fewer admission barriers.

    Returns: (ease_score, ease_tier, ease_reasons_ar)
    """
    st = scholarship_entry.get("structured") or {}
    min_gpa_4 = st.get("min_gpa_4")
    ielts_min = st.get("ielts_min")
    waiver = bool(st.get("english_waiver_possible", False))
    gre = st.get("gre_requirement", "not_required")
    req_rp = bool(st.get("requires_research_proposal", False))
    req_sup = bool(st.get("requires_supervisor_contact", False))
    rec_count = st.get("recommendation_letters_count", 2)
    funding_type = scholarship_entry.get("funding_type", "full")
    s_type = scholarship_entry.get("type", "university")

    score = 76
    positives: list[tuple[int, str]] = []
    barriers: list[tuple[int, str]] = []

    # 1. GPA strictness
    if min_gpa_4 is None or min_gpa_4 <= 2.8:
        score += 5
        if min_gpa_4 is None:
            positives.append((2, "لا يوجد حد أدنى صارم لمعدل GPA (تقييم شمولي)"))
        else:
            positives.append((3, f"معدل GPA المطلوب مرن (≤ {min_gpa_4:g} / 4.0)"))
    elif min_gpa_4 < 3.0:
        positives.append((1, f"معدل GPA المطلوب ميسّر ({min_gpa_4:g} / 4.0)"))
    elif min_gpa_4 < 3.2:
        score -= 5
        positives.append((1, "معدل GPA المطلوب معتدل (3.0 / 4.0)"))
    elif min_gpa_4 < 3.5:
        score -= 10
        barriers.append((2, f"يتطلب معدلاً تنافسياً (GPA ≥ {min_gpa_4:g} / 4.0)"))
    else:
        score -= 18
        barriers.append((4, f"منافسة عالية ومعدل مرتفع (GPA ≥ {min_gpa_4:g} / 4.0)"))

    # 2. English test barrier + waiver/prep
    toefl_min = st.get("toefl_ibt_min")
    effective_ielts: float | None = ielts_min
    if effective_ielts is None and isinstance(toefl_min, int):
        # Convert TOEFL iBT floor when IELTS is omitted (e.g., Turkish YÖK universities)
        if toefl_min >= 94:
            effective_ielts = 7.0
        elif toefl_min >= 79:
            effective_ielts = 6.5
        else:
            effective_ielts = 6.0

    if effective_ielts is None:
        score += 6
        positives.append((4, "شهادة IELTS/TOEFL غير إلزامية للتقديم المبدئي"))
    elif effective_ielts <= 6.0:
        score -= 2
        if ielts_min is not None:
            positives.append((2, f"شرط اللغة ميسّر (IELTS {ielts_min:g})"))
        else:
            positives.append((2, f"شرط اللغة ميسّر (TOEFL iBT {toefl_min})"))
    elif effective_ielts < 7.0:
        score -= 6
    else:
        score -= 12
        if ielts_min is not None:
            barriers.append((3, f"يشترط مستوى لغة مرتفع (IELTS ≥ {ielts_min:g})"))
        else:
            barriers.append((3, f"يشترط مستوى لغة مرتفع (TOEFL iBT ≥ {toefl_min})"))

    if waiver:
        score += 6
        positives.append((4, "يقبل إعفاء لغة (MOI) أو سنة تحضيرية / اختبار جامعي"))

    # 3. GRE requirement
    if gre == "required":
        score -= 14
        barriers.append((4, "يشترط نتيجة اختبار GRE رسمية"))
    elif gre == "optional":
        score -= 3
        positives.append((1, "اختبار GRE اختياري وليس إلزامياً"))
    else:
        score += 4
        positives.append((3, "لا يشترط اختبار GRE"))

    # 4. Research proposal
    if req_rp:
        score -= 8
        barriers.append((3, "يتطلب إعداد مقترح بحثي مفصل (Research Proposal)"))

    # 5. Supervisor contact / pre-acceptance
    if req_sup:
        score -= 10
        barriers.append((4, "يتطلب التواصل مع مشرف بحثي أو موافقة مبدئية مسبقاً"))

    # 6. Recommendation letters count
    if isinstance(rec_count, int):
        if rec_count >= 3:
            score -= 4
            barriers.append((2, f"يتطلب {rec_count} خطابات توصية أكاديمية"))
        elif rec_count <= 1:
            score += 2
            positives.append((2, "متطلبات التوصيات ميسّرة (توصية واحدة أو أقل)"))

    # 7. Funding & government track accessibility
    if funding_type == "full":
        score += 4
        if s_type == "embassy":
            positives.append((2, "منحة حكومية/سفارة بتمويل كامل"))
        else:
            positives.append((1, "تمويل كامل يغطي الرسوم والمعيشة"))
    else:
        barriers.append((2, "تمويل جزئي يتطلب دمجاً مع منحة خارجية أو مساهمة ذاتية"))

    if s_type == "embassy":
        score += 3

    final_score = max(10, min(98, int(round(score))))
    tier = tier_for_ease_score(final_score)

    # Sort reasons by priority weight descending and pick 2..4 concise bullets
    positives.sort(key=lambda x: x[0], reverse=True)
    barriers.sort(key=lambda x: x[0], reverse=True)

    reasons: list[str] = []
    if tier == "accessible":
        for _, txt in positives[:3]:
            reasons.append(txt)
        if barriers and len(reasons) < 4:
            reasons.append(barriers[0][1])
    elif tier == "moderate":
        for _, txt in positives[:2]:
            reasons.append(txt)
        for _, txt in barriers[:2]:
            reasons.append(txt)
    else:  # competitive
        for _, txt in barriers[:3]:
            reasons.append(txt)
        if positives and len(reasons) < 4:
            reasons.append(positives[0][1])

    # Fallback guarantee: always 2..4 unique non-empty bullets
    if len(reasons) < 2:
        for _, txt in positives + barriers:
            if txt not in reasons:
                reasons.append(txt)
            if len(reasons) >= 2:
                break
    if len(reasons) < 2:
        reasons.append("تقييم تنافسي متوازن لخريجي هندسة الميكاترونيكس")

    return final_score, tier, reasons[:4]


def extract_preferred_keywords(entry: dict[str, Any], limit: int = 8) -> list[str]:
    """Derive 4..10 high-signal engineering keywords aligned with cv_ats_standards.json."""
    req = entry.get("requirements") or {}
    corpus = " ".join(
        [
            str(entry.get("program_name", "")),
            str(entry.get("arabic_summary", "")),
            " ".join(req.get("skills_and_qualifications") or []),
        ]
    )

    keywords: list[str] = []
    seen_lower: set[str] = set()

    def add_kw(label: str) -> None:
        clean = label.strip()
        key = clean.lower()
        if clean and key not in seen_lower:
            seen_lower.add(key)
            keywords.append(clean)

    for rx, label in TEXT_SKILL_MATCHERS:
        if rx.search(corpus):
            add_kw(label)
        if len(keywords) >= limit:
            break

    # Avoid having both "ROS 2" and plain "ROS" redundantly
    if "ROS 2" in keywords and "ROS" in keywords:
        keywords.remove("ROS")

    # Ensure every track contributes representative domain keywords up to 6..8 items
    for tid in entry.get("tracks") or []:
        for fallback in TRACK_FALLBACK_SKILLS.get(tid, []):
            if len(keywords) >= min(limit, 7):
                break
            add_kw(fallback)

    # Guarantee at least 4 keywords
    for fallback in TRACK_FALLBACK_SKILLS["mechatronics"]:
        if len(keywords) >= 4:
            break
        add_kw(fallback)

    return keywords[:limit]


def _extract_gpa_from_text(gpa_text: str) -> tuple[float | None, int | None]:
    txt = gpa_text or ""

    # Explicit X.XX / 4.0 pattern
    m4 = re.search(r"(\d(?:\.\d{1,2})?)\s*/\s*4(?:\.0+)?", txt)
    if m4:
        g4 = round(min(4.0, max(0.0, float(m4.group(1)))), 2)
        pct_m = re.search(r"(\d{2,3})\s?%", txt)
        pct = int(pct_m.group(1)) if pct_m and 50 <= int(pct_m.group(1)) <= 100 else int(round(min(100, max(50, g4 * 25 - 5 if g4 <= 3.2 else g4 * 24))))
        return g4, pct

    # MEXT 2.30 / 3.00 scale
    m3 = re.search(r"(\d(?:\.\d{1,2})?)\s*/\s*3(?:\.0+)?", txt)
    if m3:
        g3 = float(m3.group(1))
        g4 = round(min(4.0, (g3 / 3.0) * 4.0), 2)
        return g4, int(round((g3 / 3.0) * 100))

    # Percentage pattern (e.g. 75%, 80%, 85%)
    mp = re.search(r"(\d{2})\s?%", txt)
    if mp:
        pct = int(mp.group(1))
        if pct >= 85:
            return 3.5, pct
        if pct >= 80:
            return 3.3, pct
        if pct >= 75:
            return 3.0, pct
        if pct >= 70:
            return 2.75, pct
        return 2.5, pct

    # German scale (2.0 or 2.5)
    if "2.0" in txt and "ألماني" in txt:
        return 3.2, 80
    if "2.5" in txt and "ألماني" in txt:
        return 3.0, 75

    # Qualitative Arabic / UK honors heuristics
    low = txt.lower()
    if "first class" in low or "ممتاز مع مرتبة" in txt or "أعلى 5%" in txt:
        return 3.6, 85
    if "ممتاز" in txt:
        return 3.5, 85
    if "جيد جداً مرتفع" in txt or "جيد جدا مرتفع" in txt:
        return 3.3, 82
    if "جيد جداً" in txt or "جيد جدا" in txt or "2:1" in low:
        return 3.0, 75
    if "جيد فأعلى" in txt:
        return 2.5, 65

    return None, None


def _extract_language_from_text(lang_text: str) -> tuple[float | None, int | None, bool, str]:
    txt = lang_text or ""
    low = txt.lower()

    # Check if IELTS/TOEFL is explicitly non-mandatory / optional at initial stage
    no_mandatory_en = any(
        phrase in txt
        for phrase in (
            "غير إلزامي",
            "اختيارية وقت التقديم",
            "امتحان لغة إنجليزية خاص بالسفارة",
        )
    )

    ielts_min: float | None = None
    if not no_mandatory_en and "ielts غير مقبول" not in low:
        mi = re.search(r"ielts(?:\s+academic)?\s*([4-9](?:\.[05])?)", low)
        if mi:
            ielts_min = float(mi.group(1))

    toefl_min: int | None = None
    if not no_mandatory_en:
        mt = re.search(r"toefl(?:\s+ibt)?\s*(\d{2,3})", low)
        if mt:
            val = int(mt.group(1))
            if 40 <= val <= 120:
                toefl_min = val

    waiver = any(
        kw in txt
        for kw in (
            "إثبات الدراسة",
            "إمكانية الإعفاء",
            "المقابلة الشفهية",
            "امتحان الكفاءة",
            "امتحان METU",
            "امتحان الجامعة",
            "سنة تحضيرية",
            "غير إلزامي",
            "اختيارية وقت التقديم",
            "TOEFL ITP",
            "امتحان لغة إنجليزية خاص بالسفارة",
        )
    )

    gre = "not_required"
    if "gre" in low:
        if any(p in txt for p in ("GRE غير مطلوب", "غير مطلوب حالياً")):
            gre = "not_required"
        elif any(p in txt for p in ("GRE اختياري", "اختيارية", "مفضل", "موصى به", "حسب القسم")):
            gre = "optional"
        else:
            gre = "required"

    return ielts_min, toefl_min, waiver, gre


def _extract_rec_letters(docs_list: list[str]) -> int:
    joined = " ".join(docs_list or [])
    if re.search(r"4\s+خطابات\s+توصية", joined):
        return 4
    if re.search(r"3\s+(خطابات\s+توصية|مراجع)", joined) or "2 إلى 3 خطابات توصية" in joined:
        return 3
    if any(k in joined for k in ("خطابا توصية", "توصيتان", "2 خطاب", "خطابات التوصية", "خطابات توصية", "مراجع أكاديمية")):
        return 2
    if any(k in joined for k in ("خطاب توصية", "توصية واحد")):
        return 1
    return 0


def _infer_doc_types(entry: dict[str, Any], req_rp: bool, req_sup: bool) -> tuple[str, list[str], int | None]:
    cid = entry.get("country_id", "")
    docs_joined = " ".join((entry.get("requirements") or {}).get("required_documents") or []).lower()

    if cid in EUROPEAN_LOM_COUNTRIES:
        primary = "lom"
        word_limit: int | None = 600
    elif cid in LOI_COUNTRIES:
        primary = "loi"
        word_limit = 650
    elif cid == "uk":
        primary = "personal_statement"
        word_limit = 750
    else:
        primary = "sop"
        word_limit = 900

    # Pure research tracks with proposal as the centerpiece
    if "pre-proposal" in docs_joined or ("research plan" in docs_joined and cid in {"japan", "china"}):
        if cid == "japan" and entry.get("type") == "embassy":
            primary = "research_proposal"
            word_limit = 1200

    secondary: list[str] = []
    if req_rp and primary != "research_proposal":
        secondary.append("research_proposal")
    if req_sup and primary != "cold_email":
        secondary.append("cold_email")
    if ("personal statement" in docs_joined or "البيان الشخصي" in docs_joined) and primary == "sop":
        secondary.append("personal_statement")

    return primary, list(dict.fromkeys(secondary)), word_limit


def _derive_required_tags(entry: dict[str, Any], st: dict[str, Any]) -> list[str]:
    req = entry.get("requirements") or {}
    docs_joined = " ".join(req.get("required_documents") or []).lower()
    skills_joined = " ".join(req.get("skills_and_qualifications") or []).lower()
    combined = f"{docs_joined} {skills_joined}"

    tags: list[str] = []

    def add(tag: str) -> None:
        if tag in ALLOWED_REQUIRED_TAGS and tag not in tags:
            tags.append(tag)

    # Core document tags
    if st.get("primary_doc_type") in ("sop", "lom", "loi", "personal_statement") or any(
        k in docs_joined for k in ("دافع", "غرض", "نوايا", "purpose", "motivation", "intent", "statement", "مقالات")
    ):
        add("sop_or_lom")

    if st.get("ielts_min") is not None or st.get("toefl_ibt_min") is not None:
        add("ielts_or_toefl")

    if st.get("gre_requirement") == "required":
        add("gre")

    if (st.get("recommendation_letters_count") or 0) > 0:
        add("recommendation_letters")

    if any(k in docs_joined for k in ("السيرة الذاتية", "cv", "europass")) or True:
        add("cv")

    if any(k in docs_joined for k in ("كشف الدرجات", "سجل الدرجات", "transcript", "شهادة")) or True:
        add("transcript")

    if st.get("requires_research_proposal"):
        add("research_proposal")

    if st.get("requires_supervisor_contact"):
        add("supervisor_acceptance")

    if any(k in docs_joined for k in ("جواز", "passport", "الهوية", "البطاقة")):
        add("passport")

    if st.get("english_waiver_possible"):
        add("english_waiver_or_prep")

    if any(k in combined for k in ("portfolio", "github", "بورتفوليو", "ملف المشاريع", "مشروع التخرج", "ملخص مشروع")):
        add("portfolio_or_projects")

    if any(k in combined for k in ("خبرة عملية", "خبرة بحثية", "أوراق", "منشورة", "تدريب صناعي", "3,000 ساعة", "سنتين")):
        add("work_or_research_exp")

    return tags


def build_structured_for_scholarship(
    entry: dict[str, Any],
    override: dict[str, Any] | None = None,
    valid_doc_types: set[str] | None = None,
) -> dict[str, Any]:
    """
    Build a complete, schema-valid `structured` object for any scholarship entry
    (combining deterministic text extraction, optional curated/AI overrides, and
    always recomputing `ease_score`, `ease_tier`, and `ease_reasons_ar`).
    """
    doc_types_set = valid_doc_types or load_valid_doc_types()
    req = entry.get("requirements") or {}
    docs = req.get("required_documents") or []
    skills = req.get("skills_and_qualifications") or []
    combined_req = " ".join(docs + skills)

    # 1. Baseline deterministic extraction from requirements
    min_gpa_4, min_gpa_pct = _extract_gpa_from_text(str(req.get("min_gpa", "")))
    ielts_min, toefl_min, waiver, gre = _extract_language_from_text(str(req.get("language_tests", "")))
    rec_count = _extract_rec_letters(docs)

    req_rp = any(
        k in combined_req.lower()
        for k in ("مقترح بحثي", "خطة بحثية", "خطة الدراسة والبحث", "research proposal", "research plan", "pre-proposal", "study plan")
    )
    req_sup = any(
        k in combined_req.lower()
        for k in (
            "موافقة مشرف",
            "موافقة مبدئية",
            "قبول مبدئي من مشرف",
            "خطاب الدعوة والإشراف",
            "خطاب دعم المشرف",
            "مراسلة مشرف",
            "التواصل مع مشرف",
            "التواصل المسبق مع مشرف",
            "supervisor endorsement",
            "consent of faculty",
            "pre-acceptance",
            "host professor",
        )
    )

    primary_doc, secondary_docs, word_limit = _infer_doc_types(entry, req_rp, req_sup)

    structured: dict[str, Any] = {
        "min_gpa_4": min_gpa_4,
        "min_gpa_percent": min_gpa_pct,
        "ielts_min": ielts_min,
        "toefl_ibt_min": toefl_min,
        "english_waiver_possible": waiver,
        "gre_requirement": gre,
        "recommendation_letters_count": rec_count,
        "requires_research_proposal": req_rp,
        "requires_supervisor_contact": req_sup,
        "primary_doc_type": primary_doc,
        "secondary_doc_types": secondary_docs,
        "doc_word_limit": word_limit,
        "required_tags": [],
        "preferred_skill_keywords": extract_preferred_keywords(entry),
    }

    # 2. Apply curated or AI-extracted overrides with strict sanitization
    if isinstance(override, dict):
        if "min_gpa_4" in override:
            val = override["min_gpa_4"]
            structured["min_gpa_4"] = round(float(val), 2) if isinstance(val, (int, float)) and not isinstance(val, bool) and 0.0 <= float(val) <= 4.0 else None
        if "min_gpa_percent" in override:
            val = override["min_gpa_percent"]
            structured["min_gpa_percent"] = int(val) if isinstance(val, int) and not isinstance(val, bool) and 0 <= val <= 100 else None
        if "ielts_min" in override:
            val = override["ielts_min"]
            structured["ielts_min"] = round(float(val), 1) if isinstance(val, (int, float)) and not isinstance(val, bool) and 4.0 <= float(val) <= 9.0 else None
        if "toefl_ibt_min" in override:
            val = override["toefl_ibt_min"]
            structured["toefl_ibt_min"] = int(val) if isinstance(val, int) and not isinstance(val, bool) and 40 <= val <= 120 else None
        if isinstance(override.get("english_waiver_possible"), bool):
            structured["english_waiver_possible"] = override["english_waiver_possible"]
        if override.get("gre_requirement") in ALLOWED_GRE_REQUIREMENTS:
            structured["gre_requirement"] = override["gre_requirement"]
        if isinstance(override.get("recommendation_letters_count"), int) and not isinstance(override.get("recommendation_letters_count"), bool):
            if 0 <= override["recommendation_letters_count"] <= 5:
                structured["recommendation_letters_count"] = override["recommendation_letters_count"]
        if isinstance(override.get("requires_research_proposal"), bool):
            structured["requires_research_proposal"] = override["requires_research_proposal"]
        if isinstance(override.get("requires_supervisor_contact"), bool):
            structured["requires_supervisor_contact"] = override["requires_supervisor_contact"]
        if override.get("primary_doc_type") in doc_types_set:
            structured["primary_doc_type"] = override["primary_doc_type"]
        if isinstance(override.get("secondary_doc_types"), list):
            sec_clean = [
                d for d in dict.fromkeys(override["secondary_doc_types"])
                if d in doc_types_set and d != structured["primary_doc_type"]
            ]
            structured["secondary_doc_types"] = sec_clean
        else:
            # Keep secondary synced if primary/flags changed
            sec_list = [d for d in structured["secondary_doc_types"] if d != structured["primary_doc_type"]]
            if structured["requires_research_proposal"] and structured["primary_doc_type"] != "research_proposal" and "research_proposal" not in sec_list:
                sec_list.append("research_proposal")
            if structured["requires_supervisor_contact"] and structured["primary_doc_type"] != "cold_email" and "cold_email" not in sec_list:
                sec_list.append("cold_email")
            structured["secondary_doc_types"] = sec_list
        if "doc_word_limit" in override:
            val = override["doc_word_limit"]
            structured["doc_word_limit"] = int(val) if isinstance(val, int) and not isinstance(val, bool) and val > 0 else None
        if isinstance(override.get("preferred_skill_keywords"), list):
            kws = [str(k).strip() for k in override["preferred_skill_keywords"] if isinstance(k, str) and k.strip()]
            if len(kws) >= 4:
                structured["preferred_skill_keywords"] = list(dict.fromkeys(kws))[:10]
        if isinstance(override.get("required_tags"), list):
            explicit_tags = [t for t in dict.fromkeys(override["required_tags"]) if t in ALLOWED_REQUIRED_TAGS]
            if explicit_tags:
                structured["required_tags"] = explicit_tags

    # Ensure secondary_doc_types never duplicates primary_doc_type
    structured["secondary_doc_types"] = [
        d for d in dict.fromkeys(structured["secondary_doc_types"])
        if d in doc_types_set and d != structured["primary_doc_type"]
    ]

    # Derive canonical required_tags if not explicitly overridden
    if not structured["required_tags"]:
        structured["required_tags"] = _derive_required_tags(entry, structured)

    # Always recompute deterministic ease score, tier, and Arabic reasons
    temp_entry = {**entry, "structured": structured}
    ease_score, ease_tier, ease_reasons = compute_ease_score(temp_entry)
    structured["ease_score"] = ease_score
    structured["ease_tier"] = ease_tier
    structured["ease_reasons_ar"] = ease_reasons

    # Attach verified/safe global_ranking object (Phase 7)
    ranking_override = override.get("global_ranking") if isinstance(override, dict) else None
    structured["global_ranking"] = build_global_ranking(entry, ranking_override=ranking_override)

    return structured
