/**
 * cv_analyzer.js — Pure Dual-Runtime ATS & Academic CV Audit + 80-Scholarship Gap Matcher
 *
 * Works identically in:
 *   - Browser (via <script src="./js/cv_analyzer.js" defer> -> window.ScholarshipsCVAnalyzer)
 *   - Node.js (via require('../docs/js/cv_analyzer.js') with zero external dependencies)
 */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ScholarshipsCVAnalyzer = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ==========================================================================
     Constants & Presets
     ========================================================================== */

  const EGYPT_GRADE_PRESETS = {
    excellent_honors: { labelAr: 'امتياز مع مرتبة الشرف (Excellent w/ Honors)', gpa4: 3.85 },
    excellent: { labelAr: 'امتياز (Excellent — ≥ 85%)', gpa4: 3.7 },
    very_good_high: { labelAr: 'جيد جداً مرتفع (Very Good High — 80–84%)', gpa4: 3.35 },
    very_good: { labelAr: 'جيد جداً (Very Good — 75–79%)', gpa4: 3.05 },
    good_high: { labelAr: 'جيد مرتفع (Good High — 70–74%)', gpa4: 2.75 },
    good: { labelAr: 'جيد (Good — 65–69%)', gpa4: 2.5 },
  };

  const TRACK_ORDER = [
    'general_engineering',
    'automation',
    'mechatronics',
    'robotics',
    'biomechatronics',
  ];

  const TRACK_LABELS_AR = {
    general_engineering: 'هندسة وعلوم عامة',
    automation: 'أوتوميشن وتحكم',
    mechatronics: 'ميكاترونيكس',
    robotics: 'روبوتيكس',
    biomechatronics: 'بايو ميكاترونيكس',
  };

  const DEMO_MECHATRONICS_CV = `Youssef Ahmed Hassan
Cairo, Egypt | +20 100 555 8291 | youssef.hassan.mech@gmail.com
linkedin.com/in/youssef-hassan-mechatronics | github.com/youssef-mechatronics

EDUCATION
B.Sc. in Mechatronics Engineering — Ain Shams University, Faculty of Engineering | Sep 2021 – Jul 2026
• Cumulative GPA: 3.45 / 4.00 (Very Good with Honors, Top 12% of cohort); English Medium of Instruction
• Graduation Project Grade: Excellent (97%) — 5-DOF Myoelectric Prosthetic Hand with Real-Time sEMG & Vision Assist
• Relevant Coursework: Modern Control Systems (State-Space / LQR), Embedded Real-Time Systems, Robotics Kinematics & Dynamics, Industrial Automation (PLC/SCADA), Machine Vision, Biomechatronics

RESEARCH & ENGINEERING PROJECTS
5-DOF Myoelectric Prosthetic Hand & Vision-Assisted Grasping (Capstone / Graduation Project) | Oct 2025 – Jul 2026
• Designed a 5-DOF tendon-driven bionic prosthetic hand on STM32H7 MCU sampling 4-channel sEMG at 1 kHz with FreeRTOS deterministic scheduling.
• Deployed a quantized 1D-CNN grasp classifier paired with MediaPipe hand-pose estimation, achieving 93.2% 6-grasp accuracy at 36 ms end-to-end latency.
• Modeled lightweight palm linkages in SolidWorks and validated static/modal FEA in ANSYS, reducing total hand mass by 27% (460 g to 335 g) under 25 N grip force.

Autonomous Warehouse AMR Navigation Stack (ROS 2 & Embedded Linux) | Feb 2025 – Sep 2025
• Engineered a ROS 2 Humble Nav2 autonomous navigation stack fusing 2D LiDAR and wheel-IMU EKF odometry on NVIDIA Jetson Orin Nano.
• Simulated warehouse obstacle maps in Gazebo with custom URDF models and tuned PID velocity controllers, cutting trajectory RMSE to 4.5 cm across 110 m trials.
• Architected a 4-layer 24V CAN-bus motor-driver and sensor-fusion PCB in Altium Designer, sustaining 3.5-hour continuous load testing without thermal throttling.

MATE ROV Underwater Robotics Competition — Lead Embedded & Control Engineer | Nov 2023 – Jun 2025
• Integrated 6 brushless thrusters with closed-loop PID depth and heading stabilization in C++ and Python, achieving 1.8 deg heading error in pool trials.
• Implemented OpenCV and YOLOv8 underwater gate detection running at 42 FPS on embedded Linux, placing 2nd regionally among 24 university teams.

INDUSTRIAL EXPERIENCE
Industrial Automation Engineering Intern — Schneider & Local Packaging Plant, 10th of Ramadan | Jul 2025 – Sep 2025
• Automated a 3-stage bottle-sorting conveyor using Siemens S7-1500 PLC in TIA Portal (Ladder Logic & Structured Text) with WinCC HMI diagnostics.
• Optimized pneumatic actuator sequencing and PROFINET fault alarms, reducing unplanned downtime by 22% and boosting line throughput from 40 to 52 units/min.
• Calibrated VFD motor drives and MATLAB/Simulink PID loops to cut steady-state speed error below 1.5%.

PUBLICATIONS & AWARDS
• Co-authored IEEE Undergraduate Conference paper: "Low-Latency Edge sEMG Classification for Tendon-Driven Prosthetic Hands" (Under review, 2026).
• 2nd Place Regional Finalist — MATE ROV Underwater Robotics Competition (2025); IEEE Student Branch Robotics Mentor (2024 – 2025).

TECHNICAL SKILLS
• Robotics & AI: ROS 2, Nav2, SLAM, Gazebo, URDF, Kinematics, PyTorch, OpenCV, MediaPipe, YOLOv8, Sensor Fusion, Kalman Filter
• Embedded & Firmware: C/C++, Python, STM32, ARM Cortex, FreeRTOS, CAN Bus, SPI, I2C, UART, Embedded Linux, NVIDIA Jetson
• Automation & Control: Siemens S7-1500 PLC, TIA Portal, Ladder Logic, SCADA, HMI, PID Control, State-Space, LQR, MATLAB/Simulink, PROFINET
• Mechanical & Hardware: SolidWorks, ANSYS FEA, Altium Designer PCB Layout, 3D Printing, Biomechatronics, sEMG Signal Processing, Git, Docker`;

  /* ==========================================================================
     Pure Utility Helpers
     ========================================================================== */

  function compileRegex(pattern, flags) {
    try {
      return new RegExp(pattern, flags || 'i');
    } catch {
      return null;
    }
  }

  function clamp(num, min, max) {
    return Math.max(min, Math.min(max, num));
  }

  function roundInt(num, min, max) {
    return clamp(Math.round(num), min, max);
  }

  function countWords(text) {
    if (!text || typeof text !== 'string') return 0;
    const tokens = text.trim().match(/[\w\u0600-\u06FF+.#/-]+/g);
    return tokens ? tokens.length : 0;
  }

  function splitNonEmptyLines(text) {
    return String(text || '')
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
  }

  function getCountryFromMap(countriesMap, countryId) {
    if (!countriesMap || !countryId) return null;
    if (typeof countriesMap.get === 'function') {
      return countriesMap.get(countryId) || null;
    }
    return countriesMap[countryId] || null;
  }

  function shortenSnippet(str, maxLen) {
    const clean = String(str || '').replace(/\s+/g, ' ').trim();
    if (clean.length <= maxLen) return clean;
    return `${clean.slice(0, maxLen - 1)}…`;
  }

  /* ==========================================================================
     GPA Normalization (4.0 Scale, Percentage %, Egyptian Grades)
     ========================================================================== */

  function normalizeGpaTo4(scale, value) {
    if (scale === 'egypt_grade') {
      const preset = EGYPT_GRADE_PRESETS[String(value || '')];
      return preset ? preset.gpa4 : 3.05;
    }

    const num = Number(value);
    if (Number.isNaN(num)) return 3.0;

    if (scale === 'percent') {
      const p = clamp(num, 0, 100);
      if (p >= 90) return 4.0;
      if (p >= 85) return Math.round((3.7 + ((p - 85) / 5) * 0.3) * 100) / 100;
      if (p >= 80) return Math.round((3.4 + ((p - 80) / 5) * 0.3) * 100) / 100;
      if (p >= 75) return Math.round((3.1 + ((p - 75) / 5) * 0.3) * 100) / 100;
      if (p >= 70) return Math.round((2.8 + ((p - 70) / 5) * 0.3) * 100) / 100;
      if (p >= 65) return Math.round((2.5 + ((p - 65) / 5) * 0.3) * 100) / 100;
      return Math.round(clamp(2.1 - ((65 - p) / 25) * 0.6, 1.5, 2.1) * 100) / 100;
    }

    // Default: 4.0 scale
    return Math.round(clamp(num, 0, 4.0) * 100) / 100;
  }

  function ieltsToApproxToefl(ielts) {
    if (ielts >= 7.5) return 102;
    if (ielts >= 7.0) return 94;
    if (ielts >= 6.5) return 79;
    if (ielts >= 6.0) return 70;
    return 60;
  }

  /* ==========================================================================
     Auto-Extraction Helpers (Populates What-If Form from Raw CV Text)
     ========================================================================== */

  function extractProfileSignalsFromText(text) {
    const raw = String(text || '');
    const low = raw.toLowerCase();

    // 1. GPA Extraction
    let gpa4 = null;
    let gpaPercent = null;
    let gpaScale = '4.0';
    let gpaValue = 3.0;

    const mGpa4 =
      raw.match(/\b(?:c?gpa|grade\s+point\s+average)\s*[:=-]?\s*(\d(?:\.\d{1,2})?)\s*(?:\/\s*4(?:\.0+)?)?/i) ||
      raw.match(/\b(\d\.\d{1,2})\s*\/\s*4(?:\.0+)?\b/);
    if (mGpa4) {
      const parsed = parseFloat(mGpa4[1]);
      if (!Number.isNaN(parsed) && parsed > 0 && parsed <= 4.0) {
        gpa4 = Math.round(parsed * 100) / 100;
        gpaScale = '4.0';
        gpaValue = gpa4;
      }
    }

    if (gpa4 === null) {
      const mGpa5 = raw.match(/\b(\d(?:\.\d{1,2})?)\s*\/\s*5(?:\.0+)?\b/);
      if (mGpa5) {
        const parsed5 = parseFloat(mGpa5[1]);
        if (!Number.isNaN(parsed5) && parsed5 > 0 && parsed5 <= 5.0) {
          gpa4 = Math.round((parsed5 / 5.0) * 4.0 * 100) / 100;
          gpaScale = '4.0';
          gpaValue = gpa4;
        }
      }
    }

    const mPct = raw.match(
      /\b(?:cumulative|overall|grade|gpa|percentage|score)\s*[:=-]?\s*(6\d|7\d|8\d|9\d|100)(?:\.\d{1,2})?\s?%/i
    );
    if (mPct) {
      gpaPercent = Math.round(parseFloat(mPct[1]));
      if (gpa4 === null) {
        gpa4 = normalizeGpaTo4('percent', gpaPercent);
        gpaScale = 'percent';
        gpaValue = gpaPercent;
      }
    }

    if (gpa4 === null) {
      if (/\b(excellent\s+with\s+honors?|distinction|first\s+class\s+honours?|summa\s+cum\s+laude)\b/i.test(raw) || /امتياز\s+مع\s+مرتبة\s+الشرف/.test(raw)) {
        gpa4 = 3.85;
        gpaScale = 'egypt_grade';
        gpaValue = 'excellent_honors';
      } else if (/\bexcellent\b/i.test(raw) || /امتياز/.test(raw)) {
        gpa4 = 3.7;
        gpaScale = 'egypt_grade';
        gpaValue = 'excellent';
      } else if (/\bvery\s+good\s+with\s+honors?\b/i.test(raw)) {
        gpa4 = 3.35;
        gpaScale = 'egypt_grade';
        gpaValue = 'very_good_high';
      } else if (/\bvery\s+good\b/i.test(raw) || /جيد\s+جداً|جيد\s+جدا/.test(raw)) {
        gpa4 = 3.05;
        gpaScale = 'egypt_grade';
        gpaValue = 'very_good';
      }
    }

    // 2. English Tests & MOI
    let ielts = null;
    const mIelts = raw.match(/\bielts(?:\s+academic)?\s*[:=-]?\s*([4-9](?:\.[05])?)\b/i);
    if (mIelts) {
      const val = parseFloat(mIelts[1]);
      if (val >= 4.0 && val <= 9.0) ielts = val;
    }

    let toefl = null;
    const mToefl = raw.match(/\btoefl(?:\s+ibt)?\s*[:=-]?\s*(6\d|7\d|8\d|9\d|1[0-2]\d)\b/i);
    if (mToefl) {
      const val = parseInt(mToefl[1], 10);
      if (val >= 40 && val <= 120) toefl = val;
    }

    const englishType = ielts !== null ? 'ielts' : toefl !== null ? 'toefl' : 'none';
    const hasMoi = /\b(medium\s+of\s+instruction|english\s+medium|taught\s+in\s+english|\bmoi\b)\b/i.test(raw);

    // 3. GRE
    let hasGre = false;
    let greQuant = null;
    const mGreQuant = raw.match(/\bgre\b[^\n]{0,40}\b(?:q|quant|quantitative)\s*[:=-]?\s*(1[3-7]\d)\b/i);
    if (mGreQuant) {
      hasGre = true;
      greQuant = parseInt(mGreQuant[1], 10);
    } else if (/\bgre\b(?:\s+(?:general|score|total))?\s*[:=-]?\s*(2[6-9]\d|3[0-4]\d)\b/i.test(raw)) {
      hasGre = true;
    }

    // 4. Research / Publications / Capstone
    const hasResearch = /\b(graduation\s+project|capstone|bachelor'?s?\s+thesis|ieee|arxiv|springer|published|publication|conference\s+paper|journal|co-?authored|research\s+assistant|mate\s+rov|formula\s+student|robocup)\b/i.test(low);

    return {
      gpa4,
      gpaPercent,
      gpaScale,
      gpaValue,
      ielts,
      toefl,
      englishType,
      hasMoi,
      hasGre,
      greQuant,
      hasResearch,
    };
  }

  /* ==========================================================================
     ENGINE A: Auditable 100-Point ATS + Academic Engineering CV Audit
     ========================================================================== */

  function auditCV(cvText, standards, options) {
    const opts = options || {};
    const targetRegion = opts.targetRegion || 'usa_canada_uk';
    const targetTrackOpt = opts.targetTrack || 'all';
    const pdfMeta = opts.pdfMeta || null;

    const text = String(cvText || '').trim();
    const lines = splitNonEmptyLines(text);
    const wordCount = countWords(text);

    const rubricById = {};
    for (const p of standards?.scoring_rubric || []) {
      rubricById[p.id] = p;
    }

    const flaggedIssues = [];
    const candidateFixes = [];
    const pillars = [];

    // ------------------------------------------------------------------------
    // Pillar 1: ATS Parseability & Contact Completeness (max 20)
    // ------------------------------------------------------------------------
    {
      const spec = rubricById.ats_parseability || { max_points: 20, name_ar: 'قابلية القراءة في أنظمة ATS', name_en: 'ATS Parseability' };
      const checks = spec.checks || {};
      const findingsAr = [];
      const fixesAr = [];
      let pts = 0;

      // 1a. Text density / scanned PDF / multi-column check (6 pts)
      const isScanned =
        wordCount < 60 ||
        (pdfMeta && pdfMeta.pages > 0 && pdfMeta.charsPerPage < 150);
      const shortLinesCount = lines.filter((l) => countWords(l) <= 3).length;
      const shortLineRatio = lines.length > 0 ? shortLinesCount / lines.length : 0;
      const pipeHeavyLines = lines.filter((l) => (l.match(/\|/g) || []).length >= 3).length;
      const isMultiColRisk = !isScanned && lines.length >= 24 && (shortLineRatio > 0.56 || pipeHeavyLines >= 4);

      if (isScanned) {
        pts += 0;
        findingsAr.push('⚠️ كثافة النص منخفضة جداً — قد يكون الملف مصوّراً (Scanned/Image-Only) أو شبه فارغ.');
        const fix = 'أعد تصدير السيرة الذاتية كـ Text-based PDF من Overleaf (LaTeX) أو Word بدلاً من ملفات الصور، لأن أنظمة ATS ترفض الملفات المصوّرة تلقائياً.';
        fixesAr.push(fix);
        flaggedIssues.push({
          type: 'scanned_pdf',
          severity: 'high',
          labelAr: 'ملف نصي ضعيف أو مصوَّر (خطر رفض ATS)',
          excerpt: pdfMeta ? `${pdfMeta.charsPerPage} حرف/صفحة عبر ${pdfMeta.pages} صفحة` : `${wordCount} كلمة فقط`,
        });
        candidateFixes.push({ pillar: 'ats_parseability', recoverable: 6, titleAr: fix });
      } else if (isMultiColRisk) {
        pts += 4;
        findingsAr.push('⚠️ تم استخراج النص ولكن لوحظت كثرة الأسطر القصيرة جداً (احتمال وجود أعمدة أو جداول).');
        const fix = 'تجنب القوالب ثنائية الأعمدة (Canva/Tables) واستخدم قالباً أحادي العمود لضمان قراءة سليمة في Workday و Taleo.';
        fixesAr.push(fix);
        candidateFixes.push({ pillar: 'ats_parseability', recoverable: 2, titleAr: fix });
      } else {
        pts += 6;
        findingsAr.push('✅ طبقة النص قابلة للاستخراج والقراءة بوضوح تام في أنظمة ATS.');
      }

      // 1b. Standard ATS section headings (7 pts)
      const headingsSpec = checks.standard_section_headings || {};
      const foundHeadings = [];
      const missingRequiredHeadings = [];
      let headingPts = 0;

      for (const [hKey, hObj] of Object.entries(headingsSpec)) {
        const rx = compileRegex(hObj.pattern, 'i');
        const matched = rx ? rx.test(text) : false;
        if (matched) {
          foundHeadings.push(hObj.label_ar || hKey);
          if (hObj.required) headingPts += 1.5;
          else if (hKey === 'experience') headingPts += 1.0;
          else headingPts += 0.75;
        } else if (hObj.required) {
          missingRequiredHeadings.push(hObj.label_ar || hKey);
        }
      }
      headingPts = Math.min(7, headingPts);
      pts += headingPts;

      if (foundHeadings.length > 0) {
        findingsAr.push(`✅ تم رصد ${foundHeadings.length} عناوين أقسام قياسية (${foundHeadings.slice(0, 5).join('، ')}).`);
      }
      if (missingRequiredHeadings.length > 0) {
        const fix = `أضف عناوين الأقسام الأساسية الناقصة بصيغة ATS قياسية: ${missingRequiredHeadings.join('، ')}.`;
        fixesAr.push(fix);
        flaggedIssues.push({
          type: 'missing_section',
          severity: 'high',
          labelAr: 'أقسام ATS قياسية ناقصة',
          excerpt: missingRequiredHeadings.join('، '),
        });
        candidateFixes.push({
          pillar: 'ats_parseability',
          recoverable: Math.round((7 - headingPts) * 10) / 10,
          titleAr: fix,
        });
      }

      // 1c. Contact completeness (7 pts)
      const contactSpec = checks.contact_patterns || {};
      const contactWeights = { email: 2, phone: 1.5, linkedin: 1.5, github_or_portfolio: 2 };
      const foundContacts = [];
      const missingContacts = [];
      let contactPts = 0;

      for (const [cKey, cObj] of Object.entries(contactSpec)) {
        const rx = compileRegex(cObj.pattern, 'i');
        const matched = rx ? rx.test(text) : false;
        if (matched) {
          foundContacts.push(cObj.label_ar || cKey);
          contactPts += contactWeights[cKey] || 1.5;
        } else {
          missingContacts.push(cObj.label_ar || cKey);
        }
      }
      contactPts = Math.min(7, contactPts);
      pts += contactPts;

      if (foundContacts.length > 0) {
        findingsAr.push(`✅ بيانات تواصل وروابط مكتشفة: ${foundContacts.join('، ')}.`);
      }
      if (missingContacts.length > 0) {
        const fix = `أضف بيانات التواصل/الإثبات الناقصة في ترويسة السيرة: ${missingContacts.join('، ')}.`;
        fixesAr.push(fix);
        candidateFixes.push({
          pillar: 'ats_parseability',
          recoverable: Math.round((7 - contactPts) * 10) / 10,
          titleAr: fix,
        });
      }

      const finalScore = roundInt(pts, 0, spec.max_points);
      pillars.push({
        id: 'ats_parseability',
        order: 1,
        name_ar: spec.name_ar,
        name_en: spec.name_en,
        score: finalScore,
        maxPoints: spec.max_points,
        status: finalScore >= 16 ? 'strong' : finalScore >= 11 ? 'moderate' : 'weak',
        findingsAr,
        fixesAr,
      });
    }

    // ------------------------------------------------------------------------
    // Pillar 2: Quantified Engineering Impact — Google XYZ (max 20)
    // ------------------------------------------------------------------------
    let matchedMetricSnippets = [];
    let unquantifiedBullets = [];
    {
      const spec = rubricById.quantified_impact || { max_points: 20, name_ar: 'قياس الأثر الهندسي بالأرقام', name_en: 'Quantified Impact' };
      const checks = spec.checks || {};
      const metricSpecs = checks.metric_patterns || [];
      const findingsAr = [];
      const fixesAr = [];

      const matchedCategories = new Set();
      let totalMetricHits = 0;

      for (const mp of metricSpecs) {
        const rx = compileRegex(mp.pattern, 'gi');
        if (!rx) continue;
        const hits = text.match(rx) || [];
        if (hits.length > 0) {
          matchedCategories.add(mp.label_ar || mp.id);
          totalMetricHits += hits.length;
        }
      }

      // Inspect bullet / substantive achievement lines
      const bulletLines = lines.filter(
        (l) => /^[•\-*▪◦‣]/.test(l) || (countWords(l) >= 9 && !/^(education|experience|projects|skills|publications|awards|technical\s+skills)\b/i.test(l))
      );
      const anyMetricRegexes = metricSpecs.map((m) => compileRegex(m.pattern, 'i')).filter(Boolean);

      let quantifiedLineCount = 0;
      for (const line of bulletLines) {
        const hasMetric = anyMetricRegexes.some((rx) => rx.test(line));
        if (hasMetric) {
          quantifiedLineCount += 1;
          if (matchedMetricSnippets.length < 5) {
            matchedMetricSnippets.push(shortenSnippet(line.replace(/^[•\-*▪◦‣]\s*/, ''), 135));
          }
        } else if (countWords(line) >= 7 && !/^(b\.?sc|bachelor|relevant\s+coursework|gpa|cumulative)/i.test(line.replace(/^[•\-*▪◦‣]\s*/, ''))) {
          if (unquantifiedBullets.length < 4) {
            unquantifiedBullets.push(shortenSnippet(line.replace(/^[•\-*▪◦‣]\s*/, ''), 125));
          }
        }
      }

      const ratio = bulletLines.length > 0 ? quantifiedLineCount / bulletLines.length : 0;
      let pts = 0;
      if (totalMetricHits > 0) {
        const countPts = Math.min(12, (totalMetricHits / 8) * 10 + Math.min(2, matchedCategories.size * 0.6));
        const ratioPts = Math.min(8, (ratio / 0.55) * 8);
        pts = countPts + ratioPts;
      }

      const finalScore = roundInt(pts, 0, spec.max_points);
      if (totalMetricHits > 0) {
        findingsAr.push(
          `✅ تم رصد ${totalMetricHits} مقياساً هندسياً عبر ${matchedCategories.size} فئات (${Math.round(ratio * 100)}% من نقاط الإنجاز مدعومة بأرقام).`
        );
      } else {
        findingsAr.push('❌ لم يتم رصد أي أرقام أو مقاييس هندسية (%, Hz, ms, DOF, RMSE, تكلفة/توفير) في السيرة الذاتية.');
      }

      if (finalScore < 16) {
        const fix = 'طبّق معادلة Google XYZ على نقاط مشاريعك بإضافة أرقام ملموسة (مثل: تقليل الخطأ بنسبة X%، تردد 1 kHz، زمن استجابة 35 ms، دقة 93%).';
        fixesAr.push(fix);
        candidateFixes.push({
          pillar: 'quantified_impact',
          recoverable: spec.max_points - finalScore,
          titleAr: fix,
        });
      }

      pillars.push({
        id: 'quantified_impact',
        order: 2,
        name_ar: spec.name_ar,
        name_en: spec.name_en,
        score: finalScore,
        maxPoints: spec.max_points,
        status: finalScore >= 15 ? 'strong' : finalScore >= 9 ? 'moderate' : 'weak',
        findingsAr,
        fixesAr,
      });
    }

    // ------------------------------------------------------------------------
    // Pillar 3: Action Verbs & Language Discipline (max 15)
    // ------------------------------------------------------------------------
    let matchedStrongVerbs = [];
    {
      const spec = rubricById.action_verbs_and_language || { max_points: 15, name_ar: 'أفعال القيادة الهندسية واللغة', name_en: 'Action Verbs & Tone' };
      const checks = spec.checks || {};
      const verbsList = checks.strong_engineering_verbs || [];
      const weakSpecs = checks.weak_phrases || [];
      const findingsAr = [];
      const fixesAr = [];

      const uniqueVerbs = [];
      for (const verb of verbsList) {
        const escaped = verb.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const rx = compileRegex(`\\b${escaped}\\b`, 'i');
        if (rx && rx.test(text)) {
          uniqueVerbs.push(verb);
        }
      }
      matchedStrongVerbs = uniqueVerbs;

      // Detect weak passive/cliché phrases with exact snippets
      const foundWeakPhrases = [];
      for (const wp of weakSpecs) {
        const rx = compileRegex(wp.pattern, 'i');
        if (!rx) continue;
        if (rx.test(text)) {
          foundWeakPhrases.push(wp.phrase);
          const matchingLine = lines.find((l) => rx.test(l)) || wp.phrase;
          flaggedIssues.push({
            type: 'weak_phrase',
            severity: 'medium',
            labelAr: `عبارة ضعيفة/مكررة: "${wp.phrase}"`,
            excerpt: shortenSnippet(matchingLine, 120),
          });
        }
      }

      // Detect first-person pronouns (excluding Roman numeral I after Phase/Part/Level/TOPIK/etc.)
      const firstPersonHits = [];
      const fpLineRegex = /\b(me|my|mine|myself)\b/i;
      const standaloneIRegex = /(?:^|[\s(•\-*])I(?:\s+(?:am|was|have|had|designed|built|worked|helped|created|developed|led|used|did|made|wrote|implemented|engineered|studied|graduated|want|hope|can|will|would))\b/;
      for (const line of lines) {
        const mOther = line.match(fpLineRegex);
        const mStandI = line.match(standaloneIRegex);
        if (mOther || mStandI) {
          const token = mOther ? mOther[0] : 'I';
          firstPersonHits.push({ token, excerpt: shortenSnippet(line, 115) });
        }
      }
      if (firstPersonHits.length > 0) {
        for (const hit of firstPersonHits.slice(0, 4)) {
          flaggedIssues.push({
            type: 'first_person',
            severity: 'high',
            labelAr: `ضمير متكلم ممنوع في الـ CV: "${hit.token}"`,
            excerpt: hit.excerpt,
          });
        }
      }

      const verbPts = Math.min(9, (uniqueVerbs.length / 10) * 9);
      const weakPts = Math.max(0, 3.5 - foundWeakPhrases.length * 1.75);
      const pronounPts = Math.max(0, 2.5 - firstPersonHits.length * 1.25);
      let rawPts = verbPts + weakPts + pronounPts;
      if (foundWeakPhrases.length >= 2 && firstPersonHits.length >= 1) {
        rawPts = Math.max(0, rawPts - 2);
      }
      const finalScore = roundInt(rawPts, 0, spec.max_points);

      findingsAr.push(
        uniqueVerbs.length >= 8
          ? `✅ استخدمت ${uniqueVerbs.length} فعلاً هندسياً قوياً (مثل: ${uniqueVerbs.slice(0, 6).join(', ')}).`
          : `⚠️ تم رصد ${uniqueVerbs.length} أفعال هندسية قوية فقط (المستهدف 10+ أفعال متنوعة مثل Engineered, Designed, Deployed, Validated).`
      );
      if (foundWeakPhrases.length > 0) {
        const fix = `استبدل العبارات السلبية المرصودة (${foundWeakPhrases.slice(0, 4).join(', ')}) بأفعال إنجاز مباشرة مبنية للمعلوم.`;
        fixesAr.push(fix);
        candidateFixes.push({
          pillar: 'action_verbs_and_language',
          recoverable: Math.min(6, Math.round((3.5 - weakPts + (foundWeakPhrases.length >= 2 ? 2 : 0)) * 10) / 10),
          titleAr: fix,
        });
      }
      if (firstPersonHits.length > 0) {
        const fix = 'احذف جميع ضمائر المتكلم (I, me, my) من السيرة الذاتية وابدأ كل نقطة بالفعل الماضي مباشرة (مثلاً: "Engineered..." بدلاً من "I worked on...").';
        fixesAr.push(fix);
        candidateFixes.push({
          pillar: 'action_verbs_and_language',
          recoverable: Math.round((2.5 - pronounPts) * 10) / 10,
          titleAr: fix,
        });
      }
      if (uniqueVerbs.length < 8) {
        const fix = 'نوّع أفعال البدء في نقاط المشاريع باستخدام قاموس MIT/Harvard للأفعال الهندسية (Architected, Simulated, Calibrated, Automated, Quantized).';
        fixesAr.push(fix);
        candidateFixes.push({
          pillar: 'action_verbs_and_language',
          recoverable: Math.round((9 - verbPts) * 10) / 10,
          titleAr: fix,
        });
      }

      pillars.push({
        id: 'action_verbs_and_language',
        order: 3,
        name_ar: spec.name_ar,
        name_en: spec.name_en,
        score: finalScore,
        maxPoints: spec.max_points,
        status: finalScore >= 12 ? 'strong' : finalScore >= 8 ? 'moderate' : 'weak',
        findingsAr,
        fixesAr,
      });
    }

    // ------------------------------------------------------------------------
    // Pillar 4: Mechatronics 5-Track Domain Keywords (max 20)
    // ------------------------------------------------------------------------
    const trackBreakdown = [];
    const matchedSkillsSet = new Set();
    const matchedSkillAliasesLower = new Set();
    let strongestTrack = 'mechatronics';
    {
      const spec = rubricById.mechatronics_domain_keywords || { max_points: 20, name_ar: 'الكلمات المفتاحية الهندسية', name_en: 'Domain Keywords' };
      const tracksSpec = spec.tracks || {};
      const findingsAr = [];
      const fixesAr = [];

      for (const tid of TRACK_ORDER) {
        const tobj = tracksSpec[tid];
        if (!tobj) continue;
        const core = tobj.core_keywords || [];
        const bonus = tobj.bonus_keywords || [];
        const coreMatched = [];
        const missingCore = [];
        const bonusMatched = [];

        for (const item of core) {
          const rx = compileRegex(item.pattern, 'i');
          if (rx && rx.test(text)) {
            coreMatched.push(item.label);
            matchedSkillsSet.add(item.label);
            matchedSkillAliasesLower.add(item.label.toLowerCase());
            for (const al of item.aliases || []) {
              matchedSkillAliasesLower.add(al.toLowerCase());
            }
          } else {
            missingCore.push(item.label);
          }
        }

        for (const item of bonus) {
          const rx = compileRegex(item.pattern, 'i');
          if (rx && rx.test(text)) {
            bonusMatched.push(item.label);
            matchedSkillsSet.add(item.label);
            matchedSkillAliasesLower.add(item.label.toLowerCase());
            for (const al of item.aliases || []) {
              matchedSkillAliasesLower.add(al.toLowerCase());
            }
          }
        }

        const coreRatio = core.length > 0 ? coreMatched.length / core.length : 0;
        const bonusRatio = bonus.length > 0 ? bonusMatched.length / bonus.length : 0;
        const strengthPercent = clamp(Math.round((coreRatio * 0.8 + bonusRatio * 0.2) * 100), 0, 100);

        trackBreakdown.push({
          id: tid,
          name_ar: tobj.name_ar || TRACK_LABELS_AR[tid] || tid,
          short_label_ar: TRACK_LABELS_AR[tid] || tid,
          strengthPercent,
          coreMatched,
          bonusMatched,
          missingCore,
          totalMatched: coreMatched.length + bonusMatched.length,
          totalCore: core.length,
        });
      }

      const sortedByStrength = [...trackBreakdown].sort((a, b) => {
        if (b.strengthPercent !== a.strengthPercent) return b.strengthPercent - a.strengthPercent;
        return b.coreMatched.length - a.coreMatched.length;
      });
      if (sortedByStrength.length > 0 && sortedByStrength[0].totalMatched > 0) {
        strongestTrack = sortedByStrength[0].id;
      }

      const focusTrackId = targetTrackOpt && targetTrackOpt !== 'all' ? targetTrackOpt : strongestTrack;
      const focusTrackObj = trackBreakdown.find((t) => t.id === focusTrackId) || sortedByStrength[0];

      const bestStrength = focusTrackObj ? focusTrackObj.strengthPercent : 0;
      const totalUniqueSkills = matchedSkillsSet.size;
      const strengthPts = Math.min(14, (bestStrength / 65) * 14);
      const breadthPts = Math.min(6, (totalUniqueSkills / 10) * 6);
      const finalScore = roundInt(strengthPts + breadthPts, 0, spec.max_points);

      findingsAr.push(
        `✅ تم رصد ${totalUniqueSkills} مهارة تقنية قياسية — أقوى تخصص في سيرتك: «${TRACK_LABELS_AR[strongestTrack] || strongestTrack}» (${sortedByStrength[0]?.strengthPercent || 0}%).`
      );
      if (focusTrackObj && focusTrackObj.missingCore.length > 0 && finalScore < 18) {
        const topMissing = focusTrackObj.missingCore.slice(0, 5).join('، ');
        const fix = `لتعزيز فرصك في مسار «${focusTrackObj.short_label_ar}»، أضف المشاريع أو الكلمات المفتاحية التي تتقنها من: ${topMissing}.`;
        fixesAr.push(fix);
        candidateFixes.push({
          pillar: 'mechatronics_domain_keywords',
          recoverable: spec.max_points - finalScore,
          titleAr: fix,
        });
      }

      pillars.push({
        id: 'mechatronics_domain_keywords',
        order: 4,
        name_ar: spec.name_ar,
        name_en: spec.name_en,
        score: finalScore,
        maxPoints: spec.max_points,
        status: finalScore >= 15 ? 'strong' : finalScore >= 9 ? 'moderate' : 'weak',
        findingsAr,
        fixesAr,
      });
    }

    // ------------------------------------------------------------------------
    // Pillar 5: Academic & Scholarship Readiness (max 15)
    // ------------------------------------------------------------------------
    const extracted = extractProfileSignalsFromText(text);
    {
      const spec = rubricById.academic_scholarship_readiness || { max_points: 15, name_ar: 'جاهزية الملف للمنح الأكاديمية', name_en: 'Academic Readiness' };
      const checks = spec.checks || {};
      const findingsAr = [];
      const fixesAr = [];
      let pts = 0;

      const testGroup = (key) => {
        const pats = checks[key] || [];
        return pats.some((p) => {
          const rx = compileRegex(p, 'i');
          return rx ? rx.test(text) : false;
        });
      };

      const hasGpa = testGroup('gpa_grade_patterns') || extracted.gpa4 !== null;
      const hasDegree = testGroup('degree_graduation_patterns');
      const hasCapstoneOrResearch = testGroup('capstone_research_competitions_patterns') || extracted.hasResearch;
      const hasStdTest = testGroup('standardized_test_patterns') || extracted.ielts !== null || extracted.toefl !== null || extracted.hasGre;
      const hasProofLinks = testGroup('technical_proof_links_patterns');

      if (hasGpa) {
        pts += 3.5;
        findingsAr.push(
          `✅ تم رصد المعدل التراكمي بوضوح${extracted.gpa4 !== null ? ` (${extracted.gpa4} / 4.0)` : ''}.`
        );
      } else {
        const fix = 'أضف المعدل التراكمي (GPA / التقدير مع ترتيب الدفعة إن أمكن) بوضوح في قسم Education.';
        fixesAr.push(fix);
        candidateFixes.push({ pillar: 'academic_scholarship_readiness', recoverable: 3.5, titleAr: fix });
      }

      if (hasDegree) {
        pts += 3.0;
        findingsAr.push('✅ تفاصيل درجة البكالوريوس والتخصص الهندسي واضحة.');
      } else {
        const fix = 'اذكر اسم الدرجة والتخصص وسنة التخرج بوضوح (مثل: B.Sc. in Mechatronics Engineering — Class of 2026).';
        fixesAr.push(fix);
        candidateFixes.push({ pillar: 'academic_scholarship_readiness', recoverable: 3.0, titleAr: fix });
      }

      if (hasCapstoneOrResearch) {
        pts += 3.5;
        findingsAr.push('✅ تم رصد مشروع التخرج أو نشاط بحثي / مسابقات هندسية (IEEE / ROV / Thesis).');
      } else {
        const fix = 'أبرز مشروع التخرج (Graduation / Capstone Project) وأي أبحاث أو مسابقات هندسية كقسم مستقل.';
        fixesAr.push(fix);
        candidateFixes.push({ pillar: 'academic_scholarship_readiness', recoverable: 3.5, titleAr: fix });
      }

      if (hasStdTest) {
        pts += 2.5;
        findingsAr.push('✅ تم رصد نتيجة اختبار دولي (IELTS / TOEFL / GRE / لغة) داخل السيرة.');
      } else {
        const fix = 'أضف درجة IELTS أو TOEFL (أو اذكر English Medium of Instruction / موعد الاختبار القادم) فور توفرها.';
        fixesAr.push(fix);
        candidateFixes.push({ pillar: 'academic_scholarship_readiness', recoverable: 2.5, titleAr: fix });
      }

      if (hasProofLinks) {
        pts += 2.5;
        findingsAr.push('✅ تتضمن السيرة روابط إثبات تقني/أكاديمي قابلة للنقر (GitHub / LinkedIn / Scholar).');
      } else {
        const fix = 'أضف رابط GitHub أو Portfolio يعرض صور وفيديوهات مشاريع الميكاترونيكس والأكواد.';
        fixesAr.push(fix);
        candidateFixes.push({ pillar: 'academic_scholarship_readiness', recoverable: 2.5, titleAr: fix });
      }

      const finalScore = roundInt(pts, 0, spec.max_points);
      pillars.push({
        id: 'academic_scholarship_readiness',
        order: 5,
        name_ar: spec.name_ar,
        name_en: spec.name_en,
        score: finalScore,
        maxPoints: spec.max_points,
        status: finalScore >= 12 ? 'strong' : finalScore >= 8 ? 'moderate' : 'weak',
        findingsAr,
        fixesAr,
      });
    }

    // ------------------------------------------------------------------------
    // Pillar 6: Structure, Length & Regional Compliance (max 10)
    // ------------------------------------------------------------------------
    {
      const spec = rubricById.structure_and_length || { max_points: 10, name_ar: 'الهيكل والطول والالتزام الإقليمي', name_en: 'Structure & Regional Compliance' };
      const checks = spec.checks || {};
      const wc = checks.word_count_thresholds || { min_words: 300, ideal_min: 400, ideal_max: 950, max_words: 1300 };
      const findingsAr = [];
      const fixesAr = [];
      let pts = 0;

      // Word count (4 pts)
      if (wordCount >= wc.ideal_min && wordCount <= wc.ideal_max) {
        pts += 4;
        findingsAr.push(`✅ طول السيرة مثالي لحديث التخرج (${wordCount} كلمة — يعادل 1 إلى 2 صفحة).`);
      } else if (wordCount >= wc.min_words && wordCount <= wc.max_words) {
        pts += 2.5;
        findingsAr.push(`⚠️ عدد الكلمات مقبول (${wordCount} كلمة)، لكن النطاق الذهبي هو ${wc.ideal_min}–${wc.ideal_max} كلمة.`);
        const fix = wordCount < wc.ideal_min
          ? `وسّع تفاصيل مشاريعك الهندسية قليلاً للوصول إلى ${wc.ideal_min}–${wc.ideal_max} كلمة.`
          : `اختصر الحشو لتقترب من النطاق المثالي (${wc.ideal_min}–${wc.ideal_max} كلمة).`;
        fixesAr.push(fix);
        candidateFixes.push({ pillar: 'structure_and_length', recoverable: 1.5, titleAr: fix });
      } else {
        pts += 1;
        findingsAr.push(
          wordCount < wc.min_words
            ? `❌ السيرة قصيرة جداً (${wordCount} كلمة فقط) وتفتقر للتفاصيل التقنية الكافية.`
            : `❌ السيرة طويلة جداً (${wordCount} كلمة) وتحتاج لتكثيف في 1–2 صفحة.`
        );
        const fix = wordCount < wc.min_words
          ? 'أضف تفاصيل مشروع التخرج والمقررات التخصصية والمهارات التقنية (المستهدف 400–950 كلمة).'
          : 'اختصر السيرة إلى صفحتين كحد أقصى (400–950 كلمة) وحافظ فقط على الإنجازات الهندسية الأعلى تأثيراً.';
        fixesAr.push(fix);
        candidateFixes.push({ pillar: 'structure_and_length', recoverable: 3, titleAr: fix });
      }

      // Bullet point structure (2 pts)
      const explicitBullets = lines.filter((l) => /^[•\-*▪◦‣]/.test(l)).length;
      if (explicitBullets >= 6) {
        pts += 2;
        findingsAr.push(`✅ تنسيق نقطي منظم (${explicitBullets} نقطة موجزة سهلة المسح البصري).`);
      } else if (explicitBullets >= 2) {
        pts += 1;
        fixesAr.push('استخدم النقاط المختصرة (Bullet Points) بدلاً من الفقرات الطويلة داخل قسم المشاريع والخبرات.');
        candidateFixes.push({ pillar: 'structure_and_length', recoverable: 1, titleAr: 'حوّل الفقرات السردية إلى نقاط مختصرة (Bullet Points) سهلة القراءة في 6 ثوانٍ.' });
      } else {
        fixesAr.push('السيرة تفتقر إلى النقاط المختصرة (Bullets) — أعد تنسيق الخبرات والمشاريع بنقاط منظمة.');
        candidateFixes.push({ pillar: 'structure_and_length', recoverable: 2, titleAr: 'أعد تنسيق المشاريع والخبرات بنقاط مختصرة (Bullets) بدلاً من فقرات طويلة.' });
      }

      // Reverse-chronological dates (2 pts)
      const dateRx = compileRegex(checks.reverse_chronological_date_pattern || '\\b20\\d{2}\\b', 'i');
      if (dateRx && dateRx.test(text)) {
        pts += 2;
        findingsAr.push('✅ التسلسل الزمني للتواريخ (MM/YYYY) واضح ومنظم.');
      } else {
        const fix = 'أضف تواريخ بداية ونهاية واضحة (مثل: Oct 2025 – Jul 2026) لكل تعليم ومشروع وتدريب.';
        fixesAr.push(fix);
        candidateFixes.push({ pillar: 'structure_and_length', recoverable: 2, titleAr: fix });
      }

      // Regional compliance (2 pts)
      const regionalViolations = [];
      for (const warn of checks.personal_info_warning_patterns || []) {
        const forbiddenInRegion = (warn.regions_forbidden || []).includes(targetRegion);
        if (!forbiddenInRegion) continue;
        const rx = compileRegex(warn.pattern, 'i');
        if (rx && rx.test(text)) {
          regionalViolations.push(warn.label_ar);
          const mLine = lines.find((l) => rx.test(l)) || warn.label_ar;
          flaggedIssues.push({
            type: 'regional_privacy',
            severity: 'high',
            labelAr: `مخالفة معيار الإقليم (${warn.label_ar})`,
            excerpt: shortenSnippet(mLine, 115),
          });
        }
      }
      if (targetRegion === 'usa_canada_uk') {
        const extraRx = /\b(nationality\s*:|photo\s+attached|personal\s+photo)\b/i;
        if (extraRx.test(text)) {
          regionalViolations.push('الجنسية أو الصورة الشخصية');
          const mLine = lines.find((l) => extraRx.test(l)) || 'Nationality / Photo';
          flaggedIssues.push({
            type: 'regional_privacy',
            severity: 'high',
            labelAr: 'مخالفة معيار أمريكا/بريطانيا/كندا (الصورة أو الجنسية)',
            excerpt: shortenSnippet(mLine, 115),
          });
        }
      }

      if (regionalViolations.length === 0) {
        pts += 2;
        findingsAr.push('✅ متوافق مع قواعد الخصوصية والتنسيق للإقليم المستهدف.');
      } else {
        const fix = `احذف البيانات الشخصية الممنوعة في هذا الإقليم (${regionalViolations.join('، ')}) لتجنب استبعاد الملف تلقائياً وفق قوانين منع التمييز.`;
        fixesAr.push(fix);
        candidateFixes.push({ pillar: 'structure_and_length', recoverable: 2, titleAr: fix });
      }

      const finalScore = roundInt(pts, 0, spec.max_points);
      pillars.push({
        id: 'structure_and_length',
        order: 6,
        name_ar: spec.name_ar,
        name_en: spec.name_en,
        score: finalScore,
        maxPoints: spec.max_points,
        status: finalScore >= 8 ? 'strong' : finalScore >= 5 ? 'moderate' : 'weak',
        findingsAr,
        fixesAr,
      });
    }

    // Total strictly equals sum of the 6 integer pillar scores
    const totalScore = clamp(
      pillars.reduce((acc, p) => acc + p.score, 0),
      0,
      100
    );

    let gradeLabelAr = 'يحتاج إعادة هيكلة ATS';
    let gradeKey = 'weak';
    if (totalScore >= 85) {
      gradeLabelAr = 'ممتاز وجاهز للتقديم';
      gradeKey = 'excellent';
    } else if (totalScore >= 70) {
      gradeLabelAr = 'قوي ويحتاج لمسات بسيطة';
      gradeKey = 'good';
    } else if (totalScore >= 50) {
      gradeLabelAr = 'متوسط — يحتاج تحسين قبل التقديم';
      gradeKey = 'moderate';
    }

    const topActionableFixes = candidateFixes
      .filter((f) => f.recoverable > 0)
      .sort((a, b) => b.recoverable - a.recoverable)
      .slice(0, 5);

    const matchedSkills = Array.from(matchedSkillsSet);
    const regionalNorm = standards?.regional_cv_norms?.[targetRegion] || null;

    return {
      totalScore,
      gradeLabelAr,
      gradeKey,
      wordCount,
      pillars,
      trackBreakdown,
      strongestTrack,
      matchedSkills,
      matchedSkillAliasesLower: Array.from(matchedSkillAliasesLower),
      matchedStrongVerbs,
      matchedMetricSnippets,
      unquantifiedBullets,
      flaggedIssues,
      topActionableFixes,
      regionalNorm,
      autoExtractedProfile: {
        ...extracted,
        strongestTrack,
        matchedSkills,
      },
    };
  }

  /* ==========================================================================
     ENGINE B: 80-Scholarship Eligibility & Gap Matcher + What-If Insights
     ========================================================================== */

  function skillMatchesApplicant(keyword, cvAudit, cvTextLower) {
    const kw = String(keyword || '').trim().toLowerCase();
    if (!kw) return false;

    // Split composite labels like "MATLAB/Simulink" or "SolidWorks/CAD" or "PLC/SCADA"
    const subTerms = kw
      .split(/[\/,&()]/)
      .map((t) => t.trim())
      .filter((t) => t.length >= 2);

    const aliasSet = new Set(cvAudit?.matchedSkillAliasesLower || []);
    if (aliasSet.has(kw)) return true;

    for (const term of subTerms) {
      if (aliasSet.has(term)) return true;
      if (cvTextLower) {
        const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        // Handle C++ cleanly since '+' is non-word
        const rx = term.includes('+')
          ? new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i')
          : new RegExp(`\\b${escaped}\\b`, 'i');
        if (rx.test(cvTextLower)) return true;
      }
    }
    return false;
  }

  function evaluateSingleScholarship(scholarship, profile, cvAudit, countriesMap, cvTextLower) {
    const st = scholarship.structured || {};
    const country = getCountryFromMap(countriesMap, scholarship.country_id);
    const checks = [];
    const gaps = [];

    // 1. GPA Check
    const userGpa = typeof profile.gpa4Normalized === 'number' && !Number.isNaN(profile.gpa4Normalized)
      ? profile.gpa4Normalized
      : 3.0;
    const reqGpa = typeof st.min_gpa_4 === 'number' ? st.min_gpa_4 : null;
    let gpaStatus = 'pass'; // 'pass' | 'borderline' | 'fail'
    let gpaGap = 0;

    if (reqGpa === null) {
      checks.push({ status: 'pass', labelAr: '✅ GPA مرن (تقييم شمولي)' });
    } else if (userGpa >= reqGpa) {
      checks.push({ status: 'pass', labelAr: `✅ GPA ${userGpa} ≥ ${reqGpa}` });
    } else {
      gpaGap = Math.round((reqGpa - userGpa) * 100) / 100;
      if (gpaGap <= 0.15) {
        gpaStatus = 'borderline';
        checks.push({ status: 'warn', labelAr: `🟡 GPA ${userGpa} قريب جداً من ${reqGpa}` });
        gaps.push({ type: 'gpa_borderline', prepTab: 'writing', labelAr: `فجوة GPA بسيطة (${gpaGap}) يمكن تعويضها بـ SOP ومشاريع قوية` });
      } else {
        gpaStatus = 'fail';
        checks.push({ status: 'fail', labelAr: `❌ GPA ${userGpa} أقل من المطلوب (${reqGpa})` });
        gaps.push({ type: 'gpa_hard', prepTab: 'cv_rec', labelAr: `معدل GPA أقل من الحد الأدنى (${reqGpa}) بـ ${gpaGap}` });
      }
    }

    // 2. English / Language Check
    const reqIelts = typeof st.ielts_min === 'number' ? st.ielts_min : null;
    const reqToefl = typeof st.toefl_ibt_min === 'number' ? st.toefl_ibt_min : null;
    const waiverOk = Boolean(st.english_waiver_possible);
    const engType = profile.englishType || 'none';
    const userIelts = engType === 'ielts' && typeof profile.ieltsScore === 'number' ? profile.ieltsScore : null;
    const userToefl = engType === 'toefl' && typeof profile.toeflScore === 'number' ? profile.toeflScore : null;

    let englishPass = false;
    if (reqIelts === null && reqToefl === null) {
      englishPass = true;
      checks.push({ status: 'pass', labelAr: '✅ بدون IELTS/TOEFL إلزامي (سنة تحضيرية / مرن)' });
    } else if (reqIelts === null && reqToefl !== null) {
      // TOEFL-only institution (e.g. Turkish YÖK universities)
      if (userToefl !== null && userToefl >= reqToefl) {
        englishPass = true;
        checks.push({ status: 'pass', labelAr: `✅ TOEFL ${userToefl} ≥ ${reqToefl}` });
      } else if (waiverOk && profile.hasMoi) {
        englishPass = true;
        checks.push({ status: 'pass', labelAr: '✅ يغطيها إعفاء اللغة (MOI) / امتحان الجامعة' });
      } else {
        const lbl = `⚠️ تتطلب TOEFL iBT ${reqToefl}${waiverOk ? ' (أو إعفاء/امتحان جامعة)' : ''}`;
        checks.push({ status: 'warn', labelAr: lbl });
        gaps.push({ type: 'english', prepTab: 'exams', labelAr: lbl });
      }
    } else {
      // IELTS published (and optionally TOEFL)
      const passByIelts = userIelts !== null && userIelts >= reqIelts;
      const effectiveToeflFloor = reqToefl !== null ? reqToefl : ieltsToApproxToefl(reqIelts);
      const passByToefl = userToefl !== null && userToefl >= effectiveToeflFloor;

      if (passByIelts) {
        englishPass = true;
        checks.push({ status: 'pass', labelAr: `✅ IELTS ${userIelts} ≥ ${reqIelts}` });
      } else if (passByToefl) {
        englishPass = true;
        checks.push({ status: 'pass', labelAr: `✅ TOEFL ${userToefl} ≥ ${effectiveToeflFloor}` });
      } else if (waiverOk && profile.hasMoi) {
        englishPass = true;
        checks.push({ status: 'pass', labelAr: '✅ يغطيها إعفاء اللغة (MOI) / تحضيري' });
      } else {
        const lbl = `⚠️ ينقصك IELTS ${reqIelts}${reqToefl ? ` (أو TOEFL ${reqToefl})` : ''}`;
        checks.push({ status: 'warn', labelAr: lbl });
        gaps.push({ type: 'english', prepTab: 'exams', labelAr: lbl });
      }
    }

    // 3. GRE Check
    const greReq = st.gre_requirement || 'not_required';
    let grePass = true;
    if (greReq === 'required') {
      if (profile.hasGre) {
        checks.push({ status: 'pass', labelAr: `✅ GRE متوفر${profile.greQuant ? ` (Q${profile.greQuant})` : ''}` });
      } else {
        grePass = false;
        const lbl = '⚠️ يتطلب اختبار GRE General';
        checks.push({ status: 'warn', labelAr: lbl });
        gaps.push({ type: 'gre', prepTab: 'exams', labelAr: lbl });
      }
    } else if (greReq === 'optional') {
      checks.push({
        status: 'pass',
        labelAr: profile.hasGre ? '✅ GRE متوفر (يدعم ملفك)' : '✅ GRE اختياري',
      });
    } else {
      checks.push({ status: 'pass', labelAr: '✅ بدون GRE' });
    }

    // 4. Soft Research / Supervisor Advisory Badges
    if (st.requires_supervisor_contact) {
      checks.push({
        status: profile.hasResearchOrPubs ? 'pass' : 'warn',
        labelAr: '📬 تتطلب مراسلة مشرف بحثي',
      });
    }
    if (st.requires_research_proposal) {
      checks.push({
        status: profile.hasResearchOrPubs ? 'pass' : 'warn',
        labelAr: '📝 تتطلب مقترح بحثي',
      });
    }

    // 5. Track & Skills Alignment
    const prefSkills = Array.isArray(st.preferred_skill_keywords) ? st.preferred_skill_keywords : [];
    const matchedPrefSkills = [];
    const missingPrefSkills = [];
    for (const kw of prefSkills) {
      if (skillMatchesApplicant(kw, cvAudit, cvTextLower)) {
        matchedPrefSkills.push(kw);
      } else {
        missingPrefSkills.push(kw);
      }
    }
    const skillOverlapPercent =
      prefSkills.length > 0 ? Math.round((matchedPrefSkills.length / prefSkills.length) * 100) : 50;

    if (cvTextLower && prefSkills.length > 0) {
      checks.push({
        status: skillOverlapPercent >= 50 ? 'pass' : 'warn',
        labelAr: `🛠️ تطابق مهارات ${matchedPrefSkills.length}/${prefSkills.length}`,
      });
    }

    const targetTrack = profile.targetTrack || 'all';
    const trackMatches =
      targetTrack === 'all' || (Array.isArray(scholarship.tracks) && scholarship.tracks.includes(targetTrack));

    // Strict 3-Bucket Classification
    const fixableBarriersCount = (englishPass ? 0 : 1) + (grePass ? 0 : 1);
    let bucket = 'not_yet_eligible';
    if (gpaStatus === 'pass' && fixableBarriersCount === 0) {
      bucket = 'eligible';
    } else if ((gpaStatus === 'pass' && fixableBarriersCount === 1) || (gpaStatus === 'borderline' && fixableBarriersCount <= 1)) {
      bucket = 'almost_eligible';
    } else {
      bucket = 'not_yet_eligible';
    }

    // Composite Match Score (0..100%)
    const bucketBase = bucket === 'eligible' ? 56 : bucket === 'almost_eligible' ? 34 : 12;
    const skillBonus = Math.round((skillOverlapPercent / 100) * 20);
    const trackBonus = trackMatches ? 6 : 0;
    const priorityTier = country?.priority_tier || 5;
    const priorityBonus = Math.round(((6 - priorityTier) / 5) * 10);
    const easeBonus = Math.round(((st.ease_score || 50) / 100) * 8);
    const matchScore = clamp(bucketBase + skillBonus + trackBonus + priorityBonus + easeBonus, 5, 99);

    // Primary contextual Prep Guide sub-tab for fixing the top gap
    let prepActionTab = null;
    if (gaps.length > 0) {
      prepActionTab = gaps[0].prepTab;
    } else if (st.requires_supervisor_contact) {
      prepActionTab = 'outreach_roadmap';
    } else if (st.requires_research_proposal) {
      prepActionTab = 'writing';
    }

    return {
      scholarship,
      country,
      bucket,
      matchScore,
      skillOverlapPercent,
      matchedPrefSkills,
      missingPrefSkills,
      trackMatches,
      checks,
      gaps,
      prepActionTab,
    };
  }

  function matchScholarships(profile, cvAudit, scholarships, countriesMap) {
    const safeProfile = profile || {};
    const list = Array.isArray(scholarships) ? scholarships : [];
    const cvTextLower = String(safeProfile.cvText || '').toLowerCase();

    const allResults = list.map((s) =>
      evaluateSingleScholarship(s, safeProfile, cvAudit, countriesMap, cvTextLower)
    );

    const statusOrder = { open: 0, upcoming: 1, closed: 2 };
    const sortMatches = (arr) =>
      arr.sort((a, b) => {
        if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
        const stDiff = (statusOrder[a.scholarship.status] ?? 9) - (statusOrder[b.scholarship.status] ?? 9);
        if (stDiff !== 0) return stDiff;
        const tierA = a.country?.priority_tier ?? 9;
        const tierB = b.country?.priority_tier ?? 9;
        if (tierA !== tierB) return tierA - tierB;
        return (b.scholarship.structured?.ease_score || 0) - (a.scholarship.structured?.ease_score || 0);
      });

    const eligible = sortMatches(allResults.filter((r) => r.bucket === 'eligible'));
    const almost_eligible = sortMatches(allResults.filter((r) => r.bucket === 'almost_eligible'));
    const not_yet_eligible = sortMatches(allResults.filter((r) => r.bucket === 'not_yet_eligible'));

    // Top 5 Spotlight: prioritize eligible open/upcoming full-funded, then other eligible,
    // and gracefully top up to 5 from top open/upcoming almost_eligible so the 5-card grid stays complete.
    const spotlightSort = (arr) =>
      [...arr].sort((a, b) => {
        const openDiff = (a.scholarship.status === 'open' ? 0 : 1) - (b.scholarship.status === 'open' ? 0 : 1);
        if (openDiff !== 0) return openDiff;
        const tierA = a.country?.priority_tier ?? 9;
        const tierB = b.country?.priority_tier ?? 9;
        if (tierA !== tierB) return tierA - tierB;
        return b.matchScore - a.matchScore;
      });

    const spotlightSeen = new Set();
    const top5Recommended = [];
    const addFromPool = (pool) => {
      for (const item of spotlightSort(pool)) {
        if (top5Recommended.length >= 5) break;
        if (spotlightSeen.has(item.scholarship.id)) continue;
        spotlightSeen.add(item.scholarship.id);
        top5Recommended.push(item);
      }
    };
    addFromPool(eligible.filter((r) => r.scholarship.status !== 'closed' && r.scholarship.funding_type === 'full'));
    addFromPool(eligible);
    addFromPool(almost_eligible.filter((r) => r.scholarship.status !== 'closed' && r.scholarship.funding_type === 'full'));
    addFromPool(almost_eligible);

    const eligibleOpenFreeCount = eligible.filter(
      (r) => r.scholarship.status === 'open' && r.scholarship.funding_type === 'full'
    ).length;

    return {
      total: allResults.length,
      eligible,
      almost_eligible,
      not_yet_eligible,
      eligibleOpenFreeCount,
      top5Recommended,
    };
  }

  function computeWhatIfInsights(profile, cvAudit, scholarships, countriesMap) {
    const base = matchScholarships(profile, cvAudit, scholarships, countriesMap);
    const baseCount = base.eligible.length;
    const insights = [];

    const engType = profile.englishType || 'none';
    const hasIelts65Equiv =
      (engType === 'ielts' && typeof profile.ieltsScore === 'number' && profile.ieltsScore >= 6.5) ||
      (engType === 'toefl' && typeof profile.toeflScore === 'number' && profile.toeflScore >= 85);

    // Scenario 1: Achieve IELTS 6.5
    if (!hasIelts65Equiv) {
      const sim65 = matchScholarships(
        { ...profile, englishType: 'ielts', ieltsScore: 6.5 },
        cvAudit,
        scholarships,
        countriesMap
      );
      const delta = sim65.eligible.length - baseCount;
      if (delta > 0) {
        insights.push({
          id: 'ielts_65',
          delta,
          icon: '🗣️',
          textAr: `لو حققت IELTS 6.5 ستنتقل +${delta} منحة إضافية لقائمة «مؤهل تماماً» فوراً!`,
          ctaLabelAr: 'شوف دليل حجز ومذاكرة IELTS ←',
          ctaHref: '#/prep-guide/exams',
        });
      }
    } else if (!(engType === 'ielts' && profile.ieltsScore >= 7.0) && !(engType === 'toefl' && profile.toeflScore >= 100)) {
      // Already at 6.5 -> check IELTS 7.0 boost
      const sim70 = matchScholarships(
        { ...profile, englishType: 'ielts', ieltsScore: 7.0 },
        cvAudit,
        scholarships,
        countriesMap
      );
      const delta70 = sim70.eligible.length - baseCount;
      if (delta70 > 0) {
        insights.push({
          id: 'ielts_70',
          delta: delta70,
          icon: '🚀',
          textAr: `لو رفعت درجتك إلى IELTS 7.0 ستفتح لك +${delta70} منحة إضافية (مثل MIT و ETH و TU Delft)!`,
          ctaLabelAr: 'دليل التحضير لـ IELTS ←',
          ctaHref: '#/prep-guide/exams',
        });
      }
    }

    // Scenario 2: Add MOI Certificate when no English test yet
    if (!profile.hasMoi && engType === 'none') {
      const simMoi = matchScholarships(
        { ...profile, hasMoi: true },
        cvAudit,
        scholarships,
        countriesMap
      );
      const deltaMoi = simMoi.eligible.length - baseCount;
      if (deltaMoi > 0) {
        insights.push({
          id: 'moi_cert',
          delta: deltaMoi,
          icon: '📜',
          textAr: `استخراج شهادة الدراسة بالإنجليزية (MOI) من الكلية يفتح لك +${deltaMoi} منحة فوراً بدون انتظار IELTS!`,
          ctaLabelAr: 'إزاي تستخرج شهادة MOI ←',
          ctaHref: '#/prep-guide/exams',
        });
      }
    }

    // Scenario 3: Add GRE
    if (!profile.hasGre) {
      const simGre = matchScholarships(
        { ...profile, hasGre: true, greQuant: 164 },
        cvAudit,
        scholarships,
        countriesMap
      );
      const deltaGre = simGre.eligible.length - baseCount;
      if (deltaGre > 0) {
        insights.push({
          id: 'gre_boost',
          delta: deltaGre,
          icon: '🧠',
          textAr: `إضافة اختبار GRE General تفتح لك +${deltaGre} منحة هندسية تنافسية إضافية (مثل ETH و RWTH وتركيا).`,
          ctaLabelAr: 'تفاصيل ورسوم اختبار GRE ←',
          ctaHref: '#/prep-guide/exams',
        });
      }
    }

    return insights;
  }

  return {
    DEMO_MECHATRONICS_CV,
    EGYPT_GRADE_PRESETS,
    TRACK_LABELS_AR,
    normalizeGpaTo4,
    auditCV,
    matchScholarships,
    computeWhatIfInsights,
  };
}));
