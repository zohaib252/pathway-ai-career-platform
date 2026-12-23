/**
 * Deterministic, explainable job matching.
 *
 * Weights (documented for FYP viva):
 * - Required-skill match: 50
 * - Preferred/title skill overlap: 15
 * - Experience/title relevance: 15
 * - Location/work-mode fit: 10
 * - Employment-type fit: 10
 * Total: 100. No AI model invents jobs or scores here.
 *
 * Location/work-mode fit (10) is Pakistan-first, in this order:
 * same Pakistani city (10) > remote open to Pakistan/worldwide (9)
 * > another Pakistani city (7) > other remote (6) > work-mode-only
 * match (4) > mismatch (2). No preference is neutral (8).
 */
import { isPakistanLocation, isRemotePakistanOrWorldwide, pakistanCityIn } from './pakistan';
export interface MatchInput {
  userSkills: string[];
  targetJobTitle: string;
  preferredLocation?: string;
  preferredWorkMode?: string;
  preferredEmploymentType?: string;
  job: {
    title: string;
    location: string;
    workMode: string;
    employmentType: string;
    keySkills: string[];
    summary?: string;
    description?: string;
  };
}
export interface MatchResult {
  score: number;
  matchedSkills: string[];
  missingSkills: string[];
  breakdown: {
    requiredSkills: number;
    preferredSkills: number;
    titleRelevance: number;
    locationWorkMode: number;
    employmentType: number;
  };
}

const SYNONYMS: Record<string, string> = {
  js: 'javascript', 'java script': 'javascript', ts: 'typescript',
  'react.js': 'react', reactjs: 'react', 'node.js': 'node', nodejs: 'node',
  'next.js': 'nextjs', 'vue.js': 'vue', 'c#': 'csharp', '.net': 'dotnet',
  'asp.net': 'aspnet', postgres: 'postgresql', 'rest api': 'rest apis',
  'restful api': 'rest apis', 'tailwind css': 'tailwind', tailwindcss: 'tailwind',
  'html5': 'html', 'css3': 'css', 'machine learning': 'machine learning',
  ml: 'machine learning', ai: 'artificial intelligence',
  'ci/cd': 'ci cd', cicd: 'ci cd', 'github actions': 'github actions',
  'amazon web services': 'aws', 'google cloud': 'gcp',
  'ms sql': 'sql server', mssql: 'sql server', mongo: 'mongodb',
  'power bi': 'power bi', 'ui/ux': 'ui ux', 'ux/ui': 'ui ux',
};

export const KNOWN_SKILLS = [
  'javascript','typescript','react','angular','vue','nextjs','node','express','python','django','flask','fastapi',
  'java','spring','csharp','dotnet','aspnet','php','laravel','ruby','rails','go','rust','kotlin','swift','flutter','react native',
  'html','css','tailwind','sass','sql','mysql','postgresql','mongodb','redis','firebase','supabase','graphql','rest apis',
  'git','github','docker','kubernetes','aws','azure','gcp','ci cd','github actions','jenkins','linux','testing','jest','vitest','playwright','cypress',
  'machine learning','artificial intelligence','data analysis','pandas','numpy','tensorflow','pytorch','nlp','computer vision',
  'figma','ui ux','accessibility','seo','wordpress','shopify','excel','power bi','tableau','communication','project management','agile','scrum',
];

export function normalizeSkill(raw: string): string {
  const cleaned = String(raw || '').trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
  return SYNONYMS[cleaned] || cleaned;
}
export function normalizeSkills(skills: string[]): string[] {
  return [...new Set((skills || []).map(normalizeSkill).filter(Boolean))];
}
function containsSkill(text: string, skill: string): boolean {
  const hay = ` ${text.toLowerCase().replace(/[_-]+/g, ' ')} `;
  const aliases = Object.entries(SYNONYMS).filter(([, v]) => v === skill).map(([k]) => k);
  return [skill, ...aliases].some((term) => {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^a-z0-9+#.])${escaped}([^a-z0-9+#.]|$)`, 'i').test(hay);
  });
}
export function extractSkillsFromText(text: string, extra: string[] = []): string[] {
  const found = new Set<string>(normalizeSkills(extra));
  for (const skill of KNOWN_SKILLS) if (containsSkill(text || '', skill)) found.add(skill);
  return [...found];
}
function titleTokens(title: string): string[] {
  return [...new Set(title.toLowerCase().replace(/[^a-z0-9+# ]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !['the','and','for','with','senior','junior','lead'].includes(w)))];
}

/**
 * Pakistan-first location/work-mode score out of 10 (see header comment).
 * Exported so the ordering can be unit-tested directly.
 */
export function scoreLocationWorkMode(
  preferredLocation: string | undefined,
  preferredWorkMode: string | undefined,
  jobLocation: string,
  jobWorkMode: string,
): number {
  const prefLoc = (preferredLocation || '').trim().toLowerCase();
  const prefMode = (preferredWorkMode || '').trim().toLowerCase();
  const jobLoc = String(jobLocation || '').toLowerCase();
  const jobText = `${jobLoc} ${String(jobWorkMode || '').toLowerCase()}`;
  const jobIsRemote = /remote/.test(jobText);
  const jobInPakistan = isPakistanLocation(jobLocation);
  const jobRemotePkWorldwide = isRemotePakistanOrWorldwide(jobLocation, jobWorkMode);

  if (!prefLoc || ['anywhere', 'worldwide', 'worldwide / anywhere'].includes(prefLoc)) return 8;

  if (prefLoc === 'remote - pakistan' || prefLoc === 'remote pakistan') {
    if (jobRemotePkWorldwide && /pakistan/.test(jobText)) return 10;
    if (jobRemotePkWorldwide) return 9; // worldwide-remote includes Pakistan
    if (jobInPakistan) return 8;
    if (jobIsRemote) return 6;
    return 2;
  }
  if (prefLoc === 'remote - worldwide' || prefLoc === 'remote worldwide' || prefLoc === 'remote') {
    if (jobRemotePkWorldwide && /worldwide|anywhere|global/.test(jobText)) return 10;
    if (jobRemotePkWorldwide) return 9;
    if (jobIsRemote) return 7;
    if (jobInPakistan) return 5;
    return 2;
  }

  // A specific place was preferred (usually "<City>, Pakistan").
  const prefCity = pakistanCityIn(preferredLocation || '')?.toLowerCase()
    || prefLoc.split(',')[0].trim();
  const jobCity = pakistanCityIn(jobLocation)?.toLowerCase();
  if (prefCity && (jobCity === prefCity || jobLoc.includes(prefCity))) return 10;
  if (jobRemotePkWorldwide) return 9;
  if (jobInPakistan) return 7;
  if (jobIsRemote) return 6;
  if (prefMode && jobText.includes(prefMode)) return 4;
  return 2;
}

export function calculateJobMatch(input: MatchInput): MatchResult {
  const user = new Set(normalizeSkills(input.userSkills));
  const jobSkills = normalizeSkills(input.job.keySkills.length ? input.job.keySkills : extractSkillsFromText(`${input.job.title} ${input.job.summary || ''} ${input.job.description || ''}`));
  const matchedSkills = jobSkills.filter((s) => user.has(s));
  const missingSkills = jobSkills.filter((s) => !user.has(s));
  const requiredSkills = jobSkills.length ? Math.round((matchedSkills.length / jobSkills.length) * 50) : 25;

  const titleSkills = extractSkillsFromText(input.targetJobTitle);
  const preferredSkills = titleSkills.length
    ? Math.round((titleSkills.filter((s) => jobSkills.includes(s) || containsSkill(input.job.title, s)).length / titleSkills.length) * 15)
    : 8;

  const targetTokens = titleTokens(input.targetJobTitle);
  const jobTitleLower = input.job.title.toLowerCase();
  const titleRelevance = targetTokens.length
    ? Math.round((targetTokens.filter((t) => jobTitleLower.includes(t)).length / targetTokens.length) * 15)
    : 8;

  const locationWorkMode = scoreLocationWorkMode(
    input.preferredLocation,
    input.preferredWorkMode,
    input.job.location,
    input.job.workMode,
  );

  const prefType = (input.preferredEmploymentType || '').toLowerCase().replace(/[-_]/g, ' ').trim();
  const jobType = input.job.employmentType.toLowerCase().replace(/[-_]/g, ' ');
  const typeMatches =
    (prefType.includes('intern') && jobType.includes('intern')) ||
    (prefType.includes('full') && jobType.includes('full')) ||
    (prefType.includes('part') && jobType.includes('part')) ||
    (!!prefType && jobType.includes(prefType));
  const employmentType = !prefType ? 8 : typeMatches ? 10 : !jobType || jobType.includes('not specified') ? 6 : 3;

  const breakdown = { requiredSkills, preferredSkills, titleRelevance, locationWorkMode, employmentType };
  const score = Math.max(0, Math.min(100, Object.values(breakdown).reduce((a, b) => a + b, 0)));
  return { score, matchedSkills, missingSkills, breakdown };
}
export function dedupeJobs<T extends { id: string; title: string; company: string; location: string }>(jobs: T[]): T[] {
  const seen = new Set<string>(); const out: T[] = [];
  for (const job of jobs) {
    const key = `${job.id}|${job.title.toLowerCase().trim()}|${job.company.toLowerCase().trim()}|${job.location.toLowerCase().trim()}`;
    const fuzzy = `${job.title.toLowerCase().trim()}|${job.company.toLowerCase().trim()}|${job.location.toLowerCase().trim()}`;
    if (seen.has(key) || seen.has(fuzzy)) continue;
    seen.add(key); seen.add(fuzzy); out.push(job);
  }
  return out;
}
