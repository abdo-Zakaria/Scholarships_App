/**
 * sop_exporter.js — Pure Zero-Dependency OOXML (.docx) + Print-Ready Academic PDF + (.txt) Exporter (Phase 11)
 *
 * 100% offline-proof, client-side, zero external CDN or npm dependencies.
 * Generates genuine PKZIP-packaged Office Open XML (.docx) documents with valid CRC-32 checksums,
 * [Content_Types].xml, _rels/.rels, word/_rels/document.xml.rels, word/styles.xml, and word/document.xml.
 *
 * Works identically in:
 *   - Browser (<script src="./js/sop_exporter.js" defer> -> window.ScholarshipsSOPExporter)
 *   - Node.js (require('../docs/js/sop_exporter.js'))
 */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ScholarshipsSOPExporter = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ==========================================================================
     CRC-32 Table & Pure-JS PKZIP Builder (Store Method 0 — Universal Word/LibreOffice Support)
     ========================================================================== */

  const CRC32_TABLE = (function buildCrcTable() {
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i += 1) {
      let c = i;
      for (let k = 0; k < 8; k += 1) {
        c = (c & 1) !== 0 ? (0xedb88320 ^ (c >>> 1)) >>> 0 : c >>> 1;
      }
      table[i] = c >>> 0;
    }
    return table;
  }());

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i += 1) {
      crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function encodeUtf8(str) {
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(String(str || ''));
    }
    // Fallback for environments without TextEncoder
    const utf8 = unescape(encodeURIComponent(String(str || '')));
    const arr = new Uint8Array(utf8.length);
    for (let i = 0; i < utf8.length; i += 1) {
      arr[i] = utf8.charCodeAt(i);
    }
    return arr;
  }

  function dosDateTime(dateObj) {
    const d = dateObj instanceof Date ? dateObj : new Date();
    const year = Math.max(1980, d.getFullYear());
    const dosTime =
      ((d.getHours() & 0x1f) << 11) |
      ((d.getMinutes() & 0x3f) << 5) |
      ((Math.floor(d.getSeconds() / 2)) & 0x1f);
    const dosDate =
      (((year - 1980) & 0x7f) << 9) |
      (((d.getMonth() + 1) & 0x0f) << 5) |
      (d.getDate() & 0x1f);
    return { dosTime, dosDate };
  }

  function buildZipStore(entries) {
    // entries: [{ name: 'word/document.xml', content: string | Uint8Array }]
    const now = dosDateTime(new Date());
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (const entry of entries) {
      const nameBytes = encodeUtf8(entry.name);
      const dataBytes =
        entry.content instanceof Uint8Array ? entry.content : encodeUtf8(entry.content);
      const checksum = crc32(dataBytes);
      const size = dataBytes.length;

      // Local File Header (30 bytes + nameBytes)
      const localHeader = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(localHeader.buffer);
      lv.setUint32(0, 0x04034b50, true); // Local file header signature
      lv.setUint16(4, 20, true);         // Version needed to extract (2.0)
      lv.setUint16(6, 0x0800, true);     // General purpose bit flag (UTF-8)
      lv.setUint16(8, 0, true);          // Compression method: 0 (store)
      lv.setUint16(10, now.dosTime, true);
      lv.setUint16(12, now.dosDate, true);
      lv.setUint32(14, checksum, true);
      lv.setUint32(18, size, true);      // Compressed size
      lv.setUint32(22, size, true);      // Uncompressed size
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);         // Extra field length
      localHeader.set(nameBytes, 30);

      localParts.push(localHeader, dataBytes);

      // Central Directory Header (46 bytes + nameBytes)
      const centralHeader = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(centralHeader.buffer);
      cv.setUint32(0, 0x02014b50, true); // Central file header signature
      cv.setUint16(4, 20, true);         // Version made by
      cv.setUint16(6, 20, true);         // Version needed to extract
      cv.setUint16(8, 0x0800, true);     // UTF-8 flag
      cv.setUint16(10, 0, true);         // Compression method: 0 (store)
      cv.setUint16(12, now.dosTime, true);
      cv.setUint16(14, now.dosDate, true);
      cv.setUint32(16, checksum, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);         // Extra length
      cv.setUint16(32, 0, true);         // Comment length
      cv.setUint16(34, 0, true);         // Disk number start
      cv.setUint16(36, 0, true);         // Internal file attrs
      cv.setUint32(38, 0, true);         // External file attrs
      cv.setUint32(42, offset, true);    // Relative offset of local header
      centralHeader.set(nameBytes, 46);

      centralParts.push(centralHeader);
      offset += localHeader.length + dataBytes.length;
    }

    const centralOffset = offset;
    let centralSize = 0;
    for (const c of centralParts) centralSize += c.length;

    // End of Central Directory Record (22 bytes)
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true); // EOCD signature
    ev.setUint16(4, 0, true);          // Number of this disk
    ev.setUint16(6, 0, true);          // Disk where central directory starts
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, centralOffset, true);
    ev.setUint16(20, 0, true);         // ZIP file comment length

    const totalLen = centralOffset + centralSize + eocd.length;
    const out = new Uint8Array(totalLen);
    let pos = 0;
    for (const part of localParts) {
      out.set(part, pos);
      pos += part.length;
    }
    for (const part of centralParts) {
      out.set(part, pos);
      pos += part.length;
    }
    out.set(eocd, pos);
    return out;
  }

  /* ==========================================================================
     XML / HTML Escaping & Formatting Helpers
     ========================================================================== */

  function sanitizeXmlText(str) {
    // Remove illegal XML 1.0 control characters while preserving \t, \n, \r
    return String(str || '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '');
  }

  function escapeXml(str) {
    return sanitizeXmlText(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function normalizeFontFamily(fontFamily) {
    const allowed = ['Times New Roman', 'Arial', 'Calibri', 'Georgia'];
    return allowed.includes(fontFamily) ? fontFamily : 'Times New Roman';
  }

  function splitParagraphs(draftText) {
    return String(draftText || '')
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .trim()
      .split(/\n\s*\n+/)
      .map((p) => p.trim())
      .filter(Boolean);
  }

  function formatAcademicDate() {
    try {
      return new Intl.DateTimeFormat('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }).format(new Date());
    } catch {
      return new Date().toISOString().slice(0, 10);
    }
  }

  function suggestFilename(options, ext) {
    const opts = options || {};
    const docTag = String(opts.docShortCode || opts.docType || 'SOP')
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_');
    const rawUniv = String(opts.universityNameEn || '')
      .split('—')[0]
      .replace(/custom target.*/i, '')
      .trim();
    const cleanUniv = rawUniv
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Za-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32);

    const base = cleanUniv ? `${cleanUniv}_${docTag}_Draft` : `Academic_${docTag}_Draft`;
    const cleanExt = String(ext || 'docx').replace(/^\.+/, '');
    return `${base}.${cleanExt}`;
  }

  /* ==========================================================================
     1. Pure-JS OOXML (.docx) Generator
     ========================================================================== */

  function buildParagraphXml(textBlock, extraOpts) {
    const o = extraOpts || {};
    const lines = String(textBlock || '').split('\n');
    const pPrParts = [];

    if (o.styleId) {
      pPrParts.push(`<w:pStyle w:val="${escapeXml(o.styleId)}"/>`);
    }
    if (o.bottomBorder) {
      pPrParts.push('<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="6" w:color="CBD5E1"/></w:pBdr>');
    }
    if (o.spaceBefore !== undefined || o.spaceAfter !== undefined || o.line !== undefined) {
      const attrs = [];
      if (o.spaceBefore !== undefined) attrs.push(`w:before="${o.spaceBefore}"`);
      if (o.spaceAfter !== undefined) attrs.push(`w:after="${o.spaceAfter}"`);
      if (o.line !== undefined) attrs.push(`w:line="${o.line}" w:lineRule="auto"`);
      pPrParts.push(`<w:spacing ${attrs.join(' ')}/>`);
    }
    if (o.align) {
      pPrParts.push(`<w:jc w:val="${escapeXml(o.align)}"/>`);
    }

    const pPr = pPrParts.length > 0 ? `<w:pPr>${pPrParts.join('')}</w:pPr>` : '';

    const rPrParts = [];
    if (o.bold) rPrParts.push('<w:b/>');
    if (o.italic) rPrParts.push('<w:i/>');
    if (o.color) rPrParts.push(`<w:color w:val="${escapeXml(o.color)}"/>`);
    if (o.sizeHalfPt) {
      rPrParts.push(`<w:sz w:val="${o.sizeHalfPt}"/><w:szCs w:val="${o.sizeHalfPt}"/>`);
    }
    const rPr = rPrParts.length > 0 ? `<w:rPr>${rPrParts.join('')}</w:rPr>` : '';

    const runs = lines
      .map((line, idx) => {
        const br = idx > 0 ? '<w:br/>' : '';
        return `<w:r>${rPr}${br}<w:t xml:space="preserve">${escapeXml(line)}</w:t></w:r>`;
      })
      .join('');

    return `<w:p>${pPr}${runs}</w:p>`;
  }

  function buildDocxUint8Array(options) {
    const opts = options || {};
    const fontFamily = normalizeFontFamily(opts.fontFamily);
    const fontSizePt = Number(opts.fontSizePt) || 11.5;
    const halfPoints = Math.round(fontSizePt * 2);
    const lineSpacing = Number(opts.lineSpacing) || 1.15;
    const lineTwips = Math.round(lineSpacing * 240); // 1.15 -> 276

    const docTitleEn = String(opts.docTitleEn || 'Statement of Purpose').trim();
    const applicantName = String(opts.applicantName || '').trim();
    const applicantEmail = String(opts.applicantEmail || '').trim();
    const universityNameEn = String(opts.universityNameEn || '')
      .replace(/custom target.*/i, '')
      .trim();
    const programName = String(opts.programName || '').trim();
    const includeFormalHeader = Boolean(opts.includeFormalHeader);
    const paragraphs = splitParagraphs(opts.draftText || '');

    const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`;

    const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

    const docRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

    const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="${escapeXml(fontFamily)}" w:hAnsi="${escapeXml(fontFamily)}" w:cs="${escapeXml(fontFamily)}"/>
        <w:sz w:val="${halfPoints}"/>
        <w:szCs w:val="${halfPoints}"/>
        <w:color w:val="111827"/>
        <w:lang w:val="en-US"/>
      </w:rPr>
    </w:rPrDefault>
    <w:pPrDefault>
      <w:pPr>
        <w:spacing w:after="140" w:line="${lineTwips}" w:lineRule="auto"/>
      </w:pPr>
    </w:pPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:qFormat/>
    <w:pPr>
      <w:spacing w:after="140" w:line="${lineTwips}" w:lineRule="auto"/>
    </w:pPr>
    <w:rPr>
      <w:rFonts w:ascii="${escapeXml(fontFamily)}" w:hAnsi="${escapeXml(fontFamily)}" w:cs="${escapeXml(fontFamily)}"/>
      <w:sz w:val="${halfPoints}"/>
      <w:szCs w:val="${halfPoints}"/>
      <w:color w:val="111827"/>
    </w:rPr>
  </w:style>
</w:styles>`;

    const bodyBlocks = [];

    // Header Block (Formal European Letter vs Clean Academic Essay Title)
    if (includeFormalHeader) {
      if (applicantName) {
        bodyBlocks.push(
          buildParagraphXml(applicantName, {
            bold: true,
            sizeHalfPt: Math.round((fontSizePt + 1.5) * 2),
            color: '0F172A',
            spaceAfter: 40,
          })
        );
      }
      if (applicantEmail) {
        bodyBlocks.push(
          buildParagraphXml(applicantEmail, {
            sizeHalfPt: Math.round((fontSizePt - 1) * 2),
            color: '475569',
            spaceAfter: 80,
          })
        );
      }
      bodyBlocks.push(
        buildParagraphXml(formatAcademicDate(), {
          sizeHalfPt: Math.round((fontSizePt - 0.5) * 2),
          color: '475569',
          spaceAfter: 120,
        })
      );
      const recipientLines = ['Admissions Committee'];
      if (universityNameEn) recipientLines.push(universityNameEn);
      if (programName) recipientLines.push(programName);
      bodyBlocks.push(
        buildParagraphXml(recipientLines.join('\n'), {
          sizeHalfPt: Math.round((fontSizePt - 0.5) * 2),
          color: '1E293B',
          spaceAfter: 180,
          bottomBorder: true,
        })
      );
    } else if (opts.docType !== 'cold_email') {
      // Standard Academic Statement Header (SOP / Personal Statement / Research Proposal)
      bodyBlocks.push(
        buildParagraphXml(docTitleEn, {
          bold: true,
          sizeHalfPt: Math.round((fontSizePt + 3) * 2),
          color: '0F172A',
          spaceAfter: 60,
        })
      );
      const metaParts = [];
      if (applicantName) metaParts.push(applicantName);
      if (universityNameEn) metaParts.push(universityNameEn);
      if (programName) metaParts.push(programName);
      if (metaParts.length > 0) {
        bodyBlocks.push(
          buildParagraphXml(metaParts.join('  |  '), {
            sizeHalfPt: Math.round((fontSizePt - 1) * 2),
            color: '475569',
            spaceAfter: 200,
            bottomBorder: true,
          })
        );
      }
    }

    // Body Paragraphs
    for (const para of paragraphs) {
      const isHeading =
        para.length <= 120 &&
        !para.includes('\n') &&
        (/^\d+\.\s+[A-Z]/.test(para) || /^Subject:/i.test(para));

      bodyBlocks.push(
        buildParagraphXml(para, {
          bold: isHeading,
          spaceBefore: isHeading ? 120 : 0,
          spaceAfter: isHeading ? 80 : 140,
          line: lineTwips,
          align: isHeading || opts.docType === 'cold_email' ? 'left' : 'both',
        })
      );
    }

    const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${bodyBlocks.join('\n    ')}
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;

    return buildZipStore([
      { name: '[Content_Types].xml', content: contentTypesXml },
      { name: '_rels/.rels', content: rootRelsXml },
      { name: 'word/_rels/document.xml.rels', content: docRelsXml },
      { name: 'word/styles.xml', content: stylesXml },
      { name: 'word/document.xml', content: documentXml },
    ]);
  }

  function downloadDocx(options, filename) {
    if (typeof document === 'undefined' || typeof Blob === 'undefined') {
      throw new Error('Browser DOM unavailable for downloadDocx');
    }
    const bytes = buildDocxUint8Array(options);
    const fname = filename || suggestFilename(options, 'docx');
    const blob = new Blob([bytes], {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fname;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1000);
    return { filename: fname, byteLength: bytes.length };
  }

  /* ==========================================================================
     2. Print-Ready Academic PDF Document Builder & Isolated Iframe Printer
     ========================================================================== */

  function buildPrintHtml(options) {
    const opts = options || {};
    const fontFamily = normalizeFontFamily(opts.fontFamily);
    const fontCss =
      fontFamily === 'Times New Roman'
        ? '"Times New Roman", Times, Georgia, serif'
        : fontFamily === 'Georgia'
          ? 'Georgia, "Times New Roman", serif'
          : `"${fontFamily}", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    const fontSizePt = Number(opts.fontSizePt) || 11.5;
    const docTitleEn = String(opts.docTitleEn || 'Statement of Purpose').trim();
    const applicantName = String(opts.applicantName || '').trim();
    const universityNameEn = String(opts.universityNameEn || '')
      .replace(/custom target.*/i, '')
      .trim();
    const programName = String(opts.programName || '').trim();
    const includeFormalHeader = Boolean(opts.includeFormalHeader);
    const paragraphs = splitParagraphs(opts.draftText || '');

    let headerHtml = '';
    if (includeFormalHeader) {
      headerHtml = `
        <header class="formal-header">
          ${applicantName ? `<div class="applicant-name">${escapeHtml(applicantName)}</div>` : ''}
          <div class="meta-line">${escapeHtml(formatAcademicDate())}</div>
          <div class="recipient-block">
            <div>Admissions Committee</div>
            ${universityNameEn ? `<div>${escapeHtml(universityNameEn)}</div>` : ''}
            ${programName ? `<div>${escapeHtml(programName)}</div>` : ''}
          </div>
        </header>
      `;
    } else if (opts.docType !== 'cold_email') {
      const subParts = [applicantName, universityNameEn, programName].filter(Boolean);
      headerHtml = `
        <header class="academic-header">
          <h1>${escapeHtml(docTitleEn)}</h1>
          ${subParts.length > 0 ? `<div class="meta-line">${escapeHtml(subParts.join('  |  '))}</div>` : ''}
        </header>
      `;
    }

    const bodyHtml = paragraphs
      .map((para) => {
        const isHeading =
          para.length <= 120 &&
          !para.includes('\n') &&
          (/^\d+\.\s+[A-Z]/.test(para) || /^Subject:/i.test(para));
        const safe = escapeHtml(para).replace(/\n/g, '<br/>');
        return isHeading ? `<h2>${safe}</h2>` : `<p>${safe}</p>`;
      })
      .join('\n');

    return `<!DOCTYPE html>
<html lang="en" dir="ltr">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(docTitleEn)}${applicantName ? ` — ${escapeHtml(applicantName)}` : ''}</title>
  <style>
    @page {
      size: A4;
      margin: 1in;
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #111827;
      font-family: ${fontCss};
      font-size: ${fontSizePt}pt;
      line-height: 1.38;
      -webkit-print-color-adjust: exact;
    }
    .sheet {
      max-width: 720px;
      margin: 0 auto;
      padding: 0;
    }
    .academic-header, .formal-header {
      border-bottom: 1px solid #cbd5e1;
      padding-bottom: 10pt;
      margin-bottom: 16pt;
    }
    .academic-header h1 {
      margin: 0 0 4pt;
      font-size: ${fontSizePt + 3}pt;
      font-weight: 700;
      color: #0f172a;
    }
    .applicant-name {
      font-size: ${fontSizePt + 1.5}pt;
      font-weight: 700;
      color: #0f172a;
      margin-bottom: 3pt;
    }
    .meta-line {
      font-size: ${Math.max(9.5, fontSizePt - 1)}pt;
      color: #475569;
    }
    .recipient-block {
      margin-top: 10pt;
      font-size: ${Math.max(10, fontSizePt - 0.5)}pt;
      color: #1e293b;
      line-height: 1.35;
    }
    h2 {
      margin: 14pt 0 6pt;
      font-size: ${fontSizePt + 0.5}pt;
      font-weight: 700;
      color: #0f172a;
      page-break-after: avoid;
    }
    p {
      margin: 0 0 10pt;
      text-align: ${opts.docType === 'cold_email' ? 'left' : 'justify'};
      orphans: 3;
      widows: 3;
    }
  </style>
</head>
<body>
  <article class="sheet">
    ${headerHtml}
    ${bodyHtml}
  </article>
</body>
</html>`;
  }

  function exportPrintPdf(options) {
    if (typeof document === 'undefined') {
      throw new Error('Browser DOM unavailable for exportPrintPdf');
    }
    const html = buildPrintHtml(options);

    // Isolated hidden iframe avoids popup blockers cleanly
    const existing = document.getElementById('sop-academic-print-frame');
    if (existing) existing.remove();

    const iframe = document.createElement('iframe');
    iframe.id = 'sop-academic-print-frame';
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.visibility = 'hidden';
    document.body.appendChild(iframe);

    const frameDoc = iframe.contentWindow?.document;
    if (frameDoc) {
      frameDoc.open();
      frameDoc.write(html);
      frameDoc.close();

      const triggerPrint = () => {
        try {
          iframe.contentWindow.focus();
          iframe.contentWindow.print();
        } catch {
          // Graceful fallback to popup window if iframe print is disallowed
          const win = window.open('', '_blank', 'width=820,height=920');
          if (win) {
            win.document.open();
            win.document.write(html);
            win.document.close();
            win.focus();
            win.print();
          }
        }
      };

      setTimeout(triggerPrint, 80);
      return { ok: true, mode: 'iframe' };
    }

    // Fallback if iframe document is blocked
    const win = window.open('', '_blank', 'width=820,height=920');
    if (win) {
      win.document.open();
      win.document.write(html);
      win.document.close();
      win.focus();
      win.print();
      return { ok: true, mode: 'popup' };
    }
    return { ok: false, mode: 'blocked' };
  }

  /* ==========================================================================
     3. Clean UTF-8 Plain Text (.txt) Downloader
     ========================================================================== */

  function downloadPlainText(draftText, filename, options) {
    if (typeof document === 'undefined' || typeof Blob === 'undefined') {
      throw new Error('Browser DOM unavailable for downloadPlainText');
    }
    const fname = filename || suggestFilename(options || {}, 'txt');
    const content = String(draftText || '').replace(/\r\n/g, '\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fname;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1000);
    return { filename: fname, byteLength: encodeUtf8(content).length };
  }

  return {
    crc32,
    suggestFilename,
    buildDocxUint8Array,
    downloadDocx,
    buildPrintHtml,
    exportPrintPdf,
    downloadPlainText,
  };
}));
