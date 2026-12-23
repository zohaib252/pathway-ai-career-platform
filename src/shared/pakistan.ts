/**
 * Pakistan-first location and salary helpers for Pathway.
 *
 * Salary semantics across the app:
 * - JobPreferences.minSalary / maxSalary are MONTHLY PKR amounts.
 * - JobListing.minMonthlyPkr is the disclosed minimum converted to an
 *   approximate MONTHLY PKR amount, or null when the provider did not
 *   disclose a salary. It is never invented.
 *
 * Exchange rates below are deliberately simple, documented approximations
 * for display/filtering only — they are NOT live rates. Update them
 * manually from time to time; converted salaries are always labelled
 * "approx." with the provider's original figure kept in parentheses.
 */
export const APPROX_USD_PKR_RATE = 280;
export const APPROX_EUR_PKR_RATE = 305;

/** Curated list of Pakistani cities (major job markets first). */
export const PAKISTAN_CITIES: string[] = [
  'Karachi',
  'Lahore',
  'Islamabad',
  'Rawalpindi',
  'Faisalabad',
  'Multan',
  'Peshawar',
  'Quetta',
  'Hyderabad',
  'Gujranwala',
  'Sialkot',
  'Bahawalpur',
  'Sargodha',
  'Sukkur',
  'Larkana',
  'Sheikhupura',
  'Rahim Yar Khan',
  'Jhang',
  'Dera Ghazi Khan',
  'Gujrat',
  'Sahiwal',
  'Wah Cantt',
  'Mardan',
  'Kasur',
  'Okara',
  'Mingora',
  'Nawabshah',
  'Chiniot',
  'Abbottabad',
  'Attock',
  'Chakwal',
  'Jhelum',
  'Mirpur',
  'Muzaffarabad',
  'Gilgit',
  'Skardu',
  'Gwadar',
  'Kohat',
  'Jacobabad',
  'Muzaffargarh',
  'Khanewal',
  'Bahawalnagar',
];

/** Selectable preferred locations: remote options first, then every city. */
export const LOCATION_OPTIONS: string[] = [
  'Remote - Pakistan',
  'Remote - Worldwide',
  ...PAKISTAN_CITIES.map((city) => `${city}, Pakistan`),
];

export type SalaryCurrency = 'USD' | 'EUR' | 'PKR';

const RATE_TO_PKR: Record<SalaryCurrency, number> = {
  USD: APPROX_USD_PKR_RATE,
  EUR: APPROX_EUR_PKR_RATE,
  PKR: 1,
};

/** "PKR 150,000 / month" */
export function formatPkrMonthly(amount: number): string {
  return `PKR ${Math.round(amount).toLocaleString('en-US')} / month`;
}

/** Compact label: 80000 -> "Rs 80k", 1500000 -> "Rs 1.5m", 45000 -> "Rs 45k". */
export function formatPkrShort(amount: number): string {
  const n = Math.round(amount);
  if (Math.abs(n) >= 1_000_000) {
    const m = n / 1_000_000;
    return `Rs ${Number.isInteger(m) ? m : m.toFixed(1)}m`;
  }
  if (Math.abs(n) >= 1_000) return `Rs ${Math.round(n / 1_000)}k`;
  return `Rs ${n.toLocaleString('en-US')}`;
}

/**
 * Convert an ANNUAL amount in USD/EUR/PKR to an approximate MONTHLY PKR
 * amount (rounded to the nearest rupee). E.g. $80,000/year at the
 * approximate rate above -> 80000 * 280 / 12 = PKR 1,866,667 / month.
 */
export function convertAnnualToMonthlyPkr(amount: number, currency: SalaryCurrency): number {
  return Math.round((amount * RATE_TO_PKR[currency]) / 12);
}

/** Convert any period amount to approximate monthly PKR. */
export function convertToMonthlyPkr(
  amount: number,
  currency: SalaryCurrency,
  period: 'hour' | 'month' | 'year',
): number {
  const inPkr = amount * RATE_TO_PKR[currency];
  if (period === 'year') return Math.round(inPkr / 12);
  // 40 h/week * 52 weeks / 12 months ≈ 173.3 paid hours per month.
  if (period === 'hour') return Math.round(inPkr * (40 * 52) / 12);
  return Math.round(inPkr);
}

export interface ParsedSalary {
  /** Approximate minimum monthly PKR, or null when not disclosed/unparseable. */
  minMonthlyPkr: number | null;
  /** Approximate maximum monthly PKR when a range was disclosed. */
  maxMonthlyPkr: number | null;
  salaryDisclosed: boolean;
  /** Display string, already PKR-formatted, original figure in parentheses. */
  salaryRange: string;
}

export const SALARY_NOT_DISCLOSED = 'Salary not disclosed';

const NOT_DISCLOSED: ParsedSalary = {
  minMonthlyPkr: null,
  maxMonthlyPkr: null,
  salaryDisclosed: false,
  salaryRange: SALARY_NOT_DISCLOSED,
};

function detectCurrency(text: string): SalaryCurrency | null {
  if (/\bPKR\b|\bRs\.?\b|₨/i.test(text)) return 'PKR';
  if (/€|\bEUR\b|\beuros?\b/i.test(text)) return 'EUR';
  if (/\$|\bUSD\b|\bdollars?\b/i.test(text)) return 'USD';
  return null;
}

function detectPeriod(text: string, amounts: number[], currency: SalaryCurrency): 'hour' | 'month' | 'year' {
  if (/\/\s*(hr|hour)|\bper hour\b|\bhourly\b|\ban hour\b/i.test(text)) return 'hour';
  if (/\/\s*(mo|month)|\bper month\b|\bmonthly\b|\ba month\b|\bpm\b/i.test(text)) return 'month';
  if (/\/\s*(yr|year|annum)|\bper year\b|\bper annum\b|\bannually\b|\ba year\b|\bp\.?a\.?\b/i.test(text)) return 'year';
  // No explicit period — provider conventions (documented heuristics):
  // - PKR figures up to 600,000 are monthly salaries in Pakistan; larger
  //   figures are treated as annual packages.
  // - USD/EUR figures written with "k" ($80k) or >= 10,000 are annual;
  //   small bare figures ($3,000-$5,000) on remote boards are monthly.
  const max = Math.max(...amounts);
  if (currency === 'PKR') return max > 600_000 ? 'year' : 'month';
  if (/\d\s*k\b/i.test(text) || max >= 10_000) return 'year';
  return 'month';
}

/**
 * Parse a provider salary string ("$80k - $100k", "€60,000 per year",
 * "$50/hour", "PKR 150,000 per month", "Rs 120k/month", ...) into
 * approximate monthly PKR. Missing/unparseable text is reported honestly
 * as not disclosed — a salary is never invented.
 */
export function parseSalaryToMonthlyPkr(raw: string | null | undefined): ParsedSalary {
  const text = String(raw || '').trim();
  if (!text || /not (listed|disclosed|specified)|n\/?a|competitive|negotiable/i.test(text)) {
    return { ...NOT_DISCLOSED };
  }
  const currency = detectCurrency(text);
  if (!currency) return { ...NOT_DISCLOSED };

  const amounts: number[] = [];
  const numberPattern = /(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(k|m)?\b/gi;
  let match: RegExpExecArray | null;
  while ((match = numberPattern.exec(text)) !== null) {
    let value = Number(match[1].replace(/,/g, ''));
    if (!Number.isFinite(value) || value <= 0) continue;
    const suffix = (match[2] || '').toLowerCase();
    if (suffix === 'k') value *= 1_000;
    if (suffix === 'm') value *= 1_000_000;
    // Ignore stray small numbers (e.g. "401k plan") that cannot be a salary.
    if (currency !== 'PKR' && value < 10) continue;
    if (currency === 'PKR' && value < 1_000) continue;
    amounts.push(value);
  }
  if (!amounts.length) return { ...NOT_DISCLOSED };

  const period = detectPeriod(text, amounts, currency);
  const monthly = amounts.map((a) => convertToMonthlyPkr(a, currency, period));
  const minMonthlyPkr = Math.min(...monthly);
  const maxMonthlyPkr = monthly.length > 1 ? Math.max(...monthly) : null;

  const original = text.replace(/\s+/g, ' ');
  const salaryRange =
    currency === 'PKR' && period === 'month'
      ? maxMonthlyPkr && maxMonthlyPkr !== minMonthlyPkr
        ? `${formatPkrMonthly(minMonthlyPkr)} – ${formatPkrMonthly(maxMonthlyPkr)}`
        : formatPkrMonthly(minMonthlyPkr)
      : maxMonthlyPkr && maxMonthlyPkr !== minMonthlyPkr
        ? `approx. ${formatPkrMonthly(minMonthlyPkr)} – ${formatPkrMonthly(maxMonthlyPkr)} (from ${original})`
        : `approx. ${formatPkrMonthly(minMonthlyPkr)} (from ${original})`;

  return { minMonthlyPkr, maxMonthlyPkr, salaryDisclosed: true, salaryRange };
}

/** True when a location string names Pakistan or a Pakistani city. */
export function isPakistanLocation(location: string): boolean {
  const loc = String(location || '').toLowerCase();
  if (!loc) return false;
  if (/\bpakistan\b/.test(loc)) return true;
  return PAKISTAN_CITIES.some((city) => loc.includes(city.toLowerCase()));
}

/** The Pakistani city named in a location string, if any. */
export function pakistanCityIn(location: string): string | null {
  const loc = String(location || '').toLowerCase();
  return PAKISTAN_CITIES.find((city) => loc.includes(city.toLowerCase())) || null;
}

/** True for remote roles explicitly open to Pakistan or worldwide candidates. */
export function isRemotePakistanOrWorldwide(location: string, workMode = ''): boolean {
  const text = `${location} ${workMode}`.toLowerCase();
  if (!/remote|worldwide|anywhere/.test(text)) return false;
  return /pakistan|worldwide|anywhere|global/.test(text);
}
