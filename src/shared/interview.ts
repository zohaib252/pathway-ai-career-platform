/**
 * Interview logic core for Pathway v3.
 *
 * Pure, deterministic helpers shared by the mock-interview screen, the voice
 * engine, and the server prompt builder. Nothing here invents facts: questions
 * are grounded only in the candidate's CV text, the job title/company/skills
 * the candidate selected, and what the candidate actually said earlier in the
 * session. Reactions comment on answer *content* only — they never claim to
 * detect emotion, confidence, or body language, and no metric is fabricated.
 *
 * The interviewer is an honest AI practice interviewer (never presented as a
 * human), and the session is a calm voice conversation — there is no camera
 * or video-call framing anywhere in this wording.
 */

import type {
  InterviewLength,
  InterviewMode,
  InterviewPhase,
  InterviewPlanItem,
  InterviewRound,
  InterviewTurnRecord,
} from '../types';

/* ------------------------------------------------------------------ */
/* Rounds & lengths                                                    */
/* ------------------------------------------------------------------ */

export const INTERVIEW_ROUNDS: Array<{
  id: InterviewRound;
  label: string;
  description: string;
  interviewerRole: string;
}> = [
  {
    id: 'HR',
    label: 'HR Round',
    description:
      'Background, motivation, communication, and practical topics like salary expectations in PKR, notice period, and location in Pakistan.',
    interviewerRole: 'HR Manager',
  },
  {
    id: 'Technical',
    label: 'Technical Round',
    description:
      'Role-specific technical questions, debugging scenarios, and trade-offs grounded in your CV and the job skills.',
    interviewerRole: 'Technical Lead',
  },
  {
    id: 'Behavioural',
    label: 'Behavioural Round',
    description:
      'STAR-style stories about teamwork, disagreement, pressure, and learning from mistakes.',
    interviewerRole: 'Hiring Manager',
  },
  {
    id: 'Full',
    label: 'Full Interview',
    description:
      'A complete practice session: introduction, CV deep-dive, technical, behavioural, and situational questions.',
    interviewerRole: 'Hiring Manager',
  },
];

export const INTERVIEW_LENGTHS: Array<{
  id: InterviewLength;
  label: string;
  description: string;
  questionCount: number;
}> = [
  {
    id: 'Short',
    label: 'Short',
    description: '5 questions, roughly 10 minutes. Good for a quick warm-up.',
    questionCount: 5,
  },
  {
    id: 'Standard',
    label: 'Standard',
    description: '7 questions, roughly 15 minutes. Closest to a real first round.',
    questionCount: 7,
  },
  {
    id: 'Long',
    label: 'Long',
    description: '10 questions, roughly 20 minutes. Deeper probing and more follow-ups.',
    questionCount: 10,
  },
];

export function getInterviewerRole(round: InterviewRound): string {
  switch (round) {
    case 'HR':
      return 'HR Manager';
    case 'Technical':
      return 'Technical Lead';
    case 'Behavioural':
      return 'Hiring Manager';
    case 'Full':
    default:
      return 'Hiring Manager';
  }
}

/* ------------------------------------------------------------------ */
/* Interview plan                                                      */
/* ------------------------------------------------------------------ */

/**
 * Human labels per phase; later occurrences of the same phase get the next
 * label so a repeated phase still reads like a natural progression.
 */
const PHASE_LABELS: Record<InterviewPhase, string[]> = {
  greeting: ['Welcome & Icebreaker'],
  intro: ['Tell Me About Yourself', 'Your Motivation for This Role'],
  'cv-deep-dive': [
    'CV & Experience Deep-Dive',
    'Going Deeper on Your CV',
    'Another Highlight from Your CV',
  ],
  technical: [
    'Technical — Core Skills',
    'Technical — Problem-Solving',
    'Technical — Deeper Dive',
    'Technical — Quality & Trade-Offs',
  ],
  behavioral: [
    'Behavioural — Working With Others',
    'Behavioural — Challenges & Learning',
    'Behavioural — Ownership & Initiative',
    'Behavioural — One More Example',
  ],
  situational: [
    'Situational — Priorities & Judgement',
    'Situational — Handling Pushback',
    'Practical Details & Expectations',
  ],
  'candidate-questions': ['Your Questions for Me'],
  closing: ['Closing & Next Steps'],
};

/**
 * Phase sequences per round/length. Length always equals the length's
 * questionCount (greeting and closing are not part of the plan), and every
 * plan ends with candidate-questions.
 */
const PLAN_PHASES: Record<InterviewRound, Record<InterviewLength, InterviewPhase[]>> = {
  HR: {
    Short: ['intro', 'cv-deep-dive', 'behavioral', 'situational', 'candidate-questions'],
    Standard: [
      'intro',
      'cv-deep-dive',
      'behavioral',
      'behavioral',
      'situational',
      'situational',
      'candidate-questions',
    ],
    Long: [
      'intro',
      'cv-deep-dive',
      'cv-deep-dive',
      'behavioral',
      'behavioral',
      'situational',
      'behavioral',
      'situational',
      'situational',
      'candidate-questions',
    ],
  },
  Technical: {
    Short: ['cv-deep-dive', 'technical', 'technical', 'situational', 'candidate-questions'],
    Standard: [
      'intro',
      'cv-deep-dive',
      'technical',
      'technical',
      'technical',
      'situational',
      'candidate-questions',
    ],
    Long: [
      'intro',
      'cv-deep-dive',
      'technical',
      'technical',
      'cv-deep-dive',
      'technical',
      'situational',
      'technical',
      'situational',
      'candidate-questions',
    ],
  },
  Behavioural: {
    Short: ['intro', 'behavioral', 'behavioral', 'situational', 'candidate-questions'],
    Standard: [
      'intro',
      'cv-deep-dive',
      'behavioral',
      'behavioral',
      'situational',
      'behavioral',
      'candidate-questions',
    ],
    Long: [
      'intro',
      'cv-deep-dive',
      'behavioral',
      'behavioral',
      'situational',
      'behavioral',
      'cv-deep-dive',
      'behavioral',
      'situational',
      'candidate-questions',
    ],
  },
  Full: {
    Short: ['intro', 'cv-deep-dive', 'technical', 'behavioral', 'candidate-questions'],
    Standard: [
      'intro',
      'cv-deep-dive',
      'technical',
      'technical',
      'behavioral',
      'situational',
      'candidate-questions',
    ],
    Long: [
      'intro',
      'cv-deep-dive',
      'technical',
      'technical',
      'behavioral',
      'behavioral',
      'situational',
      'cv-deep-dive',
      'situational',
      'candidate-questions',
    ],
  },
};

export function getInterviewPlan(
  round: InterviewRound,
  length: InterviewLength
): InterviewPlanItem[] {
  const phases = PLAN_PHASES[round][length];
  const seen = new Map<InterviewPhase, number>();
  return phases.map((phase, index) => {
    const occurrence = seen.get(phase) ?? 0;
    seen.set(phase, occurrence + 1);
    const labels = PHASE_LABELS[phase];
    // The final situational slot of an HR round covers practical details
    // (salary in PKR, notice period, location), so label it that way.
    const isLastSituational =
      phase === 'situational' && phases.lastIndexOf('situational') === index;
    const label =
      round === 'HR' && isLastSituational
        ? 'Practical Details & Expectations'
        : labels[Math.min(occurrence, labels.length - 1)];
    return { phase, label };
  });
}

/* ------------------------------------------------------------------ */
/* Difficulty                                                          */
/* ------------------------------------------------------------------ */

export function getDifficultyConfig(mode: InterviewMode): {
  answerSeconds: number;
  thinkingSeconds: number;
  hintsAllowed: boolean;
  followUpStrictness: 'gentle' | 'balanced' | 'probing';
  description: string;
} {
  switch (mode) {
    case 'Easy':
      return {
        answerSeconds: 180,
        thinkingSeconds: 20,
        hintsAllowed: true,
        followUpStrictness: 'gentle',
        description:
          'Relaxed pace with thinking time, hints on every question, and only gentle follow-ups. Best for your first practice sessions.',
      };
    case 'Hard':
      return {
        answerSeconds: 120,
        thinkingSeconds: 5,
        hintsAllowed: false,
        followUpStrictness: 'probing',
        description:
          'Focused pace, no hints, and probing follow-ups that press for specifics, examples, and trade-offs.',
      };
    case 'Normal':
    default:
      return {
        answerSeconds: 150,
        thinkingSeconds: 12,
        hintsAllowed: true,
        followUpStrictness: 'balanced',
        description:
          'A realistic interview pace with brief hints and balanced follow-ups when an answer is short or vague.',
      };
  }
}

/* ------------------------------------------------------------------ */
/* Spoken-text cleaning                                                */
/* ------------------------------------------------------------------ */

/**
 * Makes text safe and natural for text-to-speech.
 * Examples:
 *   "**Tell me** about PKR 150,000/month 🚀" -> "Tell me about Pakistani rupees 150,000 per month"
 *   "- Built [dashboards](https://example.com)" -> "Built dashboards"
 *   "Rs. 80,000" -> "rupees 80,000"
 */
export function cleanSpokenText(text: string): string {
  if (!text) return '';
  let out = text;

  // Images and links keep only their visible text; bare URLs are dropped.
  out = out.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1');
  out = out.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
  out = out.replace(/https?:\/\/\S+/gi, ' ');
  out = out.replace(/\bwww\.\S+/gi, ' ');

  // Currency and symbols, expanded the way a person would say them.
  out = out.replace(/\bPKR\b/gi, 'Pakistani rupees');
  out = out.replace(/\bRs\.?(?=\s*\d)/gi, 'rupees');
  out = out.replace(/\bRs\./gi, 'rupees');
  out = out.replace(/(\d)\s*%/g, '$1 percent');
  out = out.replace(/%/g, ' percent ');
  out = out.replace(/&/g, ' and ');
  out = out.replace(/(\d)\s*\/\s*(month|mo)\b/gi, '$1 per month');
  out = out.replace(/\//g, ' ');

  // Markdown structure: headings, quotes, bullets, emphasis, code, tables.
  out = out.replace(/^\s{0,3}#{1,6}\s+/gm, '');
  out = out.replace(/^\s*>\s?/gm, '');
  out = out.replace(/^\s*(?:[-*+•·▪◦]|\d+[.)])\s+/gm, '');
  out = out.replace(/(\*\*|__)(.*?)\1/g, '$2');
  out = out.replace(/(\*|_)(.*?)\1/g, '$2');
  out = out.replace(/`{1,3}([^`]*)`{1,3}/g, '$1');
  out = out.replace(/[*_#`~|<>\\]/g, ' ');

  // Emojis and decorative symbols are never spoken.
  out = out.replace(/\p{Extended_Pictographic}/gu, ' ');
  out = out.replace(/[\uFE0F\u200D★☆✓✔✗✘→←↑↓⇒•·▪◦◆●■□▲▼]/g, ' ');

  // Dashes become a natural pause; tidy punctuation spacing.
  out = out.replace(/\s*[—–]\s*/g, ', ');
  out = out.replace(/\s+([,.!?;:])/g, '$1');
  out = out.replace(/,{2,}/g, ',');
  out = out.replace(/\s+/g, ' ').trim();
  out = out.replace(/^[,;:]\s*/, '');

  return out;
}

/* ------------------------------------------------------------------ */
/* CV signals (extraction only — nothing invented)                     */
/* ------------------------------------------------------------------ */

const KNOWN_SKILLS = [
  'JavaScript', 'TypeScript', 'React', 'React Native', 'Next.js', 'Vue', 'Angular',
  'Node.js', 'Express', 'NestJS', 'Python', 'Django', 'Flask', 'FastAPI', 'Java',
  'Spring Boot', 'C++', 'C#', '.NET', 'PHP', 'Laravel', 'Ruby', 'Rails', 'Golang',
  'Rust', 'Kotlin', 'Swift', 'Flutter', 'Dart', 'HTML', 'CSS', 'Tailwind CSS',
  'Sass', 'SQL', 'MySQL', 'PostgreSQL', 'MongoDB', 'SQLite', 'Redis', 'Firebase',
  'Supabase', 'GraphQL', 'REST APIs', 'Git', 'GitHub', 'Docker', 'Kubernetes',
  'AWS', 'Azure', 'Google Cloud', 'Linux', 'CI/CD', 'Jest', 'Playwright',
  'Cypress', 'Figma', 'UI Design', 'UX Design', 'Machine Learning',
  'Data Analysis', 'Excel', 'Power BI', 'Tableau', 'WordPress', 'Shopify',
  'SEO', 'Digital Marketing', 'Content Writing', 'Customer Support',
  'Project Management', 'Agile', 'Scrum', 'Team Leadership',
  'Sales', 'Accounting', 'QuickBooks', 'Flutter', 'Android', 'iOS',
];

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Extracts skills and project-ish lines that literally appear in the CV text.
 * Skills come from a known-skills list plus any explicit "Skills: a, b, c"
 * line; projects come from lines mentioning a project. Nothing is inferred
 * beyond what the text itself says.
 */
export function extractCvSignals(cvSummary: string): {
  skills: string[];
  projects: string[];
} {
  const text = cvSummary || '';
  const skills: string[] = [];
  const addSkill = (skill: string) => {
    const clean = skill.trim().replace(/[.;]+$/, '');
    if (
      clean.length >= 2 &&
      clean.length <= 40 &&
      !skills.some((s) => s.toLowerCase() === clean.toLowerCase())
    ) {
      skills.push(clean);
    }
  };

  for (const skill of KNOWN_SKILLS) {
    const pattern = new RegExp(
      `(?<![A-Za-z0-9+#.])${escapeRegExp(skill)}(?![A-Za-z0-9+#])`,
      'i'
    );
    if (pattern.test(text)) addSkill(skill);
  }

  // Explicit skills lines cover non-technical roles the list above misses.
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*(?:skills|core skills|technical skills)\s*[:\-–]\s*(.+)$/i);
    if (match) {
      match[1].split(/[,|•·]/).forEach(addSkill);
    }
  }

  const projects: string[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/^\s*(?:[-*+•·▪◦]|\d+[.)])\s+/, '').trim();
    if (!/\bprojects?\b/i.test(line)) continue;
    if (/^projects?\s*:?\s*$/i.test(line)) continue; // bare heading
    // Prefer the name after "Project:" / "Project —", else the whole line.
    const named = line.match(/\bprojects?\s*[:\-–]\s*(.+)$/i);
    const candidate = (named ? named[1] : line).replace(/\s+/g, ' ').trim();
    const trimmed = candidate.length > 90 ? `${candidate.slice(0, 87).trim()}…` : candidate;
    if (
      trimmed.length >= 4 &&
      !/@|https?:|www\./i.test(trimmed) &&
      !projects.some((p) => p.toLowerCase() === trimmed.toLowerCase())
    ) {
      projects.push(trimmed);
    }
    if (projects.length >= 4) break;
  }

  return { skills: skills.slice(0, 12), projects };
}

/* ------------------------------------------------------------------ */
/* Follow-ups, silence, hints                                          */
/* ------------------------------------------------------------------ */

function wordCount(text: string): number {
  return (text || '').trim().split(/\s+/).filter(Boolean).length;
}

const VAGUE_CUES =
  /\b(various things|many things|stuff|things like that|etc\.?|and so on|worked on it|helped out|did some|some work|a lot of things)\b/i;
const EXAMPLE_CUES =
  /\b(example|for instance|when i|once|in my project|at my|during|we built|i built|i implemented|percent|%|\d+\s*(users|customers|clients|seconds|ms|hours|days))\b/i;
const RESULT_CUES =
  /\b(result|outcome|improved|reduced|increased|delivered|launched|resolved|learned|feedback|percent|%|on time|successfully)\b/i;
const ACTION_CUES =
  /\b(i built|i led|i decided|i implemented|i designed|i proposed|i spoke|i organised|i organized|i created|i fixed|i suggested|i took|my role|i was responsible)\b/i;
const PRIORITY_CUES =
  /\b(first|priorit|deadline|impact|urgent|communicate|stakeholder|trade-?off|step|plan|clarify)\b/i;

/* ------------------------------------------------------------------ */
/* Adaptive counter-questioning (pure, deterministic, offline-safe)    */
/* ------------------------------------------------------------------ */

/**
 * Why the interviewer is (or is not) asking a counter-question.
 * `bridge` / `skipped` / `depth-cap` / `phase-complete` mean "move on";
 * `candidate-question` means "answer honestly, then continue" (not a probe);
 * every other value is a probing counter-question category.
 */
export type CounterQuestionReason =
  | 'short-answer'
  | 'vague-answer'
  | 'no-example'
  | 'missing-own-role'
  | 'missing-result'
  | 'missing-detail'
  | 'unsupported-claim'
  | 'deeper-probe'
  | 'candidate-question'
  | 'skipped'
  | 'empty-answer'
  | 'depth-cap'
  | 'bridge'
  | 'phase-complete';

/** Alias: some callers prefer "category" wording for the same value. */
export type CounterQuestionCategory = CounterQuestionReason;

export interface AnswerSignals {
  wordCount: number;
  /** Below the mode's short-answer threshold (Easy 20 / Normal 35 / Hard 30). */
  isShort: boolean;
  /** Hedging or generic phrasing without concrete detail to back it up. */
  isVague: boolean;
  hasExample: boolean;
  /** The candidate describes their own actions/ownership, not just "we". */
  hasOwnRole: boolean;
  hasResult: boolean;
  hasMetric: boolean;
  /** Skills/projects/technologies literally mentioned, in mention order. */
  keywords: string[];
  mentionedSkills: string[];
  mentionedProjects: string[];
  /** The candidate asked the interviewer a question. */
  asksQuestion: boolean;
  candidateQuestion: boolean;
  /** Strong claim (expert/always/improved…) with no example or metric. */
  unsupportedClaim: boolean;
  /** Example + own role + result at a reasonable length, not vague. */
  isStrong: boolean;
  isComplete: boolean;
}

export interface AnswerSignalContext {
  phase?: InterviewPhase;
  mode?: InterviewMode;
  difficulty?: InterviewMode;
  round?: InterviewRound;
  knownSkills?: string[];
  knownTerms?: string[];
  projects?: string[];
  question?: string;
}

export interface CounterQuestionDecision {
  shouldCounter: boolean;
  reason: CounterQuestionReason;
  /** Same value as `reason`, for callers that use category wording. */
  category: CounterQuestionCategory;
  /** Topic of the answer being probed/bridged from (keyword or phase topic). */
  topic: string;
  action: 'counter' | 'bridge' | 'answer-then-continue' | 'move-on';
  /** Counter-questions already asked on this topic chain (cap is 2). */
  depth: number;
  maxDepth: 2;
  signals: AnswerSignals;
}

export interface LocalNextTurnResult {
  shouldEnd: boolean;
  nextPhase: InterviewPhase;
  nextPhaseLabel: string;
  isFollowUp: boolean;
  /** True when this turn is an adaptive counter-question on the last answer. */
  isCounterQuestion: boolean;
  /** Topic of the question being asked now (counter topic or next phase). */
  topic: string;
  /** Topic derived from the candidate's last answer. */
  answerTopic: string;
  /** Decision category for the last answer (probe reason or bridge reason). */
  counterReason: CounterQuestionReason;
  /** Counter depth of the last answer's topic chain when decided. */
  followUpDepth: number;
  reaction: string;
  question: string;
}

const HEDGING_CUES =
  /\b(maybe|probably|i think|i guess|sort of|kind of|generally|usually|basically|more or less|somewhat|fairly|quite a lot|a bit of everything)\b/gi;
const GENERIC_CUES =
  /\b(various things|many things|stuff|things like that|etc\.?|and so on|worked on it|helped out|did some|some work|a lot of things|different things|all kinds of|whatever was needed)\b/i;
const STRONG_CLAIM_CUES =
  /\b(expert|excellent|outstanding|highly skilled|very good|proficient|strong knowledge|deep knowledge|best|always|never fail|increased|improved|reduced|boosted|led the team|managed the team)\b/i;
const METRIC_CUES =
  /(\d+(?:\.\d+)?\s*(?:%|percent|users|customers|clients|seconds|secs|ms|minutes|hours|days|weeks|months|requests|records|rows|people|students)\b|\b(?:PKR|Rs\.?)\s*[\d,]+|\bfrom\s+\d+\s+to\s+\d+\b)/i;
const OWN_ROLE_CUES =
  /\b(i built|i led|i owned|i decided|i implemented|i designed|i proposed|i created|i fixed|i suggested|i organised|i organized|i wrote|i developed|i tested|i debugged|i handled|i spoke|i took|i personally|my role|my part|i was responsible|responsible for)\b/i;
const EXAMPLE_DETAIL_CUES =
  /\b(for example|for instance|when i|once,? i|in my project|in my final year project|during my|at my internship|we built|i built|i implemented|one time|a specific|specifically,? when)\b/i;

const KEYWORD_STOPWORDS = new Set([
  'i', 'the', 'a', 'an', 'in', 'on', 'at', 'for', 'my', 'we', 'when', 'during',
  'after', 'before', 'then', 'so', 'but', 'and', 'if', 'it', 'this', 'that',
  'there', 'here', 'one', 'two', 'first', 'second', 'final', 'year', 'project',
  'team', 'work', 'role', 'job', 'company', 'university', 'college', 'school',
  'lahore', 'karachi', 'islamabad', 'pakistan', 'monday', 'tuesday', 'wednesday',
  'thursday', 'friday', 'saturday', 'sunday', 'january', 'february', 'march',
  'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november',
  'december', 'star', 'thank', 'thanks', 'yes', 'no', 'okay', 'well',
]);

type KnownSkillsInput =
  | string[]
  | { knownSkills?: string[]; knownTerms?: string[]; projects?: string[] }
  | undefined;

function flattenKnownSkills(input: KnownSkillsInput): string[] {
  if (!input) return [];
  const list = Array.isArray(input)
    ? input
    : [...(input.knownSkills ?? []), ...(input.knownTerms ?? []), ...(input.projects ?? [])];
  return list.filter((item, index, all) =>
    Boolean(item?.trim()) &&
    all.findIndex((other) => other.toLowerCase() === item.toLowerCase()) === index
  );
}

/**
 * Extracts skills, technologies, and project names the candidate literally
 * mentioned: known skills (built-in list plus caller-supplied terms),
 * "project called/named X" and quoted names, and capitalised / CamelCase
 * phrases. Nothing is inferred beyond the answer text. Mention order is
 * preserved and overlapping matches (React inside React Native) are merged.
 */
export function extractAnswerKeywords(answer: string, knownSkills?: KnownSkillsInput): string[] {
  const text = answer || '';
  if (!text.trim()) return [];
  const found: Array<{ value: string; index: number; end: number }> = [];
  const add = (value: string, index: number) => {
    const clean = value.trim().replace(/[.,;:!?]+$/, '');
    if (clean.length < 2 || clean.length > 60) return;
    if (KEYWORD_STOPWORDS.has(clean.toLowerCase())) return;
    const end = index + clean.length;
    const overlaps = found.some((item) => index < item.end && end > item.index);
    const duplicate = found.some((item) => item.value.toLowerCase() === clean.toLowerCase());
    if (!overlaps && !duplicate) found.push({ value: clean, index, end });
  };

  // Known skills first (longest first so React Native wins over React).
  const known = [...flattenKnownSkills(knownSkills), ...KNOWN_SKILLS]
    .filter((skill, index, all) =>
      all.findIndex((other) => other.toLowerCase() === skill.toLowerCase()) === index
    )
    .sort((a, b) => b.length - a.length);
  for (const skill of known) {
    const pattern = new RegExp(
      `(?<![A-Za-z0-9+#.])${escapeRegExp(skill)}(?![A-Za-z0-9+#])`,
      'i'
    );
    const match = pattern.exec(text);
    if (match) add(skill, match.index);
  }

  // Explicit project naming: "project called Pathway", "app named PulseBoard",
  // "my final year project Pathway Platform", and quoted names.
  const projectPatterns = [
    /\b(?:project|app|application|platform|system|website|tool)\s+(?:called|named)\s+["“]?([A-Z][\w-]*(?:\s+[A-Z][\w-]*)*)/g,
    /\b(?:called|named)\s+["“]([^"”]{2,40})["”]/g,
    /\bproject\s+([A-Z][\w-]*(?:\s+[A-Z][\w-]*)*)/g,
    /["“]([A-Z][^"”]{1,39})["”]/g,
  ];
  for (const pattern of projectPatterns) {
    for (const match of text.matchAll(pattern)) {
      const value = match[1].trim();
      const index = text.indexOf(value, match.index);
      if (index >= 0) add(value, index);
    }
  }

  // Capitalised / CamelCase / acronym phrases (project and product names).
  for (const match of text.matchAll(/\b[A-Z][a-zA-Z0-9]*(?:\s+[A-Z][a-zA-Z0-9]*){0,3}\b/g)) {
    const words = match[0].split(/\s+/);
    while (words.length > 0 && KEYWORD_STOPWORDS.has(words[0].toLowerCase())) words.shift();
    while (
      words.length > 0 &&
      KEYWORD_STOPWORDS.has(words[words.length - 1].toLowerCase())
    ) words.pop();
    if (words.length === 0) continue;
    const phrase = words.join(' ');
    const index = text.indexOf(phrase, match.index);
    if (index < 0) continue;
    if (words.length === 1) {
      const word = words[0];
      const isCamelCase = /[a-z][A-Z]/.test(word) || /\d/.test(word);
      const isAcronym = /^[A-Z]{2,}$/.test(word);
      const before = text.slice(0, index).trimEnd();
      const atSentenceStart = before === '' || /[.!?]$/.test(before);
      // A lone capitalised word opening a sentence is usually just grammar.
      if (atSentenceStart && !isCamelCase && !isAcronym) continue;
      if (!isCamelCase && !isAcronym && word.length < 4) continue;
    }
    add(phrase, index);
  }

  return found.sort((a, b) => a.index - b.index).slice(0, 8).map((item) => item.value);
}

function shortThreshold(mode: InterviewMode): number {
  return mode === 'Easy' ? 20 : mode === 'Hard' ? 30 : 35;
}

/**
 * Content signals from one answer. Heuristics only — they describe what the
 * answer contains (example/role/result/keywords), never emotion, confidence,
 * or honesty. A claim is "unsupported" only in the narrow sense that the
 * answer itself offers no example or metric behind it yet.
 */
export function analyzeAnswerSignals(
  answer: string,
  context: AnswerSignalContext = {}
): AnswerSignals {
  const text = answer || '';
  const mode = context.mode ?? context.difficulty ?? 'Normal';
  const words = wordCount(text);
  const known = [
    ...(context.knownSkills ?? []),
    ...(context.knownTerms ?? []),
    ...(context.projects ?? []),
  ];
  const keywords = extractAnswerKeywords(text, known);
  const knownLower = new Set([...KNOWN_SKILLS, ...known].map((s) => s.toLowerCase()));
  const mentionedSkills = keywords.filter((k) => knownLower.has(k.toLowerCase()));
  const mentionedProjects = keywords.filter((k) => !knownLower.has(k.toLowerCase()));

  const hasExample = EXAMPLE_DETAIL_CUES.test(text) || EXAMPLE_CUES.test(text);
  const hasOwnRole = OWN_ROLE_CUES.test(text) || ACTION_CUES.test(text);
  const hasMetric = METRIC_CUES.test(text);
  const hasResult = RESULT_CUES.test(text) || hasMetric;
  const hasConcreteDetail = hasExample || hasMetric || (hasOwnRole && hasResult);
  const hedgeCount = (text.match(HEDGING_CUES) ?? []).length;
  const isVague =
    words > 0 &&
    ((GENERIC_CUES.test(text) || VAGUE_CUES.test(text)) && !hasConcreteDetail ||
      (hedgeCount >= 2 && !hasConcreteDetail) ||
      (hedgeCount >= 1 && !hasExample && !hasMetric && words < 60));
  const asksQuestion =
    text.includes('?') ||
    /\b(i have a question|may i ask|can i ask|my question is)\b/i.test(text);
  const unsupportedClaim =
    STRONG_CLAIM_CUES.test(text) && !hasExample && !hasMetric && words > 0;
  const isStrong = words >= 45 && hasExample && hasOwnRole && hasResult && !isVague;

  return {
    wordCount: words,
    isShort: words > 0 && words < shortThreshold(mode),
    isVague,
    hasExample,
    hasOwnRole,
    hasResult,
    hasMetric,
    keywords,
    mentionedSkills,
    mentionedProjects,
    asksQuestion,
    candidateQuestion: asksQuestion,
    unsupportedClaim,
    isStrong,
    isComplete: isStrong,
  };
}

const PHASE_TOPICS: Record<InterviewPhase, string> = {
  greeting: 'warm-up',
  intro: 'background-and-motivation',
  'cv-deep-dive': 'cv-experience',
  technical: 'technical-skills',
  behavioral: 'behavioural-example',
  situational: 'situational-judgement',
  'candidate-questions': 'candidate-questions',
  closing: 'closing',
};

export function normalizeTopic(topic: string): string {
  return (topic || '').trim().toLowerCase().replace(/\s+/g, '-');
}

/**
 * Topic for an answer/phase: the first concrete keyword mentioned (so
 * counters stay anchored to e.g. "Node.js"), else the phase topic slug.
 */
export function deriveTopic(
  input:
    | InterviewPhase
    | {
        phase?: InterviewPhase;
        answer?: string;
        keywords?: string[];
        knownSkills?: string[];
      },
  answer?: string,
  knownSkills?: string[]
): string {
  const phase = typeof input === 'string' ? input : input.phase;
  const text = typeof input === 'string' ? answer : input.answer;
  const keywords =
    typeof input === 'string'
      ? text
        ? extractAnswerKeywords(text, knownSkills)
        : []
      : input.keywords ??
        (text ? extractAnswerKeywords(text, input.knownSkills) : []);
  if (keywords.length > 0) return keywords[0];
  return phase ? PHASE_TOPICS[phase] : 'general';
}

type HistoryTurnLike = Pick<
  InterviewTurnRecord,
  'phase' | 'question' | 'answer' | 'isFollowUp'
> & { skipped?: boolean };

/**
 * Topics already probed by earlier counter/follow-up questions. By default
 * only follow-up turns count (a main question mentioning React does not mean
 * React is "covered"); pass followUpsOnly:false to include every turn.
 */
export function getCoveredTopics(
  history: HistoryTurnLike[] = [],
  knownSkills?: string[],
  options: { followUpsOnly?: boolean } = {}
): string[] {
  const followUpsOnly = options.followUpsOnly ?? true;
  const topics: string[] = [];
  for (const turn of history) {
    if (followUpsOnly && !turn.isFollowUp) continue;
    const topic = deriveTopic({
      phase: turn.phase,
      answer: `${turn.question} ${turn.answer}`,
      knownSkills,
    });
    if (!topics.some((t) => normalizeTopic(t) === normalizeTopic(topic))) {
      topics.push(topic);
    }
  }
  return topics;
}

/** Alias for getCoveredTopics. */
export const coveredTopicsFromHistory = getCoveredTopics;
/** Alias emphasising the default (probed topics only). */
export const getProbedTopics = getCoveredTopics;

/** Counter depth of the trailing same-phase chain ending at the last turn. */
export function getFollowUpDepth(
  history: HistoryTurnLike[] = [],
  phase?: InterviewPhase
): number {
  let depth = 0;
  for (let i = history.length - 1; i >= 0; i--) {
    const turn = history[i];
    if (phase && turn.phase !== phase) break;
    if (!turn.isFollowUp) break;
    depth += 1;
  }
  return depth;
}

/**
 * Adaptive counter-question decision. Rules, in order:
 *  1. Skipped/empty answer -> never counter; move on gently.
 *  2. Candidate asked a question -> answer honestly, then continue
 *     (category `candidate-question`; not a probe).
 *  3. Greeting / candidate-questions / closing -> move on.
 *  4. Depth >= 2 on this topic chain -> move on (`depth-cap`); at most two
 *     counter-questions per topic, however vague the answers stay.
 *  5. Short answer (mode threshold) -> counter (`short-answer`).
 *  6. Vague/hedging answer with no concrete detail -> counter.
 *  7. Unsupported strong claim -> counter asking for evidence.
 *  8. Missing evidence for the phase (no example / no own role / no result /
 *     no situational priorities). Hard probes at any length; Normal/Easy
 *     only while the answer is still shortish, so a long answer moves on.
 *  9. Strong complete answer -> deeper probe on Hard, or on Normal in a
 *     Technical round's technical phase; Easy (and Normal otherwise)
 *     bridges to the next planned question.
 * 10. A topic already probed in an earlier chain is not probed deeper, and
 *     is not countered again once this chain already has one counter —
 *     the interview moves on instead of repeating itself.
 * Otherwise the answer is good enough: bridge to the next planned question.
 */
export function decideCounterQuestion(params: {
  answer: string;
  skipped?: boolean;
  mode?: InterviewMode;
  difficulty?: InterviewMode;
  round?: InterviewRound;
  phase?: InterviewPhase;
  followUpDepth?: number;
  topicDepth?: number;
  depth?: number;
  isFollowUp?: boolean;
  coveredTopics?: string[];
  history?: HistoryTurnLike[];
  knownSkills?: string[];
  knownTerms?: string[];
  question?: string;
}): CounterQuestionDecision {
  const mode = params.mode ?? params.difficulty ?? 'Normal';
  const phase = params.phase ?? 'intro';
  const history = params.history ?? [];
  const known = [...(params.knownSkills ?? []), ...(params.knownTerms ?? [])];
  const signals = analyzeAnswerSignals(params.answer, {
    phase, mode, round: params.round, knownSkills: known, question: params.question,
  });
  const topic = deriveTopic({ phase, keywords: signals.keywords });
  const depth =
    params.followUpDepth ??
    params.topicDepth ??
    params.depth ??
    (history.length > 0
      ? getFollowUpDepth(history, phase)
      : params.isFollowUp
        ? 1
        : 0);

  // Topics probed in earlier chains (excluding the current chain's turns).
  let covered = params.coveredTopics;
  if (!covered && history.length > 0) {
    let chainStart = history.length - 1;
    while (chainStart > 0 && history[chainStart].isFollowUp) chainStart -= 1;
    covered = getCoveredTopics(history.slice(0, chainStart), known);
  }
  const topicAlreadyCovered = (covered ?? []).some(
    (coveredTopic) => normalizeTopic(coveredTopic) === normalizeTopic(topic)
  );

  const decide = (
    shouldCounter: boolean,
    reason: CounterQuestionReason,
    action: CounterQuestionDecision['action']
  ): CounterQuestionDecision => ({
    shouldCounter, reason, category: reason, topic, action, depth, maxDepth: 2, signals,
  });
  const counter = (reason: CounterQuestionReason): CounterQuestionDecision => {
    // Repeat avoidance: never deepen a covered topic, and never counter a
    // covered topic twice within one chain.
    if (topicAlreadyCovered && (reason === 'deeper-probe' || depth >= 1)) {
      return decide(false, 'bridge', 'bridge');
    }
    return decide(true, reason, 'counter');
  };

  if (params.skipped) return decide(false, 'skipped', 'move-on');
  if (signals.wordCount === 0) return decide(false, 'empty-answer', 'move-on');
  if (signals.asksQuestion) {
    return decide(false, 'candidate-question', 'answer-then-continue');
  }
  if (phase === 'greeting' || phase === 'candidate-questions' || phase === 'closing') {
    return decide(false, 'phase-complete', 'move-on');
  }
  if (depth >= 2) return decide(false, 'depth-cap', 'bridge');

  if (signals.wordCount < shortThreshold(mode)) return counter('short-answer');
  if (signals.isVague) return counter('vague-answer');
  if (signals.unsupportedClaim) return counter('unsupported-claim');

  const words = signals.wordCount;
  const strict = mode === 'Hard';
  if (phase === 'behavioral') {
    const limit = mode === 'Easy' ? 60 : 80;
    if (!signals.hasOwnRole && (strict || words < limit)) return counter('missing-own-role');
    if (!signals.hasResult && (strict || words < limit)) return counter('missing-result');
  } else if (phase === 'technical' || phase === 'cv-deep-dive') {
    const exampleLimit = phase === 'technical' ? (mode === 'Easy' ? 50 : 70) : 60;
    if (!signals.hasExample && (strict || words < exampleLimit)) return counter('no-example');
    if (!signals.hasOwnRole && (strict || words < 80)) return counter('missing-own-role');
    if (phase === 'cv-deep-dive' && !signals.hasResult && strict) {
      return counter('missing-result');
    }
  } else if (phase === 'situational') {
    if (strict && !PRIORITY_CUES.test(params.answer)) return counter('missing-detail');
  } else if (phase === 'intro') {
    if (strict && !signals.hasExample && words < 80) return counter('no-example');
  }

  if (signals.isStrong) {
    const deeper =
      mode === 'Hard' ||
      (mode === 'Normal' && params.round === 'Technical' && phase === 'technical');
    if (deeper) return counter('deeper-probe');
    return decide(false, 'bridge', 'bridge');
  }

  return decide(false, 'bridge', 'bridge');
}

/**
 * Offline counter-question wording. Templates reference the concrete
 * keyword/skill/project from the candidate's answer when there is one, vary
 * by reason, depth (second counter changes angle), round, and difficulty,
 * and rotate away from any question already asked in `history`.
 */
export function buildCounterQuestion(params: {
  reason?: CounterQuestionReason;
  category?: CounterQuestionReason;
  phase?: InterviewPhase;
  mode?: InterviewMode;
  difficulty?: InterviewMode;
  round?: InterviewRound;
  topic?: string;
  keyword?: string;
  answer?: string;
  depth?: number;
  followUpDepth?: number;
  history?: HistoryTurnLike[];
  knownSkills?: string[];
}): string {
  const reason = params.reason ?? params.category ?? 'no-example';
  const mode = params.mode ?? params.difficulty ?? 'Normal';
  const phase = params.phase ?? 'intro';
  const depth = params.followUpDepth ?? params.depth ?? 0;
  const phaseTopicSlugs = new Set(Object.values(PHASE_TOPICS));
  const keyword =
    params.keyword ??
    (params.topic && !phaseTopicSlugs.has(params.topic) ? params.topic : undefined) ??
    (params.answer
      ? extractAnswerKeywords(params.answer, params.knownSkills)[0]
      : undefined);
  const k = keyword ? ` ${keyword}` : '';
  const mentioned = keyword ? `You mentioned ${keyword}. ` : '';
  const gentle = mode === 'Easy';
  const probing = mode === 'Hard' || params.round === 'Technical';

  const byReason: Partial<Record<CounterQuestionReason, string[]>> = {
    'short-answer': [
      `${mentioned}Could you expand on that a little — one real example${keyword ? ` of how you used ${keyword}` : ''}, what your own role was, and how it turned out?`,
      gentle
        ? 'Could you tell me a little more about that? One small real example — what happened, what you did, and how it ended — would help me picture it.'
        : `Let us add some detail there.${mentioned ? ` ${mentioned.trim()}` : ''} What is one concrete situation behind that answer, and what did you personally do?`,
      `What happened next in that story${k ? ` with${k}` : ''}, and what was the result of what you did?`,
    ],
    'vague-answer': [
      `${mentioned}I want to picture the specifics — can you give one real example${keyword ? ` involving ${keyword}` : ''}: what was the situation, what did you personally do, and what was the result?`,
      gentle
        ? `Let us make that concrete together.${mentioned ? ` ${mentioned.trim()}` : ''} Pick one real moment behind that answer and walk me through what you did, step by step.`
        : `That is still quite general.${mentioned ? ` ${mentioned.trim()}` : ''} Which specific piece of work are you thinking of, what was your own part in it, and how did it turn out?`,
      `If you had to point to one piece of evidence for that${k ? ` around${k}` : ''} — a result, feedback, or measure — what would it be?`,
    ],
    'no-example': [
      probing
        ? `Give me a concrete case${keyword ? ` using ${keyword}` : ''}. What exactly did you build, debug, or decide, what trade-off or edge case did you hit, and how did you test that it worked?`
        : `Could you walk me through one real example${keyword ? ` of how you used ${keyword} in practice` : ' from a project, internship, or coursework'} — what you did personally, and how it turned out?`,
      `${mentioned}When did you last use that in real work, and what was the hardest part of it for you?`,
      `What would you do differently if you faced that same situation${k ? ` with${k}` : ''} again, and why?`,
    ],
    'missing-own-role': [
      `What was your own role in that, separate from the rest of the team${keyword ? ` — particularly around ${keyword}` : ''}? Which decisions or pieces of work were personally yours?`,
      `${mentioned}Which part of that work would not have happened without you, and what did you personally deliver?`,
      `How did you coordinate your part${k ? ` of the ${keyword} work` : ''} with everyone else, and where did you have to make a call yourself?`,
    ],
    'missing-result': [
      `How did that turn out in the end${keyword ? ` for ${keyword}` : ''}? Was there a result, feedback, or measure that showed whether it worked?`,
      `${mentioned}What changed because of what you did — for users, the team, or the project — and how do you know?`,
      `What did you learn from how that ended${k ? ` with${k}` : ''}, and what would you repeat or avoid next time?`,
    ],
    'missing-detail': [
      'What would your very first step be, how would you prioritise, and who would you communicate with first?',
      probing
        ? 'And if a key stakeholder pushed back on that plan a day before the deadline, how exactly would you get everyone aligned?'
        : 'What trade-off would you be most careful about there, and how would you explain it to the people affected?',
      'How would you know your approach was working, and what would make you change course?',
    ],
    'unsupported-claim': [
      `That is a strong claim${keyword ? ` about ${keyword}` : ''} — can you back it with one real example? What did you do, and what evidence or result showed it worked?`,
      `${mentioned}What is the most challenging thing you have actually handled there, and how did it turn out?`,
      `Where are the limits of that strength${k ? ` with${k}` : ''} — what would you still want to improve, and how are you working on it?`,
    ],
    'deeper-probe': [
      probing
        ? `${mentioned}That was a solid example — let us go deeper. What was the hardest trade-off or edge case${keyword ? ` with ${keyword}` : ''}, what alternatives did you consider, and what would you change now?`
        : `${mentioned}That was a clear example. What was the most difficult decision inside it, and how did you choose between the options?`,
      phase === 'behavioral'
        ? 'What did that experience change about how you work with other people now?'
        : `How did you make sure that work${k ? ` on${k}` : ''} stayed correct and maintainable as it grew — testing, structure, or documentation?`,
      `If that situation came back at twice the scale${k ? ` for${k}` : ''}, what would break first, and what would you deliberately not change yet?`,
    ],
    'candidate-question': [
      'Thank you for asking — let me answer what I can honestly, and then we will continue with the next question.',
    ],
  };

  const templates = byReason[reason] ?? byReason['no-example']!;
  const history = params.history ?? [];
  const asked = new Set(
    history.map((turn) => turn.question.trim().toLowerCase().replace(/\s+/g, ' '))
  );
  // Depth selects the angle: first counter uses the primary template, the
  // second counter deliberately changes angle instead of re-asking.
  const start = depth % templates.length;
  for (let offset = 0; offset < templates.length; offset++) {
    const candidate = templates[(start + offset) % templates.length];
    if (!asked.has(candidate.trim().toLowerCase().replace(/\s+/g, ' '))) {
      return candidate;
    }
  }
  // Every variant was already asked verbatim: change the angle explicitly
  // rather than repeating a question word for word.
  return `${templates[start].replace(/\?$/, '')} — please use a different example from earlier if you can?`;
}

/** Alias emphasising that this wording needs no network/AI call. */
export const buildOfflineCounterQuestion = buildCounterQuestion;

/**
 * Backward-compatible follow-up gate for existing callers. Delegates to
 * decideCounterQuestion, except that a bare `isFollowUp: true` keeps the
 * legacy single-follow-up behaviour (existing tests/callers rely on it);
 * callers that want the depth-2 counter chain should pass followUpDepth
 * explicitly or use decideCounterQuestion directly.
 */
export function shouldAskFollowUp(params: {
  mode: InterviewMode;
  phase: InterviewPhase;
  answer: string;
  skipped: boolean;
  isFollowUp: boolean;
  round?: InterviewRound;
  followUpDepth?: number;
  topicDepth?: number;
  coveredTopics?: string[];
  history?: HistoryTurnLike[];
  knownSkills?: string[];
}): boolean {
  const depth =
    params.followUpDepth ?? params.topicDepth ?? (params.isFollowUp ? 2 : 0);
  return decideCounterQuestion({
    answer: params.answer,
    skipped: params.skipped,
    mode: params.mode,
    round: params.round,
    phase: params.phase,
    followUpDepth: depth,
    coveredTopics: params.coveredTopics,
    history: params.history,
    knownSkills: params.knownSkills,
  }).shouldCounter;
}

/** One gentle nudge after a long silence; null before that or once used. */
export function getSilencePrompt(
  secondsSilent: number,
  alreadyPrompted: boolean
): string | null {
  if (alreadyPrompted || secondsSilent < 18) return null;
  return 'Take your time — there is no rush. If it helps, start with the first thing that comes to mind, or you can type your answer instead. And if you would rather move on, you can skip this question.';
}

const HINTS: Record<InterviewPhase, { easy: string; normal: string }> = {
  greeting: {
    easy: 'Just answer naturally, like you would meeting someone at the office for the first time.',
    normal: 'Keep it brief and friendly.',
  },
  intro: {
    easy: 'Try: who you are, your strongest experience, and why this role fits you. Aim for about one minute.',
    normal: 'Present, past, then why this role — keep it near one minute.',
  },
  'cv-deep-dive': {
    easy: 'Pick one project: the problem, what you personally did, the tools you used, and the result.',
    normal: 'Problem, your personal contribution, tools, measurable result.',
  },
  technical: {
    easy: 'Think out loud step by step. An example from a project, internship, or coursework is perfectly fine.',
    normal: 'State your approach first, then steps, trade-offs, and one real example.',
  },
  behavioral: {
    easy: 'Use STAR: the Situation, your Task, the Action you took, and the Result.',
    normal: 'STAR format — spend most of the time on your action and the result.',
  },
  situational: {
    easy: 'Explain your first step, how you would prioritise, and who you would communicate with.',
    normal: 'First step, priorities, trade-offs, and communication.',
  },
  'candidate-questions': {
    easy: 'Ask about the team, day-to-day work, growth, or the next steps in the process.',
    normal: 'One or two thoughtful questions about the role or team.',
  },
  closing: {
    easy: 'Thank the interviewer and confirm you are happy to answer anything else.',
    normal: 'A short, polite thank-you is enough.',
  },
};

/**
 * A hint for the current phase. Easy always gets a full hint, Normal a brief
 * one, and Hard none — except greeting/candidate-questions, where a small
 * prompt is still fair.
 */
export function getHintForPhase(
  phase: InterviewPhase,
  mode: InterviewMode
): string | null {
  const hint = HINTS[phase];
  if (!hint) return null;
  if (mode === 'Easy') return hint.easy;
  if (mode === 'Normal') return hint.normal;
  if (phase === 'greeting' || phase === 'candidate-questions') return hint.normal;
  return null;
}

/* ------------------------------------------------------------------ */
/* Opening greeting                                                    */
/* ------------------------------------------------------------------ */

function firstNameOf(candidateName: string): string {
  return (candidateName || '').trim().split(/\s+/)[0] || 'there';
}

function approxMinutes(questionCount: number): number {
  return Math.max(5, Math.round((questionCount * 2.2) / 5) * 5);
}

export function buildOpeningGreeting(params: {
  candidateName: string;
  interviewerName: string;
  interviewerRole: string;
  jobTitle: string;
  company: string;
  round: InterviewRound;
  mode: InterviewMode;
  questionCount: number;
}): { reaction: string; question: string } {
  const firstName = firstNameOf(params.candidateName);
  const roundLabel =
    params.round === 'HR'
      ? 'HR round'
      : (INTERVIEW_ROUNDS.find((r) => r.id === params.round)?.label ?? 'interview').toLowerCase();
  const roleArticle = params.interviewerRole.startsWith('HR ') ? 'an' : 'a';
  const minutes = approxMinutes(params.questionCount);

  const format =
    params.mode === 'Easy'
      ? `There is no pressure here — I will ask ${params.questionCount} questions over roughly ${minutes} minutes, you can take thinking time before each one, and hints are available if you want them. You can speak or type your answers, and skip anything you would rather not answer. At the end you will get a feedback report based on what you actually said.`
      : params.mode === 'Hard'
        ? `I will ask ${params.questionCount} questions over roughly ${minutes} minutes, and I will probe for specifics and examples, so keep your answers focused. You can speak or type, and skip if you must. At the end you will get a feedback report based on your answers.`
        : `I will ask ${params.questionCount} questions over roughly ${minutes} minutes. Answer naturally, take a moment to think whenever you need it, and feel free to speak or type. You can skip a question if you would rather move on. At the end you will get a feedback report based on what you actually said.`;

  const reaction =
    `Assalam-o-Alaikum, ${firstName}, and welcome. I'm ${params.interviewerName}, ` +
    `and I'll be your interviewer for this practice session. ` +
    `We'll practise the ${roundLabel} for the ${params.jobTitle} role at ${params.company}, ` +
    `with me asking questions the way ${roleArticle} ${params.interviewerRole} would. ${format}`;

  let question: string;
  switch (params.round) {
    case 'Technical':
      question =
        params.mode === 'Hard'
          ? `Before we get technical — what have you been building or working on lately that you found genuinely interesting?`
          : `To ease in, how is your day going, and what have you been building or learning lately that you have enjoyed?`;
      break;
    case 'Behavioural':
      question = `To start, how is your day going so far, and how are you feeling about practising interview stories today?`;
      break;
    case 'HR':
      question = `To start, how is your day going, and where in Pakistan are you based at the moment?`;
      break;
    case 'Full':
    default:
      question =
        params.mode === 'Hard'
          ? `Let us warm up briefly — how is your day going, and what made this ${params.jobTitle} role stand out to you?`
          : `How is your day going so far, and what caught your eye about this ${params.jobTitle} role?`;
      break;
  }

  return { reaction, question };
}

/* ------------------------------------------------------------------ */
/* Local next-turn engine                                              */
/* ------------------------------------------------------------------ */

/** First candidate from `candidates` that literally appears in `text`. */
function mentionedIn(text: string, candidates: string[]): string | null {
  const lower = (text || '').toLowerCase();
  for (const candidate of candidates) {
    if (candidate && lower.includes(candidate.toLowerCase())) return candidate;
  }
  return null;
}

function formatPkr(amount: number): string {
  return `PKR ${Math.round(amount).toLocaleString('en-PK')}`;
}

/**
 * Brief, content-based reactions. Varied by turn number so the interviewer
 * does not repeat the same line, and only referencing things the candidate
 * actually mentioned. Never claims to read emotion or confidence.
 */
function buildReaction(params: {
  mode: InterviewMode;
  history: InterviewTurnRecord[];
  knownTerms: string[];
  firstName: string;
}): string {
  const { mode, history, knownTerms, firstName } = params;
  const last = history[history.length - 1];
  if (!last) return `Let us begin, ${firstName}.`;
  if (last.skipped) return 'No problem at all — let us move on to the next one.';
  if (last.phase === 'greeting') return `Thank you, ${firstName}.`;

  const mention =
    extractAnswerKeywords(last.answer, knownTerms)[0] ??
    mentionedIn(last.answer, knownTerms);
  const turn = history.length;

  if (mention && turn % 2 === 0) {
    const withMention = [
      `You mentioned ${mention} there — that is useful context for this role.`,
      `That detail about ${mention} helps me picture your experience.`,
      `Good, the ${mention} part connects directly with what this role needs.`,
    ];
    return withMention[turn % withMention.length];
  }

  const pools: Record<InterviewMode, string[]> = {
    Easy: [
      'Thank you, that was clear.',
      'That is a helpful example, thank you.',
      'Good — that gives me a clear picture.',
      'Thank you for explaining that so plainly.',
      'That makes sense, thank you.',
      'I appreciate you walking me through that.',
    ],
    Normal: [
      'Thank you — that gives me a clear picture.',
      'That is useful context, thank you.',
      'I see, thank you for the detail there.',
      'That helps me understand your experience better.',
      'Thank you, that was well explained.',
      'Understood — let us keep going.',
    ],
    Hard: [
      'Understood. Let us go a level deeper.',
      'Noted. I will press on the specifics next.',
      'That covers the outline — now the detail.',
      'Fair enough. Let us test that a little further.',
      'Noted, thank you. Moving on.',
      'Clear enough. Next question.',
    ],
  };
  const pool = pools[mode];
  return pool[turn % pool.length];
}

/**
 * Honest answer-then-continue reaction when the candidate asks a question
 * mid-interview. Format/report questions can be answered from what this
 * practice session actually is; company-internal details are never guessed.
 */
function candidateQuestionReaction(params: {
  answer: string;
  company: string;
  jobTitle: string;
  firstName: string;
}): string {
  const { answer, company, jobTitle, firstName } = params;
  if (/\b(report|feedback|score|result|evaluation)\b/i.test(answer)) {
    return `Good question, ${firstName}. At the end of this practice session you will get a feedback report based on the answers you actually give here, with notes on each question. Let us continue so the report has plenty to work with.`;
  }
  if (/\b(how long|how many questions|format|skip|hints?)\b/i.test(answer)) {
    return `Good question, ${firstName}. This is a practice session: I ask one question at a time, you can speak or type, take thinking time, and skip anything you would rather not answer. Let us continue with the next one.`;
  }
  return `That is a fair question, ${firstName}. I do not have verified details about ${company}'s internal team, process, or the day-to-day of this ${jobTitle} role in this practice session, so I will not guess — it is exactly the kind of question worth asking the real hiring team. Let us continue with our practice.`;
}

/** Never ask the exact same question twice; ask for a fresh example instead. */
function ensureFreshQuestion(question: string, history: InterviewTurnRecord[]): string {
  const normalize = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!history.some((turn) => normalize(turn.question) === normalize(question))) {
    return question;
  }
  return `${question.replace(/\?\s*$/, '')} — please use a different example from earlier if you can?`;
}

export function buildLocalNextTurn(params: {
  candidateName: string;
  interviewerName: string;
  interviewerRole: string;
  jobTitle: string;
  company: string;
  mode: InterviewMode;
  round: InterviewRound;
  cvSummary: string;
  jobDescription?: string;
  jobSkills?: string[];
  candidateLocation?: string;
  salaryExpectationPkr?: number;
  plan: InterviewPlanItem[];
  history: InterviewTurnRecord[];
}): LocalNextTurnResult {
  const {
    candidateName, jobTitle, company, mode, round, cvSummary,
    jobDescription, jobSkills, candidateLocation, salaryExpectationPkr,
    plan, history,
  } = params;
  const firstName = firstNameOf(candidateName);
  const last = history[history.length - 1];

  const cvSignals = extractCvSignals(cvSummary);
  const jdSignals = jobDescription ? extractCvSignals(jobDescription) : { skills: [], projects: [] };
  const roleSkills = [...(jobSkills ?? []), ...jdSignals.skills].filter(
    (skill, index, all) =>
      skill && all.findIndex((s) => s.toLowerCase() === skill.toLowerCase()) === index
  );
  const knownTerms = [...roleSkills, ...cvSignals.skills, ...cvSignals.projects];

  // Plan items are the questions after the greeting. Follow-ups and the
  // greeting itself do not consume a plan slot.
  const answeredPlanCount = history.filter(
    (turn) => !turn.isFollowUp && turn.phase !== 'greeting'
  ).length;

  /* Closing: candidate-questions answered, or the plan is exhausted. */
  if ((last && last.phase === 'candidate-questions') || answeredPlanCount >= plan.length) {
    const askedSomething = !!last && !last.skipped && last.answer.includes('?');
    const reaction = askedSomething
      ? `That is a fair question, ${firstName}. I do not have verified details about ${company}'s internal team or process in this practice session, so I will not guess — it is exactly the kind of question worth asking the real hiring team, and asking it shows genuine interest in the role.`
      : `Thank you for your time and for answering so openly today, ${firstName}.`;
    return {
      shouldEnd: true,
      nextPhase: 'closing',
      nextPhaseLabel: 'Closing & Next Steps',
      isFollowUp: false,
      isCounterQuestion: false,
      topic: 'closing',
      answerTopic: last
        ? deriveTopic({ phase: last.phase, answer: last.answer, knownSkills: knownTerms })
        : 'closing',
      counterReason: askedSomething ? 'candidate-question' : 'phase-complete',
      followUpDepth: 0,
      reaction,
      question:
        `That brings our practice session to a close. Your feedback report will be ready next, ` +
        `based on the answers you gave here, with notes on each question so you can see what to strengthen. ` +
        `I wish you the very best for the real ${jobTitle} interview, ${firstName}.`,
    };
  }

  /*
   * Adaptive counter-questioning (offline): decide from the last answer's
   * signals, topic depth (cap 2), and topics probed in earlier chains.
   * Counter wording references the concrete keyword/skill/project the
   * candidate mentioned and rotates away from questions already asked.
   */
  const decision = last
    ? decideCounterQuestion({
        answer: last.answer,
        skipped: last.skipped,
        mode,
        round,
        phase: last.phase,
        history,
        knownSkills: knownTerms,
        question: last.question,
      })
    : null;

  if (last && decision?.shouldCounter) {
    const reaction =
      decision.reason === 'deeper-probe'
        ? 'That was a strong, specific answer — let me probe one level deeper on it.'
        : mode === 'Hard'
          ? 'I want to pin down the specifics on that one.'
          : mode === 'Easy'
            ? 'Thank you — let me ask one small follow-up on that.'
            : 'Thank you. One follow-up on that before we move on.';
    return {
      shouldEnd: false,
      nextPhase: last.phase,
      nextPhaseLabel: `${last.phaseLabel.replace(/\s*\(Follow-Up\)$/i, '')} (Follow-Up)`,
      isFollowUp: true,
      isCounterQuestion: true,
      topic: decision.topic,
      answerTopic: decision.topic,
      counterReason: decision.reason,
      followUpDepth: decision.depth,
      reaction,
      question: buildCounterQuestion({
        reason: decision.reason,
        phase: last.phase,
        mode,
        round,
        topic: decision.topic,
        answer: last.answer,
        depth: decision.depth,
        history,
        knownSkills: knownTerms,
      }),
    };
  }

  const nextItem = plan[answeredPlanCount];
  const occurrence = history.filter(
    (turn) => !turn.isFollowUp && turn.phase === nextItem.phase
  ).length;
  const reaction = (() => {
    if (!last || !decision) return buildReaction({ mode, history, knownTerms, firstName });
    if (decision.reason === 'candidate-question' && !last.skipped) {
      return candidateQuestionReaction({
        answer: last.answer, company, jobTitle, firstName,
      });
    }
    if (decision.reason === 'depth-cap') {
      const keyword = decision.signals.keywords[0];
      return keyword
        ? `Thank you — we have explored ${keyword} in enough detail for now, so let us move on to the next area.`
        : 'Thank you — we have explored that in enough detail for now, so let us move on to the next area.';
    }
    if (
      decision.reason === 'bridge' &&
      !last.skipped &&
      last.phase !== 'greeting' &&
      decision.signals.keywords.length > 0
    ) {
      // Bridge using the detail the candidate actually mentioned.
      const keyword = decision.signals.keywords[0];
      const bridges = decision.signals.hasResult
        ? [
            `Thank you — that example involving ${keyword}, and the result you described, gives me a clear picture. Let us move on.`,
            `That detail about ${keyword} and how it turned out is exactly the kind of evidence that helps. Moving on.`,
            `Good — the ${keyword} example connects directly with what this role needs. Let us continue.`,
          ]
        : [
            `You mentioned ${keyword} there — that is useful context for this role. Let us move on.`,
            `That detail about ${keyword} helps me picture your experience. Moving on.`,
            `Good, the ${keyword} part connects directly with what this role needs. Let us continue.`,
          ];
      return bridges[history.length % bridges.length];
    }
    return buildReaction({ mode, history, knownTerms, firstName });
  })();

  const earlierMention = (() => {
    for (let i = history.length - 1; i >= 0; i--) {
      const mention = mentionedIn(history[i].answer, knownTerms);
      if (mention) return mention;
    }
    return null;
  })();

  const pickSkill = (offset: number): string | null => {
    const pool = roleSkills.length > 0 ? roleSkills : cvSignals.skills;
    if (pool.length === 0) return null;
    return pool[(occurrence + offset) % pool.length];
  };

  let question: string;
  switch (nextItem.phase) {
    case 'intro': {
      question =
        occurrence === 0
          ? `To get us started, ${firstName}, tell me about yourself — your background, your strongest experience, and what led you toward this ${jobTitle} role at ${company}.`
          : `Why this role, and why now? What are you hoping this ${jobTitle} position at ${company} helps you grow into over the next couple of years?`;
      break;
    }
    case 'cv-deep-dive': {
      const project = cvSignals.projects[occurrence] ?? cvSignals.projects[0];
      const skill = cvSignals.skills[occurrence] ?? cvSignals.skills[0];
      if (project && occurrence < cvSignals.projects.length) {
        question =
          mode === 'Hard'
            ? `Your CV mentions ${project}. Walk me through it precisely: the problem, your exact ownership, the hardest technical decision, and how the result was measured.`
            : `I noticed ${project} on your CV. Tell me about it — what problem were you solving, what was your own role, and how did it turn out?`;
      } else if (skill) {
        question = `Your CV highlights ${skill}. Where have you used it most seriously, and what is the most challenging thing you have built or handled with it?`;
      } else {
        question =
          occurrence === 0
            ? `Looking at your background, which project, internship, or piece of work are you most proud of, and what impact did it have?`
            : `Tell me about another piece of experience — a project, coursework, or job — that best prepares you for this ${jobTitle} role, and why.`;
      }
      break;
    }
    case 'technical': {
      const skill = pickSkill(0);
      const skillPhrase = skill ? ` using ${skill}` : '';
      const variants = [
        mode === 'Easy'
          ? `Imagine you are asked to build a small feature for this ${jobTitle} role${skillPhrase}. Walk me through, step by step, how you would approach it — an example from a project or coursework is fine.`
          : `Suppose you join as a ${jobTitle} and need to deliver a feature${skillPhrase} within a week. How would you design and build it, and what trade-offs would you watch for?`,
        `A user reports that something you built${skillPhrase} is slow or behaving strangely, but it works on your machine. How do you debug it, step by step?`,
        skill
          ? `Let us go deeper on ${skill}. What is a common mistake people make with it, and how do you test or safeguard your work to avoid it?`
          : `How do you make sure your work is correct and reliable before it reaches users — what does your testing and checking process look like?`,
        mode === 'Hard'
          ? `Your feature${skillPhrase} suddenly gets ten times the users. What breaks first, how would you find out, and what would you change — and what would you deliberately not change yet?`
          : `How would you keep your work maintainable as a project grows — for example, how do you organise code, name things, and document decisions for teammates?`,
      ];
      question = variants[occurrence % variants.length];
      break;
    }
    case 'behavioral': {
      const anchor =
        occurrence > 0 && earlierMention
          ? `Earlier you mentioned ${earlierMention} — thinking of experiences like that, `
          : '';
      const star =
        mode === 'Hard'
          ? ' Be specific about your own actions and the outcome.'
          : ' Walk me through the situation, what you did, and how it ended.';
      const variants = [
        `Tell me about a time you disagreed with a teammate, designer, or manager about how something should be done. How did you handle it?${star}`,
        `${anchor}Tell me about a time you were under real time pressure or a deadline moved closer. What did you do?${star}`,
        `Tell me about a mistake you made at work or in a project. How did you notice it, what did you do, and what did you learn?${star}`,
        `Tell me about a time you helped a teammate or went beyond what was asked of you. What prompted it, and what happened?${star}`,
      ];
      question = variants[occurrence % variants.length];
      break;
    }
    case 'situational': {
      const situationalTotal = plan.filter((item) => item.phase === 'situational').length;
      const isLogisticsSlot =
        round === 'HR' && (situationalTotal <= 1 || occurrence === situationalTotal - 1);
      if (isLogisticsSlot) {
        const salaryPart = salaryExpectationPkr
          ? `You noted an expectation around ${formatPkr(salaryExpectationPkr)} per month — how did you arrive at that figure, and how flexible are you on it?`
          : `What are your salary expectations for this role, in Pakistani rupees per month, and how flexible are you on that figure?`;
        const locationPart = candidateLocation
          ? `You are based in ${candidateLocation} — are you open to relocating within Pakistan or working in a hybrid arrangement if the role needs it?`
          : `Where are you based in Pakistan, and are you open to relocating or working hybrid if the role needs it?`;
        question = `Let me cover a few practical details. ${salaryPart} Also, what is your notice period or earliest joining date? ${locationPart}`;
      } else if (occurrence === 0) {
        question =
          mode === 'Hard'
            ? `Imagine you join ${company} and inherit a ${jobTitle} deliverable that is two weeks behind schedule with unclear requirements. What do you do in your first two days?`
            : `Suppose two urgent things land on your plate at once — an important bug affecting users and a feature deadline. How would you prioritise, and how would you communicate the trade-off?`;
      } else {
        question = `Imagine a stakeholder asks for a big change the day before a deadline, and you believe it would hurt quality. How would you respond and get everyone aligned?`;
      }
      break;
    }
    case 'candidate-questions': {
      question =
        `We are near the end of our time, ${firstName}. Do you have any questions for me about the ${jobTitle} role, ` +
        `the team, or how the process usually works? If I do not have a verified detail, I will say so rather than guess.`;
      break;
    }
    default: {
      question = `Tell me more about how your experience prepares you for this ${jobTitle} role at ${company}.`;
      break;
    }
  }

  return {
    shouldEnd: false,
    nextPhase: nextItem.phase,
    nextPhaseLabel: nextItem.label,
    isFollowUp: false,
    isCounterQuestion: false,
    topic: deriveTopic(nextItem.phase),
    answerTopic: decision?.topic ?? deriveTopic(nextItem.phase),
    counterReason: decision?.reason ?? 'bridge',
    followUpDepth: decision?.depth ?? 0,
    reaction,
    question: ensureFreshQuestion(question, history),
  };
}

/* ------------------------------------------------------------------ */
/* Server prompt context                                               */
/* ------------------------------------------------------------------ */

/**
 * Bounded, factual context for the server-side interviewer prompt. Only
 * candidate/job data that was actually provided is included, truncated so
 * the prompt stays a predictable size.
 */
export function buildInterviewContextSummary(params: {
  jobTitle: string;
  company: string;
  round: InterviewRound;
  mode: InterviewMode;
  jobDescription?: string;
  jobSkills?: string[];
  cvSummary: string;
}): string {
  const truncate = (value: string, max: number) => {
    const clean = (value || '').replace(/\s+/g, ' ').trim();
    return clean.length > max ? `${clean.slice(0, max).trim()}…` : clean;
  };

  const cvSignals = extractCvSignals(params.cvSummary);
  const lines = [
    `Practice interview context (facts provided by the candidate; do not invent beyond these):`,
    `Role: ${params.jobTitle} at ${params.company}. Round: ${params.round}. Difficulty: ${params.mode}.`,
    `You are an honest AI practice interviewer asking questions the way a ${getInterviewerRole(params.round)} would. Never claim to be human, never promise hiring outcomes, and never claim to detect emotion, confidence, or body language.`,
    `Pakistan context: discuss salary only as monthly Pakistani rupees (PKR), and location/relocation within Pakistan where relevant.`,
  ];
  if (params.jobSkills && params.jobSkills.length > 0) {
    lines.push(`Job skills: ${params.jobSkills.slice(0, 12).join(', ')}.`);
  }
  if (params.jobDescription) {
    lines.push(`Job description excerpt: ${truncate(params.jobDescription, 400)}`);
  }
  if (cvSignals.skills.length > 0) {
    lines.push(`Skills found on the candidate CV: ${cvSignals.skills.join(', ')}.`);
  }
  if (cvSignals.projects.length > 0) {
    lines.push(`Projects found on the candidate CV: ${cvSignals.projects.join('; ')}.`);
  }
  if (params.cvSummary) {
    lines.push(`Candidate CV excerpt: ${truncate(params.cvSummary, 400)}`);
  }
  lines.push(
    'Ask one question at a time, react briefly to what the candidate actually said, and follow up when an answer is short or vague.'
  );
  return lines.join('\n').slice(0, 1800);
}
