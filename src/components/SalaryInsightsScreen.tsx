/**
 * Salary Insights (v1.5.0)
 * Self-contained: POST /api/salary/insights with the user's inputs and
 * renders ONLY what the API returns. If the sample is too small the API's
 * insufficient-data state is shown honestly — no figure is ever invented,
 * estimated locally, or filled in from memory.
 */
import React, { useState } from 'react';
import { AlertTriangle, Banknote, Info, Loader2, Search } from 'lucide-react';
import { JobPreferences } from '../types';

export interface SalaryInsightsScreenProps {
  targetJobTitle: string;
  preferences: JobPreferences;
  skills: string[];
  onToast: (type: 'success' | 'warning' | 'info', text: string) => void;
}

interface SalaryBand { label: string; value: number }
interface SalaryResult {
  insufficientData: boolean;
  message?: string;
  currency: string;
  period?: string;
  sampleSize?: number;
  sources: string[];
  retrievedAt?: string;
  disclaimer?: string;
  min?: number; p25?: number; median?: number; average?: number; p75?: number; max?: number;
  bands: SalaryBand[];
  factors: string[];
  byLevel: Array<{ label: string; median: number; sampleSize: number }>;
  jobsUsed: Array<{ title: string; company: string; source: string; applyUrl: string; salaryRange: string }>;
  totalJobsConsidered?: number;
  raw: Record<string, unknown>;
}

const COUNTRIES = ['Pakistan', 'United States', 'United Kingdom', 'Canada', 'Australia', 'Germany', 'United Arab Emirates', 'Saudi Arabia', 'Remote'];
const EXPERIENCE = ['Student / Intern', 'Entry level (0-1 years)', 'Junior (1-2 years)', 'Mid-level (2-5 years)', 'Senior (5+ years)'];
const TYPES = ['Full-time', 'Part-time', 'Internship', 'Contract'];
const CURRENCIES = ['PKR', 'USD', 'GBP', 'EUR', 'AED', 'SAR', 'CAD', 'AUD'];

function num(v: unknown): number | undefined {
  const n = typeof v === 'string' ? Number(v.replace(/[^0-9.]/g, '')) : (v as number);
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : undefined;
}

function normalise(data: Record<string, any>, fallbackCurrency: string): SalaryResult {
  const stats = (data.stats ?? data.summary ?? data) as Record<string, any>;
  const bandsRaw: any[] = Array.isArray(data.bands) ? data.bands : Array.isArray(data.distribution) ? data.distribution : [];
  const bands: SalaryBand[] = bandsRaw
    .map((b) => ({ label: String(b.label ?? b.range ?? b.band ?? ''), value: num(b.count ?? b.value ?? b.jobs) ?? 0 }))
    .filter((b) => b.label && b.value > 0);
  const sampleSize = num(data.sampleSize ?? data.sample_size ?? data.count ?? stats.sampleSize);
  const median = num(stats.median ?? stats.medianMonthly ?? data.median);
  const insufficient = Boolean(data.insufficientData ?? data.insufficient_data)
    || (median === undefined && num(stats.average ?? data.average) === undefined && bands.length === 0);
  const sourcesRaw = data.sources ?? data.source;
  return {
    insufficientData: insufficient,
    message: typeof data.message === 'string' ? data.message : undefined,
    currency: String(data.currency ?? fallbackCurrency),
    period: typeof (data.period ?? stats.period) === 'string' ? (data.period ?? stats.period) : 'month',
    sampleSize,
    sources: Array.isArray(sourcesRaw) ? sourcesRaw.map(String) : sourcesRaw ? [String(sourcesRaw)] : [],
    retrievedAt: typeof data.retrievedAt === 'string' ? data.retrievedAt : undefined,
    disclaimer: typeof data.disclaimer === 'string' ? data.disclaimer : undefined,
    min: num(stats.min ?? stats.minimum), p25: num(stats.p25 ?? stats.percentile25),
    median, average: num(stats.average ?? stats.mean),
    p75: num(stats.p75 ?? stats.percentile75), max: num(stats.max ?? stats.maximum),
    bands,
    factors: Array.isArray(data.factors) ? data.factors.map(String) : [],
    byLevel: data.byLevel && typeof data.byLevel === 'object'
      ? Object.entries(data.byLevel as Record<string, any>)
          .filter(([, v]) => v && num(v.median) !== undefined)
          .map(([k, v]) => ({ label: k === 'entry' ? 'Entry level' : k === 'mid' ? 'Mid-level' : 'Senior', median: num(v.median)!, sampleSize: num(v.sampleSize) ?? 0 }))
      : [],
    jobsUsed: Array.isArray(data.jobsUsed)
      ? data.jobsUsed.map((j: any) => ({ title: String(j.title ?? ''), company: String(j.company ?? ''), source: String(j.source ?? ''), applyUrl: String(j.applyUrl ?? ''), salaryRange: String(j.salaryRange ?? '') })).filter((j: any) => j.title)
      : [],
    totalJobsConsidered: num(data.totalJobsConsidered),
    raw: data,
  };
}

export function SalaryInsightsScreen({ targetJobTitle, preferences, skills, onToast }: SalaryInsightsScreenProps) {
  const [role, setRole] = useState(targetJobTitle || '');
  const [experience, setExperience] = useState(preferences.experienceLevel || EXPERIENCE[1]);
  const [country, setCountry] = useState(preferences.countries?.[0] || 'Pakistan');
  const [city, setCity] = useState(preferences.location?.split(',')[0]?.trim() || '');
  const [skillsText, setSkillsText] = useState((preferences.skills?.length ? preferences.skills : skills).join(', '));
  const [type, setType] = useState<string>(preferences.employmentType || 'Full-time');
  const [currency, setCurrency] = useState('PKR');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<SalaryResult | null>(null);

  const fmt = (v?: number) => v === undefined ? '—'
    : `${result?.currency ?? currency} ${Math.round(v).toLocaleString('en-PK')}`;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (role.trim().length < 2) { setError('Please enter a role, for example "Frontend Developer".'); return; }
    setError(''); setLoading(true); setResult(null);
    try {
      const res = await fetch('/api/salary/insights', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
        body: JSON.stringify({
          role: role.trim(), jobTitle: role.trim(), experience, experienceLevel: experience,
          country, city: city.trim(), skills: skillsText.split(',').map((s) => s.trim()).filter(Boolean),
          employmentType: type, type, currency,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Salary insights are unavailable right now. Please try again later.');
        return;
      }
      const parsed = normalise(data, currency);
      setResult(parsed);
      if (parsed.insufficientData) onToast('info', 'Not enough disclosed-salary listings for this search yet.');
    } catch {
      setError('Could not reach the Pathway server. Check it is running, then try again.');
    } finally { setLoading(false); }
  };

  const statRows = result ? [
    { label: 'Minimum', value: result.min }, { label: '25th percentile', value: result.p25 },
    { label: 'Median', value: result.median }, { label: 'Average', value: result.average },
    { label: '75th percentile', value: result.p75 }, { label: 'Maximum', value: result.max },
  ].filter((r) => r.value !== undefined) : [];
  const barMax = Math.max(1, ...statRows.map((r) => r.value ?? 0), ...result?.bands.map((b) => b.value) ?? []);

  return (
    <div className="mx-auto max-w-4xl space-y-6 animate-fade-up">
      <div>
        <p className="eyebrow"><Banknote className="h-3.5 w-3.5" aria-hidden="true" /> Salary Insights · v1.5.0</p>
        <h1 className="mt-3 font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
          What does this role actually pay?
        </h1>
        <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-slate-400">
          Figures come only from real listings that disclosed a salary. If too few listings
          disclose pay for your search, Pathway says so instead of guessing a number.
        </p>
      </div>

      <form onSubmit={handleSubmit} noValidate className="card space-y-5 p-6 sm:p-8">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="salary-role" className="field-label">Role</label>
            <input id="salary-role" value={role} onChange={(e) => setRole(e.target.value)}
              placeholder="e.g., Frontend Developer" className="input-field mt-1.5" />
          </div>
          <div>
            <label htmlFor="salary-exp" className="field-label">Experience</label>
            <select id="salary-exp" value={experience} onChange={(e) => setExperience(e.target.value)} className="input-field mt-1.5">
              {EXPERIENCE.map((x) => <option key={x}>{x}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="salary-type" className="field-label">Employment type</label>
            <select id="salary-type" value={type} onChange={(e) => setType(e.target.value)} className="input-field mt-1.5">
              {TYPES.map((x) => <option key={x}>{x}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="salary-country" className="field-label">Country</label>
            <select id="salary-country" value={country} onChange={(e) => setCountry(e.target.value)} className="input-field mt-1.5">
              {COUNTRIES.map((x) => <option key={x}>{x}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="salary-city" className="field-label">City (optional)</label>
            <input id="salary-city" value={city} onChange={(e) => setCity(e.target.value)}
              placeholder="e.g., Lahore" className="input-field mt-1.5" />
          </div>
          <div>
            <label htmlFor="salary-skills" className="field-label">Skills (comma separated)</label>
            <input id="salary-skills" value={skillsText} onChange={(e) => setSkillsText(e.target.value)}
              placeholder="React, TypeScript" className="input-field mt-1.5" />
          </div>
          <div>
            <label htmlFor="salary-currency" className="field-label">Currency</label>
            <select id="salary-currency" value={currency} onChange={(e) => setCurrency(e.target.value)} className="input-field mt-1.5">
              {CURRENCIES.map((x) => <option key={x}>{x}</option>)}
            </select>
          </div>
        </div>
        {error && <p role="alert" className="error-banner">{error}</p>}
        <button type="submit" disabled={loading} className="btn-primary px-6 py-3">
          {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Search className="h-4 w-4" aria-hidden="true" />}
          <span>{loading ? 'Checking disclosed salaries…' : 'Get salary insights'}</span>
        </button>
      </form>

      {loading && (
        <div aria-busy="true" aria-label="Loading salary insights" className="card space-y-4 p-6 sm:p-8">
          <div className="skeleton h-6 w-1/3" /><div className="skeleton h-4 w-2/3" />
          <div className="skeleton h-24 w-full" />
        </div>
      )}

      {!loading && result?.insufficientData && (
        <div role="note" className="card border-dashed p-8 text-center">
          <AlertTriangle className="mx-auto h-8 w-8 text-amber-500" aria-hidden="true" />
          <h2 className="mt-3 font-display text-lg font-semibold text-slate-900 dark:text-white">
            Not enough disclosed-salary data
          </h2>
          <p className="mx-auto mt-1.5 max-w-lg text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            {result.message || 'Too few real listings disclosed a salary for this exact search, so Pathway will not show a made-up figure. Try a broader role, remove the city, or choose Remote.'}
          </p>
          <dl className="mx-auto mt-4 max-w-md space-y-1 text-left text-xs text-slate-500 dark:text-slate-400">
            {result.sampleSize !== undefined && <div className="flex justify-between"><dt>Listings with disclosed pay</dt><dd className="font-semibold tabular-nums">{result.sampleSize}</dd></div>}
            {result.sources.length > 0 && <div className="flex justify-between gap-3"><dt>Sources checked</dt><dd className="text-right font-semibold">{result.sources.join(', ')}</dd></div>}
            {result.retrievedAt && <div className="flex justify-between"><dt>Retrieved</dt><dd className="font-semibold">{new Date(result.retrievedAt).toLocaleString()}</dd></div>}
          </dl>
          {result.factors.length > 0 && (
            <ul className="mx-auto mt-4 max-w-lg list-disc space-y-1 pl-5 text-left text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {result.factors.map((f) => <li key={f}>{f}</li>)}
            </ul>
          )}
          {result.disclaimer && <p className="mx-auto mt-4 max-w-lg text-xs text-slate-500 dark:text-slate-400">{result.disclaimer}</p>}
        </div>
      )}

      {!loading && result && !result.insufficientData && (
        <section aria-label="Salary results" className="card space-y-6 p-6 sm:p-8">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              {role} · {country}{city.trim() ? ` · ${city.trim()}` : ''}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {result.period ? `Per ${result.period} · ` : ''}
              {result.sampleSize !== undefined ? `Based on ${result.sampleSize} listing${result.sampleSize === 1 ? '' : 's'} with disclosed pay` : 'Sample size not reported by the source'}
            </p>
          </div>

          {/* Accessible bar visualisation: real values, labelled, with a table equivalent */}
          <div className="space-y-3" role="img"
            aria-label={`Salary bars: ${statRows.map((r) => `${r.label} ${fmt(r.value)}`).join(', ')}`}>
            {statRows.map((r) => (
              <div key={r.label} className="grid grid-cols-[7.5rem_1fr_auto] items-center gap-3 text-sm">
                <span className="text-slate-600 dark:text-slate-300">{r.label}</span>
                <span className="progress-track" aria-hidden="true">
                  <span className={`progress-fill ${r.label === 'Median' ? '' : 'opacity-55'}`}
                    style={{ width: `${Math.max(2, ((r.value ?? 0) / barMax) * 100)}%` }} />
                </span>
                <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">{fmt(r.value)}</span>
              </div>
            ))}
          </div>
          <table className="sr-only">
            <caption>Salary figures for {role}</caption>
            <tbody>{statRows.map((r) => <tr key={r.label}><th scope="row">{r.label}</th><td>{fmt(r.value)}</td></tr>)}</tbody>
          </table>

          {result.bands.length > 0 && (
            <div className="space-y-3 border-t border-slate-100 pt-5 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Listings per salary band</h3>
              {result.bands.map((b) => (
                <div key={b.label} className="grid grid-cols-[7.5rem_1fr_auto] items-center gap-3 text-sm">
                  <span className="truncate text-slate-600 dark:text-slate-300">{b.label}</span>
                  <span className="progress-track" aria-hidden="true">
                    <span className="progress-fill opacity-70" style={{ width: `${Math.max(2, (b.value / barMax) * 100)}%` }} />
                  </span>
                  <span className="font-mono font-semibold tabular-nums">{b.value}</span>
                </div>
              ))}
            </div>
          )}

          {result.byLevel.length > 0 && (
            <div className="space-y-2 border-t border-slate-100 pt-5 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Median by experience level (monthly)</h3>
              <ul className="space-y-1 text-sm text-slate-600 dark:text-slate-300">
                {result.byLevel.map((b) => (
                  <li key={b.label} className="flex flex-wrap justify-between gap-2">
                    <span>{b.label}{b.sampleSize ? ` · ${b.sampleSize} listing${b.sampleSize === 1 ? '' : 's'}` : ''}</span>
                    <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">{fmt(b.median)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {result.factors.length > 0 && (
            <div className="space-y-1.5 border-t border-slate-100 pt-5 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">How this was worked out</h3>
              <ul className="list-disc space-y-1 pl-5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                {result.factors.map((f) => <li key={f}>{f}</li>)}
                {result.totalJobsConsidered !== undefined && <li>{result.totalJobsConsidered} relevant real listing(s) were considered before keeping only those with disclosed pay.</li>}
              </ul>
            </div>
          )}
          {result.jobsUsed.length > 0 && (
            <div className="space-y-2 border-t border-slate-100 pt-5 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Listings behind these numbers</h3>
              <ul className="space-y-1.5 text-sm">
                {result.jobsUsed.slice(0, 10).map((j, i) => (
                  <li key={`${j.title}-${i}`} className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="min-w-0 text-slate-600 dark:text-slate-300">
                      {j.applyUrl ? <a href={j.applyUrl} target="_blank" rel="noopener noreferrer" className="font-medium text-violet-700 hover:underline dark:text-violet-400">{j.title}</a> : j.title}
                      {j.company ? ` · ${j.company}` : ''}{j.source ? ` · ${j.source}` : ''}
                    </span>
                    {j.salaryRange && <span className="text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-200">{j.salaryRange}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="space-y-1.5 border-t border-slate-100 pt-5 text-xs leading-relaxed text-slate-500 dark:border-slate-800 dark:text-slate-400">
            {result.sources.length > 0 && <p><strong className="text-slate-700 dark:text-slate-300">Sources:</strong> {result.sources.join(', ')}</p>}
            {result.retrievedAt && <p><strong className="text-slate-700 dark:text-slate-300">Retrieved:</strong> {new Date(result.retrievedAt).toLocaleString()}</p>}
            <p className="flex gap-1.5"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{result.disclaimer || 'Based only on listings that disclosed pay; converted figures are approximate. Always confirm pay in the original listing and offer letter.'}</span></p>
          </div>
        </section>
      )}

      {!loading && !result && !error && (
        <p className="empty-state">No search yet — choose a role above and Pathway will check real disclosed salaries. Nothing is shown until real data comes back.</p>
      )}
    </div>
  );
}
