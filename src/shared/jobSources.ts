/**
 * Job-source catalogue + external search-link builder (v5).
 *
 * Three honest categories:
 * - 'integrated': Pathway fetches real listings server-side from the
 *   provider's public API/RSS and links back to the original posting.
 * - 'key-required': integrated in code, but only active when the server
 *   operator sets that provider's API key in .env.
 * - 'external-link': Pathway does NOT scrape or fetch these sites. It
 *   only builds a link to the site's own official search page, clearly
 *   labelled external, which opens on that site.
 */

export type JobSourceKind = 'integrated' | 'key-required' | 'external-link';

export interface JobSourceCatalogueEntry {
  name: string;
  kind: JobSourceKind;
  /** Same value as `kind`; kept for UI code that reads `status`. */
  status: JobSourceKind;
  description: string;
  homepage: string;
  /** Env vars that enable a key-required source (names only). */
  envVars?: string[];
}

const entry = (
  name: string,
  kind: JobSourceKind,
  description: string,
  homepage: string,
  envVars?: string[],
): JobSourceCatalogueEntry => ({ name, kind, status: kind, description, homepage, envVars });

export const JOB_SOURCE_CATALOGUE: JobSourceCatalogueEntry[] = [
  entry('Arbeitnow', 'integrated',
    'Real listings fetched from the Arbeitnow public job-board API; apply links go to Arbeitnow.',
    'https://www.arbeitnow.com'),
  entry('Remotive', 'integrated',
    'Real remote listings fetched from the Remotive public API; apply links go to Remotive.',
    'https://remotive.com'),
  entry('RemoteOK', 'integrated',
    'Real remote listings fetched from the RemoteOK public API; every listing links back to RemoteOK.',
    'https://remoteok.com'),
  entry('We Work Remotely', 'integrated',
    'Real remote listings fetched from the We Work Remotely programming RSS feed; apply links go to We Work Remotely.',
    'https://weworkremotely.com'),
  entry('Adzuna', 'key-required',
    'Adzuna job search API. Active only when the server operator sets ADZUNA_APP_ID and ADZUNA_APP_KEY. Predicted (estimated) salaries are never shown as disclosed.',
    'https://www.adzuna.com', ['ADZUNA_APP_ID', 'ADZUNA_APP_KEY']),
  entry('Jooble', 'key-required',
    'Jooble job search API. Active only when the server operator sets JOOBLE_API_KEY.',
    'https://jooble.org', ['JOOBLE_API_KEY']),
  entry('USAJOBS', 'key-required',
    'Official US federal jobs API. Active only when the server operator sets USAJOBS_API_KEY and USAJOBS_EMAIL.',
    'https://www.usajobs.gov', ['USAJOBS_API_KEY', 'USAJOBS_EMAIL']),
  entry('LinkedIn', 'external-link',
    'External search on LinkedIn Jobs. Pathway does not fetch LinkedIn listings.',
    'https://www.linkedin.com/jobs'),
  entry('Indeed', 'external-link',
    'External search on Indeed. Pathway does not fetch Indeed listings.',
    'https://www.indeed.com'),
  entry('Glassdoor', 'external-link',
    'External search on Glassdoor. Pathway does not fetch Glassdoor listings.',
    'https://www.glassdoor.com/Job'),
  entry('Google Jobs', 'external-link',
    'External search in Google Jobs. Pathway does not fetch Google listings.',
    'https://www.google.com/search'),
  entry('Wellfound', 'external-link',
    'External search on Wellfound (startup jobs). Pathway does not fetch Wellfound listings.',
    'https://wellfound.com/jobs'),
  entry('Rozee.pk', 'external-link',
    'External search on Rozee.pk, a major Pakistani job board. Pathway does not fetch Rozee.pk listings.',
    'https://www.rozee.pk'),
  entry('Mustakbil', 'external-link',
    'External search on Mustakbil.com, a Pakistani job board. Pathway does not fetch Mustakbil listings.',
    'https://www.mustakbil.com'),
  entry('BrightSpyre', 'external-link',
    'External search on BrightSpyre, a Pakistani job board. Pathway does not fetch BrightSpyre listings.',
    'https://www.brightspyre.com'),
];

/** Countries offered in the job-search filters (plus Remote). */
export const JOB_COUNTRIES: string[] = [
  'Pakistan',
  'United States',
  'United Kingdom',
  'Canada',
  'Australia',
  'Germany',
  'United Arab Emirates',
  'Saudi Arabia',
  'Remote',
];

/** Short aliases accepted from the UI, mapped to canonical country names. */
const COUNTRY_ALIASES: Record<string, string> = {
  pk: 'Pakistan', pakistan: 'Pakistan',
  us: 'United States', usa: 'United States', 'united states': 'United States',
  'united states of america': 'United States', america: 'United States',
  uk: 'United Kingdom', gb: 'United Kingdom', 'united kingdom': 'United Kingdom',
  england: 'United Kingdom', britain: 'United Kingdom',
  ca: 'Canada', canada: 'Canada',
  au: 'Australia', australia: 'Australia',
  de: 'Germany', germany: 'Germany', deutschland: 'Germany',
  ae: 'United Arab Emirates', uae: 'United Arab Emirates',
  'united arab emirates': 'United Arab Emirates', emirates: 'United Arab Emirates',
  sa: 'Saudi Arabia', ksa: 'Saudi Arabia', 'saudi arabia': 'Saudi Arabia',
  remote: 'Remote', worldwide: 'Remote', anywhere: 'Remote',
};

/** Canonical country name for a filter value, or '' when unrecognised. */
export function normalizeCountryName(value: unknown): string {
  const key = String(value || '').trim().toLowerCase();
  return COUNTRY_ALIASES[key] || '';
}

export interface ExternalJobSearchInput {
  /** Job title / search query. `jobTitle` is accepted as an alias. */
  query?: string;
  jobTitle?: string;
  keywords?: string | string[];
  country?: string;
  city?: string;
}

export interface ExternalJobSearchLink {
  name: string;
  label: string;
  url: string;
  /** Always true: this opens the provider's own site. */
  external: true;
  kind: 'external-link';
  note: string;
}

const INDEED_DOMAINS: Record<string, string> = {
  Pakistan: 'pk.indeed.com',
  'United States': 'www.indeed.com',
  'United Kingdom': 'uk.indeed.com',
  Canada: 'ca.indeed.com',
  Australia: 'au.indeed.com',
  Germany: 'de.indeed.com',
  'United Arab Emirates': 'ae.indeed.com',
  'Saudi Arabia': 'sa.indeed.com',
};

function slugify(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'jobs';
}

/**
 * Build official external search links for the eight external boards.
 * Every link is labelled external; no listings are fetched from them.
 */
export function buildExternalJobSearchLinks(
  input: ExternalJobSearchInput = {},
): ExternalJobSearchLink[] {
  const keywordText = Array.isArray(input.keywords)
    ? input.keywords.join(' ')
    : String(input.keywords || '');
  const query = [String(input.query || input.jobTitle || '').trim(), keywordText.trim()]
    .filter(Boolean)
    .join(' ')
    .trim() || 'software engineer';
  const country = normalizeCountryName(input.country);
  const city = String(input.city || '').trim();
  const location = [city, country === 'Remote' ? '' : country].filter(Boolean).join(', ');
  const q = encodeURIComponent(query);
  const loc = encodeURIComponent(location);
  const indeedDomain = INDEED_DOMAINS[country] || 'www.indeed.com';
  const googleQuery = encodeURIComponent(
    `${query} jobs${location ? ` in ${location}` : country === 'Remote' ? ' remote' : ''}`,
  );

  const link = (name: string, url: string): ExternalJobSearchLink => ({
    name,
    label: `Search on ${name} (external)`,
    url,
    external: true,
    kind: 'external-link',
    note: `Opens ${name}'s own search page in a new tab. Pathway does not fetch ${name} listings.`,
  });

  return [
    link('LinkedIn',
      `https://www.linkedin.com/jobs/search/?keywords=${q}${location ? `&location=${loc}` : ''}`),
    link('Indeed',
      `https://${indeedDomain}/jobs?q=${q}${location ? `&l=${loc}` : ''}`),
    link('Glassdoor',
      `https://www.glassdoor.com/Job/jobs.htm?sc.keyword=${q}${location ? `&locKeyword=${loc}` : ''}`),
    link('Google Jobs',
      `https://www.google.com/search?q=${googleQuery}&ibp=htl;jobs`),
    link('Wellfound',
      `https://wellfound.com/jobs?query=${q}`),
    link('Rozee.pk',
      `https://www.rozee.pk/job/jsearch/q/${slugify(query)}`),
    link('Mustakbil',
      `https://www.mustakbil.com/jobs/search?q=${q}`),
    link('BrightSpyre',
      `https://www.brightspyre.com/jobs?search=${q}`),
  ];
}
