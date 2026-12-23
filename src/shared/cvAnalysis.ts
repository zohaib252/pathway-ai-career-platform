/**
 * Deterministic, section-wise CV analysis for Pathway v5.
 *
 * This module NEVER invents qualifications, experience, metrics or scores
 * from an AI model. Every point below comes from a documented, repeatable
 * text check on the CV text the user supplied, so the same input always
 * produces the same output (unit-tested in tests/v5-cv.test.ts). It works
 * fully offline / in the browser when the Gemini enhance service is
 * unavailable; AI suggestions are a separate, approval-gated flow.
 *
 * Scoring rubric (total = 100, also shown in the UI):
 *   Contact details ............ 10  (name, email, phone, location, links)
 *   Professional summary ....... 10  (present, focused length, role words)
 *   Education .................. 10  (degree, institution, year, field)
 *   Experience ................. 20  (entries, dates, bullets, action
 *                                     verbs, quantified results)
 *   Skills ..................... 15  (section, count of recognised skills)
 *   Projects ................... 10  (section, technologies, links/outcome)
 *   Certifications .............  5  (certificates / courses; optional, so
 *                                     a low weight — absence is minor)
 *   Formatting & readability ...  8  (length, headings, bullets, line length)
 *   Writing quality ............  6  (basic checks only: repeated words,
 *                                     common typos, weak phrases — this is
 *                                     NOT a full grammar checker)
 *   ATS readability ............  6  (standard headings, plain contact line,
 *                                     recognised keywords, target-role words)
 *   TOTAL ...................... 100
 *
 * The score estimates how complete and readable the CV text is. It is a
 * guide for improving the CV, not a hiring/shortlisting guarantee.
 */

import type { CVBuilderData } from '../types';
import { extractSkillsFromText, normalizeSkill } from './jobMatching';

export type CVSectionId =
  | 'contact'
  | 'summary'
  | 'education'
  | 'experience'
  | 'skills'
  | 'projects'
  | 'certifications'
  | 'formatting'
  | 'grammar'
  | 'ats';

export interface CVRubricItem {
  id: CVSectionId;
  label: string;
  max: number;
  description: string;
}

export const CV_SCORING_RUBRIC: CVRubricItem[] = [
  { id: 'contact', label: 'Contact details', max: 10, description: 'Name, valid email, phone, location and LinkedIn/GitHub/portfolio links found in the text.' },
  { id: 'summary', label: 'Professional summary', max: 10, description: 'A summary/objective section of focused length (about 30–120 words) mentioning your field or target role.' },
  { id: 'education', label: 'Education', max: 10, description: 'Degree, institution, graduation year and field of study.' },
  { id: 'experience', label: 'Experience', max: 20, description: 'Experience section with dated entries, bullet points, strong action verbs and quantified results where you have them.' },
  { id: 'skills', label: 'Skills', max: 15, description: 'A skills section listing recognised, relevant skills (about 6–15 is a good range).' },
  { id: 'projects', label: 'Projects', max: 10, description: 'Projects with technologies used and a link or clear outcome — especially valuable for fresh graduates.' },
  { id: 'certifications', label: 'Certifications & courses', max: 5, description: 'Certificates or relevant courses. Optional, so this carries a small weight.' },
  { id: 'formatting', label: 'Formatting & readability', max: 8, description: 'Sensible length (about 250–900 words), clear section headings, bullets and readable line lengths.' },
  { id: 'grammar', label: 'Writing quality (basic checks)', max: 6, description: 'Basic deterministic checks only: repeated words, common typos and weak phrases. Not a full grammar checker.' },
  { id: 'ats', label: 'ATS readability', max: 6, description: 'Standard section headings, a plain-text contact line, recognised skill keywords and target-role words an ATS can parse.' },
];

export interface CVSectionAnalysis {
  id: CVSectionId;
  label: string;
  score: number;
  max: number;
  present: boolean;
  strengths: string[];
  weaknesses: string[];
  missing: string[];
}

export interface CVJobMatch {
  /** 0–100, or null when the job description contains nothing matchable. */
  score: number | null;
  matchedSkills: string[];
  missingSkills: string[];
  matchedKeywords: string[];
  missingKeywords: string[];
  explanation: string;
}

export interface CVRoleMatch {
  targetRole: string;
  score: number | null;
  matchedSkills: string[];
  missingSkills: string[];
}

export interface CVAnalysisResult {
  score: number;
  maxScore: 100;
  sections: CVSectionAnalysis[];
  strengths: string[];
  weaknesses: string[];
  missing: string[];
  wordCount: number;
  detectedSkills: string[];
  roleMatch: CVRoleMatch | null;
  jobMatch: CVJobMatch | null;
  rubric: CVRubricItem[];
  disclaimer: string;
}

/** Sections the builder can reorder (contact/header is always first). */
export const DEFAULT_CV_SECTION_ORDER = [
  'summary',
  'skills',
  'experience',
  'projects',
  'education',
  'certifications',
  'additional',
] as const;
export type CVBuilderSectionId = (typeof DEFAULT_CV_SECTION_ORDER)[number];

export const CV_SECTION_LABELS: Record<CVBuilderSectionId, string> = {
  summary: 'Professional Summary',
  skills: 'Skills',
  experience: 'Experience',
  projects: 'Projects',
  education: 'Education',
  certifications: 'Certifications',
  additional: 'Additional Information',
};

/** Keep only known section ids, de-duplicated, with any missing ones appended. */
export function normalizeCVSectionOrder(order?: string[] | null): CVBuilderSectionId[] {
  const known = new Set<string>(DEFAULT_CV_SECTION_ORDER);
  const seen = new Set<string>();
  const result: CVBuilderSectionId[] = [];
  for (const id of order || []) {
    if (known.has(id) && !seen.has(id)) {
      seen.add(id);
      result.push(id as CVBuilderSectionId);
    }
  }
  for (const id of DEFAULT_CV_SECTION_ORDER) {
    if (!seen.has(id)) result.push(id);
  }
  return result;
}

export const EMPTY_CV_ADDITIONAL = {
  courses: '',
  awards: '',
  publications: '',
  volunteer: '',
  languages: '',
  softSkills: '',
};

/**
 * Fill in v5 fields for builder data saved by older versions (or partial
 * objects) so the UI/PDF never crash on missing optional fields. Existing
 * user content is preserved exactly; nothing is invented.
 */
export function normalizeBuilderData(data: CVBuilderData): CVBuilderData {
  const personal = data?.personal || ({} as CVBuilderData['personal']);
  return {
    personal: {
      fullName: personal.fullName || '',
      email: personal.email || '',
      phone: personal.phone || '',
      location: personal.location || '',
      website: personal.website || '',
      linkedin: personal.linkedin || '',
      github: personal.github || '',
      summary: personal.summary || '',
    },
    education: (data?.education || []).map((e, i) => ({
      id: e.id || `edu-${i + 1}`,
      school: e.school || '',
      degree: e.degree || '',
      year: e.year || '',
      field: e.field || '',
      achievements: e.achievements || '',
    })),
    skills: [...(data?.skills || [])],
    experience: (data?.experience || []).map((e, i) => ({
      id: e.id || `exp-${i + 1}`,
      company: e.company || '',
      role: e.role || '',
      period: e.period || '',
      highlights: e.highlights || '',
    })),
    projects: (data?.projects || []).map((p, i) => ({
      id: p.id || `proj-${i + 1}`,
      name: p.name || '',
      techStack: p.techStack || '',
      outcome: p.outcome || '',
      role: p.role || '',
      link: p.link || '',
    })),
    certifications: (data?.certifications || []).map((c, i) => ({
      id: c.id || `cert-${i + 1}`,
      name: c.name || '',
      issuer: c.issuer || '',
      year: c.year || '',
    })),
    additional: { ...EMPTY_CV_ADDITIONAL, ...(data?.additional || {}) },
    sectionOrder: normalizeCVSectionOrder(data?.sectionOrder),
  };
}

/** Skills that are tools/platforms rather than core technical skills. */
export const TOOL_SKILLS = [
  'git', 'github', 'gitlab', 'docker', 'kubernetes', 'jenkins', 'figma',
  'postman', 'selenium', 'jira', 'trello', 'vs code', 'visual studio code',
  'android studio', 'xcode', 'firebase', 'supabase', 'aws', 'azure', 'gcp',
  'linux', 'wordpress', 'shopify', 'excel', 'power bi', 'tableau',
  'photoshop', 'illustrator', 'canva', 'notion', 'slack',
];

export function isToolSkill(skill: string): boolean {
  return TOOL_SKILLS.includes(normalizeSkill(skill)) || TOOL_SKILLS.includes(skill.trim().toLowerCase());
}

/** Split the flat skills list into technical skills vs tools for display. */
export function categorizeSkills(skills: string[]): { technical: string[]; tools: string[] } {
  const technical: string[] = [];
  const tools: string[] = [];
  for (const skill of skills || []) {
    (isToolSkill(skill) ? tools : technical).push(skill);
  }
  return { technical, tools };
}

// ---------------------------------------------------------------------------
// Text helpers (all deterministic)
// ---------------------------------------------------------------------------

const HEADING_PATTERNS: Record<string, RegExp> = {
  summary: /^(professional\s+)?(summary|objective|profile|about me)\b/i,
  education: /^education(al background)?\b/i,
  experience: /^(work\s+|professional\s+)?(experience|employment( history)?|work history)\b/i,
  skills: /^(technical\s+|core\s+|key\s+)?(skills|competencies|technologies)\b/i,
  projects: /^(selected\s+|personal\s+|academic\s+)?projects?\b/i,
  certifications: /^(certifications?|certificates?|courses?|training)\b/i,
};

function linesOf(text: string): string[] {
  return (text || '').replace(/\r/g, '').split('\n').map((l) => l.trim());
}

function hasHeading(text: string, key: keyof typeof HEADING_PATTERNS): boolean {
  return linesOf(text).some((line) => line.length <= 60 && HEADING_PATTERNS[key].test(line));
}

/** Text between a section heading and the next recognised heading. */
function sectionText(text: string, key: keyof typeof HEADING_PATTERNS): string {
  const lines = linesOf(text);
  const start = lines.findIndex((l) => l.length <= 60 && HEADING_PATTERNS[key].test(l));
  if (start === -1) return '';
  const rest = lines.slice(start + 1);
  const end = rest.findIndex(
    (l) => l.length <= 60 && Object.values(HEADING_PATTERNS).some((re) => re.test(l))
  );
  return (end === -1 ? rest : rest.slice(0, end)).join('\n').trim();
}

function wordCountOf(text: string): number {
  const trimmed = (text || '').trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

const EMAIL_RE = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const PHONE_RE = /(\+?\d[\d\s-]{8,}\d)/;
const LINK_RE = /(linkedin\.com|github\.com|https?:\/\/|www\.)[^\s|·,]*/i;
const YEAR_RE = /\b(19|20)\d{2}\b/;
const DEGREE_RE = /\b(bs|ms|bsc|msc|b\.?sc|m\.?sc|bachelor|master|phd|bba|mba|bcs|mcs|intermediate|matric|diploma|associate degree)\b/i;
const INSTITUTION_RE = /\b(university|college|institute|school|academy)\b/i;
const ACTION_VERBS = [
  'built', 'developed', 'designed', 'implemented', 'created', 'led', 'improved',
  'reduced', 'increased', 'delivered', 'launched', 'automated', 'optimized',
  'optimised', 'managed', 'collaborated', 'shipped', 'migrated', 'integrated',
  'tested', 'deployed', 'maintained', 'analysed', 'analyzed', 'achieved',
];
const WEAK_PHRASES = ['worked on', 'helped', 'responsible for', 'duties included', 'tasked with'];
const COMMON_TYPOS = ['teh', 'recieve', 'seperate', 'occured', 'managment', 'experiance', 'knowlege', 'enviroment', 'goverment', 'accomodate', 'neccessary', 'independant'];
const PAKISTAN_CITIES = ['lahore', 'karachi', 'islamabad', 'rawalpindi', 'faisalabad', 'multan', 'peshawar', 'quetta', 'hyderabad', 'sialkot', 'gujranwala', 'bahawalpur', 'sargodha'];

/** Expected core skills per common target role (for role-gap guidance only). */
export const ROLE_SKILLS: Record<string, string[]> = {
  'frontend developer': ['javascript', 'typescript', 'react', 'html', 'css', 'git', 'rest apis'],
  'backend developer': ['node', 'express', 'sql', 'rest apis', 'git', 'postgresql'],
  'full stack developer': ['javascript', 'react', 'node', 'express', 'sql', 'git', 'rest apis'],
  'mern stack developer': ['mongodb', 'express', 'react', 'node', 'javascript', 'git'],
  'react native developer': ['react native', 'javascript', 'typescript', 'rest apis', 'git'],
  'flutter developer': ['flutter', 'javascript', 'rest apis', 'git', 'firebase'],
  'data analyst': ['sql', 'excel', 'python', 'power bi', 'data analysis'],
  'qa engineer': ['testing', 'selenium', 'git', 'sql', 'agile'],
  'devops engineer': ['docker', 'kubernetes', 'aws', 'linux', 'ci cd', 'git'],
  'ui/ux designer': ['figma', 'ui ux', 'communication'],
};

const STOPWORDS = new Set(
  ('the and for with you your our are will have has this that from who can all any per job role work team years year experience required requirements skills skill knowledge ability strong good excellent using use used including include includes responsibilities candidate looking join help build building develop development software applications application solutions business customers product products services service day days week month plus etc within across ensure support provide working environment opportunity opportunities company based new various other well also must should would could about into over under more most such than then them they their there these those what when where which while been being both each few further once only own same some too very just because but not nor off out own so up down in on at to of a an is it its as be by or if we us').split(' ')
);

/** Frequent meaningful keywords (single words + bigrams) from a job description. */
export function extractJobKeywords(jobDescription: string, limit = 20): string[] {
  const tokens = (jobDescription || '')
    .toLowerCase()
    .replace(/[^a-z0-9+#./ ]/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/^[./]+|[./]+$/g, ''))
    .filter((t) => t.length > 2 && !STOPWORDS.has(t) && !/^\d+$/.test(t));
  const freq = new Map<string, number>();
  for (let i = 0; i < tokens.length; i++) {
    freq.set(tokens[i], (freq.get(tokens[i]) || 0) + 1);
    if (i + 1 < tokens.length) {
      const bigram = `${tokens[i]} ${tokens[i + 1]}`;
      freq.set(bigram, (freq.get(bigram) || 0) + 1);
    }
  }
  return [...freq.entries()]
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([term]) => term);
}

/** Skill extraction tolerant of sentence-ending periods ("...Docker."). */
function extractSkills(text: string): string[] {
  return extractSkillsFromText((text || '').replace(/\.(?=\s|$)/g, ' '));
}

function textContainsTerm(text: string, term: string): boolean {
  const hay = ` ${(text || '').toLowerCase().replace(/[_-]+/g, ' ')} `;
  const escaped = term.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^a-z0-9+#.])${escaped}([^a-z0-9+#.]|$)`).test(hay);
}

/**
 * Match a CV against a pasted job description. Matched items are always
 * verifiably present in the CV text; missing items are gaps to consider
 * only if genuinely true for the candidate — never to invent.
 */
export function matchCVToJobDescription(cvText: string, jobDescription: string): CVJobMatch {
  const jd = (jobDescription || '').trim();
  if (!jd) {
    return {
      score: null, matchedSkills: [], missingSkills: [], matchedKeywords: [], missingKeywords: [],
      explanation: 'Paste a job description to see how your CV matches that specific job.',
    };
  }
  const cvSkills = new Set(extractSkills(cvText));
  const jdSkills = extractSkills(jd);
  const matchedSkills = jdSkills.filter((s) => cvSkills.has(s));
  const missingSkills = jdSkills.filter((s) => !cvSkills.has(s));

  const jdKeywords = extractJobKeywords(jd).filter((k) => !jdSkills.includes(normalizeSkill(k)));
  const matchedKeywords = jdKeywords.filter((k) => textContainsTerm(cvText, k));
  const missingKeywords = jdKeywords.filter((k) => !textContainsTerm(cvText, k));

  const skillPart = jdSkills.length ? matchedSkills.length / jdSkills.length : null;
  const keywordPart = jdKeywords.length ? matchedKeywords.length / jdKeywords.length : null;
  let score: number | null = null;
  if (skillPart !== null && keywordPart !== null) score = Math.round(100 * (0.7 * skillPart + 0.3 * keywordPart));
  else if (skillPart !== null) score = Math.round(100 * skillPart);
  else if (keywordPart !== null) score = Math.round(100 * keywordPart);

  return {
    score,
    matchedSkills,
    missingSkills,
    matchedKeywords,
    missingKeywords,
    explanation:
      score === null
        ? 'No recognised skills or repeated keywords were found in that job description, so no match score was calculated.'
        : 'Match = 70% of recognised job-description skills found in your CV + 30% of repeated job-description keywords found in your CV. Add a missing item only if it is genuinely true for you.',
  };
}

export function matchCVToRole(cvText: string, targetRole: string): CVRoleMatch | null {
  const role = (targetRole || '').trim();
  if (!role) return null;
  const expected = ROLE_SKILLS[role.toLowerCase()];
  if (!expected) return { targetRole: role, score: null, matchedSkills: [], missingSkills: [] };
  const cvSkills = new Set(extractSkills(cvText));
  const matchedSkills = expected.filter((s) => cvSkills.has(s));
  const missingSkills = expected.filter((s) => !cvSkills.has(s));
  return {
    targetRole: role,
    score: Math.round((matchedSkills.length / expected.length) * 100),
    matchedSkills,
    missingSkills,
  };
}

// ---------------------------------------------------------------------------
// Main analysis
// ---------------------------------------------------------------------------

export function analyzeCVText(
  rawText: string,
  options?: { targetRole?: string; jobDescription?: string }
): CVAnalysisResult {
  const text = (rawText || '').replace(/\r/g, '');
  const lower = text.toLowerCase();
  const lines = linesOf(text).filter(Boolean);
  const words = wordCountOf(text);
  const detectedSkills = extractSkills(text);
  const sections: CVSectionAnalysis[] = [];
  const push = (
    id: CVSectionId, score: number, present: boolean,
    strengths: string[], weaknesses: string[], missing: string[]
  ) => {
    const rubric = CV_SCORING_RUBRIC.find((r) => r.id === id)!;
    sections.push({
      id, label: rubric.label, max: rubric.max,
      score: Math.max(0, Math.min(rubric.max, Math.round(score))),
      present, strengths, weaknesses, missing,
    });
  };

  // Contact (10): name 2, email 3, phone 2, location 1, links 2
  {
    const s: string[] = [], w: string[] = [], m: string[] = [];
    let score = 0;
    const firstLine = lines[0] || '';
    const looksLikeName = firstLine.length > 2 && firstLine.length <= 50 && !EMAIL_RE.test(firstLine) &&
      !Object.values(HEADING_PATTERNS).some((re) => re.test(firstLine)) && /[a-zA-Z]/.test(firstLine);
    if (looksLikeName) { score += 2; s.push('Your name appears at the top of the CV.'); }
    else { w.push('Your name is not clearly at the top of the CV.'); m.push('Full name at the top'); }
    if (EMAIL_RE.test(text)) { score += 3; s.push('A valid-looking email address was found.'); }
    else { w.push('No email address was found — employers cannot contact you.'); m.push('Email address'); }
    if (PHONE_RE.test(text)) { score += 2; s.push('A phone number was found.'); }
    else { w.push('No phone number was found.'); m.push('Phone number'); }
    if (PAKISTAN_CITIES.some((c) => lower.includes(c)) || /\bpakistan\b/i.test(text)) {
      score += 1; s.push('Your city/location is mentioned.');
    } else { m.push('City / location'); }
    const hasLinkedIn = /linkedin\.com/i.test(text);
    const hasGitHub = /github\.com/i.test(text);
    const hasLink = LINK_RE.test(text);
    if (hasLinkedIn || hasGitHub) {
      score += 2;
      s.push(`${[hasLinkedIn && 'LinkedIn', hasGitHub && 'GitHub'].filter(Boolean).join(' and ')} link found.`);
    } else if (hasLink) { score += 1; s.push('A portfolio/website link was found.'); m.push('LinkedIn or GitHub link'); }
    else { w.push('No LinkedIn, GitHub or portfolio link was found.'); m.push('LinkedIn / GitHub / portfolio link'); }
    push('contact', score, score > 0, s, w, m);
  }

  // Summary (10): present 4, length 3, role/field words 3
  {
    const s: string[] = [], w: string[] = [], m: string[] = [];
    let score = 0;
    const summary = sectionText(text, 'summary');
    const summaryWords = wordCountOf(summary);
    if (hasHeading(text, 'summary') && summaryWords >= 10) {
      score += 4; s.push('A professional summary section is present.');
      if (summaryWords >= 30 && summaryWords <= 120) { score += 3; s.push(`Summary length is focused (${summaryWords} words).`); }
      else if (summaryWords < 30) w.push(`Summary is very short (${summaryWords} words) — aim for 2–4 lines about your field and strengths.`);
      else w.push(`Summary is long (${summaryWords} words) — trim it to about 30–120 words.`);
      const roleWords = (options?.targetRole || '').toLowerCase().split(/\s+/).filter((x) => x.length > 2);
      if (/\b(developer|engineer|designer|analyst|graduate|student|specialist)\b/i.test(summary) ||
          roleWords.some((x) => summary.toLowerCase().includes(x))) {
        score += 3; s.push('Summary mentions your field/target role.');
      } else w.push('Summary does not clearly mention your field or target role.');
    } else {
      w.push('No clear professional summary section was found.');
      m.push('Professional summary (2–4 honest lines)');
    }
    push('summary', score, score > 0, s, w, m);
  }

  // Education (10): heading/degree 4, institution 3, year 2, field 1
  {
    const s: string[] = [], w: string[] = [], m: string[] = [];
    let score = 0;
    const edu = sectionText(text, 'education') || text;
    if (DEGREE_RE.test(edu)) { score += 4; s.push('A degree/qualification is mentioned.'); }
    else { w.push('No degree or qualification was detected.'); m.push('Degree / qualification'); }
    if (INSTITUTION_RE.test(edu)) { score += 3; s.push('Your institution is named.'); }
    else { m.push('University / institution name'); }
    if (YEAR_RE.test(edu)) { score += 2; s.push('Education dates/year are included.'); }
    else { w.push('No graduation year or study dates were found.'); m.push('Graduation year / dates'); }
    if (/\b(computer science|software|information technology|data|engineering|business|commerce|mathematics|physics|electronics)\b/i.test(edu)) score += 1;
    else m.push('Field of study');
    push('education', score, hasHeading(text, 'education') || DEGREE_RE.test(text), s, w, m);
  }

  // Experience (20): section 5, dated entries 4, bullets 4, verbs 4, metrics 3
  {
    const s: string[] = [], w: string[] = [], m: string[] = [];
    let score = 0;
    const exp = sectionText(text, 'experience');
    const scope = exp || text;
    const bulletLines = lines.filter((l) => /^[-•*▪]/.test(l));
    if (hasHeading(text, 'experience')) { score += 5; s.push('An experience section is present.'); }
    else if (/\b(intern|engineer|developer|designer|analyst)\b/i.test(text)) {
      score += 2; w.push('Experience is mentioned but there is no clear "Experience" heading.');
    } else { w.push('No experience section was found — internships and freelance work count.'); m.push('Experience section (internships/freelance count)'); }
    const dateRanges = scope.match(/\b(19|20)\d{2}\b/g) || [];
    if (dateRanges.length >= 2 || /\b(present|current)\b/i.test(scope)) { score += 4; s.push('Experience entries include dates.'); }
    else if (dateRanges.length === 1) { score += 2; w.push('Only one date was found in experience — add start/end dates per role.'); }
    else if (exp) { w.push('Experience entries have no dates.'); m.push('Dates for each role'); }
    if (bulletLines.length >= 4) { score += 4; s.push(`${bulletLines.length} bullet points make achievements easy to scan.`); }
    else if (bulletLines.length >= 1) { score += 2; w.push('Add more bullet points — one achievement per bullet.'); }
    else if (exp) { w.push('No bullet points found — long paragraphs are hard for recruiters and ATS to scan.'); m.push('Bullet points for achievements'); }
    const verbs = ACTION_VERBS.filter((v) => new RegExp(`\\b${v}\\b`, 'i').test(scope));
    if (verbs.length >= 4) { score += 4; s.push(`Strong action verbs used (${verbs.slice(0, 4).join(', ')}).`); }
    else if (verbs.length >= 1) { score += 2; w.push('Use more strong action verbs (built, improved, delivered…) at the start of bullets.'); }
    else if (exp) w.push('Bullets do not start with strong action verbs.');
    if (/\d+\s*%|\b\d{2,}\+?\b.*\b(users|clients|projects|students|customers)\b/i.test(scope)) {
      score += 3; s.push('Quantified results are included (numbers/percentages).');
    } else if (exp) { w.push('No quantified results found — add real numbers where you honestly have them (never invent metrics).'); m.push('Quantified results (only real numbers)'); }
    push('experience', score, hasHeading(text, 'experience'), s, w, m);
  }

  // Skills (15): section 5, recognised count up to 10
  {
    const s: string[] = [], w: string[] = [], m: string[] = [];
    let score = 0;
    if (hasHeading(text, 'skills')) { score += 5; s.push('A dedicated skills section is present.'); }
    else { w.push('No clear "Skills" heading was found.'); m.push('Skills section heading'); }
    const n = detectedSkills.length;
    score += Math.min(10, n * 1.25);
    if (n >= 6) s.push(`${n} recognised skills detected (${detectedSkills.slice(0, 6).join(', ')}${n > 6 ? '…' : ''}).`);
    else if (n > 0) w.push(`Only ${n} recognised skill${n === 1 ? '' : 's'} detected — list 6–12 skills you genuinely have.`);
    else { w.push('No recognised technical skills were detected in the text.'); m.push('Relevant skills you genuinely have'); }
    if (n > 20) w.push('Very many skills listed — keep the most relevant 10–15 for the target role.');
    push('skills', score, hasHeading(text, 'skills') || n > 0, s, w, m);
  }

  // Projects (10): section 4, technologies 3, link/outcome 3
  {
    const s: string[] = [], w: string[] = [], m: string[] = [];
    let score = 0;
    const proj = sectionText(text, 'projects');
    if (hasHeading(text, 'projects') && proj) {
      score += 4; s.push('A projects section is present.');
      const projSkills = extractSkills(proj);
      if (projSkills.length >= 2) { score += 3; s.push(`Project technologies are named (${projSkills.slice(0, 4).join(', ')}).`); }
      else w.push('Name the technologies used in each project.');
      if (LINK_RE.test(proj)) { score += 3; s.push('A project link (e.g. GitHub) is included.'); }
      else if (wordCountOf(proj) >= 25) { score += 2; s.push('Projects describe what was built.'); m.push('Project link (GitHub/demo)'); }
      else { w.push('Describe each project outcome and add a link if available.'); m.push('Project description / link'); }
    } else {
      w.push('No projects section was found — final-year and personal projects help fresh graduates a lot.');
      m.push('Projects section');
    }
    push('projects', score, score > 0, s, w, m);
  }

  // Certifications (5): heading/mention 3, issuer/year detail 2
  {
    const s: string[] = [], w: string[] = [], m: string[] = [];
    let score = 0;
    const cert = sectionText(text, 'certifications');
    if (cert || /\b(certified|certification|certificate)\b/i.test(text)) {
      score += 3; s.push('Certifications/courses are mentioned.');
      if (YEAR_RE.test(cert) || /\b(coursera|udemy|google|microsoft|aws|meta|edx|linkedin learning)\b/i.test(cert || text)) score += 2;
      else w.push('Add the issuer and year for each certificate/course.');
    } else {
      m.push('Certifications or relevant courses (optional)');
    }
    push('certifications', score, score > 0, s, w, m);
  }

  // Formatting (8): length 3, headings 3, bullets/lines 2
  {
    const s: string[] = [], w: string[] = [], m: string[] = [];
    let score = 0;
    if (words >= 250 && words <= 900) { score += 3; s.push(`CV length is reasonable (${words} words).`); }
    else if (words >= 150 && words < 250) { score += 2; w.push(`CV is short (${words} words) — add detail to experience/projects.`); }
    else if (words > 900 && words <= 1300) { score += 2; w.push(`CV is long (${words} words) — most CVs should fit 1–2 pages.`); }
    else if (words > 0) w.push(words < 150 ? `CV text is very short (${words} words).` : `CV is very long (${words} words) — trim to the most relevant content.`);
    const headingCount = Object.keys(HEADING_PATTERNS).filter((k) => hasHeading(text, k as keyof typeof HEADING_PATTERNS)).length;
    if (headingCount >= 4) { score += 3; s.push(`${headingCount} clear section headings found.`); }
    else if (headingCount >= 2) { score += 2; w.push('Add standard headings (Summary, Skills, Experience, Education, Projects).'); }
    else { w.push('Few standard section headings found — recruiters and ATS rely on them.'); m.push('Standard section headings'); }
    const longLines = lines.filter((l) => l.length > 220).length;
    if (lines.some((l) => /^[-•*▪]/.test(l)) && longLines === 0) { score += 2; s.push('Bullets and readable line lengths are used.'); }
    else if (longLines > 0) w.push('Some lines are very long paragraphs — break them into short bullets.');
    else if (words > 0) { score += 1; w.push('Use bullet points instead of dense paragraphs.'); }
    push('formatting', score, words > 0, s, w, m);
  }

  // Writing quality (6): start 6, deduct for deterministic issues
  {
    const s: string[] = [], w: string[] = [], m: string[] = [];
    let score = words >= 30 ? 6 : 0;
    if (words < 30) w.push('Too little text to assess writing quality.');
    const repeated = lower.match(/\b(\w{3,})\s+\1\b/g) || [];
    if (repeated.length) { score -= Math.min(2, repeated.length); w.push(`Repeated word${repeated.length > 1 ? 's' : ''} found (${[...new Set(repeated)].slice(0, 3).join(', ')}).`); }
    const typos = COMMON_TYPOS.filter((t) => new RegExp(`\\b${t}\\b`).test(lower));
    if (typos.length) { score -= Math.min(2, typos.length); w.push(`Possible spelling mistakes: ${typos.join(', ')}.`); }
    const weak = WEAK_PHRASES.filter((p) => lower.includes(p));
    if (weak.length) { score -= 1; w.push(`Weak phrasing found ("${weak[0]}") — start bullets with action verbs instead.`); }
    const firstPerson = (lower.match(/\b(i|my|me)\b/g) || []).length;
    if (firstPerson > 8) { score -= 1; w.push('A lot of first-person wording ("I/my") — CV bullets usually drop the pronoun.'); }
    if (!w.length && words >= 50) s.push('No basic writing issues detected (repeated words, common typos, weak phrases).');
    push('grammar', score, words > 0, s, w, m);
  }

  // ATS (6): standard headings 2, plain contact 2, keywords 1, role words 1
  {
    const s: string[] = [], w: string[] = [], m: string[] = [];
    let score = 0;
    const standard = ['summary', 'skills', 'experience', 'education'].filter((k) => hasHeading(text, k as keyof typeof HEADING_PATTERNS)).length;
    if (standard >= 3) { score += 2; s.push('Standard ATS-friendly section headings are used.'); }
    else if (standard >= 1) { score += 1; w.push('Use standard headings (Summary, Skills, Experience, Education) so ATS software can parse sections.'); }
    else w.push('No standard section headings — ATS software may fail to parse this CV.');
    if (EMAIL_RE.test(text) && PHONE_RE.test(text)) { score += 2; s.push('Contact details are in plain text an ATS can read.'); }
    else if (EMAIL_RE.test(text)) { score += 1; w.push('Add a plain-text phone number for ATS parsing.'); }
    else w.push('No plain-text email found for ATS parsing.');
    if (detectedSkills.length >= 5) { score += 1; s.push('Recognised skill keywords are present for keyword screening.'); }
    else w.push('Few recognised skill keywords — ATS keyword screening may rank this CV low.');
    const role = (options?.targetRole || '').trim();
    if (role) {
      const roleWords = role.toLowerCase().split(/\s+/).filter((x) => x.length > 2);
      if (roleWords.length && roleWords.every((x) => lower.includes(x))) { score += 1; s.push(`Target role title "${role}" appears in the CV.`); }
      else { w.push(`Target role title "${role}" does not appear in the CV — mention it in your summary if it is the role you are applying for.`); m.push(`Target role title "${role}" in summary`); }
    } else if (words > 0) score += 1;
    push('ats', score, words > 0, s, w, m);
  }

  const score = sections.reduce((sum, sec) => sum + sec.score, 0);
  return {
    score,
    maxScore: 100,
    sections,
    strengths: sections.flatMap((sec) => sec.strengths),
    weaknesses: sections.flatMap((sec) => sec.weaknesses),
    missing: [...new Set(sections.flatMap((sec) => sec.missing))],
    wordCount: words,
    detectedSkills,
    roleMatch: matchCVToRole(text, options?.targetRole || ''),
    jobMatch: options?.jobDescription?.trim() ? matchCVToJobDescription(text, options.jobDescription) : null,
    rubric: CV_SCORING_RUBRIC,
    disclaimer:
      'Deterministic local analysis of your CV text using the rubric above — no AI model and no invented content. The score estimates completeness/readability and is not a hiring guarantee.',
  };
}

/**
 * Compose an "improved CV" text from ONLY the pieces the user explicitly
 * approved (plus their original text/name/contact). Rejected or undecided
 * AI suggestions, and missing keywords, are never inserted — so nothing
 * the user did not approve or write themselves can appear.
 */
export function composeApprovedCVText(input: {
  candidateName?: string;
  contactLine?: string;
  originalText: string;
  approvedSummary?: string;
  approvedBullets?: string[];
  approvedSkills?: string[];
}): string {
  const summary = (input.approvedSummary || '').trim();
  const bullets = (input.approvedBullets || []).map((b) => b.trim()).filter(Boolean);
  const skills = (input.approvedSkills || []).map((s) => s.trim()).filter(Boolean);
  if (!summary && !bullets.length && !skills.length) return (input.originalText || '').trim();
  const lines: string[] = [];
  if (input.candidateName?.trim()) lines.push(input.candidateName.trim());
  if (input.contactLine?.trim()) lines.push(input.contactLine.trim());
  if (summary) lines.push('', 'SUMMARY', summary);
  if (skills.length) lines.push('', 'SKILLS', skills.join(' · '));
  if (bullets.length) lines.push('', 'EXPERIENCE HIGHLIGHTS', ...bullets.map((b) => `- ${b}`));
  lines.push('', 'ORIGINAL CV (unchanged, as supplied by you)', (input.originalText || '').trim());
  return lines.join('\n').trim();
}
