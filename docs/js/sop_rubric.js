/**
 * sop_rubric.js — Pure Dual-Runtime 100-Point Academic Letter Rubric & Red-Flag Auditor (Phase 11)
 *
 * Evaluates all 6 graduate admissions document types against docs/data/writing_standards.json
 * across 5 transparent pillars summing strictly to 100 points:
 *   1. length_and_format         (max 20)
 *   2. red_flags_and_cliches     (max 25)
 *   3. specificity_and_fit       (max 20) — Find-and-Replace Test + Unresolved [INSERT] Guard
 *   4. show_dont_tell_and_evidence (max 15)
 *   5. structure_and_coherence   (max 20)
 *
 * Works identically in:
 *   - Browser (<script src="./js/sop_rubric.js" defer> -> window.ScholarshipsSOPRubric)
 *   - Node.js (require('../docs/js/sop_rubric.js') with zero external dependencies)
 */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ScholarshipsSOPRubric = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ==========================================================================
     Constants & Keyword Banks
     ========================================================================== */

  const UNIVERSITY_STOP_WORDS = new Set([
    'university', 'institute', 'technology', 'college', 'school', 'faculty',
    'scholarship', 'scholarships', 'fellowship', 'fellowships', 'program',
    'programme', 'graduate', 'international', 'government', 'ministry',
    'national', 'state', 'royal', 'global', 'award', 'awards', 'study',
    'master', 'masters', 'msc', 'phd', 'doctoral', 'engineering', 'science',
    'sciences', 'advanced', 'studies', 'excellence', 'track', 'embassy',
    'the', 'of', 'in', 'for', 'and', 'at', 'to', 'on', 'de', 'di', 'la', 'le', 'du',
  ]);

  // Recognizable aliases for top tracked universities & national scholarships
  const UNIVERSITY_ALIASES = [
    ['kaust', ['kaust', 'king abdullah']],
    ['kfupm', ['kfupm', 'king fahd']],
    ['ksu', ['king saud']],
    ['kau', ['king abdulaziz']],
    ['hbku', ['hbku', 'hamad bin khalifa']],
    ['qatar', ['qatar university', 'qatar foundation']],
    ['tum', ['tum', 'technical university of munich', 'tu munich', 'munchen']],
    ['rwth', ['rwth', 'aachen']],
    ['kit', ['karlsruhe', 'kit']],
    ['stuttgart', ['stuttgart']],
    ['berlin', ['tu berlin', 'berlin']],
    ['daad', ['daad', 'epos', 'germany']],
    ['erasmus', ['erasmus', 'eu4m', 'jemaro', 'mir']],
    ['delft', ['tu delft', 'delft']],
    ['eindhoven', ['tu/e', 'tue', 'eindhoven']],
    ['twente', ['twente']],
    ['eth', ['eth zurich', 'eth', 'esop']],
    ['epfl', ['epfl', 'lausanne']],
    ['polimi', ['politecnico di milano', 'polimi', 'milan']],
    ['polito', ['politecnico di torino', 'polito', 'turin']],
    ['santanna', ['sant\'anna', 'santanna', 'biorobotics']],
    ['koc', ['koc university', 'koc']],
    ['sabanci', ['sabanci']],
    ['metu', ['metu', 'middle east technical']],
    ['itu', ['istanbul technical', 'itu']],
    ['bilkent', ['bilkent']],
    ['bogazici', ['bogazici']],
    ['turkiye', ['turkiye burslari', 'turkey']],
    ['hungaricum', ['stipendium hungaricum', 'bme', 'budapest', 'debrecen']],
    ['mit', ['mit', 'massachusetts institute']],
    ['cmu', ['cmu', 'carnegie mellon', 'robotics institute']],
    ['stanford', ['stanford', 'knight-hennessy']],
    ['georgia', ['georgia tech', 'georgia institute']],
    ['michigan', ['university of michigan', 'michigan']],
    ['jhu', ['johns hopkins', 'lcsr']],
    ['upenn', ['upenn', 'pennsylvania', 'grasp']],
    ['fulbright', ['fulbright']],
    ['chevening', ['chevening']],
    ['imperial', ['imperial college', 'imperial']],
    ['edinburgh', ['edinburgh']],
    ['sheffield', ['sheffield']],
    ['tsinghua', ['tsinghua']],
    ['sjtu', ['shanghai jiao tong', 'sjtu']],
    ['zju', ['zhejiang', 'zju']],
    ['hit', ['harbin', 'hit']],
    ['ustc', ['ustc']],
    ['csc', ['csc', 'chinese government', 'anso']],
    ['nus', ['nus', 'national university of singapore']],
    ['ntu', ['ntu', 'nanyang']],
    ['singa', ['singa', 'a*star']],
    ['kaist', ['kaist']],
    ['postech', ['postech']],
    ['snu', ['seoul national', 'snu']],
    ['gks', ['gks', 'kgsp', 'global korea']],
    ['mext', ['mext', 'tokyo tech', 'science tokyo', 'university of tokyo', 'tohoku', 'osaka']],
    ['waterloo', ['waterloo']],
    ['toronto', ['toronto', 'utias']],
    ['mcgill', ['mcgill']],
    ['ubc', ['british columbia', 'ubc']],
    ['unsw', ['unsw', 'sydney']],
    ['melbourne', ['melbourne']],
    ['anu', ['australian national', 'anu']],
    ['qut', ['qut', 'queensland']],
    ['mbzuai', ['mbzuai']],
    ['khalifa', ['khalifa university']],
  ];

  const SPECIFICITY_CUES_REGEX = /\b(prof\.|professor|dr\.|lab\b|laboratory|research\s+group|research\s+center|research\s+centre|chair\s+of|institute\s+for|module\b|modules\b|coursework|curriculum|track\b|concentration|seminar|thesis\s+group|department\s+of|icra|iros|ra-l|tro\b|me\s*\d{2,4}|ee\s*\d{2,4}|cs\s*\d{2,4}|sc\s*\d{3,5}|ece\s*\d{2,4})\b/gi;

  const QUANTITATIVE_PATTERNS = [
    /\b\d+(?:\.\d+)?\s*%/g,
    /\b\d+(?:\.\d+)?\s*(?:kHz|MHz|GHz|Hz|ms|us|μs|ns|FPS|fps|DOF|mm|cm|nm|kg|g|N|Nm|V|mA|W|kW|bar|RPM|rpm|deg|degrees?)\b/g,
    /\b(?:RMSE|MAE|MSE|F1|accuracy|precision|latency|drift|overshoot|repeatability|throughput|downtime|error|mass|weight|cost|budget)\s*(?:of|by|to|below|under|<|>|<=|>=|=|:)?\s*\d+(?:\.\d+)?(?:\s*(?:%|cm|mm|ms|g|N|deg|x))?/gi,
    /\b\d+(?:\.\d+)?x\b/gi,
    /\b(?:GPA|CGPA)\s*(?:of\s*)?\d\.\d{1,2}(?:\s*\/\s*4(?:\.0)?)?/gi,
    /\btop\s+\d{1,2}\s*%/gi,
    /\b\d+(?:\.\d+)?\s*(?:channels?|layers?|grasps?|trials?|shifts?|students?|undergraduates?|robots?|thrusters?|hours?|months?|weeks?|years?)\b/gi,
  ];

  const ENGINEERING_TOOL_REGEX = /\b(ROS\s*2?|Gazebo|MuJoCo|URDF|Nav2|MoveIt|SLAM|PID|MPC|LQR|EKF|UKF|Kalman|Lyapunov|CBF|STM32\w*|ESP32|ARM\s*Cortex|FreeRTOS|RTOS|FPGA|Verilog|VHDL|PLC|Siemens|S7-\d+|TIA\s+Portal|SCADA|Ladder\s+Logic|PROFINET|EtherCAT|CAN(?:-bus)?|I2C|SPI|UART|MATLAB|Simulink|Simscape|PyTorch|TensorFlow|OpenCV|MediaPipe|YOLOv?\d*|1D-CNN|CNN|SolidWorks|ANSYS|FEA|CFD|CAD|Altium|KiCad|PCB|s?EMG|EEG|IMU|LiDAR|Jetson|Linux|C\+\+|Python|Embedded\s+C|kinematics|dynamics|impedance|exoskeleton|prosthetic|manipulator|quadruped|cobot|mechatronic\w*)\b/gi;

  const ACTIVE_ENGINEERING_VERBS_REGEX = /\b(designed|engineered|implemented|architected|developed|built|validated|simulated|trained|quantized|reduced|achieved|formulated|synthesized|integrated|calibrated|optimized|led|co-authored|authored|deployed|modeled|fused|fabricated|automated|programmed|interfaced|benchmarked|tested|resolved|improved|cut)\b/gi;

  const WEAK_VAGUE_PHRASING_REGEX = /\b(was\s+made|was\s+done|were\s+done|very\s+interesting|very\s+good|very\s+nice|very\s+important|a\s+lot\s+of|many\s+things|good\s+grades|worked\s+very\s+well|helped\s+with|responsible\s+for)\b/gi;

  const GLOBAL_FALLBACK_RED_FLAGS = [
    {
      id: 'childhood_cliche',
      title_ar: 'كليشيه الطفولة وبدايات الهواية القديمة',
      severity: 'high',
      fix_tip_ar: 'ابدأ فوراً بلحظة هندسية ناضجة من مشروع التخرج أو المعمل بدلاً من قصص الطفولة.',
      regex_patterns: [
        '\\bsince\\s+i\\s+was\\s+(a\\s+)?(child|kid|young|little)\\b',
        '\\bever\\s+since\\s+i\\s+was\\s+(young|a\\s+child|a\\s+kid)\\b',
        '\\bfrom\\s+a\\s+young\\s+age\\b',
        '\\bsince\\s+(my\\s+)?childhood\\b',
        '\\b(dismantl(ed|ing)|tak(e|ing)\\s+apart)\\s+(my\\s+)?(toys|radios|gadgets|clocks)\\b',
      ],
    },
    {
      id: 'empty_buzzwords',
      title_ar: 'عبارات الشغف الفارغة والصفات غير المدعومة بدليل',
      severity: 'high',
      fix_tip_ar: 'احذف الصفة واستبدلها بنتيجة هندسية مقاسة بالأرقام.',
      regex_patterns: [
        '\\bpassionate\\s+about\\b',
        '\\bhard-?working\\b',
        '\\bfast\\s+learner\\b',
        '\\bdream\\s+come\\s+true\\b',
        '\\balways\\s+dreamed\\s+of\\b',
      ],
    },
    {
      id: 'generic_university_flattery',
      title_ar: 'مجاملة عامة للجامعة تفشل في اختبار Find-and-Replace',
      severity: 'high',
      fix_tip_ar: 'اذكر أسماء مقررات ومختبرات وأساتذة محددين بدلاً من الصفات العامة.',
      regex_patterns: [
        '\\bprestigious\\s+(university|institution|program|programme|school)\\b',
        '\\bworld-?class\\s+(facilities|faculty|education|research|labs?)\\b',
        '\\besteemed\\s+(institution|university|faculty)\\b',
        '\\brenowned\\s+(university|institution|department|faculty)\\b',
      ],
    },
  ];

  // Unresolved bracketed placeholders (carefully excludes numeric citations like [1] or [2, 3])
  const PLACEHOLDER_PATTERNS = [
    /\[(?:INSERT|PROFESSOR|PROF\b|LAB|UNIVERSITY|PROGRAM|COURSE|MODULE|PAPER|FULL\s+NAME|LAST\s+NAME|YOUR\s+\w+|SPECIFIC|VERIFY|PLACEHOLDER|TBD|TODO|DATE|CITY|TITLE|TOPIC|FILL)[^\]]*\]/gi,
    /\[\s*[A-Z][A-Z0-9_\s/&-]{3,80}\s*\]/g,
    /\b(?:TODO|TBD|PLACEHOLDER|XXX)\b/g,
  ];

  /* ==========================================================================
     Helpers
     ========================================================================== */

  function countWords(text) {
    if (!text || typeof text !== 'string') return 0;
    const tokens = text.trim().match(/[\w\u0600-\u06FF+.#/-]+/g);
    return tokens ? tokens.length : 0;
  }

  function normalizeLatin(str) {
    return String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/ı/g, 'i')
      .replace(/İ/g, 'I')
      .toLowerCase();
  }

  function makeExcerpt(text, startIndex, endIndex, radius = 42) {
    const start = Math.max(0, startIndex - radius);
    const end = Math.min(text.length, endIndex + radius);
    let snippet = text.slice(start, end).replace(/\s+/g, ' ').trim();
    if (start > 0) snippet = `…${snippet}`;
    if (end < text.length) snippet = `${snippet}…`;
    return snippet;
  }

  function spansOverlap(a, b) {
    return a.startIndex < b.endIndex && b.startIndex < a.endIndex;
  }

  function findDocSpec(writingStandards, docType) {
    const list = writingStandards?.document_types || [];
    return list.find((d) => d.id === docType) || list[0] || null;
  }

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function uniqueRegexMatches(text, regex) {
    const re = new RegExp(regex.source, regex.flags.includes('g') ? regex.flags : `${regex.flags}g`);
    const found = new Set();
    let m;
    while ((m = re.exec(text)) !== null) {
      const clean = m[0].replace(/\s+/g, ' ').trim();
      if (clean) found.add(clean);
      if (m[0].length === 0) re.lastIndex += 1;
    }
    return Array.from(found);
  }

  /* ==========================================================================
     Pillar 1: Length & Document Format (max 20)
     ========================================================================== */

  function evaluateLengthAndFormat(draftText, wordCount, targetWordLimit, docType) {
    const target = Math.max(80, Math.round(Number(targetWordLimit) || 850));
    const ratio = wordCount / target;
    const diff = wordCount - target;
    const findingsAr = [];
    const fixesAr = [];

    // 1A. Word count adherence (max 14)
    let lenScore = 0;
    if (ratio >= 0.9 && ratio <= 1.1) {
      lenScore = 14;
      findingsAr.push(`طول النص (${wordCount} كلمة) مثالي تماماً للحد المستهدف (${target} كلمة).`);
    } else if (ratio >= 0.8 && ratio <= 1.2) {
      lenScore = 10;
      findingsAr.push(
        diff < 0
          ? `طول النص (${wordCount} كلمة) قريب من الحد وأقصر بـ ${Math.abs(diff)} كلمة.`
          : `طول النص (${wordCount} كلمة) قريب من الحد ويزيد بـ ${diff} كلمة.`
      );
    } else if (ratio >= 0.65 && ratio <= 1.25) {
      lenScore = 6;
      const msg =
        diff < 0
          ? `أقصر من الحد بـ ${Math.abs(diff)} كلمة (${wordCount}/${target}).`
          : `تجاوز الحد بـ ${diff} كلمة (${wordCount}/${target}).`;
      findingsAr.push(msg);
      fixesAr.push(
        diff < 0
          ? `وسّع قسم المشاريع وملاءمة الجامعة بنحو ${Math.abs(diff)} كلمة للوصول للحد القياسي (${target} كلمة).`
          : `اختصر الحشو لتقليص النص بـ ${diff} كلمة والالتزام بسقف ${target} كلمة.`
      );
    } else if (ratio >= 0.55 && ratio <= 1.38) {
      lenScore = 3;
      const msg =
        diff < 0
          ? `أقصر بكثير من الحد بـ ${Math.abs(diff)} كلمة.`
          : `تجاوز الحد بـ ${diff} كلمة مما قد يؤدي لقطع النص أو الملل.`;
      findingsAr.push(msg);
      fixesAr.push(
        diff < 0
          ? `المسودة قصيرة جداً (${wordCount} كلمة) — أضف تفاصيل تقنية وملاءمة للجامعة للوصول لقرابة ${target} كلمة.`
          : `المسودة تتجاوز الحد المسموح بـ ${diff} كلمة — أعد التحرير للاقتراب من ${target} كلمة.`
      );
    } else {
      lenScore = 0;
      const msg =
        diff < 0
          ? `أقصر من الحد بـ ${Math.abs(diff)} كلمة (أقل من 55% من المطلوب).`
          : `تجاوز الحد بـ ${diff} كلمة (أعلى من 125% من المطلوب).`;
      findingsAr.push(msg);
      fixesAr.push(
        diff < 0
          ? `أضف المحتوى الأساسي المطلوب — النص الحالي (${wordCount} كلمة) أقل بكثير من الحد المستهدف (${target} كلمة).`
          : `النص طويل جداً (${wordCount} كلمة مقابل ${target}) — اختصره بشكل حاسم.`
      );
    }

    // 1B. Document-specific format compliance (max 6)
    let fmtScore = 6;
    if (docType === 'cold_email') {
      const hasSubject = /(^|\n)\s*subject\s*:\s*\S+/i.test(draftText);
      if (!hasSubject) {
        fmtScore -= 3;
        fixesAr.push('أضف سطر عنوان واضح في بداية الرسالة يبدأ بـ Subject: (مثل: Subject: Prospective Fall 2027 MASc Student — ROS 2 Robotics).');
      } else {
        findingsAr.push('يحتوي على سطر Subject واضح وقابل للبحث.');
      }
      if (wordCount > 240) {
        fmtScore -= 3;
        fixesAr.push(`رسالة Cold Email تجاوزت 240 كلمة (${wordCount} كلمة) — اختصرها إلى 150–220 كلمة ليقرأها البروفيسور في 45 ثانية.`);
      }
    } else if (docType === 'lom' || docType === 'loi') {
      const hasSalutation = /(^|\n)\s*dear\s+[^\n,]{2,60}[,:]?/i.test(draftText);
      const hasSignoff = /\b(sincerely|yours\s+faithfully|yours\s+sincerely|kind\s+regards|best\s+regards|respectfully)\b/i.test(draftText);
      if (!hasSalutation) {
        fmtScore -= 3;
        fixesAr.push('خطاب الدافع الأوروبي / النوايا (LOM/LOI) يبدأ عادةً بتحية رسمية مثل «Dear Admissions Committee,».');
      }
      if (!hasSignoff) {
        fmtScore -= 3;
        fixesAr.push('أضف ختاماً رسمياً في نهاية الخطاب (مثل Sincerely, متبوعاً بالاسم والمدينة والتاريخ).');
      }
      if (hasSalutation && hasSignoff) {
        findingsAr.push('يستوفي تنسيق الخطاب الرسمي (تحية رسمية + ختام مهني).');
      }
    } else if (docType === 'sop') {
      const hasInformalGreeting = /(^|\n)\s*(dear\s+sir|dear\s+madam|to\s+whom\s+it\s+may\s+concern|hi\s+there|hello\s+)/i.test(draftText);
      if (hasInformalGreeting) {
        fmtScore -= 3;
        fixesAr.push('الـ SOP مقال أكاديمي وليس بريداً — احذف التحية التقليدية (Dear Sir/Madam / To Whom It May Concern) وابدأ مباشرة بافتتاحية هندسية.');
      }
      if (wordCount > 1150) {
        fmtScore -= 3;
        fixesAr.push(`الـ SOP يتجاوز صفحتين تقريباً (${wordCount} كلمة) — التزم بحد أقصى ~1,000 كلمة.`);
      }
      if (!hasInformalGreeting && wordCount <= 1150) {
        findingsAr.push('تنسيق مقال أكاديمي نظيف بدون ترويسة خطاب غير ضرورية.');
      }
    } else if (docType === 'research_proposal') {
      const hasHeadings = /(^|\n)\s*(?:\d+\.|working\s+title|background|problem\s+statement|literature|objectives?|research\s+questions?|methodology|timeline|references?)\b/im.test(draftText);
      if (!hasHeadings) {
        fmtScore -= 3;
        fixesAr.push('نظّم المقترح البحثي بعناوين مرقّمة واضحة (1. Problem Statement، 2. Literature Gap، 3. Objectives، 4. Methodology، 5. Timeline).');
      }
      if (wordCount < 650) {
        fmtScore -= 3;
        fixesAr.push('المقترح البحثي يحتاج عمقاً منهجياً كافياً (يفضل 800–1,400 كلمة على الأقل).');
      }
    } else {
      // personal_statement
      const hasFormalLetter = /(^|\n)\s*(dear\s+sir|to\s+whom\s+it\s+may\s+concern)/i.test(draftText);
      if (hasFormalLetter) {
        fmtScore -= 3;
        fixesAr.push('البيان الشخصي مقال سردي — أزل التحية البريدية التقليدية وابدأ بموقف أصيل.');
      }
    }

    const score = clamp(lenScore + Math.max(0, fmtScore), 0, 20);
    return {
      id: 'length_and_format',
      nameAr: 'الطول والتنسيق القياسي',
      score,
      maxPoints: 20,
      status: score >= 16 ? 'strong' : score >= 10 ? 'moderate' : 'weak',
      summaryAr: findingsAr[0] || fixesAr[0] || 'تحقق من التزام المسودة بحد الكلمات والتنسيق.',
      findingsAr,
      fixesAr,
    };
  }

  /* ==========================================================================
     Pillar 2: Red Flags & Clichés (max 25)
     ========================================================================== */

  function evaluateRedFlags(draftText, docSpec) {
    const rules = [];
    const seenIds = new Set();
    for (const r of docSpec?.red_flags || []) {
      rules.push(r);
      seenIds.add(r.id);
    }
    for (const fb of GLOBAL_FALLBACK_RED_FLAGS) {
      if (!seenIds.has(fb.id)) {
        rules.push(fb);
        seenIds.add(fb.id);
      }
    }

    const rawMatches = [];
    for (const rule of rules) {
      for (const pat of rule.regex_patterns || []) {
        let re;
        try {
          re = new RegExp(pat, 'gi');
        } catch {
          continue;
        }
        let m;
        while ((m = re.exec(draftText)) !== null) {
          if (!m[0]) {
            re.lastIndex += 1;
            continue;
          }
          rawMatches.push({
            ruleId: rule.id,
            titleAr: rule.title_ar,
            severity: rule.severity === 'high' ? 'high' : 'medium',
            fixTipAr: rule.fix_tip_ar || rule.explanation_ar || '',
            matchedText: m[0],
            startIndex: m.index,
            endIndex: m.index + m[0].length,
            excerpt: makeExcerpt(draftText, m.index, m.index + m[0].length),
          });
        }
      }
    }

    // Sort by startIndex, preferring high severity & longer match, then deduplicate overlapping spans
    rawMatches.sort((a, b) => {
      if (a.startIndex !== b.startIndex) return a.startIndex - b.startIndex;
      if (a.severity !== b.severity) return a.severity === 'high' ? -1 : 1;
      return (b.endIndex - b.startIndex) - (a.endIndex - a.startIndex);
    });

    const matches = [];
    for (const cand of rawMatches) {
      if (!matches.some((kept) => spansOverlap(kept, cand))) {
        matches.push(cand);
      }
    }

    let deduction = 0;
    for (const item of matches) {
      deduction += item.severity === 'high' ? 6 : 3;
    }

    const score = clamp(25 - deduction, 0, 25);
    const highCount = matches.filter((m) => m.severity === 'high').length;
    const medCount = matches.length - highCount;

    const summaryAr =
      matches.length === 0
        ? 'ممتاز! المسودة خالية من الكليشيهات والأخطاء القاتلة (Red Flags).'
        : `تم رصد ${matches.length} عبارة ضعيفة (${highCount} خطورة عالية، ${medCount} متوسطة).`;

    const fixesAr = [];
    const addedRules = new Set();
    for (const m of matches) {
      if (!addedRules.has(m.ruleId)) {
        addedRules.add(m.ruleId);
        fixesAr.push(`أزل «${m.matchedText}»: ${m.fixTipAr}`);
      }
    }

    return {
      pillar: {
        id: 'red_flags_and_cliches',
        nameAr: 'خلو الخطاب من الـ Red Flags والكليشيهات',
        score,
        maxPoints: 25,
        status: score >= 21 ? 'strong' : score >= 13 ? 'moderate' : 'weak',
        summaryAr,
        findingsAr: matches.length === 0 ? [summaryAr] : [],
        fixesAr,
      },
      redFlagMatches: matches,
    };
  }

  /* ==========================================================================
     Pillar 3: Specificity & Fit — Find-and-Replace Test + [INSERT] Guard (max 20)
     ========================================================================== */

  function extractUniversityTokens(nameEn) {
    const norm = normalizeLatin(nameEn);
    if (!norm || norm.includes('custom target')) return [];
    const tokens = new Set();

    // Check curated alias map first
    for (const [, aliases] of UNIVERSITY_ALIASES) {
      if (aliases.some((alias) => norm.includes(alias))) {
        for (const a of aliases) tokens.add(a);
      }
    }

    // Also include distinctive non-stop words >= 3 chars
    const words = norm.match(/[a-z0-9'-]{3,}/g) || [];
    for (const w of words) {
      if (!UNIVERSITY_STOP_WORDS.has(w)) {
        tokens.add(w);
      }
    }
    return Array.from(tokens);
  }

  function evaluateSpecificityAndFit(draftText, context, redFlagMatches) {
    const normDraft = normalizeLatin(draftText);

    // 3A. Detect unresolved placeholders like [INSERT ...], [PROFESSOR NAME], TODO
    const rawPlaceholders = [];
    for (const pat of PLACEHOLDER_PATTERNS) {
      const re = new RegExp(pat.source, pat.flags);
      let m;
      while ((m = re.exec(draftText)) !== null) {
        if (!m[0]) {
          re.lastIndex += 1;
          continue;
        }
        // Skip pure numeric references or common technical bracket notations like [0, 1] or [N/m]
        if (/^\[\s*[\d,\s.-]+\s*\]$/.test(m[0])) continue;
        rawPlaceholders.push({
          ruleId: 'unresolved_placeholder',
          titleAr: 'خانة [INSERT] أو نص مؤقت لم يُستكمل بعد',
          severity: 'high',
          fixTipAr: 'استبدل هذه الخانة فوراً باسم حقيقي وموثّق من موقع الجامعة قبل تصدير أو إرسال الخطاب.',
          matchedText: m[0],
          startIndex: m.index,
          endIndex: m.index + m[0].length,
          excerpt: makeExcerpt(draftText, m.index, m.index + m[0].length),
        });
      }
    }

    rawPlaceholders.sort((a, b) => a.startIndex - b.startIndex || (b.endIndex - b.startIndex) - (a.endIndex - a.startIndex));
    const placeholderMatches = [];
    for (const cand of rawPlaceholders) {
      if (!placeholderMatches.some((kept) => spansOverlap(kept, cand))) {
        placeholderMatches.push(cand);
      }
    }

    // 3B. University / Target Name Match (8 pts)
    const univTokens = extractUniversityTokens(context?.scholarshipNameEn || '');
    let univMatched = false;
    let matchedUnivToken = '';

    if (univTokens.length > 0) {
      for (const tok of univTokens) {
        const escaped = tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const tokRe = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i');
        if (tokRe.test(normDraft)) {
          univMatched = true;
          matchedUnivToken = tok;
          break;
        }
      }
    } else {
      // Custom university mode: check for explicit university/program naming
      univMatched = /\b(university\s+of|technical\s+university|institute\s+of|m\.?sc\.?|ph\.?d\.?|fellowship|scholarship)\b/i.test(draftText);
    }

    // 3C. Lab / Professor / Coursework Specificity (8 pts)
    const profInputNorm = normalizeLatin(context?.professorsOrLabs || '');
    const userProfTokens = (profInputNorm.match(/[a-z0-9'-]{4,}/g) || []).filter(
      (t) => !UNIVERSITY_STOP_WORDS.has(t) && !['with', 'from', 'that', 'this', 'work', 'relevant', 'courses', 'focus'].includes(t)
    );
    const matchedUserProfCount = userProfTokens.filter((t) => normDraft.includes(t)).length;
    const cueMatches = uniqueRegexMatches(draftText, SPECIFICITY_CUES_REGEX);
    const hasLabOrCourseSpecifics = matchedUserProfCount >= 1 || cueMatches.length >= 2;

    const hasGenericFlattery = redFlagMatches.some((r) => r.ruleId === 'generic_university_flattery');

    let score = 0;
    if (univMatched) score += 8;
    if (hasLabOrCourseSpecifics) score += 8;
    else if (cueMatches.length === 1) score += 4;

    if (placeholderMatches.length === 0) {
      score += 4;
    } else {
      score -= Math.min(12, placeholderMatches.length * 6);
    }
    if (hasGenericFlattery) {
      score -= 4;
    }
    score = clamp(score, 0, 20);

    const findAndReplacePassed = Boolean(
      univMatched && hasLabOrCourseSpecifics && placeholderMatches.length === 0 && !hasGenericFlattery
    );

    const findingsAr = [];
    const fixesAr = [];

    if (placeholderMatches.length > 0) {
      fixesAr.push(`يوجد ${placeholderMatches.length} خانة [INSERT] غير مكتملة — يجب ملؤها ببيانات حقيقية قبل التقديم.`);
    }
    if (univMatched) {
      findingsAr.push(
        matchedUnivToken
          ? `تم ذكر الجامعة/المنحة المستهدفة بوضوح (${matchedUnivToken.toUpperCase()}).`
          : 'تم تخصيص اسم الجامعة/البرنامج داخل الخطاب.'
      );
    } else {
      fixesAr.push(
        context?.scholarshipNameEn && !normalizeLatin(context.scholarshipNameEn).includes('custom')
          ? `الخطاب لا يذكر «${context.scholarshipNameEn}» صراحةً — اربط مسارك باسم الجامعة والبرنامج لاجتياز اختبار Find-and-Replace.`
          : 'اذكر اسم الجامعة والبرنامج المستهدف بوضوح داخل فقرة الملاءمة.'
      );
    }

    if (hasLabOrCourseSpecifics) {
      findingsAr.push('يتضمن إشارات دقيقة لمختبرات أو أساتذة أو مقررات محددة (يجتاز اختبار التخصيص).');
    } else {
      fixesAr.push('أضف اسم مختبر واحد أو أستاذين (Prof. ...) أو مقررين محددين من موقع الجامعة لاجتياز اختبار Find-and-Replace.');
    }

    const summaryAr = findAndReplacePassed
      ? 'اجتاز اختبار Find-and-Replace بتخصيص حقيقي وخلو تام من خانات [INSERT].'
      : placeholderMatches.length > 0
        ? `فشل مؤقتاً لوجود ${placeholderMatches.length} خانة [INSERT] غير مستكملة.`
        : 'الخطاب عام جداً — يحتاج ربطاً أوضح باسم الجامعة والمختبرات/المقررات.';

    return {
      pillar: {
        id: 'specificity_and_fit',
        nameAr: 'اختبار التخصيص (Find-and-Replace) واكتمال البيانات',
        score,
        maxPoints: 20,
        status: findAndReplacePassed ? 'strong' : score >= 10 ? 'moderate' : 'weak',
        summaryAr,
        findingsAr,
        fixesAr,
      },
      findAndReplacePassed,
      placeholderMatches,
    };
  }

  /* ==========================================================================
     Pillar 4: Show, Don't Tell & Technical Evidence (max 15)
     ========================================================================== */

  function evaluateShowDontTell(draftText, docType) {
    const quantSet = new Set();
    for (const pat of QUANTITATIVE_PATTERNS) {
      for (const m of uniqueRegexMatches(draftText, pat)) {
        quantSet.add(m);
      }
    }
    const quantMatches = Array.from(quantSet);
    const toolMatches = uniqueRegexMatches(draftText, ENGINEERING_TOOL_REGEX);
    const verbMatches = uniqueRegexMatches(draftText, ACTIVE_ENGINEERING_VERBS_REGEX);
    const weakVagueMatches = uniqueRegexMatches(draftText, WEAK_VAGUE_PHRASING_REGEX);

    const isShortEmail = docType === 'cold_email';
    const isPersonal = docType === 'personal_statement';

    // Quantified metrics (max 6)
    const quantTarget = isShortEmail || isPersonal ? 2 : 3;
    const quantScore = clamp(Math.round((Math.min(quantMatches.length, quantTarget) / quantTarget) * 6), 0, 6);

    // Concrete tools / methods (max 5)
    const toolTarget = isShortEmail ? 3 : isPersonal ? 2 : 5;
    const toolScore = clamp(Math.round((Math.min(toolMatches.length, toolTarget) / toolTarget) * 5), 0, 5);

    // Active engineering verbs (max 4)
    const verbTarget = isShortEmail ? 3 : 5;
    const verbScore = clamp(Math.round((Math.min(verbMatches.length, verbTarget) / verbTarget) * 4), 0, 4);

    const penalty = Math.min(5, weakVagueMatches.length * 2);
    const score = clamp(quantScore + toolScore + verbScore - penalty, 0, 15);

    const evidenceSnippets = [];
    for (const q of quantMatches.slice(0, 5)) evidenceSnippets.push(q);
    for (const t of toolMatches.slice(0, 5)) {
      if (!evidenceSnippets.includes(t)) evidenceSnippets.push(t);
    }

    const findingsAr = [];
    const fixesAr = [];
    if (quantMatches.length >= quantTarget) {
      findingsAr.push(`إثبات رقمي ممتاز (${quantMatches.length} مؤشر كمي مقاس بالأرقام).`);
    } else {
      fixesAr.push('عزّز قاعدة «Show, Don\'t Tell» بإضافة 2–3 نتائج رقمية مقاسة (مثل دقة %، زمن استجابة ms، تقليل خطأ RMSE أو وزن).');
    }
    if (toolMatches.length >= toolTarget) {
      findingsAr.push(`توظيف دقيق لأدوات وتقنيات الميكاترونيكس (${toolMatches.length} أداة/منهجية).`);
    } else {
      fixesAr.push('سمِّ الأدوات والمنهجيات الفعلية المستخدمة في مشاريعك (مثل ROS 2، STM32، PID/EKF، SolidWorks، PLC، MATLAB).');
    }
    if (weakVagueMatches.length > 0) {
      fixesAr.push(`استبدل الصياغات العامة/المبنية للمجهول (${weakVagueMatches.slice(0, 3).join('، ')}) بأفعال هندسية نشطة (Designed, Validated, Reduced).`);
    }

    const summaryAr =
      score >= 12
        ? `دليل هندسي قوي: ${quantMatches.length} أرقام مقاسة و ${toolMatches.length} أداة تقنية بأسلوب نشط.`
        : 'يحتاج مزيداً من الأرقام المقاسة والأدوات التقنية لتطبيق مبدأ Show, Don\'t Tell.';

    return {
      pillar: {
        id: 'show_dont_tell_and_evidence',
        nameAr: 'الإثبات بالأرقام والأدوات (Show, Don\'t Tell)',
        score,
        maxPoints: 15,
        status: score >= 12 ? 'strong' : score >= 8 ? 'moderate' : 'weak',
        summaryAr,
        findingsAr,
        fixesAr,
      },
      evidenceSnippets: evidenceSnippets.slice(0, 8),
    };
  }

  /* ==========================================================================
     Pillar 5: Structure, Paragraph Balance & Narrative Flow (max 20)
     ========================================================================== */

  function evaluateStructureAndCoherence(draftText, docSpec, docType) {
    const paragraphs = draftText
      .trim()
      .split(/\n\s*\n+/)
      .map((p) => p.trim())
      .filter(Boolean);
    const pCount = paragraphs.length;
    const paraWordCounts = paragraphs.map((p) => countWords(p));
    const maxParaWords = paraWordCounts.length > 0 ? Math.max(...paraWordCounts) : 0;

    // 5A. Paragraph segmentation & balance (max 8)
    let segScore = 8;
    const findingsAr = [];
    const fixesAr = [];

    if (pCount <= 1) {
      segScore = 1;
      fixesAr.push('النص كله في فقرة واحدة متصلة (Wall of Text) — قسّمه إلى 4–6 فقرات متوازنة ليسهل قراءته على لجنة القبول.');
    } else if (docType === 'cold_email') {
      if (pCount < 3 || pCount > 7) {
        segScore = 5;
        fixesAr.push('اجعل البريد في 3–5 فقرات قصيرة جداً (العنوان، التحية والتعريف، الإنجاز التقني والربط بالورقة، الطلب والتوقيع).');
      } else {
        findingsAr.push(`تقسيم مثالي للبريد (${pCount} فقرات قصيرة وسريعة القراءة).`);
      }
    } else if (docType === 'research_proposal') {
      if (pCount < 4) {
        segScore = 4;
        fixesAr.push('قسّم المقترح البحثي إلى 5 أقسام رئيسية واضحة (المشكلة، الفجوة، الأهداف، المنهجية، الجدول الزمني).');
      } else {
        findingsAr.push(`بنية بحثية منظمة في ${pCount} فقرات/أقسام.`);
      }
    } else {
      // sop / lom / loi / personal_statement
      if (pCount < 3) {
        segScore = 3;
        fixesAr.push(`عدد الفقرات (${pCount}) قليل — وزّع الخطاب على 4–6 فقرات مترابطة حسب مخطط الأوزان.`);
      } else if (pCount > 11) {
        segScore = 4;
        fixesAr.push(`الخطاب مقسم إلى ${pCount} فقرات قصيرة جداً ومبعثرة — ادمج الأفكار المترابطة في 4–7 فقرات متماسكة.`);
      } else if (maxParaWords > 270) {
        segScore = 6;
        fixesAr.push(`توجد فقرة طويلة جداً (${maxParaWords} كلمة) — قسّمها لفقرتين لراحة القارئ.`);
      } else {
        findingsAr.push(`توازن فقرات ممتاز (${pCount} فقرات مترابطة بدون كتل نصية مرهقة).`);
      }
    }

    // 5B. Narrative Flow & Section Coverage (max 12)
    const sectionChecks = buildSectionDetectors(docType);
    const sections = docSpec?.sections || [];
    const sectionCoverage = sections.map((sec, idx) => {
      const detector = sectionChecks[idx] || sectionChecks[sectionChecks.length - 1];
      const covered = detector ? detector.test(draftText) : true;
      return {
        id: sec.id,
        order: sec.order,
        nameAr: sec.name_ar,
        nameEn: sec.name_en,
        targetPercent: sec.target_percent,
        status: covered ? 'covered' : 'needs_attention',
      };
    });

    const coveredCount = sectionCoverage.filter((s) => s.status === 'covered').length;
    const totalSecs = Math.max(1, sectionCoverage.length);
    const flowScore = clamp(Math.round((coveredCount / totalSecs) * 12), 0, 12);

    const missingSecs = sectionCoverage.filter((s) => s.status === 'needs_attention');
    if (missingSecs.length === 0) {
      findingsAr.push('جميع محاور الخطاب الأساسية مغطاة بتسلسل منطقي (الخيط الذهبي).');
    } else {
      fixesAr.push(
        `أقسام تحتاج تقوية أو توضيح أكبر: ${missingSecs.map((s) => s.nameAr).join('، ')}.`
      );
    }

    const score = clamp(segScore + flowScore, 0, 20);
    const summaryAr =
      score >= 16
        ? `هيكلة متوازنة (${pCount} فقرات) وتغطية ${coveredCount}/${totalSecs} من محاور الخطاب.`
        : `تغطية ${coveredCount}/${totalSecs} محور في ${pCount} فقرة — يحتاج تحسين التوازن والتسلسل.`;

    return {
      pillar: {
        id: 'structure_and_coherence',
        nameAr: 'توازن الفقرات وتغطية المحاور (الخيط الذهبي)',
        score,
        maxPoints: 20,
        status: score >= 16 ? 'strong' : score >= 10 ? 'moderate' : 'weak',
        summaryAr,
        findingsAr,
        fixesAr,
      },
      sectionCoverage,
    };
  }

  function buildSectionDetectors(docType) {
    if (docType === 'research_proposal') {
      return [
        /\b(problem|challenge|motivation|background|title|uncertainty|limitation)\b/i,
        /\b(gap|literature|state\s+of\s+the\s+art|existing|prior|however|while|conversely)\b/i,
        /\b(objective|research\s+question|hypothesis|aim|goal|target)\b/i,
        /\b(methodolog|simulat|experiment|validation|baseline|benchmark|gazebo|mujoco|matlab|ros|hardware|controller)\b/i,
        /\b(timeline|months?|semester|milestone|outcome|icra|iros|publication|host\s+lab|deliverable)\b/i,
      ];
    }
    if (docType === 'cold_email') {
      return [
        /\b(subject:|dear\s+prof|dear\s+dr|applying\s+for|prospective|fall\s+202\d|graduate)\b/i,
        /\b(thesis|capstone|project|engineered|designed|built|gpa|ros|stm32|control|robotics|%|\d+\s*ms|\d+\s*hz)\b/i,
        /\b(paper|lab|laboratory|research|recent\s+work|group|icra|iros|aligns|parallels|intersects)\b/i,
        /\b(attached|cv|resume|call|meeting|recruiting|openings?|positions?|best\s+regards|sincerely)\b/i,
      ];
    }
    if (docType === 'personal_statement') {
      return [
        /\b(when|moment|volunteer|experience|experience|shifted|realized|encountered)\b/i,
        /\b(challenge|constraint|limited|budget|improvise|overcame|resilience|resource|learned)\b/i,
        /\b(led|mentor|bootcamp|students?|team|community|co-designed|taught|founded|club)\b/i,
        /\b(values|perspective|fellowship|university|program|collaborative|bridge|culture)\b/i,
        /\b(bring|community|impact|accessible|future|long-term|contribute|vision)\b/i,
      ];
    }
    // sop, lom, loi
    return [
      /\b(motivation|motivated|applying|pursue|challenge|gap|during|capstone|thesis|subject:)\b/i,
      /\b(b\.?sc\.?|bachelor|degree|coursework|courses?|gpa|mathematics|dynamics|control|embedded|ects|foundation)\b/i,
      /\b(project|thesis|capstone|intern|engineer|designed|implemented|built|validated|reduced|achieved|accuracy|rmse)\b/i,
      /\b(prof\.|professor|dr\.|lab|laboratory|module|curriculum|department|research\s+group|chair|faculty|track)\b/i,
      /\b(upon\s+complet|after\s+graduation|following\s+graduation|long-term|short-term|career|goal|intend\s+to|plan\s+to|contribute|sincerely|regards)\b/i,
    ];
  }

  /* ==========================================================================
     Main Public Evaluator
     ========================================================================== */

  function evaluateLetterDraft(draftText, context, writingStandards) {
    const raw = String(draftText || '');
    const trimmed = raw.trim();
    const ctx = context || {};
    const docType = ctx.docType || 'sop';
    const docSpec = findDocSpec(writingStandards, docType);
    const targetWordLimit = Math.max(
      80,
      Math.round(Number(ctx.targetWordLimit) || docSpec?.word_count?.ideal || 850)
    );
    const wordCount = countWords(trimmed);

    if (!trimmed) {
      return {
        isEmpty: true,
        docType,
        wordCount: 0,
        targetWordLimit,
        totalScore: 0,
        gradeLabelAr: 'ابدأ الكتابة أو الصق مسودتك ليبدأ الفحص الفوري',
        findAndReplacePassed: false,
        placeholderCount: 0,
        pillars: [],
        redFlagMatches: [],
        placeholderMatches: [],
        sectionCoverage: [],
        evidenceSnippets: [],
        topFixesAr: [],
      };
    }

    const p1 = evaluateLengthAndFormat(raw, wordCount, targetWordLimit, docType);
    const { pillar: p2, redFlagMatches } = evaluateRedFlags(raw, docSpec);
    const {
      pillar: p3,
      findAndReplacePassed,
      placeholderMatches,
    } = evaluateSpecificityAndFit(raw, ctx, redFlagMatches);
    const { pillar: p4, evidenceSnippets } = evaluateShowDontTell(raw, docType);
    const { pillar: p5, sectionCoverage } = evaluateStructureAndCoherence(raw, docSpec, docType);

    const pillars = [p1, p2, p3, p4, p5];
    const totalScore = clamp(
      pillars.reduce((acc, p) => acc + p.score, 0),
      0,
      100
    );

    let gradeLabelAr = 'يحتاج إعادة صياغة جوهرية قبل التقديم';
    if (totalScore >= 85 && placeholderMatches.length === 0) {
      gradeLabelAr = 'ممتاز — جاهز للتصدير والتقديم الأكاديمي 🏆';
    } else if (totalScore >= 70 && placeholderMatches.length === 0) {
      gradeLabelAr = 'قوي — يحتاج لمسات تخصيص بسيطة ✅';
    } else if (totalScore >= 52) {
      gradeLabelAr = 'متوسط — عالج الملاحظات والـ Red Flags أدناه ⚠️';
    }

    // Prioritize top 5 actionable fixes by recoverable points
    const rankedPillars = [...pillars].sort(
      (a, b) => (b.maxPoints - b.score) - (a.maxPoints - a.score)
    );
    const topFixesAr = [];
    const seenFix = new Set();
    for (const pil of rankedPillars) {
      for (const fix of pil.fixesAr || []) {
        if (!seenFix.has(fix) && topFixesAr.length < 5) {
          seenFix.add(fix);
          topFixesAr.push(fix);
        }
      }
    }

    return {
      isEmpty: false,
      docType,
      wordCount,
      targetWordLimit,
      totalScore,
      gradeLabelAr,
      findAndReplacePassed,
      placeholderCount: placeholderMatches.length,
      pillars,
      redFlagMatches,
      placeholderMatches,
      sectionCoverage,
      evidenceSnippets,
      topFixesAr,
    };
  }

  /* ==========================================================================
     Realistic Sample Draft Generators (Weak Red-Flag Demo vs Strong Tailored Demo)
     ========================================================================== */

  function buildWeakSampleDraft(context) {
    const docType = context?.docType || 'sop';
    if (docType === 'cold_email') {
      return `Dear Sir/Madam,

I hope this email finds you well. My name is Youssef and since I was a child dismantling toys, I have been deeply passionate about robotics and mechatronics. I am a hard-working and fast learner looking for a fully funded scholarship at your prestigious university with world-class facilities.

As shown in my CV, I worked on many projects with Arduino and helped with programming. I read your profile and your research is very interesting. Please reply as soon as possible and please give me a scholarship. I will work with [INSERT PROFESSOR NAME] at [INSERT LAB NAME].

Best regards,
[FULL NAME]`;
    }

    return `To Whom It May Concern,

Ever since I was a child dismantling my toys, I have been deeply passionate about robotics and engineering. My name is Youssef and I am writing this letter to express my interest in your prestigious university because it has world-class facilities and renowned faculty. Studying at your esteemed institution would be a dream come true for me.

As shown in my CV, I am a hard-working and fast learner who graduated with a Bachelor's degree in Mechatronics Engineering. Even though my GPA is low in some semesters, I always dreamed of studying abroad. For my graduation project, my team worked on a bionic hand using Arduino and EMG sensors. I was responsible for some coding and helped with the CAD design. It worked very well and many things were done successfully.

In the future, I want to learn more about robotics and AI at [INSERT UNIVERSITY NAME] and join [INSERT PROFESSOR NAME & LAB]. I sincerely hope you will consider my application and please give me a chance.`;
  }

  function buildStrongSampleDraft(context) {
    const docType = context?.docType || 'sop';
    const univ =
      context?.scholarshipNameEn && !normalizeLatin(context.scholarshipNameEn).includes('custom')
        ? context.scholarshipNameEn
        : 'KAUST (King Abdullah University of Science and Technology)';
    const prog = context?.programName || 'M.S. in Mechanical, Robotics & Mechatronics Engineering';
    const shortUniv = univ.split('—')[0].trim();

    if (docType === 'cold_email') {
      return `Subject: Prospective Fall 2027 Graduate Applicant — Embedded ROS 2 Control & Sensor Fusion

Dear Prof. Feron,

I am a B.Sc. Mechatronics Engineering graduate (GPA 3.45/4.0, top 12%, Ain Shams University) applying to ${shortUniv} for Fall 2027 with a focus on resilient autonomous robotics and real-time control.

In my graduation thesis, I engineered an STM32H7 and ROS 2 Humble LiDAR-IMU EKF navigation stack on an NVIDIA Jetson Orin Nano, cutting indoor localization RMSE from 14 cm to 4.5 cm across 110 m trials at 50 Hz. Separately, I developed a 5-DOF myoelectric prosthetic hand achieving 93.2% six-grasp classification accuracy at 36 ms latency while reducing palm mass by 27%.

I read your laboratory's recent IEEE ICRA work on resilient autonomy and fault-tolerant control in GPS-denied environments with strong interest; your state-estimation formulation directly parallels the sensor-drift compensation challenges I investigated on our AMR platform.

Are you recruiting graduate research students for Fall 2027 at ${shortUniv}? I have attached my 1-page CV and would welcome a brief 15-minute conversation if my hardware and control background fits your upcoming projects.

Best regards,
Youssef Ahmed Hassan | B.Sc. Mechatronics Engineering`;
    }

    if (docType === 'lom' || docType === 'loi') {
      return `Subject: Motivation Letter — Application for ${prog} at ${shortUniv} (Fall 2027)

Dear Admissions Committee,

As a Mechatronics Engineering graduate with hands-on experience in industrial PLC automation and autonomous mobile robotics, I am applying to ${shortUniv} for ${prog} to specialize in model-based nonlinear control, multi-sensor fusion, and safe robotic manipulation.

My B.Sc. in Mechatronics Engineering at Ain Shams University (GPA 3.45/4.0, top 12%, graduation thesis graded 97%) provided rigorous training across Linear Control Systems, Rigid-Body Dynamics, Real-Time Embedded Systems, and Machine Vision. Across these analytical foundations, I learned to bridge state-space mathematical modeling with deterministic C++ and MATLAB/Simulink deployments on resource-constrained hardware.

During my industrial automation internship, I refactored Siemens S7-1500 PLC fault-recovery routines and WinCC HMI diagnostics in TIA Portal over PROFINET, reducing unplanned packaging-line downtime by 22% and increasing throughput from 40 to 52 units/min. For my capstone project, I served as lead embedded and control engineer on a 5-DOF myoelectric prosthetic hand powered by an STM32H7 microcontroller running FreeRTOS. By fusing 1 kHz four-channel sEMG signals with a quantized 1D-CNN and closed-loop tendon-force feedback, we achieved 93.2% six-grasp accuracy at 36 ms end-to-end latency while cutting palm mass by 27% (460 g to 335 g) through SolidWorks and ANSYS FEA iterations. Additionally, on an autonomous warehouse AMR built with ROS 2 Humble, Nav2, and an Altium 4-layer CAN-bus PCB, I implemented a LiDAR-IMU Extended Kalman Filter that reduced trajectory RMSE to 4.5 cm over 110 m trials.

${shortUniv} offers the precise curriculum and research environment needed to bridge my applied mechatronics background with advanced theoretical control. In particular, the program's specialization modules in Optimal and Nonlinear Control, Robot Perception, and Embedded Autonomy—paired with the department's Robotics and Autonomous Systems Laboratory and faculty research on compliant manipulation—directly address the sensor-drift and contact-uncertainty bottlenecks I encountered during hardware validation. Studying within this rigorous engineering ecosystem will sharpen my ability to synthesize provably safe controllers from simulation in Gazebo/MuJoCo to physical hardware.

Following graduation from ${shortUniv}, I intend to lead smart-manufacturing and intelligent mechatronics R&D deployments across the MENA industrial and assistive-technology sectors, while contributing peer-reviewed validation benchmarks to IEEE robotics venues. Combining verified hardware execution with quantitative engineering discipline, I am fully prepared to contribute to your graduate cohort.

Sincerely,
Youssef Ahmed Hassan | Cairo, Egypt | January 2027`;
    }

    if (docType === 'research_proposal') {
      return `1. Working Title & Problem Statement
Adaptive Impedance and Fault-Tolerant Sensor Fusion for Compliant Mobile Manipulators at ${shortUniv}

Industrial and assistive mobile manipulators routinely transition between free-space navigation and constrained physical interaction under unstructured contact uncertainty. During hardware validation of my undergraduate ROS 2 autonomous mobile robot and 5-DOF myoelectric prosthetic hand, two recurring failure modes limited deployment reliability: wheel-slip localization drift exceeding 14 cm in pure odometry runs, and force overshoot when fixed-gain controllers encountered sudden surface-stiffness changes.

2. State of the Art & Literature Gap
Passivity-based adaptive impedance methods provide formal Lyapunov stability under bounded disturbances, yet exhibit slow convergence when environmental stiffness varies abruptly during manipulation. Conversely, end-to-end reinforcement learning policies adapt quickly in simulation but lack deterministic safety certificates during sim-to-real transfer. Integrating fast online contact-stiffness estimation with Control Barrier Function (CBF) safety layers on embedded Linux and RTOS hardware remains an open research gap aligned with ${shortUniv}'s robotics initiatives.

3. Research Questions & Measurable Objectives
This research addresses two core questions: how online wrist force/torque and joint-torque observers can estimate contact stiffness at >= 500 Hz, and how a real-time quadratic-program CBF-MPC controller can bound peak interaction force without sacrificing tracking precision.
Objective 1: Formulate an Unscented Kalman Filter fusing LiDAR-IMU base odometry and joint torque sensors to hold base-end-effector localization RMSE below 3.0 cm.
Objective 2: Synthesize a 200 Hz CBF-MPC impedance layer maintaining peak contact-force overshoot under 12 N across three surface stiffness regimes.
Objective 3: Validate sim-to-real transfer from Gazebo/MuJoCo and ROS 2 Humble to a physical 6-DOF manipulator in the host laboratory at ${shortUniv}.

4. Proposed Methodology & Validation Plan
Building on my verified experience with STM32H7 FreeRTOS firmware (36 ms inference latency), ROS 2 Humble Nav2, MATLAB/Simulink modeling, and ANSYS structural analysis, the methodology proceeds in three experimental stages. Stage 1 builds coupled mobile-base and 6-DOF arm dynamics in MuJoCo and ROS 2 with domain-randomized friction and stiffness profiles. Stage 2 implements the online UKF stiffness observer and C++ QP-based CBF-MPC solver benchmarked against classical PID and fixed-gain impedance baselines. Performance will be quantified via trajectory RMSE, settling time, peak interaction force, and real-time control loop jitter (< 2 ms). Stage 3 validates closed-loop robustness on laboratory hardware using repeatable contact-transition benchmarks.

5. Timeline, Host Lab Fit & Expected Outcomes
The research is scoped cleanly for a 24-month graduate cycle within ${shortUniv}'s Robotics Laboratory and Prof. Eric Feron's autonomy research track:
Months 1–6: Literature synthesis, baseline PID/impedance replication, and MuJoCo/ROS 2 benchmark release.
Months 7–12: UKF stiffness estimator and 200 Hz CBF-MPC implementation in simulation with ablation metrics.
Months 13–18: Physical hardware integration, safety certification trials, and multi-surface robustness testing.
Months 19–24: Thesis completion, open-source ROS 2 control package publication, and manuscript submission to IEEE ICRA or RA-L.

Combining rigorous control theory with proven embedded and mechatronics execution, this proposal directly supports ${shortUniv}'s mission in resilient autonomous systems.`;
    }

    // Default: tailored ~750-word SOP (also strong for Personal Statement when adjusted)
    return `During hardware trials of my undergraduate autonomous warehouse robot, wheel slip on glossy concrete introduced a 14 cm localization drift within 90 seconds—exposing the brittle assumptions of our wheel-odometry estimator. Months later, while validating our 5-DOF myoelectric prosthetic hand under continuous wear, slight electrode shifts degraded grasp reliability despite strong offline accuracy. Both failures converged on one core engineering question: how to synthesize resilient, low-latency estimation and adaptive control pipelines that preserve safety and precision when real-world hardware deviates from nominal models. Resolving this gap motivates my application to ${prog} at ${shortUniv}.

My B.Sc. in Mechatronics Engineering at Ain Shams University (GPA 3.45/4.0, top 12% of cohort, graduation thesis awarded 97%) built an integrated foundation across mechanical dynamics, embedded real-time systems, and control theory. Advanced coursework in State-Space Control, Digital Signal Processing, Machine Vision, and Microprocessor Interfacing trained me to move fluidly between Lyapunov-based analysis in MATLAB/Simulink and deterministic C++ and FreeRTOS execution on custom hardware. Maintaining a strong upward trajectory across my junior and senior specialization modules confirmed that I perform best when theoretical rigor is tested directly on physical mechatronic systems.

As lead embedded and control engineer for our 5-DOF myoelectric prosthetic hand, I architected a deterministic 1 kHz four-channel sEMG acquisition pipeline on an STM32H7 microcontroller running FreeRTOS. Standard desktop classifiers exceeded 150 ms response times and caused noticeable user fatigue, while rigid aluminum brackets made the prototype uncomfortably heavy. I designed a wavelet denoising stage paired with a quantized 1D-CNN for on-device inference and integrated MediaPipe vision-assisted grasp pre-shaping with closed-loop tendon-force feedback. This architecture achieved 93.2% six-grasp classification accuracy at 36 ms end-to-end latency. Simultaneously, iterative SolidWorks topology redesign and ANSYS FEA validation cut prosthetic palm mass by 27% (from 460 g to 335 g) while sustaining 25 N grip force. Although the hardware met every clinical latency target, multi-hour tests revealed signal-drift sensitivity across sweat and electrode displacement—sparking my research interest in adaptive domain-generalization and compliant human-robot interaction.

To deepen my expertise in autonomous navigation and multi-sensor state estimation, I led the robotics software and electronics stack for an Autonomous Mobile Robot (AMR) operating in GPS-denied warehouse aisles. Built on ROS 2 Humble, Nav2, and an NVIDIA Jetson Orin Nano, the platform also incorporated a custom 4-layer Altium CAN-bus power and motor-control PCB I designed for deterministic actuator feedback. By fusing 2D LiDAR scans with wheel-encoder and IMU measurements inside a tuned Extended Kalman Filter (EKF) and cascaded PID velocity loops, I reduced mean trajectory RMSE from 14 cm to 4.5 cm across 110 m dynamic trials with 3.5 hours of continuous thermal stability. Beyond university labs, my industrial automation internship gave me production-floor discipline: refactoring Siemens S7-1500 PLC state machines and WinCC HMI fault diagnostics in TIA Portal over PROFINET cut unplanned packaging-line downtime by 22% and raised throughput from 40 to 52 units/min. Furthermore, competing regionally with our MATE ROV underwater robot—where my C++/Python PID stabilization loop held 1.8 deg heading error alongside YOLOv8 perception at 42 FPS—earned second place and reinforced my commitment to field-ready systems integration.

${shortUniv} represents the ideal research ecosystem to advance this trajectory because its faculty unite rigorous control theory with experimental robotics deployment. I am particularly drawn to the Robotics and Autonomous Systems initiatives—such as the RISC Lab led by Prof. Eric Feron—whose work on resilient autonomy, multi-sensor state estimation, and certifiably safe control directly intersects with my LiDAR-inertial AMR and embedded prosthetic architectures. Complementary research in bio-mechatronics and visual perception labs aligns closely with my goal of coupling tactile/biosignal feedback with adaptive control. Academically, graduate modules in Linear and Nonlinear Control Systems, Robot Perception, and Optimal Estimation will supply the mathematical depth needed to formalize Lyapunov-certified adaptive controllers and publish reproducible benchmarks in IEEE ICRA and IROS.

Upon completing my graduate studies at ${shortUniv}, my short-term goal is to conduct thesis research on fault-tolerant sensor fusion and compliant manipulation, contributing open-source ROS 2 and embedded benchmarks to the broader robotics community. Over the long term, I aim to lead interdisciplinary mechatronics and robotics R&D developing safe industrial cobots and accessible assistive devices across the MENA region. Bringing verified hardware execution, quantitative engineering discipline, and a clear research focus, I am ready to contribute immediately to ${shortUniv}'s research community.`;
  }

  return {
    evaluateLetterDraft,
    buildWeakSampleDraft,
    buildStrongSampleDraft,
  };
}));
