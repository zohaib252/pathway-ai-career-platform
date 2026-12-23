/**
 * Salary insights endpoint logic (v5).
 *
 * Figures are derived ONLY from real listings retrieved through
 * searchRealJobs whose providers disclosed a salary. If fewer than 3
 * relevant disclosed salaries are found, `insufficientData` is true
 * and no median/range is reported — statistics are never fabricated.
 */
import { searchRealJobs, type JobSourceStatus, type NormalizedJob } from './jobs';
import {
  SALARY_DISCLAIMER,
  normalizeExperienceLevel,
  normalizeSalaryCurrency,
  representativeMonthlyPkr,
  summariseSalaries,
  summariseSalariesByLevel,
  type ExperienceLevel,
  type SalaryByLevel,
  type SalaryCurrencyCode,
} from '../src/shared/salary';
import { normalizeCountryName } from '../src/shared/jobSources';

export interface SalaryInsightsInput {
  jobTitle: string;
  experienceLevel?: string;
  country?: string;
  city?: string;
  skills?: string[];
  employmentType?: string;
  currency?: string;
}

export interface SalaryInsights {
  jobTitle: string;
  experienceLevel: ExperienceLevel | null;
  country: string;
  city: string;
  employmentType: string;
  currency: SalaryCurrencyCode;
  /** Disclosed salaries actually used for the headline statistics. */
  sampleSize: number;
  /** Relevant real listings considered before the disclosed-only cut. */
  totalJobsConsidered: number;
  /** Relevant listings with a disclosed salary (all levels). */
  disclosedCount: number;
  insufficientData: boolean;
  /** Monthly figures in `currency`; null when insufficientData. */
  median: number | null;
  p25: number | null;
  p75: number | null;
  min: number | null;
  max: number | null;
  range: { min: number; max: number } | null;
  medianMonthlyPkr: number | null;
  byLevel: SalaryByLevel;
  /** Provider names the used salaries came from (attribution). */
  sources: string[];
  sourcesStatus: JobSourceStatus[];
  retrievedAt: string;
  fetchedAt: string;
  factors: string[];
  disclaimer: string;
  /** The exact listings behind the numbers, so users can verify them. */
  jobsUsed: Array<{
    title: string; company: string; source: string; applyUrl: string;
    country: string; level: string;
    minMonthlyPkr: number | null; maxMonthlyPkr: number | null;
    salaryRange: string;
  }>;
}

function titleTokens(title: string): string[] {
  return [...new Set(
    title.toLowerCase().split(/[^a-z0-9+#]+/)
      .filter((w) => w.length > 2 && !['senior', 'junior', 'lead', 'the', 'and'].includes(w)),
  )];
}

const GENERIC_TITLE_TOKENS = new Set([
  'developer', 'engineer', 'software', 'specialist', 'professional',
]);
/**
 * A listing counts only if it is actually about the requested role:
 * a distinctive title word (e.g. "frontend", "data", "react") must
 * appear in its title, or it must mention a requested skill. A bare
 * generic word like "developer" is not enough on its own, so a
 * "Frontend Developer" sample is not polluted by backend roles.
 */
function isRelevant(job: NormalizedJob, tokens: string[], skills: string[]): boolean {
  const title = job.title.toLowerCase();
  const distinctive = tokens.filter((t) => !GENERIC_TITLE_TOKENS.has(t));
  const check = distinctive.length ? distinctive : tokens;
  if (check.some((t) => title.includes(t))) return true;
  // "Front End" written as two words.
  if (distinctive.includes('frontend') && /front[\s-]?end/.test(title)) return true;
  if (distinctive.includes('backend') && /back[\s-]?end/.test(title)) return true;
  if (distinctive.includes('fullstack') && /full[\s-]?stack/.test(title)) return true;
  const jobSkills = job.keySkills.map((s) => s.toLowerCase());
  return skills.some((s) => jobSkills.includes(s.toLowerCase()));
}

export async function getSalaryInsights(
  input: SalaryInsightsInput,
): Promise<SalaryInsights> {
  const jobTitle = String(input.jobTitle || '').trim().slice(0, 120);
  const currency = normalizeSalaryCurrency(input.currency, 'PKR');
  const level = normalizeExperienceLevel(input.experienceLevel);
  const country = normalizeCountryName(input.country);
  const city = String(input.city || '').trim().slice(0, 80);
  const employmentType = String(input.employmentType || '').trim().slice(0, 40);
  const skills = (Array.isArray(input.skills) ? input.skills : [])
    .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
    .slice(0, 40)
    .map((s) => s.slice(0, 80));

  let jobs: NormalizedJob[] = [];
  let sourcesStatus: JobSourceStatus[] = [];
  let fetchedAt = new Date().toISOString();
  let providerNote = '';
  try {
    const result = await searchRealJobs({
      jobTitle,
      skills,
      country: country || undefined,
      city: city || undefined,
      employmentType: employmentType || undefined,
      location: [city, country].filter(Boolean).join(', ') || undefined,
      limit: 100,
    });
    jobs = result.jobs;
    sourcesStatus = result.sourcesStatus;
    fetchedAt = result.fetchedAt;
    if (result.providerErrors.length) {
      providerNote = `Some providers were unavailable (${result.providerErrors.join('; ')}), so the sample may be smaller than usual.`;
    }
  } catch (err: any) {
    sourcesStatus = Array.isArray(err?.sourcesStatus) ? err.sourcesStatus : [];
    providerNote = 'Real job providers are currently unavailable, so no salary sample could be retrieved.';
  }

  const tokens = titleTokens(jobTitle);
  const relevant = jobs.filter((job) => isRelevant(job, tokens, skills));
  const disclosed = relevant
    .map((job) => ({
      job,
      monthlyPkr: representativeMonthlyPkr(job.minMonthlyPkr, job.maxMonthlyPkr),
      level: (job.level || null) as ExperienceLevel | null,
    }))
    .filter((e): e is { job: NormalizedJob; monthlyPkr: number; level: ExperienceLevel | null } =>
      e.job.salaryDisclosed && e.monthlyPkr != null);

  // Headline statistics: level-specific when the requested level has
  // enough disclosed salaries (>= 3), otherwise all levels, stated
  // plainly in `factors`.
  const levelEntries = level ? disclosed.filter((e) => e.level === level) : [];
  const useLevelOnly = Boolean(level) && levelEntries.length >= 3;
  const used = useLevelOnly ? levelEntries : disclosed;

  const summary = summariseSalaries(used.map((e) => e.monthlyPkr), currency);
  const byLevel = summariseSalariesByLevel(
    disclosed.map((e) => ({ monthlyPkr: e.monthlyPkr, level: e.level })),
    currency,
  );
  const sources = [...new Set(used.map((e) => e.job.source))];

  const factors: string[] = [];
  factors.push(
    summary.insufficientData
      ? `Only ${used.length} relevant listing(s) with a disclosed salary were retrieved — at least 3 are needed before a median is shown, so no statistic is reported.`
      : `Median and range come from ${used.length} real listing(s) with disclosed salaries retrieved just now.`,
  );
  if (level) {
    factors.push(useLevelOnly
      ? `Figures are limited to ${level}-level listings, as requested.`
      : `Too few ${level}-level listings disclosed a salary, so figures cover all levels; see the per-level breakdown where available.`);
  }
  if (country === 'Pakistan') {
    factors.push('Pakistan scope includes listings in Pakistan plus remote roles open to Pakistan/worldwide candidates.');
  } else if (country) {
    factors.push(`${country} scope includes listings in ${country} plus worldwide-remote roles.`);
  } else {
    factors.push('No country was selected, so the sample is mostly remote and international listings — not a Pakistan-only figure.');
  }
  if (city) factors.push(`City filter applied: ${city}.`);
  if (employmentType) factors.push(`Employment type preference applied where listings stated it: ${employmentType}.`);
  if (skills.length) {
    const matched = used.filter((e) => e.job.match.matchedSkills.length > 0).length;
    factors.push(`${matched} of the ${used.length} used listing(s) mention at least one of your skills (${skills.slice(0, 6).join(', ')}).`);
  }
  factors.push('When a listing disclosed a salary range, its midpoint is used; otherwise the disclosed minimum.');
  if (currency !== 'PKR') {
    factors.push(`Converted from monthly PKR to ${currency} with approximate, manually maintained rates — not live exchange rates.`);
  }
  if (providerNote) factors.push(providerNote);

  return {
    jobTitle,
    experienceLevel: level,
    country,
    city,
    employmentType,
    currency,
    sampleSize: summary.sampleSize,
    totalJobsConsidered: relevant.length,
    disclosedCount: disclosed.length,
    insufficientData: summary.insufficientData,
    median: summary.median,
    p25: summary.p25,
    p75: summary.p75,
    min: summary.min,
    max: summary.max,
    range: summary.range,
    medianMonthlyPkr: summary.medianMonthlyPkr,
    byLevel,
    sources,
    sourcesStatus,
    retrievedAt: fetchedAt,
    fetchedAt,
    factors,
    disclaimer: SALARY_DISCLAIMER,
    jobsUsed: used.slice(0, 50).map((e) => ({
      title: e.job.title,
      company: e.job.company,
      source: e.job.source,
      applyUrl: e.job.applyUrl,
      country: e.job.country,
      level: e.job.level,
      minMonthlyPkr: e.job.minMonthlyPkr,
      maxMonthlyPkr: e.job.maxMonthlyPkr,
      salaryRange: e.job.salaryRange,
    })),
  };
}
