/**
 * Pure salary-statistics logic for Pathway (v5).
 *
 * Honesty rules enforced here:
 * - Statistics are computed ONLY from real, retrieved job listings whose
 *   provider disclosed a salary. Nothing in this module invents a figure.
 * - A median / p25 / p75 / range is reported only when the sample has at
 *   least 3 disclosed salaries; below that `insufficientData` is true and
 *   the statistic fields are null.
 * - Entry/mid/senior buckets are reported only when that level has at
 *   least 2 disclosed salaries; otherwise the bucket is null.
 * - Currency conversion uses the documented APPROXIMATE rates below
 *   (PKR per 1 unit of currency). They are not live rates; converted
 *   figures must always be labelled "approx." in the UI.
 */

export type SalaryCurrencyCode =
  | 'PKR' | 'USD' | 'GBP' | 'CAD' | 'AUD' | 'EUR' | 'AED' | 'SAR';

export const SALARY_CURRENCIES: SalaryCurrencyCode[] = [
  'PKR', 'USD', 'GBP', 'CAD', 'AUD', 'EUR', 'AED', 'SAR',
];

/**
 * Approximate PKR per 1 unit of each currency (manual, documented —
 * NOT live exchange rates). USD/EUR match src/shared/pakistan.ts.
 */
export const APPROX_PKR_PER_UNIT: Record<SalaryCurrencyCode, number> = {
  PKR: 1,
  USD: 280,
  GBP: 355,
  CAD: 200,
  AUD: 180,
  EUR: 305,
  AED: 76,
  SAR: 75,
};

export const SALARY_DISCLAIMER =
  'Based only on real job listings retrieved from the sources shown whose ' +
  'providers disclosed a salary. This is a small, live sample — not an ' +
  'official salary survey — and currency conversions use approximate, ' +
  'manually maintained rates, not live exchange rates.';

export function isSalaryCurrency(value: unknown): value is SalaryCurrencyCode {
  return typeof value === 'string'
    && (SALARY_CURRENCIES as string[]).includes(value.toUpperCase());
}

export function normalizeSalaryCurrency(
  value: unknown,
  fallback: SalaryCurrencyCode = 'PKR',
): SalaryCurrencyCode {
  return isSalaryCurrency(value)
    ? (String(value).toUpperCase() as SalaryCurrencyCode)
    : fallback;
}

/** Convert a monthly PKR amount into `currency` (monthly, rounded). */
export function convertFromPkr(amountPkr: number, currency: SalaryCurrencyCode): number {
  if (!Number.isFinite(amountPkr)) return 0;
  return Math.round(amountPkr / APPROX_PKR_PER_UNIT[currency]);
}

/** Convert an amount in `currency` into PKR (same period, rounded). */
export function convertToPkr(amount: number, currency: SalaryCurrencyCode): number {
  if (!Number.isFinite(amount)) return 0;
  return Math.round(amount * APPROX_PKR_PER_UNIT[currency]);
}

/**
 * Linear-interpolation percentile. `p` is 0–100. Input need not be
 * sorted. Returns null for an empty / all-invalid sample.
 */
export function percentile(values: number[], p: number): number | null {
  const sorted = (values || [])
    .filter((v) => Number.isFinite(v))
    .slice()
    .sort((a, b) => a - b);
  if (!sorted.length) return null;
  if (sorted.length === 1) return sorted[0];
  const clamped = Math.max(0, Math.min(100, p));
  const rank = (clamped / 100) * (sorted.length - 1);
  const low = Math.floor(rank);
  const high = Math.ceil(rank);
  if (low === high) return sorted[low];
  return sorted[low] + (sorted[high] - sorted[low]) * (rank - low);
}

export interface SalarySummary {
  /** Number of disclosed salaries the summary is based on. */
  sampleSize: number;
  /** True when sampleSize < 3: no median/range is reported. */
  insufficientData: boolean;
  currency: SalaryCurrencyCode;
  /** All figures below are MONTHLY amounts in `currency`, or null. */
  median: number | null;
  p25: number | null;
  p75: number | null;
  min: number | null;
  max: number | null;
  range: { min: number; max: number } | null;
  /** Median in monthly PKR before conversion (null when insufficient). */
  medianMonthlyPkr: number | null;
}

/**
 * Summarise disclosed MONTHLY PKR salaries, reporting figures converted
 * to `currency`. Requires n >= 3 for any statistic.
 */
export function summariseSalaries(
  monthlyPkrValues: number[],
  currency: SalaryCurrencyCode = 'PKR',
): SalarySummary {
  const values = (monthlyPkrValues || []).filter(
    (v) => Number.isFinite(v) && v > 0,
  );
  const base: SalarySummary = {
    sampleSize: values.length,
    insufficientData: values.length < 3,
    currency,
    median: null, p25: null, p75: null, min: null, max: null,
    range: null, medianMonthlyPkr: null,
  };
  if (values.length < 3) return base;
  const medianPkr = percentile(values, 50)!;
  const minPkr = Math.min(...values);
  const maxPkr = Math.max(...values);
  return {
    ...base,
    median: convertFromPkr(medianPkr, currency),
    p25: convertFromPkr(percentile(values, 25)!, currency),
    p75: convertFromPkr(percentile(values, 75)!, currency),
    min: convertFromPkr(minPkr, currency),
    max: convertFromPkr(maxPkr, currency),
    range: {
      min: convertFromPkr(minPkr, currency),
      max: convertFromPkr(maxPkr, currency),
    },
    medianMonthlyPkr: Math.round(medianPkr),
  };
}

export type ExperienceLevel = 'entry' | 'mid' | 'senior';

/**
 * Infer an experience level from a job title / level text. Returns null
 * when the text gives no level signal — never guesses "mid" by default.
 */
export function inferExperienceLevel(text: string | null | undefined): ExperienceLevel | null {
  const t = ` ${String(text || '').toLowerCase()} `;
  if (/\b(senior|sr\.?|lead|principal|staff|architect|head of|manager|director|expert)\b/.test(t)) {
    return 'senior';
  }
  if (/\b(junior|jr\.?|entry[-\s]?level|intern|internship|trainee|graduate|fresher|associate)\b/.test(t)) {
    return 'entry';
  }
  if (/\b(mid[-\s]?level|intermediate|experienced)\b/.test(t)) return 'mid';
  // Explicit year ranges: "5+ years" senior, "2-4 years" mid, "0-1 years" entry.
  const years = t.match(/(\d+)\s*\+?\s*(?:-|–|to)?\s*(\d+)?\s*(?:years?|yrs?)\b/);
  if (years) {
    const first = Number(years[1]);
    if (Number.isFinite(first)) {
      if (first >= 5) return 'senior';
      if (first >= 2) return 'mid';
      return 'entry';
    }
  }
  return null;
}

/** Normalise a user-supplied experience level label, or null. */
export function normalizeExperienceLevel(
  value: unknown,
): ExperienceLevel | null {
  const t = String(value || '').trim().toLowerCase();
  if (!t) return null;
  if (/entry|junior|intern|fresher|graduate/.test(t)) return 'entry';
  if (/senior|lead|principal|expert/.test(t)) return 'senior';
  if (/mid|intermediate/.test(t)) return 'mid';
  return inferExperienceLevel(t);
}

export interface SalaryLevelBucket {
  sampleSize: number;
  currency: SalaryCurrencyCode;
  /** Monthly median in `currency` (n >= 2 guaranteed by construction). */
  median: number;
  medianMonthlyPkr: number;
  min: number;
  max: number;
}

export interface SalaryByLevel {
  entry: SalaryLevelBucket | null;
  mid: SalaryLevelBucket | null;
  senior: SalaryLevelBucket | null;
}

/**
 * Entry/mid/senior buckets from disclosed salaries. A bucket is null
 * unless that level has at least 2 disclosed salaries.
 */
export function summariseSalariesByLevel(
  entries: Array<{ monthlyPkr: number; level: ExperienceLevel | null }>,
  currency: SalaryCurrencyCode = 'PKR',
): SalaryByLevel {
  const bucket = (level: ExperienceLevel): SalaryLevelBucket | null => {
    const values = (entries || [])
      .filter((e) => e.level === level && Number.isFinite(e.monthlyPkr) && e.monthlyPkr > 0)
      .map((e) => e.monthlyPkr);
    if (values.length < 2) return null;
    const medianPkr = percentile(values, 50)!;
    return {
      sampleSize: values.length,
      currency,
      median: convertFromPkr(medianPkr, currency),
      medianMonthlyPkr: Math.round(medianPkr),
      min: convertFromPkr(Math.min(...values), currency),
      max: convertFromPkr(Math.max(...values), currency),
    };
  };
  return { entry: bucket('entry'), mid: bucket('mid'), senior: bucket('senior') };
}

/**
 * The single representative monthly-PKR value for one disclosed listing:
 * the midpoint when both ends of a range were disclosed, else the
 * disclosed minimum. Null when nothing was disclosed.
 */
export function representativeMonthlyPkr(
  minMonthlyPkr: number | null | undefined,
  maxMonthlyPkr: number | null | undefined,
): number | null {
  const min = Number(minMonthlyPkr);
  const max = Number(maxMonthlyPkr);
  const hasMin = Number.isFinite(min) && min > 0;
  const hasMax = Number.isFinite(max) && max > 0;
  if (hasMin && hasMax) return Math.round((min + Math.max(min, max)) / 2);
  if (hasMin) return Math.round(min);
  if (hasMax) return Math.round(max);
  return null;
}
