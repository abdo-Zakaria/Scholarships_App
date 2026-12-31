/**
 * sop_engine.js — Pure Dual-Runtime Academic Letters & SOP Studio Engine (Phase 10)
 *
 * Works identically in:
 *   - Browser (via <script src="./js/sop_engine.js" defer> -> window.ScholarshipsSOPEngine)
 *   - Node.js (via require('../docs/js/sop_engine.js') with zero external dependencies)
 */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ScholarshipsSOPEngine = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const DOC_TYPE_SHORT_LABELS = {
    sop: 'SOP',
    lom: 'LOM',
    loi: 'LOI',
    personal_statement: 'Personal Statement',
    research_proposal: 'Research Proposal',
    cold_email: 'Cold Email',
  };

  const DEMO_SOP_INPUTS = {
    degreeLevel: 'research_phd',
    cvText: `Youssef Ahmed Hassan — B.Sc. in Mechatronics Engineering, Ain Shams University (GPA 3.45/4.0, Top 12%, Class of 2026).
Projects:
1) 5-DOF Myoelectric Prosthetic Hand on STM32H7 (1 kHz 4-channel sEMG + FreeRTOS + quantized 1D-CNN + MediaPipe vision assist): 93.2% 6-grasp accuracy at 36 ms latency; SolidWorks/ANSYS FEA cut mass by 27% (460 g to 335 g).
2) Autonomous Warehouse AMR (ROS 2 Humble, Nav2, 2D LiDAR + wheel-IMU EKF on Jetson Orin Nano, Gazebo/URDF, 4-layer Altium CAN-bus PCB): 4.5 cm trajectory RMSE across 110 m trials.
3) MATE ROV Underwater Robot (2nd Place Regionally): 6 brushless thrusters, C++/Python PID stabilization (1.8 deg heading error), OpenCV/YOLOv8 @ 42 FPS.
Experience: Industrial Automation Intern (Siemens S7-1500 PLC, TIA Portal, WinCC HMI, PROFINET) — cut downtime by 22% and raised line throughput from 40 to 52 units/min.
Publication: Co-authored IEEE Undergraduate Conference paper on edge sEMG prosthetic control (Under review, 2026).`,
    projects: [
      {
        titleAndTools: '5-DOF Myoelectric Prosthetic Hand — Lead Embedded & Control Engineer (STM32H7, FreeRTOS, 4-ch sEMG @ 1 kHz, 1D-CNN, MediaPipe, SolidWorks/ANSYS)',
        problem: 'High-latency grasp classification (>150 ms) and excessive hand mass caused user fatigue and delayed closed-loop grip adaptation on low-cost prosthetics.',
        result: 'Achieved 93.2% 6-grasp classification accuracy at 36 ms end-to-end latency on-device and reduced prosthetic palm mass by 27% (460 g to 335 g) under 25 N grip force.',
        researchQuestion: 'How can adaptive domain-generalization and compliant tendon-force control prevent sEMG classification drift across multi-hour wear and electrode shifts?',
      },
      {
        titleAndTools: 'Autonomous Warehouse AMR Navigation Stack — Robotics Systems Lead (ROS 2 Humble, Nav2, LiDAR-IMU EKF, NVIDIA Jetson Orin Nano, Gazebo, Altium 4-layer CAN PCB)',
        problem: 'Wheel slip on glossy industrial floors introduced >14 cm localization drift during 90-second autonomous runs with pure wheel odometry.',
        result: 'Fused 2D LiDAR and IMU measurements via EKF with tuned PID velocity loops, cutting mean trajectory RMSE to 4.5 cm across 110 m trials with 3.5-hour continuous thermal stability.',
        researchQuestion: 'Developing resilient multi-sensor state estimation and fault-tolerant planning for mobile manipulators operating in GPS-denied, dynamic industrial environments.',
      },
    ],
    targetProfessorsLabs: 'KAUST RISC Lab (Prof. Eric Feron — resilient autonomous robotics & control) and Visual Computing / Bio-Robotics initiatives; relevant coursework in Linear Control Systems and Robot Perception.',
    postGradGoals: 'Short-term: Complete thesis research in resilient autonomous manipulation and sensor fusion, publishing in IEEE ICRA/IROS. Long-term: Lead robotics and intelligent mechatronics R&D for industrial automation and assistive systems in the MENA region.',
    specialNotes: 'Strong upward academic trend in junior/senior control, robotics, and embedded courses (top 10% in specialization coursework); graduation project awarded Excellent (97%).',
    customUniversityName: '',
    customProgramName: '',
  };

  /* ==========================================================================
     Pure Helpers
     ========================================================================== */

  function countWords(text) {
    if (!text || typeof text !== 'string') return 0;
    const tokens = text.trim().match(/[\w\u0600-\u06FF+.#/-]+/g);
    return tokens ? tokens.length : 0;
  }

  function findDocSpec(writingStandards, docTypeId) {
    const list = writingStandards?.document_types || [];
    return list.find((d) => d.id === docTypeId) || list[0] || null;
  }

  function getCountryName(countriesMap, countryId) {
    if (!countriesMap || !countryId) return '';
    const c = typeof countriesMap.get === 'function' ? countriesMap.get(countryId) : countriesMap[countryId];
    return c ? `${c.name_en} (${c.name_ar})` : countryId;
  }

  /* ==========================================================================
     1. Resolve Studio Configuration from Scholarship + Writing Standards
     ========================================================================== */

  function resolveStudioConfig(scholarship, docTypeOverride, writingStandards, countriesMap) {
    const validIds = new Set((writingStandards?.document_types || []).map((d) => d.id));
    const st = scholarship?.structured || null;

    const primaryDoc =
      st?.primary_doc_type && validIds.has(st.primary_doc_type) ? st.primary_doc_type : 'sop';
    const secondaryDocs = Array.isArray(st?.secondary_doc_types)
      ? st.secondary_doc_types.filter((d) => validIds.has(d) && d !== primaryDoc)
      : [];

    const docType =
      docTypeOverride && validIds.has(docTypeOverride) ? docTypeOverride : primaryDoc;
    const docSpec = findDocSpec(writingStandards, docType);

    const recommendedDocTypes = scholarship
      ? Array.from(new Set([primaryDoc, ...secondaryDocs]))
      : [docType];

    // Use scholarship's exact published word limit when writing its primary document;
    // otherwise use the authoritative ideal word count from writing_standards.json.
    const defaultWordLimit =
      scholarship &&
      docType === primaryDoc &&
      typeof st?.doc_word_limit === 'number' &&
      st.doc_word_limit > 0
        ? st.doc_word_limit
        : docSpec?.word_count?.ideal || 850;

    const scholarshipContext = scholarship
      ? {
          id: scholarship.id,
          isCustom: false,
          nameAr: scholarship.name_ar,
          nameEn: scholarship.name_en,
          countryId: scholarship.country_id,
          countryLabel: getCountryName(countriesMap, scholarship.country_id),
          programName: scholarship.program_name,
          type: scholarship.type,
          fundingType: scholarship.funding_type,
          degreeRequired: scholarship.requirements?.degree_required || '',
          preferredSkills: Array.isArray(st?.preferred_skill_keywords) ? st.preferred_skill_keywords : [],
          fundingDetails: Array.isArray(scholarship.funding_details) ? scholarship.funding_details : [],
          primaryDocType: primaryDoc,
          secondaryDocTypes: secondaryDocs,
          docWordLimit: st?.doc_word_limit || null,
          requiresSupervisor: Boolean(st?.requires_supervisor_contact),
          requiresProposal: Boolean(st?.requires_research_proposal),
          arabicSummary: scholarship.arabic_summary || '',
          globalRanking: st?.global_ranking || null,
        }
      : {
          id: 'custom',
          isCustom: true,
          nameAr: 'جامعة أو برنامج مخصص',
          nameEn: 'Custom Target University / Scholarship',
          countryId: '',
          countryLabel: '',
          programName: '',
          type: 'university',
          fundingType: 'full',
          degreeRequired: '',
          preferredSkills: [],
          fundingDetails: [],
          primaryDocType: docType,
          secondaryDocTypes: [],
          docWordLimit: null,
          requiresSupervisor: docType === 'cold_email',
          requiresProposal: docType === 'research_proposal',
          arabicSummary: '',
          globalRanking: null,
        };

    return {
      docType,
      docSpec,
      recommendedDocTypes,
      targetWordLimit: defaultWordLimit,
      scholarshipContext,
    };
  }

  /* ==========================================================================
     2. Calculate Exact Per-Section Word Budgets (Strictly Sums to targetWordLimit)
     ========================================================================== */

  function calculateSectionWordBudgets(docSpec, targetWordLimit) {
    const sections = docSpec?.sections || [];
    const limit = Math.max(80, Math.round(Number(targetWordLimit) || docSpec?.word_count?.ideal || 800));
    if (sections.length === 0) return [];

    const allocated = sections.map((sec) => ({
      id: sec.id,
      order: sec.order,
      name_en: sec.name_en,
      name_ar: sec.name_ar,
      target_percent: sec.target_percent,
      weight_percent_min: sec.weight_percent_min,
      weight_percent_max: sec.weight_percent_max,
      guidance_ar: sec.guidance_ar,
      allocatedWords: Math.max(10, Math.round((sec.target_percent / 100) * limit)),
    }));

    const currentSum = allocated.reduce((acc, s) => acc + s.allocatedWords, 0);
    const diff = limit - currentSum;
    if (diff !== 0) {
      // Absorb exact rounding remainder into the largest section so sum === limit strictly
      let largestIdx = 0;
      for (let i = 1; i < allocated.length; i += 1) {
        if (allocated[i].target_percent > allocated[largestIdx].target_percent) {
          largestIdx = i;
        }
      }
      allocated[largestIdx].allocatedWords = Math.max(10, allocated[largestIdx].allocatedWords + diff);
    }

    return allocated;
  }

  /* ==========================================================================
     3. Build Publication-Grade Master Engineering Prompt (Anti-Hallucination)
     ========================================================================== */

  function buildMasterPrompt(params, docSpec, scholarshipContext) {
    const p = params || {};
    const spec = docSpec || {};
    const sc = scholarshipContext || { isCustom: true };

    const degreeLevel = p.degreeLevel === 'taught_msc' ? 'taught_msc' : 'research_phd';
    const wordLimit = Math.max(80, Math.round(Number(p.wordLimit) || spec.word_count?.ideal || 850));
    const minTolerance = Math.round(wordLimit * 0.95);
    const maxTolerance = Math.round(wordLimit * 1.05);
    const wordBudgets = calculateSectionWordBudgets(spec, wordLimit);

    const bp = spec.prompt_blueprint || {};
    const fmt = spec.formatting_rules || {};

    const targetUniv = sc.isCustom
      ? (p.customUniversityName || '').trim() || '[INSERT TARGET UNIVERSITY / SCHOLARSHIP NAME]'
      : `${sc.nameEn}${sc.countryLabel ? ` (${sc.countryLabel})` : ''}`;
    const targetProgram = sc.isCustom
      ? (p.customProgramName || '').trim() || '[INSERT EXACT M.SC. / PH.D. PROGRAM NAME]'
      : sc.programName || '[INSERT EXACT PROGRAM NAME]';

    const cvClean = String(p.cvText || '').trim();
    const cvSnippet = cvClean.length > 6500 ? `${cvClean.slice(0, 6500)}\n[...CV truncated cleanly for prompt efficiency...]` : cvClean;

    const filledProjects = (Array.isArray(p.projects) ? p.projects : []).filter(
      (pr) =>
        pr &&
        (String(pr.titleAndTools || '').trim() ||
          String(pr.problem || '').trim() ||
          String(pr.result || '').trim())
    );

    const profLabsText = String(p.targetProfessorsLabs || '').trim();
    const goalsText = String(p.postGradGoals || '').trim();
    const notesText = String(p.specialNotes || '').trim();

    // Readiness Warnings in Arabic for the UI
    const readinessWarningsAr = [];
    if (!cvClean) {
      readinessWarningsAr.push('لم تُضف نص الـ CV بعد — يُنصح باستيراده من «فاحص الـ CV» أو لصقه حتى يستند الذكاء الاصطناعي إلى خلفيتك الحقيقية.');
    }
    if (['sop', 'lom', 'loi', 'research_proposal'].includes(spec.id) && filledProjects.length < 2) {
      readinessWarningsAr.push('أضفت أقل من مشروعين هندسيين — يُفضل إدخال أقوى مشروعين (مثل مشروع التخرج ومشروع روبوتات/تحكم) بنتائج مقاسة بالأرقام.');
    }
    if (!profLabsText) {
      readinessWarningsAr.push('حقل الدكاترة/المعامل/المقررات فارغ — سيضع البرومبت علامات [PLACEHOLDER] واضحة بدلاً من اختراع أسماء وهمية، ويمكنك استبدالها لاحقاً.');
    }
    if (!goalsText && spec.id !== 'cold_email') {
      readinessWarningsAr.push('لم تكتب أهدافك بعد التخرج — إضافتها تقوّي الخاتمة واختبار «الخيط الذهبي».');
    }

    // Section-by-Section Word Budget Lines
    const budgetTableLines = wordBudgets
      .map(
        (b) =>
          `  ${b.order}. ${b.name_en} (${b.target_percent}% — approx. ${b.allocatedWords} words)`
      )
      .join('\n');

    // Formatting & Header Requirement
    const formattingDirective = fmt.include_formal_letter_header
      ? spec.id === 'cold_email'
        ? 'FORMAT: Start with a crisp, searchable `Subject:` line, followed by `Dear Prof. [Last Name],`, 3–4 short scannable paragraphs, and a clean signature mentioning the attached CV PDF. Strictly <= 220 words.'
        : 'FORMAT: Use a formal European/international business letter layout (Applicant header, Date, Admissions Committee address block, Subject line, formal salutation, clean paragraphs, and formal sign-off).'
      : 'FORMAT: Academic essay format (NO postal address header, NO "Dear Sir/Madam" letter salutation). Use clean, well-structured paragraphs with smooth transitions.';

    // Degree Level Focus Directive
    const degreeDirective =
      degreeLevel === 'taught_msc'
        ? 'DEGREE TRACK FOCUS (Taught M.Sc. / M.Eng.): Emphasize technical coursework readiness, hands-on engineering integration, specific elective modules/capstone labs in the target curriculum, and concrete industry/R&D career impact.'
        : 'DEGREE TRACK FOCUS (Research M.Sc. / MASc / Direct-PhD): Emphasize open engineering research questions emerging from your projects, experimental/modeling rigor, methodology, and concrete alignment with specific faculty advisors (PIs) and active laboratory research.';

    // Anti-Cliché & Red-Flag Prohibition List from writing_standards.json
    const redFlagTitles = (spec.red_flags || [])
      .map((rf) => `- Avoid: ${rf.id.replace(/_/g, ' ')} (${rf.title_ar})`)
      .join('\n');

    const projectsBlock =
      filledProjects.length > 0
        ? filledProjects
            .map(
              (pr, idx) => `Project ${idx + 1}:
- Title, Role & Tech Stack: ${(pr.titleAndTools || '[Not specified]').trim()}
- Technical Problem Solved: ${(pr.problem || '[Not specified]').trim()}
- Quantified Engineering Result: ${(pr.result || '[Not specified]').trim()}
- Research Question / Next Step Opened: ${(pr.researchQuestion || '[Not specified]').trim()}`
            )
            .join('\n\n')
        : '[No structured projects entered yet — rely strictly on verified projects inside the CV below without inventing metrics.]';

    const preferredSkillsLine =
      sc.preferredSkills && sc.preferredSkills.length > 0
        ? `Target Program Preferred Engineering Keywords (weave naturally ONLY where genuinely supported by the applicant's background): ${sc.preferredSkills.join(', ')}`
        : '';

    const profPlaceholderGuard = profLabsText
      ? profLabsText
      : degreeLevel === 'taught_msc'
        ? '[NOT PROVIDED — DO NOT FABRICATE COURSE CODES OR LAB NAMES. Insert exact placeholder: [INSERT 2–3 SPECIFIC MODULES/LABS FROM TARGET PROGRAM CURRICULUM]]'
        : '[NOT PROVIDED — DO NOT FABRICATE PROFESSOR OR LAB NAMES. Insert exact placeholder: [INSERT SPECIFIC PROFESSOR NAME, LAB NAME & RECENT PAPER FROM UNIVERSITY WEBSITE]]';

    const prompt = `=== SYSTEM ROLE ===
${bp.system_role_en || 'You are an expert Graduate Admissions Writing Coach specializing in Mechatronics, Robotics, Automation, and Bio-Mechatronics Engineering.'}

=== TARGET APPLICATION CONTEXT ===
- Document Type: ${spec.name_en || 'Statement of Purpose'} (${spec.short_code || 'SOP'})
- Target University / Scholarship: ${targetUniv}
- Target Program: ${targetProgram}
${preferredSkillsLine ? `- ${preferredSkillsLine}` : ''}
- Strict Word Count Target: ${wordLimit} words (acceptable range: ${minTolerance}–${maxTolerance} words)
- ${formattingDirective}
- ${degreeDirective}

=== REQUIRED SECTION-BY-SECTION WORD BUDGET (SUM = ${wordLimit} WORDS) ===
${budgetTableLines}

=== STRUCTURAL & STYLISTIC INSTRUCTIONS ===
${bp.structural_instructions_en || 'Follow the section word budget strictly with logical narrative progression.'}

=== STRICT ANTI-HALLUCINATION & QUALITY GUARDRAILS ===
1. ZERO FABRICATION: NEVER invent GPA numbers, test scores, publications, job titles, project metrics, awards, or professor/lab names not explicitly supplied in the APPLICANT DATA below. If a crucial detail (such as a specific professor name, paper title, or course code) is missing, insert a clear bracketed placeholder like [INSERT SPECIFIC PROFESSOR NAME & LAB] instead of guessing.
2. SHOW, DON'T TELL: Prove every technical claim with concrete tools, hardware/software architectures, and quantified outcomes from the applicant's real work.
3. THE GOLDEN THREAD: Connect every paragraph around one coherent engineering trajectory (past projects -> technical gap encountered -> why this exact program/lab -> post-graduation impact).
4. FIND-AND-REPLACE TEST: Ensure the program-fit section is tailored unmistakably to ${targetUniv} and could NOT be copy-pasted to another university.
5. ACTIVE VOICE & ZERO CLICHÉS: Write in crisp, confident peer-to-peer engineering prose. Strictly forbid childhood toy stories ("since I was a child"), empty buzzwords ("passionate about", "hard-working", "fast learner"), generic flattery ("prestigious university", "world-class facilities", "esteemed institution"), and resume-copying openers ("As shown in my CV", "My name is...").
6. DOCUMENT-SPECIFIC CONSTRAINTS: ${bp.strict_constraints_en || 'Maintain strict factual fidelity and target word count.'}
${redFlagTitles ? `\nAdditional Document Red Flags to Eliminate:\n${redFlagTitles}` : ''}

=== APPLICANT VERIFIED DATA ===
[1] CORE ENGINEERING PROJECTS & RESEARCH:
${projectsBlock}

[2] TARGET PROFESSORS, LABS & MODULES:
${profPlaceholderGuard}

[3] POST-GRADUATION GOALS (SHORT-TERM & LONG-TERM):
${goalsText || '[NOT PROVIDED — keep career closing concise and insert [INSERT SPECIFIC POST-GRADUATION ROLE/RESEARCH GOAL] if needed.]'}

[4] SPECIAL CONTEXT / GPA OR SCHOLARSHIP NOTES:
${notesText || 'None specified.'}

[5] APPLICANT CV / ACADEMIC PROFILE:
${cvSnippet || '[No CV text pasted — rely strictly on sections [1]–[4] above and never fabricate background details.]'}

=== OUTPUT REQUIREMENT ===
Write ONLY the complete, publication-ready English ${spec.name_en || 'document'} adhering strictly to the ${wordLimit}-word target (${minTolerance}–${maxTolerance} words) and section budget above. Do not include meta-commentary before or after the document.`;

    return {
      prompt,
      wordBudgets,
      readinessWarningsAr,
      estimatedPromptChars: prompt.length,
    };
  }

  /* ==========================================================================
     4. Live Draft Word / Paragraph / Page / Target-Compliance Analyzer
     ========================================================================== */

  function analyzeDraftStats(draftText, targetWordLimit) {
    const raw = String(draftText || '');
    const trimmed = raw.trim();
    const target = Math.max(50, Math.round(Number(targetWordLimit) || 800));

    if (!trimmed) {
      return {
        wordCount: 0,
        charCount: 0,
        paragraphCount: 0,
        estimatedPages: 0,
        targetWordLimit: target,
        diffFromTarget: -target,
        limitStatus: 'empty',
        statusLabelAr: 'ابدأ الكتابة أو الصق المسودة',
      };
    }

    const wordCount = countWords(trimmed);
    const charCount = trimmed.length;
    const paragraphs = trimmed.split(/\n\s*\n+/).filter((p) => p.trim().length > 0);
    const paragraphCount = Math.max(1, paragraphs.length);
    const estimatedPages = Math.max(0.1, Math.round((wordCount / 475) * 10) / 10);
    const diffFromTarget = wordCount - target;

    const lowerBound = Math.round(target * 0.88);
    const upperBound = Math.round(target * 1.12);

    let limitStatus = 'ideal';
    let statusLabelAr = '✅ ضمن الحد المثالي';
    if (wordCount < lowerBound) {
      limitStatus = 'under';
      statusLabelAr = `⚠️ أقل من المستهدف (${target - wordCount} كلمة متبقية)`;
    } else if (wordCount > upperBound) {
      limitStatus = 'over';
      statusLabelAr = `🔴 تجاوز الحد بـ +${wordCount - target} كلمة`;
    }

    return {
      wordCount,
      charCount,
      paragraphCount,
      estimatedPages,
      targetWordLimit: target,
      diffFromTarget,
      limitStatus,
      statusLabelAr,
    };
  }

  return {
    DOC_TYPE_SHORT_LABELS,
    DEMO_SOP_INPUTS,
    countWords,
    resolveStudioConfig,
    calculateSectionWordBudgets,
    buildMasterPrompt,
    analyzeDraftStats,
  };
}));
