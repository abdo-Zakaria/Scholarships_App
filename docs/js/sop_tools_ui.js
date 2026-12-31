/**
 * sop_tools_ui.js — Phase 11 Live Rubric Inspector & Academic Export Toolbar
 *
 * Mounts cleanly inside #sop-phase11-tools-slot beneath #sop-draft-editor in #/sop-studio.
 * Reacts live (250ms debounce) to `sop:draft-updated` events without touching editor focus.
 * Zero external dependencies — consumes window.ScholarshipsSOPRubric & window.ScholarshipsSOPExporter.
 */

(function (root) {
  'use strict';

  const EXPORT_PREFS_KEY = 'scholarships_app_export_prefs_v1';

  const panelState = {
    slotEl: null,
    context: null,
    debounceTimer: null,
    lastDocType: null,
    fontFamily: 'Times New Roman',
    applicantName: '',
    includeFormalHeader: false,
    userToggledHeader: false,
    lastEvaluation: null,
  };

  /* ==========================================================================
     Helpers
     ========================================================================== */

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function readExportPrefs() {
    try {
      const raw = localStorage.getItem(EXPORT_PREFS_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  function writeExportPrefs(prefs) {
    try {
      localStorage.setItem(EXPORT_PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore storage errors gracefully
    }
  }

  function getRubric() {
    return root.ScholarshipsSOPRubric || null;
  }

  function getExporter() {
    return root.ScholarshipsSOPExporter || null;
  }

  function defaultFormalHeaderForDoc(docType) {
    // Auto-checked for European LOM & LOI; unchecked for SOP, Personal Statement, Research Proposal, Cold Email
    return docType === 'lom' || docType === 'loi';
  }

  function buildExportOptions() {
    const ctx = panelState.context || {};
    const docSpec = ctx.docSpec || {};
    return {
      draftText: ctx.draftText || '',
      docType: ctx.docType || 'sop',
      docShortCode: docSpec.short_code || (ctx.docType || 'SOP').toUpperCase(),
      docTitleEn: docSpec.name_en || 'Statement of Purpose',
      applicantName: panelState.applicantName.trim(),
      universityNameEn: ctx.scholarshipNameEn || '',
      programName: ctx.programName || '',
      fontFamily: panelState.fontFamily,
      fontSizePt: ctx.docType === 'lom' ? 11 : 11.5,
      lineSpacing: 1.15,
      includeFormalHeader: panelState.includeFormalHeader,
    };
  }

  /* ==========================================================================
     Highlight Range in Live Draft Editor
     ========================================================================== */

  function selectRangeInEditor(startIndex, endIndex) {
    const ed = document.getElementById('sop-draft-editor');
    if (!ed) return;
    const len = ed.value.length;
    const start = Math.max(0, Math.min(len, Number(startIndex) || 0));
    const end = Math.max(start, Math.min(len, Number(endIndex) || start));

    ed.focus();
    try {
      ed.setSelectionRange(start, end);
    } catch {
      // Ignore if unsupported
    }

    // Approximate vertical scroll inside textarea so the selected line is visible
    const precedingLines = ed.value.slice(0, start).split('\n').length;
    const estimatedLineHeight = 25;
    ed.scrollTop = Math.max(0, (precedingLines - 3) * estimatedLineHeight);
    ed.scrollIntoView({ behavior: 'smooth', block: 'center' });
    panelState.context?.showToast?.('تم تحديد العبارة مباشرة داخل المحرر 🔎');
  }

  /* ==========================================================================
     Renderers
     ========================================================================== */

  function renderRubricBodyHtml(evaluation) {
    if (!evaluation || evaluation.isEmpty) {
      return `
        <div class="sop-rubric-empty">
          <div class="sre-icon" aria-hidden="true">🛡️</div>
          <div class="sre-text">
            <strong>الفاحص الذكي بانتظار مسودتك</strong>
            <p>اكتب أو الصق مسودة الخطاب في المحرر أعلاه ليتم تقييمها تلقائياً من 100 نقطة (كشف الـ Red Flags + اختبار Find-and-Replace + كشف خانات <span class="ltr-text">[INSERT]</span> + توازن المحاور) — أو جرّب أزرار الاختبار الفوري بالأعلى.</p>
          </div>
        </div>
      `;
    }

    const score = evaluation.totalScore;
    const toneClass =
      score >= 85 && evaluation.placeholderCount === 0
        ? 'rubric-tone-strong'
        : score >= 65 && evaluation.placeholderCount === 0
          ? 'rubric-tone-good'
          : score >= 45
            ? 'rubric-tone-warn'
            : 'rubric-tone-danger';

    const circumference = 2 * Math.PI * 34; // r=34 -> ~213.6
    const dashOffset = circumference * (1 - score / 100);

    // 5-Pillar Progress Grid
    const pillarsHtml = evaluation.pillars
      .map((p) => {
        const pct = Math.round((p.score / Math.max(1, p.maxPoints)) * 100);
        const barTone =
          p.status === 'strong'
            ? 'pillar-fill-strong'
            : p.status === 'moderate'
              ? 'pillar-fill-moderate'
              : 'pillar-fill-weak';
        return `
          <div class="sop-pillar-card">
            <div class="spil-head">
              <span class="spil-title">${escapeHtml(p.nameAr)}</span>
              <span class="spil-score ltr-text">${p.score} / ${p.maxPoints}</span>
            </div>
            <div class="spil-track">
              <div class="spil-fill ${barTone}" style="width:${pct}%;"></div>
            </div>
            <p class="spil-summary">${escapeHtml(p.summaryAr)}</p>
          </div>
        `;
      })
      .join('');

    // Section Coverage Strip
    const coverageHtml =
      evaluation.sectionCoverage && evaluation.sectionCoverage.length > 0
        ? `
          <div class="sop-coverage-block">
            <div class="sop-sublabel">🧩 تغطية أقسام الخطاب المطلوبة:</div>
            <div class="sop-coverage-pills">
              ${evaluation.sectionCoverage
                .map(
                  (sec) => `
                    <span class="sop-cov-pill ${sec.status === 'covered' ? 'is-covered' : 'needs-attn'}">
                      ${sec.status === 'covered' ? '✅' : '⚠️'} ${sec.order}. ${escapeHtml(sec.nameAr)}
                    </span>
                  `
                )
                .join('')}
            </div>
          </div>
        `
        : '';

    // Combined Issues: Unresolved [INSERT] Placeholders FIRST, then Red Flags
    const allIssues = [
      ...(evaluation.placeholderMatches || []).map((m) => ({ ...m, isPlaceholder: true })),
      ...(evaluation.redFlagMatches || []).map((m) => ({ ...m, isPlaceholder: false })),
    ];

    const issuesHtml =
      allIssues.length > 0
        ? `
          <div class="sop-issues-block">
            <div class="sop-sublabel">🚨 التنبيهات والـ Red Flags المكتشفة (${allIssues.length}):</div>
            <div class="sop-issues-list">
              ${allIssues
                .map((issue) => {
                  const sevClass = issue.isPlaceholder
                    ? 'issue-placeholder'
                    : issue.severity === 'high'
                      ? 'issue-high'
                      : 'issue-medium';
                  const sevLabel = issue.isPlaceholder
                    ? '🧩 خانة ناقصة — ممنوع الإرسال قبل ملئها'
                    : issue.severity === 'high'
                      ? '🚩 خطورة عالية (-6)'
                      : '⚠️ خطورة متوسطة (-3)';
                  return `
                    <div class="sop-issue-card ${sevClass}">
                      <div class="sic-top">
                        <div class="sic-title-row">
                          <span class="sic-sev-badge">${sevLabel}</span>
                          <strong>${escapeHtml(issue.titleAr)}</strong>
                        </div>
                        <button
                          type="button"
                          class="btn btn-ghost btn-sm sop-locate-btn"
                          data-highlight-start="${issue.startIndex}"
                          data-highlight-end="${issue.endIndex}"
                        >
                          🔎 حدد في المحرر
                        </button>
                      </div>
                      <div class="sic-excerpt ltr-text" dir="ltr">
                        <span class="sic-matched-chip">${escapeHtml(issue.matchedText)}</span>
                        <span class="sic-context-str">${escapeHtml(issue.excerpt)}</span>
                      </div>
                      <p class="sic-tip">💡 ${escapeHtml(issue.fixTipAr)}</p>
                    </div>
                  `;
                })
                .join('')}
            </div>
          </div>
        `
        : `
          <div class="cv-status-banner cv-status-ok">
            ✅ <strong>نظيف تماماً!</strong> لم يتم رصد أي كليشيهات أو Red Flags أو خانات <span class="ltr-text">[INSERT]</span> غير مكتملة.
          </div>
        `;

    // Positive Evidence Pills
    const evidenceHtml =
      evaluation.evidenceSnippets && evaluation.evidenceSnippets.length > 0
        ? `
          <div class="sop-evidence-block">
            <div class="sop-sublabel">✨ أدلة هندسية ورقمية إيجابية تم رصدها (Show, Don't Tell):</div>
            <div class="sop-evidence-pills">
              ${evaluation.evidenceSnippets
                .map((ev) => `<span class="sop-ev-pill ltr-text">✓ ${escapeHtml(ev)}</span>`)
                .join('')}
            </div>
          </div>
        `
        : '';

    // Top Prioritized Fixes
    const topFixesHtml =
      evaluation.topFixesAr && evaluation.topFixesAr.length > 0
        ? `
          <div class="sop-fixes-block">
            <div class="sop-sublabel">🎯 أهم التحسينات ذات الأثر الأعلى على درجتك:</div>
            <ol class="sop-fixes-list">
              ${evaluation.topFixesAr.map((f) => `<li>${escapeHtml(f)}</li>`).join('')}
            </ol>
          </div>
        `
        : '';

    return `
      <!-- Score & Verdict Header Strip -->
      <div class="sop-rubric-score-strip ${toneClass}">
        <div class="srs-gauge" aria-label="درجة جودة الخطاب ${score} من 100">
          <svg viewBox="0 0 84 84" class="srs-svg" aria-hidden="true">
            <circle cx="42" cy="42" r="34" class="srs-track"></circle>
            <circle
              cx="42"
              cy="42"
              r="34"
              class="srs-progress"
              stroke-dasharray="${circumference.toFixed(1)}"
              stroke-dashoffset="${dashOffset.toFixed(1)}"
            ></circle>
          </svg>
          <div class="srs-score-val">
            <strong class="ltr-text" id="sop-rubric-score-num">${score}</strong>
            <span class="ltr-text">/100</span>
          </div>
        </div>

        <div class="srs-details">
          <div class="srs-grade" id="sop-rubric-grade-label">${escapeHtml(evaluation.gradeLabelAr)}</div>
          <div class="srs-badges-row">
            <span
              id="sop-find-replace-badge"
              class="sop-verdict-badge ${evaluation.findAndReplacePassed ? 'is-pass' : 'is-fail'}"
            >
              ${
                evaluation.findAndReplacePassed
                  ? '✅ اجتاز اختبار التخصيص (Find-and-Replace)'
                  : '⚠️ فشل اختبار Find-and-Replace (الخطاب عام أو ناقص)'
              }
            </span>
            <span class="sop-verdict-badge ${evaluation.redFlagMatches.length === 0 ? 'is-pass' : 'is-fail'}" id="sop-redflags-count-badge">
              🚩 ${evaluation.redFlagMatches.length} أخطاء قاتلة (Red Flags)
            </span>
            <span class="sop-verdict-badge ${evaluation.placeholderCount === 0 ? 'is-pass' : 'is-fail'}" id="sop-placeholders-count-badge">
              🧩 ${evaluation.placeholderCount} خانات [INSERT] ناقصة
            </span>
          </div>
        </div>
      </div>

      <!-- 5-Pillar Visual Breakdown -->
      <div class="sop-pillars-grid">
        ${pillarsHtml}
      </div>

      ${coverageHtml}
      ${issuesHtml}
      ${evidenceHtml}
      ${topFixesHtml}
    `;
  }

  function renderFullShell() {
    const slot = panelState.slotEl;
    const ctx = panelState.context;
    if (!slot || !ctx) return;

    const hasDraft = Boolean((ctx.draftText || '').trim());

    slot.innerHTML = `
      <div class="sop-phase11-wrap">
        <!-- 1. Academic Export Toolbar Card -->
        <div class="sop-p11-card sop-export-card" aria-label="تصدير الخطاب الأكاديمي">
          <div class="sop-p11-head">
            <div>
              <h3>📤 التصدير الأكاديمي القياسي (Word .docx / PDF / نص)</h3>
              <p>تنسيق جاهز للرفع المباشر على بوابات الجامعات (هوامش 1 بوصة، تباعد 1.15، عمل محلي 100% بدون سيرفر).</p>
            </div>
          </div>

          <div class="sop-export-controls-grid">
            <div class="af-field">
              <label for="sop-export-font">الخط الأكاديمي (Font)</label>
              <select id="sop-export-font" class="af-select">
                <option value="Times New Roman" ${panelState.fontFamily === 'Times New Roman' ? 'selected' : ''}>Times New Roman (الأكاديمي القياسي)</option>
                <option value="Arial" ${panelState.fontFamily === 'Arial' ? 'selected' : ''}>Arial (الحديث / الأوروبي)</option>
                <option value="Calibri" ${panelState.fontFamily === 'Calibri' ? 'selected' : ''}>Calibri (المتوازن)</option>
              </select>
            </div>

            <div class="af-field">
              <label for="sop-export-applicant-name">الاسم الكامل للترويسة (اختياري)</label>
              <input
                type="text"
                id="sop-export-applicant-name"
                class="af-select"
                dir="auto"
                placeholder="مثال: Youssef Ahmed Hassan"
                value="${escapeHtml(panelState.applicantName)}"
              />
            </div>

            <div class="sop-export-check-wrap">
              <label class="wf-check-row">
                <input type="checkbox" id="sop-export-formal-header" ${panelState.includeFormalHeader ? 'checked' : ''} />
                <span>إضافة ترويسة خطاب رسمي (LOM / LOI)</span>
              </label>
            </div>
          </div>

          <div class="sop-export-actions-row">
            <button
              type="button"
              class="btn btn-primary btn-sm"
              id="sop-export-docx-btn"
              ${hasDraft ? '' : 'disabled'}
              title="${hasDraft ? 'تحميل ملف Word حقيقي (.docx) منسق أكاديمياً' : 'اكتب أو الصق مسودة أولاً لتفعيل التصدير'}"
            >
              📄 تحميل Word (.docx)
            </button>
            <button
              type="button"
              class="btn btn-secondary btn-sm"
              id="sop-export-pdf-btn"
              ${hasDraft ? '' : 'disabled'}
              title="${hasDraft ? 'طباعة أو حفظ نسخة PDF أكاديمية نظيفة' : 'اكتب أو الصق مسودة أولاً لتفعيل الطباعة'}"
            >
              🖨️ طباعة / حفظ PDF أكاديمي
            </button>
            <button
              type="button"
              class="btn btn-ghost btn-sm"
              id="sop-export-txt-btn"
              ${hasDraft ? '' : 'disabled'}
              title="${hasDraft ? 'تحميل نسخة نصية نظيفة (.txt)' : 'اكتب أو الصق مسودة أولاً لتفعيل التحميل'}"
            >
              📝 تحميل نص (.txt)
            </button>
          </div>
        </div>

        <!-- 2. Live Quality & Red-Flag Rubric Inspector Card -->
        <div class="sop-p11-card sop-rubric-card" aria-label="فاحص جودة الخطاب وكاشف الـ Red Flags">
          <div class="sop-p11-head">
            <div>
              <h3>🛡️ فاحص جودة الخطاب وكاشف الـ Red Flags (معايير القبول العالمية)</h3>
              <p>تقييم حي من 100 نقطة وفق قواعد <span class="ltr-text">MIT CommKit / WriteIvy / DAAD</span> + كشف مباشر للكليشيهات والـ <span class="ltr-text">[INSERT]</span>.</p>
            </div>
            <div class="sop-sample-btns">
              <button type="button" class="btn btn-ghost btn-sm sop-weak-demo-btn" id="sop-test-weak-draft-btn">
                🧪 اختبار بمسودة ضعيفة (بها Red Flags)
              </button>
              <button type="button" class="btn btn-secondary btn-sm sop-strong-demo-btn" id="sop-test-strong-draft-btn">
                ✨ اختبار بمسودة هندسية قوية
              </button>
            </div>
          </div>

          <div id="sop-rubric-dynamic-region"></div>
        </div>
      </div>
    `;

    bindShellEvents();
    runRubricAndUpdateRegion();
  }

  function updateExportButtonsDisabled(hasDraft) {
    ['sop-export-docx-btn', 'sop-export-pdf-btn', 'sop-export-txt-btn'].forEach((id) => {
      const btn = document.getElementById(id);
      if (btn) btn.disabled = !hasDraft;
    });
  }

  function runRubricAndUpdateRegion() {
    const Rubric = getRubric();
    const ctx = panelState.context;
    const region = document.getElementById('sop-rubric-dynamic-region');
    if (!Rubric || !ctx || !region) return;

    const evaluation = Rubric.evaluateLetterDraft(
      ctx.draftText,
      {
        docType: ctx.docType,
        targetWordLimit: ctx.targetWordLimit,
        degreeLevel: ctx.degreeLevel,
        scholarshipNameEn: ctx.scholarshipNameEn,
        scholarshipNameAr: ctx.scholarshipNameAr,
        programName: ctx.programName,
        professorsOrLabs: ctx.professorsOrLabs,
        applicantName: panelState.applicantName,
      },
      ctx.writingStandards
    );

    panelState.lastEvaluation = evaluation;
    updateExportButtonsDisabled(!evaluation.isEmpty);
    region.innerHTML = renderRubricBodyHtml(evaluation);

    // Wire "🔎 حدد في المحرر" buttons inside the newly rendered rubric body
    region.querySelectorAll('[data-highlight-start]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectRangeInEditor(btn.dataset.highlightStart, btn.dataset.highlightEnd);
      });
    });
  }

  function bindShellEvents() {
    const Exporter = getExporter();
    const Rubric = getRubric();

    document.getElementById('sop-export-font')?.addEventListener('change', (e) => {
      panelState.fontFamily = e.target.value;
      writeExportPrefs({ fontFamily: panelState.fontFamily });
    });

    document.getElementById('sop-export-applicant-name')?.addEventListener('input', (e) => {
      panelState.applicantName = e.target.value;
      panelState.context?.saveApplicantName?.(panelState.applicantName);
    });

    document.getElementById('sop-export-formal-header')?.addEventListener('change', (e) => {
      panelState.includeFormalHeader = Boolean(e.target.checked);
      panelState.userToggledHeader = true;
    });

    document.getElementById('sop-export-docx-btn')?.addEventListener('click', () => {
      if (!Exporter || !panelState.context?.draftText?.trim()) return;
      try {
        const opts = buildExportOptions();
        const res = Exporter.downloadDocx(opts);
        const warn =
          panelState.lastEvaluation?.placeholderCount > 0
            ? ` — تنبيه: استبدل خانات [INSERT] (${panelState.lastEvaluation.placeholderCount}) قبل الإرسال!`
            : '';
        panelState.context?.showToast?.(`تم تحميل ملف Word الأكاديمي (${res.filename}) 📄${warn}`);
      } catch (err) {
        console.error('DOCX export error:', err);
        panelState.context?.showToast?.('تعذر إنشاء ملف Word — جرّب النسخ أو التحميل النصي.');
      }
    });

    document.getElementById('sop-export-pdf-btn')?.addEventListener('click', () => {
      if (!Exporter || !panelState.context?.draftText?.trim()) return;
      try {
        const opts = buildExportOptions();
        const res = Exporter.exportPrintPdf(opts);
        if (res.ok) {
          panelState.context?.showToast?.('تم تجهيز نسخة PDF الأكاديمية للطباعة والحفظ 🖨️');
        } else {
          panelState.context?.showToast?.('المتصفح منع نافذة الطباعة — جرّب تحميل Word (.docx) مباشرة.');
        }
      } catch (err) {
        console.error('Print PDF export error:', err);
        panelState.context?.showToast?.('تعذر فتح معاينة الطباعة — جرّب تحميل ملف Word (.docx).');
      }
    });

    document.getElementById('sop-export-txt-btn')?.addEventListener('click', () => {
      if (!Exporter || !panelState.context?.draftText?.trim()) return;
      try {
        const opts = buildExportOptions();
        const res = Exporter.downloadPlainText(opts.draftText, null, opts);
        panelState.context?.showToast?.(`تم تحميل الملف النصي (${res.filename}) 📝`);
      } catch (err) {
        console.error('TXT export error:', err);
        panelState.context?.showToast?.('تعذر تحميل الملف النصي.');
      }
    });

    // Sample Quick-Test Buttons
    document.getElementById('sop-test-weak-draft-btn')?.addEventListener('click', () => {
      if (!Rubric || !panelState.context?.setDraftText) return;
      const sample = Rubric.buildWeakSampleDraft(panelState.context);
      panelState.context.setDraftText(sample);
      panelState.context.showToast?.('تم إدراج مسودة ضعيفة للاختبار — راجع الـ Red Flags وخانات [INSERT] بالأسفل 🧪');
    });

    document.getElementById('sop-test-strong-draft-btn')?.addEventListener('click', () => {
      if (!Rubric || !panelState.context?.setDraftText) return;
      const sample = Rubric.buildStrongSampleDraft(panelState.context);
      panelState.context.setDraftText(sample);
      panelState.context.showToast?.('تم إدراج مسودة هندسية قوية مخصصة للجامعة المختارة ✨');
    });
  }

  /* ==========================================================================
     Public Mount API
     ========================================================================== */

  const ScholarshipsSOPToolsUI = {
    mount(slotEl, context) {
      if (!slotEl || !context) return;

      const prefs = readExportPrefs();
      if (prefs.fontFamily) panelState.fontFamily = prefs.fontFamily;

      const storedName = context.getApplicantName ? context.getApplicantName() : '';
      if (storedName && !panelState.applicantName) {
        panelState.applicantName = storedName;
      }

      // Auto-sync Formal Header toggle when switching document type
      if (panelState.lastDocType !== context.docType) {
        panelState.includeFormalHeader = defaultFormalHeaderForDoc(context.docType);
        panelState.userToggledHeader = false;
        panelState.lastDocType = context.docType;
      }

      panelState.slotEl = slotEl;
      panelState.context = context;

      renderFullShell();

      // React live (debounced ~250ms) to sop:draft-updated events emitted by sop_studio.js
      if (!slotEl.dataset.phase11Bound) {
        slotEl.dataset.phase11Bound = 'true';
        slotEl.addEventListener('sop:draft-updated', (ev) => {
          const detail = ev.detail || {};
          panelState.context = {
            ...panelState.context,
            ...detail,
          };
          clearTimeout(panelState.debounceTimer);
          panelState.debounceTimer = setTimeout(() => {
            runRubricAndUpdateRegion();
          }, 250);
        });
      }
    },

    getLastEvaluation() {
      return panelState.lastEvaluation;
    },
  };

  root.ScholarshipsSOPToolsUI = ScholarshipsSOPToolsUI;
}(typeof window !== 'undefined' ? window : globalThis));
