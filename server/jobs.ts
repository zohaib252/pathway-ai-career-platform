/**
 * Real job providers for Pathway (v5). Gemini never generates jobs.
 *
 * Integrated (no key needed, fetched server-side, cached, attributed,
 * original apply URLs kept):
 * - Arbeitnow public job-board API
 * - Remotive public API
 * - RemoteOK public API (first array element is their terms notice and
 *   is skipped; every listing links back to RemoteOK as they require)
 * - We Work Remotely programming RSS feed
 *
 * Key-required (active only when the operator sets the env vars):
 * - Adzuna (ADZUNA_APP_ID + ADZUNA_APP_KEY)
 * - Jooble (JOOBLE_API_KEY)
 * - USAJOBS (USAJOBS_API_KEY + USAJOBS_EMAIL)
 *
 * LinkedIn / Indeed / Glassdoor / Google Jobs / Wellfound / Rozee.pk /
 * Mustakbil / BrightSpyre are external-link only (src/shared/jobSources)
 * and are never fetched or scraped.
 *
 * Salaries are shown only when a provider disclosed one. Adzuna
 * "predicted" salaries are estimates, so they are treated as NOT
 * disclosed. Undisclosed stays "Salary not disclosed" — never invented.
 */
import { calculateJobMatch, dedupeJobs, extractSkillsFromText } from '../src/shared/jobMatching';
import {
  formatPkrMonthly,
  isPakistanLocation,
  isRemotePakistanOrWorldwide,
  parseSalaryToMonthlyPkr,
  SALARY_NOT_DISCLOSED,
} from '../src/shared/pakistan';
import { normalizeCountryName } from '../src/shared/jobSources';
import {
  APPROX_PKR_PER_UNIT,
  inferExperienceLevel,
  normalizeExperienceLevel,
  type ExperienceLevel,
  type SalaryCurrencyCode,
} from '../src/shared/salary';

export interface NormalizedJob {
  id: string; providerId: string; company: string; title: string; location: string;
  workMode: string; employmentType: string;
  /** Display string, already PKR-formatted (original figure in parentheses). */
  salaryRange: string;
  /** Disclosed minimum as approximate MONTHLY PKR; null when not disclosed. */
  minMonthlyPkr: number | null;
  /** Disclosed maximum as approximate MONTHLY PKR; null when not disclosed. */
  maxMonthlyPkr: number | null;
  salaryDisclosed: boolean;
  source: string; postedAgo: string; postedAt: string; summary: string; description: string;
  keySkills: string[]; applyUrl: string;
  /** Canonical country (see JOB_COUNTRIES), 'Remote', or '' when unknown. */
  country: string;
  /** Inferred level: 'entry' | 'mid' | 'senior' | '' when no signal. */
  level: ExperienceLevel | '';
  /** ISO time this listing was retrieved from its provider. */
  retrievedAt: string;
  match: ReturnType<typeof calculateJobMatch>;
}
type JobWithoutMatch = Omit<NormalizedJob, 'match'>;

export interface JobSearchInput {
  jobTitle: string; employmentType?: string; location?: string; remoteMode?: string;
  /** Monthly PKR preference band. */
  minSalary?: number; maxSalary?: number; skills?: string[];
  /** v5 filters. Country: Pakistan / United States / United Kingdom /
   * Canada / Australia / Germany / United Arab Emirates / Saudi Arabia /
   * Remote (aliases like UK, UAE, USA accepted). */
  country?: string; city?: string; level?: string; source?: string;
  postedWithinDays?: number; keywords?: string | string[]; company?: string;
  /** Internal: max jobs returned (default 30, salary insights use more). */
  limit?: number;
}

export interface JobSourceStatus {
  name: string;
  status: 'integrated' | 'key-required' | 'unavailable';
  /** Listings retrieved from this source before filtering. */
  count: number;
  detail?: string;
}

export interface JobSearchResult {
  jobs: NormalizedJob[];
  providerErrors: string[];
  fetchedAt: string;
  /** Names of sources that were successfully integrated in this search. */
  sources: string[];
  sourcesStatus: JobSourceStatus[];
}

const stripHtml = (html: string) => String(html || '')
  .replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
  .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"')
  .replace(/\s+/g, ' ').trim();
const decodeXml = (text: string) => String(text || '')
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&#(\d+);/g, (_m, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_m, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
  .replace(/&apos;|&#39;/g, "'").replace(/&amp;/g, '&')
  .trim();
function postedAgo(date: Date): string {
  const days = Math.max(0, Math.floor((Date.now() - date.getTime()) / 86400000));
  if (days === 0) return 'Today'; if (days === 1) return '1d ago';
  if (days < 30) return `${days}d ago`; return `${Math.floor(days / 30)}mo ago`;
}
function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max).trimEnd()}…` : text;
}
function safeDate(value: unknown): Date {
  const date = value instanceof Date ? value : new Date(String(value || ''));
  return Number.isFinite(date.getTime()) ? date : new Date();
}
/** Only https apply URLs are ever shown to users. */
export function isHttpsUrl(value: unknown): boolean {
  try { return new URL(String(value || '')).protocol === 'https:'; } catch { return false; }
}
/** Normalise provider employment types: full_time -> Full-time, internship -> Internship. */
export function normalizeEmploymentType(raw: unknown): string {
  const parts = (Array.isArray(raw) ? raw : [raw])
    .map((v) => String(v || '').trim().toLowerCase().replace(/[_-]+/g, ' '))
    .filter(Boolean)
    .map((v) => {
      if (v.includes('intern')) return 'Internship';
      if (v.includes('full')) return 'Full-time';
      if (v.includes('part')) return 'Part-time';
      if (v.includes('contract') || v.includes('freelance')) return 'Contract';
      return v.replace(/\b\w/g, (c) => c.toUpperCase());
    });
  return [...new Set(parts)].join(', ') || 'Not specified';
}
/**
 * Location priority for ranking (lower is shown first):
 * 0 = in Pakistan, 1 = remote open to Pakistan/worldwide,
 * 2 = other remote, 3 = on-site/hybrid outside Pakistan.
 */
export function pakistanLocationTier(job: { location: string; workMode: string }): number {
  if (isPakistanLocation(job.location)) return 0;
  if (isRemotePakistanOrWorldwide(job.location, job.workMode)) return 1;
  if (/remote/i.test(`${job.location} ${job.workMode}`)) return 2;
  return 3;
}

const COUNTRY_SIGNALS: Array<[string, RegExp]> = [
  ['Pakistan', /\bpakistan\b|\bkarachi\b|\blahore\b|\bislamabad\b|\brawalpindi\b|\bfaisalabad\b|\bmultan\b|\bpeshawar\b|\bquetta\b/i],
  ['United States', /\bunited states\b|\busa\b|\bu\.s\.\b|\bnew york\b|\bsan francisco\b|\bseattle\b|\baustin\b|\btexas\b|\bcalifornia\b/i],
  ['United Kingdom', /\bunited kingdom\b|\buk\b|\bengland\b|\bscotland\b|\bwales\b|\blondon\b|\bmanchester\b/i],
  ['Canada', /\bcanada\b|\btoronto\b|\bvancouver\b|\bmontreal\b|\bcalgary\b/i],
  ['Australia', /\baustralia\b|\bsydney\b|\bmelbourne\b|\bbrisbane\b|\bperth\b/i],
  ['Germany', /\bgermany\b|\bdeutschland\b|\bberlin\b|\bmunich\b|\bhamburg\b/i],
  ['United Arab Emirates', /\bunited arab emirates\b|\buae\b|\bdubai\b|\babu dhabi\b/i],
  ['Saudi Arabia', /\bsaudi arabia\b|\briyadh\b|\bjeddah\b|\bdammam\b/i],
];

/**
 * Canonical country for a listing, from an explicit provider country
 * field and/or its location text. 'Remote' for remote listings with no
 * country signal, '' when nothing is known. Never guessed beyond the
 * documented city/country signals above.
 */
export function detectJobCountry(
  location: string,
  workMode = '',
  explicitCountry?: unknown,
): string {
  const explicit = normalizeCountryName(explicitCountry);
  if (explicit && explicit !== 'Remote') return explicit;
  const text = String(location || '');
  for (const [country, pattern] of COUNTRY_SIGNALS) {
    if (pattern.test(text)) return country;
  }
  if (isPakistanLocation(text)) return 'Pakistan';
  if (/remote|worldwide|anywhere/i.test(`${text} ${workMode}`)) return 'Remote';
  return explicit || '';
}

interface SalaryFields {
  salaryRange: string;
  minMonthlyPkr: number | null;
  maxMonthlyPkr: number | null;
  salaryDisclosed: boolean;
}
const NOT_DISCLOSED: SalaryFields = {
  salaryRange: SALARY_NOT_DISCLOSED, minMonthlyPkr: null,
  maxMonthlyPkr: null, salaryDisclosed: false,
};
function salaryFromText(text: unknown): SalaryFields {
  const parsed = parseSalaryToMonthlyPkr(String(text || ''));
  return {
    salaryRange: parsed.salaryRange,
    minMonthlyPkr: parsed.minMonthlyPkr,
    maxMonthlyPkr: parsed.maxMonthlyPkr,
    salaryDisclosed: parsed.salaryDisclosed,
  };
}
/** Disclosed numeric salary (annual/monthly/hourly) in a known currency. */
function salaryFromAmounts(
  min: unknown,
  max: unknown,
  currency: SalaryCurrencyCode,
  period: 'year' | 'month' | 'hour',
  originalLabel: string,
): SalaryFields {
  const toMonthlyPkr = (amount: number) => {
    const inPkr = amount * APPROX_PKR_PER_UNIT[currency];
    if (period === 'year') return Math.round(inPkr / 12);
    if (period === 'hour') return Math.round(inPkr * (40 * 52) / 12);
    return Math.round(inPkr);
  };
  const minN = Number(min); const maxN = Number(max);
  const hasMin = Number.isFinite(minN) && minN > 0;
  const hasMax = Number.isFinite(maxN) && maxN > 0;
  if (!hasMin && !hasMax) return { ...NOT_DISCLOSED };
  const minMonthlyPkr = hasMin ? toMonthlyPkr(minN) : toMonthlyPkr(maxN);
  const maxMonthlyPkr = hasMin && hasMax && maxN > minN ? toMonthlyPkr(maxN) : null;
  const salaryRange = maxMonthlyPkr
    ? `approx. ${formatPkrMonthly(minMonthlyPkr)} – ${formatPkrMonthly(maxMonthlyPkr)} (from ${originalLabel})`
    : `approx. ${formatPkrMonthly(minMonthlyPkr)} (from ${originalLabel})`;
  return { salaryRange, minMonthlyPkr, maxMonthlyPkr, salaryDisclosed: true };
}

interface NormaliseOptions { retrievedAt?: string; country?: string }
function finishJob(
  job: Omit<JobWithoutMatch, 'country' | 'level' | 'retrievedAt'> & {
    explicitCountry?: unknown;
  },
  options: NormaliseOptions = {},
): JobWithoutMatch | null {
  if (!job.title || !job.company || !isHttpsUrl(job.applyUrl)) return null;
  const { explicitCountry, ...rest } = job;
  return {
    ...rest,
    country: options.country || detectJobCountry(job.location, job.workMode, explicitCountry),
    level: inferExperienceLevel(`${job.title} ${job.employmentType}`) || '',
    retrievedAt: options.retrievedAt || new Date().toISOString(),
  };
}

export function normalizeArbeitnowJob(raw: any, options: NormaliseOptions = {}): JobWithoutMatch | null {
  if (!raw?.slug || !raw?.title || !raw?.company_name || !raw?.url) return null;
  const description = stripHtml(raw.description || '');
  const date = raw.created_at ? new Date(Number(raw.created_at) * 1000) : new Date();
  const tags = Array.isArray(raw.tags) ? raw.tags.map(String) : [];
  // Arbeitnow usually discloses no salary; parse it only when a salary
  // field is actually present, otherwise report it as not disclosed.
  const salary = salaryFromText(raw.salary || raw.salary_range || raw.compensation || '');
  const location = String(raw.location || '').trim()
    || (raw.remote ? 'Remote (location not specified)' : 'Location not specified');
  return finishJob({
    id: `arbeitnow:${raw.slug}`, providerId: String(raw.slug), company: String(raw.company_name),
    title: String(raw.title), location,
    workMode: raw.remote ? 'Remote' : 'On-site / Hybrid',
    employmentType: normalizeEmploymentType(raw.job_types),
    ...salary, source: 'Arbeitnow',
    postedAgo: postedAgo(date), postedAt: date.toISOString(),
    summary: truncate(description, 280), description: description.slice(0, 6000),
    keySkills: extractSkillsFromText(`${raw.title} ${description}`, tags), applyUrl: String(raw.url),
  }, options);
}
export function normalizeRemotiveJob(raw: any, options: NormaliseOptions = {}): JobWithoutMatch | null {
  if (!raw?.id || !raw?.title || !raw?.company_name || !raw?.url) return null;
  const description = stripHtml(raw.description || '');
  const date = safeDate(raw.publication_date);
  const tags = Array.isArray(raw.tags) ? raw.tags.map(String) : [];
  const salary = salaryFromText(raw.salary || '');
  return finishJob({
    id: `remotive:${raw.id}`, providerId: String(raw.id), company: String(raw.company_name),
    title: String(raw.title),
    location: String(raw.candidate_required_location || '').trim() || 'Remote (location not specified)',
    workMode: 'Remote', employmentType: normalizeEmploymentType(raw.job_type),
    ...salary, source: 'Remotive',
    postedAgo: postedAgo(date), postedAt: date.toISOString(),
    summary: truncate(description, 280), description: description.slice(0, 6000),
    keySkills: extractSkillsFromText(`${raw.title} ${description}`, tags), applyUrl: String(raw.url),
  }, options);
}

/**
 * RemoteOK job object. salary_min/salary_max are USD per year and are
 * used only when > 0. The apply URL is the RemoteOK posting URL, which
 * is the link-back attribution RemoteOK requires.
 */
export function normalizeRemoteOkJob(raw: any, options: NormaliseOptions = {}): JobWithoutMatch | null {
  const title = String(raw?.position || raw?.title || '').trim();
  const company = String(raw?.company || '').trim();
  const url = String(raw?.url || raw?.apply_url || '').trim();
  if (!title || !company || !url) return null;
  const description = stripHtml(raw.description || '');
  const date = raw.date ? safeDate(raw.date)
    : raw.epoch ? new Date(Number(raw.epoch) * 1000) : new Date();
  const tags = Array.isArray(raw.tags) ? raw.tags.map(String) : [];
  const min = Number(raw.salary_min); const max = Number(raw.salary_max);
  const label = min > 0 && max > min
    ? `$${min.toLocaleString('en-US')}–$${max.toLocaleString('en-US')}/year on RemoteOK`
    : `$${(min > 0 ? min : max).toLocaleString('en-US')}/year on RemoteOK`;
  const salary = (min > 0 || max > 0)
    ? salaryFromAmounts(min, max, 'USD', 'year', label)
    : { ...NOT_DISCLOSED };
  const location = String(raw.location || '').trim() || 'Remote (location not specified)';
  return finishJob({
    id: `remoteok:${raw.id || raw.slug || url}`, providerId: String(raw.id || raw.slug || url),
    company, title, location, workMode: 'Remote',
    employmentType: normalizeEmploymentType(
      tags.find((t: string) => /full|part|contract|intern/i.test(t)) || '',
    ),
    ...salary, source: 'RemoteOK',
    postedAgo: postedAgo(date), postedAt: date.toISOString(),
    summary: truncate(description, 280), description: description.slice(0, 6000),
    keySkills: extractSkillsFromText(`${title} ${description}`, tags), applyUrl: url,
  }, options);
}
/** RemoteOK's array starts with a terms/legal element — always skipped. */
export function parseRemoteOkJobs(data: unknown, options: NormaliseOptions = {}): JobWithoutMatch[] {
  if (!Array.isArray(data)) return [];
  return data
    .filter((raw: any) => raw && (raw.position || raw.title) && raw.company)
    .map((raw: any) => normalizeRemoteOkJob(raw, options))
    .filter((j): j is JobWithoutMatch => Boolean(j));
}

export interface WeWorkRemotelyItem {
  title?: string; link?: string; description?: string; pubDate?: string;
  region?: string; country?: string; type?: string; skills?: string; guid?: string;
}
/** We Work Remotely RSS item: title is "Company: Job Title". */
export function normalizeWeWorkRemotelyJob(
  item: WeWorkRemotelyItem,
  options: NormaliseOptions = {},
): JobWithoutMatch | null {
  const rawTitle = decodeXml(item?.title || '');
  const link = decodeXml(item?.link || '');
  if (!rawTitle || !link) return null;
  const colon = rawTitle.indexOf(':');
  const company = colon > 0 ? rawTitle.slice(0, colon).trim() : 'We Work Remotely listing';
  const title = colon > 0 ? rawTitle.slice(colon + 1).trim() : rawTitle;
  if (!title) return null;
  const description = stripHtml(decodeXml(item.description || ''));
  const date = safeDate(item.pubDate);
  const region = decodeXml(item.region || '');
  const country = decodeXml(item.country || '');
  const location = [region, country].filter(Boolean).join(', ') || 'Remote (location not specified)';
  const skills = decodeXml(item.skills || '').split(/[,;]/).map((s) => s.trim()).filter(Boolean);
  return finishJob({
    id: `weworkremotely:${decodeXml(item.guid || '') || link}`,
    providerId: decodeXml(item.guid || '') || link,
    company, title, location, workMode: 'Remote',
    employmentType: normalizeEmploymentType(decodeXml(item.type || '')),
    // The RSS feed discloses no structured salary: never invent one.
    ...NOT_DISCLOSED, source: 'We Work Remotely',
    postedAgo: postedAgo(date), postedAt: date.toISOString(),
    summary: truncate(description, 280), description: description.slice(0, 6000),
    keySkills: extractSkillsFromText(`${title} ${description}`, skills),
    applyUrl: link, explicitCountry: country,
  }, options);
}
/** Parse the We Work Remotely RSS XML into normalised jobs. */
export function parseWeWorkRemotelyRss(xml: string, options: NormaliseOptions = {}): JobWithoutMatch[] {
  const items = String(xml || '').match(/<item>[\s\S]*?<\/item>/gi) || [];
  const tag = (block: string, name: string) => {
    const match = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'));
    return match ? match[1] : '';
  };
  return items
    .map((block) => normalizeWeWorkRemotelyJob({
      title: tag(block, 'title'), link: tag(block, 'link'),
      description: tag(block, 'description'), pubDate: tag(block, 'pubDate'),
      region: tag(block, 'region'), country: tag(block, 'country'),
      type: tag(block, 'type'), skills: tag(block, 'skills'), guid: tag(block, 'guid'),
    }, options))
    .filter((j): j is JobWithoutMatch => Boolean(j));
}

const ADZUNA_COUNTRY_CURRENCY: Record<string, SalaryCurrencyCode> = {
  gb: 'GBP', us: 'USD', ca: 'CAD', au: 'AUD', de: 'EUR',
};
/**
 * Adzuna result. Salaries are annual in the searched country's
 * currency. salary_is_predicted = 1 means Adzuna estimated the figure,
 * so it is treated as NOT disclosed (never shown as a real salary).
 */
export function normalizeAdzunaJob(
  raw: any,
  options: NormaliseOptions & { countryCode?: string } = {},
): JobWithoutMatch | null {
  if (!raw?.id || !raw?.title || !raw?.redirect_url) return null;
  const company = String(raw.company?.display_name || '').trim();
  if (!company) return null;
  const description = stripHtml(raw.description || '');
  const date = safeDate(raw.created);
  const location = String(raw.location?.display_name || '').trim() || 'Location not specified';
  const currency = ADZUNA_COUNTRY_CURRENCY[String(options.countryCode || 'us').toLowerCase()] || 'USD';
  const predicted = Number(raw.salary_is_predicted) === 1 || raw.salary_is_predicted === true;
  const min = Number(raw.salary_min); const max = Number(raw.salary_max);
  const salary = !predicted && (min > 0 || max > 0)
    ? salaryFromAmounts(min, max, currency, 'year',
      `${currency} ${(min > 0 ? min : max).toLocaleString('en-US')}${max > min && min > 0 ? `–${max.toLocaleString('en-US')}` : ''}/year on Adzuna`)
    : { ...NOT_DISCLOSED };
  const typeText = [raw.contract_time, raw.contract_type].filter(Boolean).join(' ');
  return finishJob({
    id: `adzuna:${raw.id}`, providerId: String(raw.id), company,
    title: stripHtml(String(raw.title)), location,
    workMode: /remote/i.test(`${location} ${description}`) ? 'Remote' : 'On-site / Hybrid',
    employmentType: normalizeEmploymentType(typeText),
    ...salary, source: 'Adzuna',
    postedAgo: postedAgo(date), postedAt: date.toISOString(),
    summary: truncate(description, 280), description: description.slice(0, 6000),
    keySkills: extractSkillsFromText(`${raw.title} ${description}`),
    applyUrl: String(raw.redirect_url),
  }, options);
}

/** Jooble result. Salary is a free-text string, parsed only if explicit. */
export function normalizeJoobleJob(raw: any, options: NormaliseOptions = {}): JobWithoutMatch | null {
  if (!raw?.title || !raw?.link) return null;
  const company = String(raw.company || '').trim();
  if (!company) return null;
  const description = stripHtml(raw.snippet || raw.description || '');
  const date = safeDate(raw.updated || raw.date);
  const location = String(raw.location || '').trim() || 'Location not specified';
  return finishJob({
    id: `jooble:${raw.id || raw.link}`, providerId: String(raw.id || raw.link),
    company, title: stripHtml(String(raw.title)), location,
    workMode: /remote/i.test(location) ? 'Remote' : 'On-site / Hybrid',
    employmentType: normalizeEmploymentType(raw.type || ''),
    ...salaryFromText(raw.salary || ''), source: 'Jooble',
    postedAgo: postedAgo(date), postedAt: date.toISOString(),
    summary: truncate(description, 280), description: description.slice(0, 6000),
    keySkills: extractSkillsFromText(`${raw.title} ${description}`),
    applyUrl: String(raw.link),
  }, options);
}

/** USAJOBS SearchResultItems entry (MatchedObjectDescriptor). */
export function normalizeUsaJobsJob(raw: any, options: NormaliseOptions = {}): JobWithoutMatch | null {
  const d = raw?.MatchedObjectDescriptor || raw;
  if (!d?.PositionTitle) return null;
  const company = String(d.OrganizationName || d.DepartmentName || '').trim();
  const applyUrl = String(
    (Array.isArray(d.ApplyURI) ? d.ApplyURI[0] : '') || d.PositionURI || '',
  ).trim();
  if (!company || !applyUrl) return null;
  const summaryText = stripHtml(
    d.UserArea?.Details?.JobSummary || d.QualificationSummary || '',
  );
  const date = safeDate(d.PublicationStartDate);
  const location = String(d.PositionLocationDisplay || '').trim()
    || (Array.isArray(d.PositionLocation)
      ? d.PositionLocation.map((l: any) => l?.LocationName || l?.CityName).filter(Boolean).join('; ')
      : '')
    || 'United States';
  const remuneration = Array.isArray(d.PositionRemuneration) ? d.PositionRemuneration[0] : null;
  const interval = String(remuneration?.RateIntervalCode || 'PA').toUpperCase();
  const period = interval === 'PH' ? 'hour' : interval === 'PM' ? 'month' : 'year';
  const min = Number(remuneration?.MinimumRange);
  const max = Number(remuneration?.MaximumRange);
  const salary = min > 0 || max > 0
    ? salaryFromAmounts(min, max, 'USD', period,
      `$${(min > 0 ? min : max).toLocaleString('en-US')}${max > min && min > 0 ? `–$${max.toLocaleString('en-US')}` : ''}/${period} on USAJOBS`)
    : { ...NOT_DISCLOSED };
  const schedule = Array.isArray(d.PositionSchedule)
    ? d.PositionSchedule.map((s: any) => s?.Name).filter(Boolean).join(' ')
    : '';
  return finishJob({
    id: `usajobs:${d.PositionID || applyUrl}`, providerId: String(d.PositionID || applyUrl),
    company, title: String(d.PositionTitle), location,
    workMode: /remote|telework/i.test(`${location} ${summaryText}`) ? 'Remote' : 'On-site / Hybrid',
    employmentType: normalizeEmploymentType(schedule),
    ...salary, source: 'USAJOBS',
    postedAgo: postedAgo(date), postedAt: date.toISOString(),
    summary: truncate(summaryText, 280), description: summaryText.slice(0, 6000),
    keySkills: extractSkillsFromText(`${d.PositionTitle} ${summaryText}`),
    applyUrl, explicitCountry: 'United States',
  }, options);
}

// ---------------------------------------------------------------------------
// Filtering (pure, exported for tests)
// ---------------------------------------------------------------------------
export function keywordPhrases(input: JobSearchInput): string[] {
  const raw = Array.isArray(input.keywords)
    ? input.keywords
    : String(input.keywords || '').split(',');
  return raw.map((k) => String(k).trim().toLowerCase()).filter(Boolean);
}

/**
 * Explicit v5 filters. Country semantics: 'Pakistan' also matches
 * remote roles open to Pakistan/worldwide; another country matches
 * that country plus worldwide-remote roles; 'Remote' matches any
 * remote role. Level/source/company/city/keywords/postedWithinDays
 * are strict when set.
 */
export function matchesJobFilters(
  job: Pick<NormalizedJob, 'title' | 'company' | 'location' | 'workMode' | 'source' | 'country' | 'level' | 'postedAt' | 'keySkills' | 'summary' | 'description'>,
  input: JobSearchInput,
  now: Date = new Date(),
): boolean {
  const country = normalizeCountryName(input.country);
  if (country === 'Remote') {
    if (!/remote/i.test(`${job.workMode} ${job.location}`)) return false;
  } else if (country === 'Pakistan') {
    if (!(job.country === 'Pakistan' || pakistanLocationTier(job) <= 1)) return false;
  } else if (country) {
    const worldwideRemote = /remote/i.test(`${job.workMode} ${job.location}`)
      && /worldwide|anywhere|global/i.test(job.location);
    if (!(job.country === country || worldwideRemote)) return false;
  }
  const city = String(input.city || '').trim().toLowerCase();
  if (city && !job.location.toLowerCase().includes(city)) return false;
  const level = normalizeExperienceLevel(input.level);
  if (level && job.level !== level) return false;
  const source = String(input.source || '').trim().toLowerCase();
  if (source && job.source.toLowerCase() !== source) return false;
  const company = String(input.company || '').trim().toLowerCase();
  if (company && !job.company.toLowerCase().includes(company)) return false;
  const phrases = keywordPhrases(input);
  if (phrases.length) {
    const haystack = `${job.title} ${job.keySkills.join(' ')} ${job.summary} ${job.description}`.toLowerCase();
    if (!phrases.every((phrase) => haystack.includes(phrase))) return false;
  }
  const days = Number(input.postedWithinDays);
  if (Number.isFinite(days) && days > 0) {
    const posted = new Date(job.postedAt).getTime();
    if (!Number.isFinite(posted) || now.getTime() - posted > days * 86400000) return false;
  }
  return true;
}
export function applyJobFilters<T extends JobWithoutMatch>(
  jobs: T[],
  input: JobSearchInput,
  now: Date = new Date(),
): T[] {
  return jobs.filter((job) => matchesJobFilters(job, input, now));
}

// ---------------------------------------------------------------------------
// Provider fetching
// ---------------------------------------------------------------------------
type CacheEntry = {
  at: number; jobs: JobWithoutMatch[]; errors: string[];
  sourcesStatus: JobSourceStatus[];
};
const cache = new Map<string, CacheEntry>();
const CACHE_MS = 1000 * 60 * 30;
const USER_AGENT = 'Pathway-Career-Platform/1.0 (student FYP; links back to source)';

async function fetchWithTimeout(url: string, init: RequestInit = {}): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(url, {
      ...init, signal: controller.signal,
      headers: { 'User-Agent': USER_AGENT, ...(init.headers || {}) },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res;
  } finally { clearTimeout(timer); }
}
async function fetchJson(url: string, init: RequestInit = {}): Promise<any> {
  return (await fetchWithTimeout(url, init)).json();
}
async function fetchText(url: string): Promise<string> {
  return (await fetchWithTimeout(url)).text();
}

const ADZUNA_COUNTRY_CODES: Record<string, string> = {
  'United States': 'us', 'United Kingdom': 'gb', Canada: 'ca',
  Australia: 'au', Germany: 'de',
};

/** Which key-required sources are configured, without fetching. */
export function configuredSourceStatus(
  env: Record<string, string | undefined> = process.env,
): JobSourceStatus[] {
  const has = (...names: string[]) => names.every((n) => Boolean(String(env[n] || '').trim()));
  return [
    { name: 'Arbeitnow', status: 'integrated', count: 0 },
    { name: 'Remotive', status: 'integrated', count: 0 },
    { name: 'RemoteOK', status: 'integrated', count: 0 },
    { name: 'We Work Remotely', status: 'integrated', count: 0 },
    { name: 'Adzuna', status: has('ADZUNA_APP_ID', 'ADZUNA_APP_KEY') ? 'integrated' : 'key-required', count: 0 },
    { name: 'Jooble', status: has('JOOBLE_API_KEY') ? 'integrated' : 'key-required', count: 0 },
    { name: 'USAJOBS', status: has('USAJOBS_API_KEY', 'USAJOBS_EMAIL') ? 'integrated' : 'key-required', count: 0 },
  ];
}

async function fetchAllProviders(input: JobSearchInput): Promise<CacheEntry> {
  const title = String(input.jobTitle || '').trim();
  const searchText = [title, ...keywordPhrases(input)].filter(Boolean).join(' ').trim();
  const country = normalizeCountryName(input.country);
  const city = String(input.city || '').trim();
  const key = JSON.stringify({
    searchText: searchText.toLowerCase(), country, city: city.toLowerCase(),
    company: String(input.company || '').trim().toLowerCase(),
  });
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit;

  const retrievedAt = new Date().toISOString();
  const errors: string[] = [];
  const jobs: JobWithoutMatch[] = [];
  const statusByName = new Map<string, JobSourceStatus>();
  const setStatus = (name: string, status: JobSourceStatus['status'], count: number, detail?: string) =>
    statusByName.set(name, { name, status, count, ...(detail ? { detail } : {}) });

  const run = async (
    name: string,
    task: () => Promise<JobWithoutMatch[]>,
  ): Promise<void> => {
    try {
      const found = await task();
      jobs.push(...found);
      setStatus(name, 'integrated', found.length);
    } catch (e) {
      const message = e instanceof Error ? e.message : 'error';
      errors.push(`${name} unavailable (${message})`);
      setStatus(name, 'unavailable', 0, message);
    }
  };

  const tasks: Array<Promise<void>> = [
    run('Arbeitnow', async () => {
      // Arbeitnow has no title search parameter, so page through the
      // feed and rank locally. A failing later page keeps earlier pages.
      const found: JobWithoutMatch[] = [];
      for (const page of [1, 2, 3]) {
        try {
          const data = await fetchJson(`https://www.arbeitnow.com/api/job-board-api?page=${page}`);
          for (const raw of Array.isArray(data?.data) ? data.data : []) {
            const j = normalizeArbeitnowJob(raw, { retrievedAt }); if (j) found.push(j);
          }
        } catch (e) {
          if (page === 1) throw e;
          errors.push(`Arbeitnow page ${page} unavailable (${e instanceof Error ? e.message : 'error'})`);
        }
      }
      return found;
    }),
    run('Remotive', async () => {
      const url = searchText
        ? `https://remotive.com/api/remote-jobs?search=${encodeURIComponent(searchText)}&limit=100`
        : 'https://remotive.com/api/remote-jobs?category=software-dev&limit=100';
      const data = await fetchJson(url);
      return (Array.isArray(data?.jobs) ? data.jobs : [])
        .map((raw: any) => normalizeRemotiveJob(raw, { retrievedAt }))
        .filter((j: JobWithoutMatch | null): j is JobWithoutMatch => Boolean(j));
    }),
    run('RemoteOK', async () => parseRemoteOkJobs(
      await fetchJson('https://remoteok.com/api'), { retrievedAt },
    )),
    run('We Work Remotely', async () => parseWeWorkRemotelyRss(
      await fetchText('https://weworkremotely.com/categories/remote-programming-jobs.rss'),
      { retrievedAt },
    )),
  ];

  // Key-required providers: only attempted when configured. Their keys
  // are never logged; provider errors carry only the HTTP status.
  const adzunaId = String(process.env.ADZUNA_APP_ID || '').trim();
  const adzunaKey = String(process.env.ADZUNA_APP_KEY || '').trim();
  if (adzunaId && adzunaKey) {
    const code = country ? ADZUNA_COUNTRY_CODES[country] : 'us';
    if (!code) {
      setStatus('Adzuna', 'unavailable', 0,
        `Adzuna does not offer a ${country} job board, so it was not queried for this search.`);
    } else {
      tasks.push(run('Adzuna', async () => {
        const params = new URLSearchParams({
          app_id: adzunaId, app_key: adzunaKey, results_per_page: '50',
          what: searchText, 'content-type': 'application/json',
        });
        if (city) params.set('where', city);
        const data = await fetchJson(
          `https://api.adzuna.com/v1/api/jobs/${code}/search/1?${params.toString()}`,
        );
        return (Array.isArray(data?.results) ? data.results : [])
          .map((raw: any) => normalizeAdzunaJob(raw, { retrievedAt, countryCode: code }))
          .filter((j: JobWithoutMatch | null): j is JobWithoutMatch => Boolean(j));
      }));
    }
  } else {
    setStatus('Adzuna', 'key-required', 0, 'Set ADZUNA_APP_ID and ADZUNA_APP_KEY in .env to enable.');
  }

  const joobleKey = String(process.env.JOOBLE_API_KEY || '').trim();
  if (joobleKey) {
    tasks.push(run('Jooble', async () => {
      const data = await fetchJson(`https://jooble.org/api/${encodeURIComponent(joobleKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          keywords: searchText,
          location: [city, country === 'Remote' ? '' : country].filter(Boolean).join(', '),
        }),
      });
      return (Array.isArray(data?.jobs) ? data.jobs : [])
        .map((raw: any) => normalizeJoobleJob(raw, { retrievedAt }))
        .filter((j: JobWithoutMatch | null): j is JobWithoutMatch => Boolean(j));
    }));
  } else {
    setStatus('Jooble', 'key-required', 0, 'Set JOOBLE_API_KEY in .env to enable.');
  }

  const usajobsKey = String(process.env.USAJOBS_API_KEY || '').trim();
  const usajobsEmail = String(process.env.USAJOBS_EMAIL || '').trim();
  if (usajobsKey && usajobsEmail) {
    tasks.push(run('USAJOBS', async () => {
      const params = new URLSearchParams({ Keyword: searchText, ResultsPerPage: '50' });
      if (city) params.set('LocationName', city);
      const data = await fetchJson(`https://data.usajobs.gov/api/search?${params.toString()}`, {
        headers: {
          Host: 'data.usajobs.gov',
          'User-Agent': usajobsEmail,
          'Authorization-Key': usajobsKey,
        },
      });
      const items = data?.SearchResult?.SearchResultItems;
      return (Array.isArray(items) ? items : [])
        .map((raw: any) => normalizeUsaJobsJob(raw, { retrievedAt }))
        .filter((j: JobWithoutMatch | null): j is JobWithoutMatch => Boolean(j));
    }));
  } else {
    setStatus('USAJOBS', 'key-required', 0, 'Set USAJOBS_API_KEY and USAJOBS_EMAIL in .env to enable.');
  }

  await Promise.all(tasks);
  const order = ['Arbeitnow', 'Remotive', 'RemoteOK', 'We Work Remotely', 'Adzuna', 'Jooble', 'USAJOBS'];
  const entry: CacheEntry = {
    at: Date.now(),
    jobs: dedupeJobs(jobs),
    errors,
    sourcesStatus: order.map((name) => statusByName.get(name)
      || { name, status: 'unavailable' as const, count: 0 }),
  };
  // Only cache a result that actually contains jobs, so a transient
  // provider outage is retried on the next search instead of stuck.
  if (entry.jobs.length) cache.set(key, entry);
  return entry;
}

export async function searchRealJobs(input: JobSearchInput): Promise<JobSearchResult> {
  const title = String(input.jobTitle || '').trim();
  const { jobs: all, errors, at, sourcesStatus } = await fetchAllProviders(input);
  if (!all.length) {
    const err: any = new Error('Real job providers are currently unavailable. Please try again later.');
    err.providerErrors = errors;
    err.sourcesStatus = sourcesStatus;
    throw err;
  }
  const titleWords = title.toLowerCase().split(/[^a-z0-9+#]+/).filter((w) => w.length > 2);
  const prefLoc = String(input.location || '').trim().toLowerCase();
  const scored = all.map((job) => ({
    ...job,
    match: calculateJobMatch({
      userSkills: input.skills || [], targetJobTitle: title,
      preferredLocation: input.location, preferredWorkMode: input.remoteMode,
      preferredEmploymentType: input.employmentType, job,
    }),
  }));
  const expandedTerms = [...new Set(titleWords.flatMap((w) => {
    if (w === 'frontend' || w === 'front') return ['frontend', 'front end', 'react', 'javascript', 'typescript'];
    if (w === 'backend' || w === 'back') return ['backend', 'back end', 'node', 'python', 'java'];
    if (w === 'developer' || w === 'engineer') return ['developer', 'engineer', 'software'];
    if (w === 'data') return ['data', 'python', 'sql', 'machine learning'];
    if (w === 'intern' || w === 'internship') return ['intern', 'internship', 'junior', 'trainee'];
    return [w];
  }))];
  const relevance = (job: NormalizedJob) => {
    const jobTitle = job.title.toLowerCase();
    const skills = job.keySkills.join(' ').toLowerCase();
    const body = `${job.summary} ${job.description}`.toLowerCase();
    return expandedTerms.reduce((sum, w) =>
      sum + (jobTitle.includes(w) ? 3 : 0) + (skills.includes(w) ? 2 : 0) + (body.includes(w) ? 1 : 0), 0)
      + job.match.matchedSkills.length * 2;
  };
  let filtered = scored.filter((job) => relevance(job) > 0 || job.match.matchedSkills.length > 0 || job.match.score >= 40);
  if (!filtered.length) filtered = scored; // never hide everything on relevance alone

  // Explicit v5 filters are strict: asking for Pakistan / a company /
  // a level must not silently return unrelated listings.
  const hasExplicitFilters = Boolean(
    normalizeCountryName(input.country) || String(input.city || '').trim()
    || normalizeExperienceLevel(input.level) || String(input.source || '').trim()
    || String(input.company || '').trim() || keywordPhrases(input).length
    || (Number(input.postedWithinDays) > 0),
  );
  if (hasExplicitFilters) filtered = applyJobFilters(filtered, input);

  if (input.remoteMode === 'Remote') {
    const remote = filtered.filter((j) => /remote/i.test(`${j.workMode} ${j.location}`));
    if (remote.length) filtered = remote;
  } else if (input.remoteMode === 'On-site') {
    const onSite = filtered.filter((j) => pakistanLocationTier(j) === 0 && !/remote/i.test(j.workMode));
    if (onSite.length) filtered = onSite;
  }
  if (input.employmentType) {
    const type = input.employmentType.toLowerCase();
    const typed = filtered.filter((j) => {
      const jobType = j.employmentType.toLowerCase();
      return jobType === 'not specified'
        || (type.includes('intern') ? jobType.includes('intern') : jobType.includes(type));
    });
    if (typed.length) filtered = typed;
  }
  // Pakistan-first location handling (only when no explicit country was
  // chosen): for a Pakistani/remote-Pakistan preference, drop foreign
  // on-site roles when Pakistan or Pakistan-eligible remote roles
  // exist; keep other remote roles, ranked below them. If none exist,
  // keep everything (honest empty Pakistan coverage is explained in
  // the UI, not by hiding all jobs).
  const wantsPakistan = !normalizeCountryName(input.country)
    && (!prefLoc || isPakistanLocation(input.location || '') || prefLoc.includes('pakistan'));
  if (wantsPakistan) {
    const eligible = filtered.filter((j) => pakistanLocationTier(j) <= 2);
    if (eligible.some((j) => pakistanLocationTier(j) <= 1)) filtered = eligible;
  }
  // Monthly-PKR salary band. Undisclosed salaries are always kept (most
  // Pakistan/remote listings omit pay), disclosed minima get a tolerance
  // below the preferred minimum, and the filter never hides every job.
  const minMonthly = Number(input.minSalary) || 0;
  const maxMonthly = Number(input.maxSalary) || 0;
  if (minMonthly > 0 || maxMonthly > 0) {
    const inBand = filtered.filter((j) => {
      if (!j.salaryDisclosed || j.minMonthlyPkr == null) return true;
      if (minMonthly > 0 && j.minMonthlyPkr < minMonthly * 0.7) return false;
      if (maxMonthly > 0 && j.minMonthlyPkr > maxMonthly * 2) return false;
      return true;
    });
    if (inBand.length) filtered = inBand;
  }
  const country = normalizeCountryName(input.country);
  filtered.sort((a, b) =>
    ((country && country !== 'Pakistan' ? 0 : pakistanLocationTier(a) - pakistanLocationTier(b)))
    || (relevance(b) - relevance(a))
    || (b.match.score - a.match.score)
    || (new Date(b.postedAt).getTime() - new Date(a.postedAt).getTime()));
  const limit = Math.max(1, Math.min(200, Number(input.limit) || 30));
  return {
    jobs: filtered.slice(0, limit),
    providerErrors: errors,
    fetchedAt: new Date(at).toISOString(),
    sources: sourcesStatus.filter((s) => s.status === 'integrated').map((s) => s.name),
    sourcesStatus,
  };
}
export function clearJobCacheForTests() { cache.clear(); }
