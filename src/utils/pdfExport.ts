/**
 * PDF export helpers plus real CV text extraction:
 * PDF via pdfjs-dist, DOCX via mammoth, TXT/MD directly. Legacy .doc is rejected.
 * Extraction failure throws a clear error; sample text is never substituted.
 */

import { CVBuilderData, CVTemplateId, EnhancedCVResult, InterviewReport } from '../types';
import {
  categorizeSkills,
  CV_SECTION_LABELS,
  normalizeBuilderData,
  normalizeCVSectionOrder,
  type CVBuilderSectionId,
} from '../shared/cvAnalysis';

export const MAX_CV_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB limit for security & performance

function escapePdfText(input: string): string {
  return input
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapLines(text: string, maxChars = 84): string[] {
  const clean = text.replace(/\r/g, '');
  const paragraphs = clean.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    if (!para.trim()) {
      lines.push('');
      continue;
    }
    const words = para.trim().split(/\s+/);
    let current = '';
    for (const word of words) {
      if ((current + ' ' + word).trim().length <= maxChars) {
        current = (current + ' ' + word).trim();
      } else {
        if (current) lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

export interface PdfSection {
  heading?: string;
  lines: string[];
}

export interface CVTemplateStyle {
  label: string;
  description: string;
  headingColor: string;
  titleColor: string;
  ruleColor: string | null;
  ruleWidth: number;
  font: 'sans' | 'serif' | 'mono';
  margin: number;
  titleSize: number;
  bodySize: number;
  centeredTitle: boolean;
  centeredHeadings: boolean;
  headingUppercase: boolean;
  headingPrefix: string;
}

/** Single source of truth for the 5 CV templates (PDF + preview labels). */
export const CV_TEMPLATE_STYLES: Record<CVTemplateId, CVTemplateStyle> = {
  modern: {
    label: 'Modern Emerald', description: 'Emerald header band, clean sans-serif, skill chips.',
    headingColor: '0.02 0.44 0.34', titleColor: '0.02 0.44 0.34', ruleColor: '0.02 0.44 0.34', ruleWidth: 1,
    font: 'sans', margin: 50, titleSize: 17, bodySize: 10,
    centeredTitle: false, centeredHeadings: false, headingUppercase: true, headingPrefix: '',
  },
  minimal: {
    label: 'Minimal', description: 'Plain white, thin rules, lots of white space.',
    headingColor: '0.20 0.25 0.33', titleColor: '0.07 0.09 0.15', ruleColor: '0.80 0.83 0.87', ruleWidth: 0.5,
    font: 'sans', margin: 64, titleSize: 15, bodySize: 10,
    centeredTitle: false, centeredHeadings: false, headingUppercase: true, headingPrefix: '',
  },
  executive: {
    label: 'Executive', description: 'Dark slate header, serif type, centred name.',
    headingColor: '0.07 0.09 0.15', titleColor: '0.07 0.09 0.15', ruleColor: '0.07 0.09 0.15', ruleWidth: 0.75,
    font: 'serif', margin: 56, titleSize: 18, bodySize: 10.5,
    centeredTitle: true, centeredHeadings: true, headingUppercase: true, headingPrefix: '',
  },
  technical: {
    label: 'Technical', description: 'Dark terminal-style header, monospace type, blue "> " headings.',
    headingColor: '0.02 0.35 0.55', titleColor: '0.05 0.10 0.20', ruleColor: '0.02 0.35 0.55', ruleWidth: 1,
    font: 'mono', margin: 44, titleSize: 16, bodySize: 9.5,
    centeredTitle: false, centeredHeadings: false, headingUppercase: false, headingPrefix: '> ',
  },
  graduate: {
    label: 'Graduate', description: 'Fresh teal and amber, centred name, education-friendly.',
    headingColor: '0.00 0.45 0.45', titleColor: '0.00 0.40 0.40', ruleColor: '0.96 0.62 0.04', ruleWidth: 1.5,
    font: 'sans', margin: 52, titleSize: 17, bodySize: 10,
    centeredTitle: true, centeredHeadings: false, headingUppercase: true, headingPrefix: '',
  },
};

export function downloadSimplePdf(
  filename: string,
  title: string,
  subtitle: string,
  sections: PdfSection[],
  options?: { template?: CVTemplateId }
): void {
  const template = options?.template ?? 'minimal';
  // Five visibly distinct templates (preview in CVScreen mirrors these):
  // modern = emerald sans, left aligned, emerald heading rules;
  // minimal = plain slate, wide margins, small title, thin grey rules;
  // executive = serif (Times), centred name/headings, dark slate;
  // technical = monospace (Courier), blue headings prefixed with "> ";
  // graduate = teal centred title, teal headings with amber rules.
  const style = CV_TEMPLATE_STYLES[template];
  const headingColor = style.headingColor;
  const titleColor = style.titleColor;
  const bodyColor = '0.15 0.18 0.24';
  const margin = style.margin;
  const mapFont = (f: 'F1' | 'F2'): string =>
    style.font === 'serif' ? (f === 'F2' ? 'F4' : 'F3')
      : style.font === 'mono' ? (f === 'F2' ? 'F6' : 'F5')
        : f;
  const widthFactor = style.font === 'mono' ? 0.6 : style.font === 'serif' ? 0.48 : 0.52;

  interface RenderRow {
    text: string;
    font: 'F1' | 'F2';
    size: number;
    lineHeight: number;
    color?: string;
    centered?: boolean;
    isHeading?: boolean;
  }

  const wrapWidth = style.font === 'mono' ? 78 : 86;
  const rows: RenderRow[] = [
    { text: title, font: 'F2', size: style.titleSize, lineHeight: style.titleSize + 7, color: titleColor, centered: style.centeredTitle },
  ];

  for (const subLine of wrapLines(subtitle, 92)) {
    rows.push({ text: subLine, font: 'F1', size: 9.5, lineHeight: 14, centered: style.centeredTitle });
  }
  rows.push({ text: '', font: 'F1', size: 10, lineHeight: 10 });

  for (const sec of sections) {
    if (sec.heading) {
      const headingText = style.headingUppercase ? sec.heading.toUpperCase() : sec.heading;
      rows.push({
        text: `${style.headingPrefix}${headingText}`,
        font: 'F2', size: 11, lineHeight: 20, color: headingColor,
        centered: style.centeredHeadings, isHeading: true,
      });
    }
    for (const rawLine of sec.lines) {
      const wrapped = wrapLines(rawLine, wrapWidth);
      for (const w of wrapped) {
        rows.push({ text: w, font: 'F1', size: style.bodySize, lineHeight: style.bodySize + 4 });
      }
    }
    rows.push({ text: '', font: 'F1', size: 10, lineHeight: 8 });
  }

  const pages: string[] = [];
  let y = 742;
  let ops: string[] = [];

  const flushPage = () => {
    if (ops.length > 0) {
      pages.push(ops.join('\n'));
      ops = [];
    }
    y = 742;
  };

  for (const row of rows) {
    if (y - row.lineHeight < 54) {
      flushPage();
    }
    if (row.text) {
      const approxWidth = row.text.length * row.size * widthFactor;
      const x = row.centered ? Math.max(margin, Math.round((612 - approxWidth) / 2)) : margin;
      ops.push(
        `BT ${row.color ?? bodyColor} rg /${mapFont(row.font)} ${row.size} Tf ${x} ${y} Td (${escapePdfText(row.text)}) Tj ET`
      );
      if (row.isHeading && style.ruleColor) {
        ops.push(
          `${style.ruleColor} RG ${style.ruleWidth} w ${margin} ${y - 4} m ${612 - margin} ${y - 4} l S`
        );
      }
    }
    y -= row.lineHeight;
  }
  flushPage();
  if (pages.length === 0) {
    pages.push('BT /F1 12 Tf 50 740 Td (Document) Tj ET');
  }

  const objects: string[] = [];
  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj');

  const firstPageObjNum = 9;
  const pageKids: string[] = [];
  for (let i = 0; i < pages.length; i++) {
    pageKids.push(`${firstPageObjNum + i * 2} 0 R`);
  }

  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageKids.join(' ')}] /Count ${pages.length} >>\nendobj`
  );
  objects.push('3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj');
  objects.push('4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj');
  objects.push('5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>\nendobj');
  objects.push('6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold >>\nendobj');
  objects.push('7 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj');
  objects.push('8 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold >>\nendobj');

  for (let i = 0; i < pages.length; i++) {
    const pageObjId = firstPageObjNum + i * 2;
    const contentObjId = pageObjId + 1;
    const stream = pages[i];
    objects.push(
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R /F4 6 0 R /F5 7 0 R /F6 8 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj`
    );
    objects.push(
      `${contentObjId} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj`
    );
  }

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj + '\n';
  }

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  const blob = new Blob([pdf], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function labelledLink(label: string, value?: string): string {
  const v = (value || '').trim();
  if (!v) return '';
  return v.toLowerCase().includes(label.toLowerCase().replace(' ', '')) || /^https?:\/\//i.test(v)
    ? v
    : `${label}: ${v}`;
}

/**
 * Build the PDF sections for a builder CV. Pure and unit-testable:
 * respects the user's sectionOrder and includes ONLY sections/fields the
 * user actually filled in — nothing is invented.
 */
export function buildBuilderCVSections(
  rawCv: CVBuilderData,
  targetRole: string
): { title: string; subtitle: string; sections: PdfSection[] } {
  const cv = normalizeBuilderData(rawCv);
  const subtitle = [
    cv.personal.email,
    cv.personal.phone,
    cv.personal.location,
    labelledLink('LinkedIn', cv.personal.linkedin),
    labelledLink('GitHub', cv.personal.github),
    cv.personal.website,
  ].filter((x) => x && x.trim()).join('  |  ');

  const byId: Partial<Record<CVBuilderSectionId, PdfSection>> = {};

  if (cv.personal.summary.trim()) {
    byId.summary = { heading: CV_SECTION_LABELS.summary, lines: [cv.personal.summary.trim()] };
  }

  const { technical, tools } = categorizeSkills(cv.skills);
  const skillLines: string[] = [];
  if (technical.length) skillLines.push(`Technical: ${technical.join('  |  ')}`);
  if (tools.length) skillLines.push(`Tools: ${tools.join('  |  ')}`);
  if (cv.additional?.softSkills.trim()) skillLines.push(`Soft skills: ${cv.additional.softSkills.trim()}`);
  if (cv.additional?.languages.trim()) skillLines.push(`Languages: ${cv.additional.languages.trim()}`);
  if (skillLines.length) byId.skills = { heading: CV_SECTION_LABELS.skills, lines: skillLines };

  const experience = cv.experience.filter((e) => e.role.trim() || e.company.trim());
  if (experience.length) {
    byId.experience = {
      heading: CV_SECTION_LABELS.experience,
      lines: experience.flatMap((exp) => [
        `${exp.role}${exp.company ? ` at ${exp.company}` : ''}${exp.period ? ` (${exp.period})` : ''}`,
        ...exp.highlights.split('\n').map((l) => l.trim()).filter(Boolean)
          .map((line) => `  - ${line.replace(/^[-•]\s*/, '')}`),
        '',
      ]),
    };
  }

  const projects = cv.projects.filter((proj) => proj.name.trim());
  if (projects.length) {
    byId.projects = {
      heading: CV_SECTION_LABELS.projects,
      lines: projects.flatMap((proj) => [
        `${proj.name}${proj.role?.trim() ? ` — ${proj.role.trim()}` : ''}${proj.techStack ? ` (${proj.techStack})` : ''}`,
        ...(proj.link?.trim() ? [`  ${proj.link.trim()}`] : []),
        ...(proj.outcome.trim() ? [`  - ${proj.outcome.trim()}`] : []),
        '',
      ]),
    };
  }

  const education = cv.education.filter((e) => e.school.trim() || e.degree.trim());
  if (education.length) {
    byId.education = {
      heading: CV_SECTION_LABELS.education,
      lines: education.flatMap((edu) => [
        `${edu.degree}${edu.field?.trim() ? ` in ${edu.field.trim()}` : ''}${edu.school ? ` - ${edu.school}` : ''}${edu.year ? ` (${edu.year})` : ''}`,
        ...(edu.achievements?.trim()
          ? edu.achievements.split('\n').map((l) => l.trim()).filter(Boolean)
              .map((line) => `  - ${line.replace(/^[-•]\s*/, '')}`)
          : []),
      ]),
    };
  }

  const certifications = (cv.certifications || []).filter((c) => c.name.trim());
  if (certifications.length) {
    byId.certifications = {
      heading: CV_SECTION_LABELS.certifications,
      lines: certifications.map(
        (c) => `${c.name.trim()}${c.issuer.trim() ? ` - ${c.issuer.trim()}` : ''}${c.year.trim() ? ` (${c.year.trim()})` : ''}`
      ),
    };
  }

  const additionalLines: string[] = [];
  const additionalFields: Array<[string, string]> = [
    ['Courses', cv.additional?.courses || ''],
    ['Awards', cv.additional?.awards || ''],
    ['Publications', cv.additional?.publications || ''],
    ['Volunteer work', cv.additional?.volunteer || ''],
  ];
  for (const [label, value] of additionalFields) {
    const items = value.split('\n').map((l) => l.trim()).filter(Boolean);
    if (items.length) additionalLines.push(`${label}:`, ...items.map((i) => `  - ${i.replace(/^[-•]\s*/, '')}`));
  }
  if (additionalLines.length) {
    byId.additional = { heading: CV_SECTION_LABELS.additional, lines: additionalLines };
  }

  const sections = normalizeCVSectionOrder(cv.sectionOrder)
    .map((id) => byId[id])
    .filter((sec): sec is PdfSection => Boolean(sec));

  return {
    title: `${cv.personal.fullName || 'Candidate'} - ${targetRole || 'Professional CV'}`,
    subtitle,
    sections,
  };
}

export function downloadBuilderCVPdf(
  cv: CVBuilderData,
  targetRole: string,
  template: CVTemplateId = 'modern'
): void {
  const { title, subtitle, sections } = buildBuilderCVSections(cv, targetRole);
  downloadSimplePdf(
    `${(cv.personal.fullName || 'Candidate').replace(/\s+/g, '_')}_CV.pdf`,
    title,
    subtitle,
    sections,
    { template }
  );
}

/** Sections for an (approved) enhanced CV; empty fields are omitted. */
export function buildEnhancedCVSections(enhanced: EnhancedCVResult): PdfSection[] {
  const sections: PdfSection[] = [];
  if (enhanced.enhancedSummary.trim()) {
    sections.push({ heading: 'Professional Summary', lines: [enhanced.enhancedSummary.trim()] });
  }
  if (enhanced.enhancedSkills.length) {
    sections.push({ heading: 'Aligned Skills', lines: [enhanced.enhancedSkills.join('  |  ')] });
  }
  if (enhanced.enhancedExperience.length) {
    sections.push({
      heading: 'Highlighted Experience & Impact',
      lines: enhanced.enhancedExperience.map((item) => `- ${item}`),
    });
  }
  return sections;
}

export function downloadEnhancedCVPdf(
  enhanced: EnhancedCVResult,
  targetRole: string,
  template: CVTemplateId = 'minimal'
): void {
  downloadSimplePdf(
    `${(enhanced.candidateName || 'Candidate').replace(/\s+/g, '_')}_Enhanced_CV.pdf`,
    `${enhanced.candidateName || 'Candidate'} - ${targetRole}`,
    enhanced.contactLine,
    buildEnhancedCVSections(enhanced),
    { template }
  );
}

export function downloadInterviewReportPdf(report: InterviewReport): void {
  const analyticsOnly = report.evaluationSource === 'local-estimate';
  const roundText = report.round
    ? report.round === 'Full' ? 'Full mock interview' : `${report.round} round`
    : 'Mock interview';
  const interviewerText = report.interviewerName
    ? `  |  AI practice interviewer: ${report.interviewerName}${report.interviewerRole ? ` (${report.interviewerRole})` : ''}`
    : '';
  const sourceText = analyticsOnly
    ? 'AI feedback unavailable - measured analytics only, no score assigned'
    : report.evaluationSource === 'demo'
      ? 'Demo report (fictional sample data)'
      : 'AI evaluation based on the candidate answers below';
  downloadSimplePdf(
    `Interview_Report_${report.jobTitle.replace(/\s+/g, '_')}.pdf`,
    `Mock Interview Report: ${report.jobTitle}`,
    `${roundText}  |  Company: ${report.company}  |  Difficulty: ${report.mode}${interviewerText}  |  Date: ${report.createdAt}  |  ${sourceText}` +
      (analyticsOnly
        ? '  |  Overall score: not scored  |  Practice readiness: not scored'
        : `  |  Overall Score: ${report.overallScore}/100  |  Practice Readiness: ${report.practiceReadinessScore}% (${report.readinessLabel})`),
    [
      {
        heading: analyticsOnly ? 'Measured Analytics Summary (No Scores)' : 'Executive Summary',
        lines: [
          report.overallSummary,
          ...(analyticsOnly
            ? ['No score, readiness percentage or sample answer was invented for this session. Retry AI evaluation in Pathway to score these exact answers.']
            : [
                'Practice readiness formula: 80% mean per-question rubric score + 20% measured delivery (pace, filler words, answer length, completion). It is a practice preparation estimate only, not a hiring or passing probability.',
                'Scale anchors: 0-39 insufficient/weak evidence, 40-59 developing, 60-74 adequate, 75-89 strong, 90-100 excellent.',
              ]),
        ],
      },
      ...(analyticsOnly
        ? []
        : [{
            heading: '5-Dimension Rubric Breakdown',
            lines: [
              `Relevance: ${report.rubric.relevance}/100  |  Clarity: ${report.rubric.clarity}/100  |  Structure: ${report.rubric.structure}/100  |  Delivery confidence (measured pace/fillers/completion only): ${report.rubric.confidence}/100  |  Examples: ${report.rubric.examples}/100`,
            ],
          }]),
      {
        heading: 'Measured Voice & Speaking Delivery',
        lines: [
          `Average Speaking Speed: ${report.speechSummary.averageWpm > 0 ? `${report.speechSummary.averageWpm} WPM (total words / (measured seconds / 60))` : 'not measured (typed or untimed answers)'}  |  Total Filler Words in Transcript: ${report.speechSummary.totalFillerWords}`,
          `Coaching Note: ${report.speechSummary.deliveryAdvice}`,
          'Limits: speech-recognition errors, accent and microphone quality can change the transcript, so WPM and filler counts measure the transcript, not the voice itself.',
        ],
      },
      {
        heading: analyticsOnly ? 'Measured Observations' : 'Key Strengths (Evidence-Based)',
        lines: report.strengths.map((s) => `- ${s}`),
      },
      {
        heading: analyticsOnly ? 'Measured Gaps to Address' : 'Areas to Strengthen (Evidence-Based)',
        lines: report.weaknesses.map((w) => `- ${w}`),
      },
      {
        heading: analyticsOnly
          ? 'Transcript & Measured Delivery Per Question'
          : 'Per-Question Evaluation, Evidence & Stronger Sample Answers',
        lines: report.questionFeedback.flatMap((qf, idx) => [
          `Q${idx + 1} [${qf.phaseLabel}] (${analyticsOnly ? 'Not scored' : `Score: ${qf.score}/100`} | ${qf.wpm > 0 ? `${qf.wpm} WPM` : 'pace not measured'} | ${qf.fillerCount} filler word(s) | ${qf.lengthStatus})`,
          `Interviewer Prompt: ${qf.question}`,
          `Your Answer (transcript): ${qf.userAnswer || '(Skipped)'}`,
          ...(!analyticsOnly && qf.evidence ? [`Evidence Used: "${qf.evidence}"`] : []),
          `${analyticsOnly ? 'Measured Note' : 'Evaluation'}: ${qf.feedback}`,
          ...(!analyticsOnly && qf.sampleStrongAnswer
            ? [`Stronger Version (suggested structure, your own facts only): ${qf.sampleStrongAnswer}`]
            : []),
          '',
        ]),
      },
      {
        heading: 'Improvement Plan',
        lines: report.improvementTips.map((tip, idx) => `${idx + 1}. ${tip}`),
      },
    ]
  );
}

/**
 * Validates file type and size before extracting plain text in the browser.
 * Pure metadata check (unit-testable); signature checks run during extraction.
 */
export function validateCVFileMeta(name: string, size: number): string | null {
  if (/\.doc$/i.test(name)) {
    return 'Legacy .doc files are not supported. Please save the CV as .docx or PDF and upload again.';
  }
  if (!/\.(pdf|docx|txt|md)$/i.test(name)) {
    return 'Unsupported file format. Please upload a PDF, DOCX, TXT, or MD file.';
  }
  if (size > MAX_CV_FILE_SIZE_BYTES) return 'File is larger than 5 MB. Please upload a compact CV file under 5 MB.';
  if (size === 0) return 'The selected file appears to be empty.';
  return null;
}
export function validateCVUploadFile(file: File): string | null {
  return validateCVFileMeta(file.name, file.size);
}
export function hasExpectedSignature(name: string, bytes: Uint8Array): boolean {
  const lower = name.toLowerCase();
  if (lower.endsWith('.pdf')) return bytes.length > 4 && String.fromCharCode(...bytes.slice(0, 4)) === '%PDF';
  if (lower.endsWith('.docx')) return bytes.length > 2 && bytes[0] === 0x50 && bytes[1] === 0x4b; // ZIP container
  return true;
}

export async function extractTextFromFile(file: File): Promise<string> {
  const validation = validateCVUploadFile(file);
  if (validation) throw new Error(validation);
  const nameLower = file.name.toLowerCase();
  let text = '';
  if (nameLower.endsWith('.txt') || nameLower.endsWith('.md')) {
    text = await file.text();
  } else {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    if (!hasExpectedSignature(file.name, bytes)) {
      throw new Error('The file content does not match its extension. Please upload a genuine PDF or DOCX CV file, or paste your CV text manually.');
    }
    if (nameLower.endsWith('.docx')) {
      const mammoth = (await import('mammoth')).default;
      const result = await mammoth.extractRawText({ arrayBuffer: buffer });
      text = result.value || '';
    } else if (nameLower.endsWith('.pdf')) {
      const pdfjs = await import('pdfjs-dist');
      const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
      pdfjs.GlobalWorkerOptions.workerSrc = (worker as any).default;
      const pdf = await pdfjs.getDocument({ data: bytes }).promise;
      const pages: string[] = [];
      for (let pageNo = 1; pageNo <= pdf.numPages; pageNo++) {
        const page = await pdf.getPage(pageNo);
        const content = await page.getTextContent();
        pages.push(content.items.map((item: any) => ('str' in item ? item.str : '')).join(' '));
      }
      text = pages.join('\n\n');
    }
  }
  const cleaned = text.replace(/\r/g, '').replace(/[ \t]+/g, ' ').trim();
  if (cleaned.length < 40) {
    throw new Error('Could not extract readable text from this file (it may be scanned/image-based). Please paste your CV text manually in the box below.');
  }
  return cleaned;
}
