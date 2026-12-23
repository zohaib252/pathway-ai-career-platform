/**
 * Screen 5: Preferences Step (Step 3 of 6)
 * Pakistan-first preferences: employment type (incl. Internship), expected
 * MONTHLY PKR salary band, searchable Pakistani location, and work mode.
 */

import React, { useState } from 'react';
import { ArrowRight, SlidersHorizontal } from 'lucide-react';
import { JobPreferences } from '../types';
import { LOCATION_OPTIONS, formatPkrMonthly, formatPkrShort } from '../shared/pakistan';

interface PreferencesScreenProps {
  targetJobTitle: string;
  preferences: JobPreferences;
  onSaveAndSearchJobs: (prefs: JobPreferences) => void;
}

const COUNTRIES = ['Pakistan', 'United States', 'United Kingdom', 'Canada', 'Australia', 'Germany', 'United Arab Emirates', 'Saudi Arabia', 'Remote'];
const EXPERIENCE_LEVELS = ['Student / Intern', 'Entry level (0-1 years)', 'Junior (1-2 years)', 'Mid-level (2-5 years)', 'Senior (5+ years)'];
const INDUSTRIES = ['', 'Software & IT', 'Data & AI', 'Design & Product', 'Finance & Banking', 'Healthcare', 'Education', 'E-commerce & Retail', 'Marketing & Media', 'Telecom', 'Government & NGO', 'Other'];
const QUICK_LOCATIONS = [
  'Lahore, Pakistan',
  'Karachi, Pakistan',
  'Islamabad, Pakistan',
  'Remote - Pakistan',
  'Remote - Worldwide',
];

const SALARY_MIN = 30000;
const SALARY_MAX = 500000;
const SALARY_STEP = 5000;

const clampSalary = (value: number) =>
  Math.min(SALARY_MAX, Math.max(SALARY_MIN, Math.round(value / SALARY_STEP) * SALARY_STEP));

/**
 * Normalise incoming preferences. Legacy saved values above the monthly
 * PKR range (old annual-USD bands) fall back to the PKR default band
 * instead of being silently reinterpreted as huge monthly salaries.
 */
function normalisePreferences(prefs: JobPreferences): JobPreferences {
  const legacy = prefs.minSalary > SALARY_MAX || prefs.maxSalary > SALARY_MAX
    || !Number.isFinite(prefs.minSalary) || !Number.isFinite(prefs.maxSalary);
  const minSalary = legacy ? 60000 : clampSalary(prefs.minSalary || 60000);
  const maxSalary = legacy ? 150000 : Math.max(minSalary, clampSalary(prefs.maxSalary || 150000));
  return {
    employmentType: prefs.employmentType || 'Full-time',
    minSalary,
    maxSalary,
    location: prefs.location?.trim() ? prefs.location : 'Lahore, Pakistan',
    remoteMode: prefs.remoteMode || 'Hybrid',
    experienceLevel: prefs.experienceLevel || 'Entry level (0-1 years)',
    industry: prefs.industry || '',
    countries: prefs.countries?.length ? prefs.countries : ['Pakistan'],
    skills: prefs.skills ?? [],
  };
}

export function PreferencesScreen({
  targetJobTitle,
  preferences,
  onSaveAndSearchJobs,
}: PreferencesScreenProps) {
  const [draft, setDraft] = useState<JobPreferences>(() => normalisePreferences(preferences));
  const [error, setError] = useState('');
  const [skillsText, setSkillsText] = useState(() => (preferences.skills ?? []).join(', '));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.location.trim()) {
      setError('Please choose a Pakistani city, "Remote - Pakistan", or "Remote - Worldwide".');
      return;
    }
    if (draft.minSalary > draft.maxSalary) {
      setError('Minimum monthly salary cannot be higher than the maximum. Please adjust the PKR range.');
      return;
    }
    if (draft.minSalary < SALARY_MIN || draft.maxSalary > SALARY_MAX) {
      setError(`Monthly salary must be between ${formatPkrMonthly(SALARY_MIN)} and ${formatPkrMonthly(SALARY_MAX)}.`);
      return;
    }
    setError('');
    onSaveAndSearchJobs({ ...draft, location: draft.location.trim() });
  };

  const setMinSalary = (value: number) => {
    if (!Number.isFinite(value)) return;
    const minSalary = clampSalary(value);
    setDraft((d) => ({ ...d, minSalary, maxSalary: Math.max(minSalary, d.maxSalary) }));
    setError('');
  };
  const setMaxSalary = (value: number) => {
    if (!Number.isFinite(value)) return;
    const maxSalary = clampSalary(value);
    setDraft((d) => ({ ...d, maxSalary, minSalary: Math.min(d.minSalary, maxSalary) }));
    setError('');
  };

  const salaryField = (
    label: string,
    id: string,
    value: number,
    onChange: (value: number) => void,
    accentClass: string,
  ) => (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
        <label htmlFor={`${id}-slider`}>{label}</label>
        <span className="font-mono tabular-nums">{formatPkrShort(value)} / month</span>
      </div>
      <input
        id={`${id}-slider`}
        type="range"
        min={SALARY_MIN}
        max={SALARY_MAX}
        step={SALARY_STEP}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className={`w-full cursor-pointer ${accentClass}`}
      />
      <div className="flex items-center gap-2">
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">PKR</span>
        <input
          id={`${id}-input`}
          type="number"
          min={SALARY_MIN}
          max={SALARY_MAX}
          step={SALARY_STEP}
          value={value}
          aria-label={`${label} in monthly PKR`}
          onChange={(e) => onChange(Number(e.target.value))}
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono tabular-nums text-slate-900 focus:border-[#6d28d9] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
        />
        <span className="text-xs text-slate-500 dark:text-slate-400">/ month</span>
      </div>
    </div>
  );

  return (
    <div className="mx-auto max-w-3xl py-4 sm:py-8 animate-fade-up">
      <div className="rounded-2xl border border-slate-200 bg-white p-7 sm:p-10 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2 text-sm font-medium text-[#6d28d9] dark:text-violet-300">
          <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          <span>Step 3 of 6 · Match Filters for {targetJobTitle}</span>
        </div>

        <h1 className="mt-2 font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
          Set Your Job Preferences
        </h1>
        <p className="mt-1.5 text-sm sm:text-base text-slate-600 dark:text-slate-400">
          Pakistan-first matching: tell us the schedule, monthly PKR salary band, city, and work
          setup that fit your life.
        </p>

        <form onSubmit={handleSubmit} noValidate className="mt-8 space-y-8">
          {/* Employment type */}
          <div className="space-y-2.5">
            <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200">
              Employment Type
            </label>
            <div
              role="radiogroup"
              aria-label="Employment type"
              className="grid grid-cols-3 gap-2 rounded-xl bg-slate-100 p-1.5 dark:bg-slate-800 max-w-lg"
            >
              {(['Full-time', 'Part-time', 'Internship'] as const).map((type) => {
                const active = draft.employmentType === type;
                return (
                  <button
                    key={type}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setDraft({ ...draft, employmentType: type })}
                    className={`rounded-lg py-2.5 text-sm font-semibold transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-white text-[#6d28d9] shadow-xs dark:bg-slate-950 dark:text-violet-300'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    {type}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Expected monthly PKR salary */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <label className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                Expected Monthly Salary (PKR)
              </label>
              <span className="font-mono text-base font-semibold text-[#6d28d9] tabular-nums dark:text-violet-300">
                {formatPkrMonthly(draft.minSalary)} – {formatPkrMonthly(draft.maxSalary)}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 rounded-xl border border-slate-200 bg-[#FBF9F5] p-5 dark:border-slate-800 dark:bg-slate-950">
              {salaryField('Minimum', 'min-salary', draft.minSalary, setMinSalary, 'accent-[#6d28d9]')}
              {salaryField('Target / Maximum', 'max-salary', draft.maxSalary, setMaxSalary, 'accent-[#7C3AED]')}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Range {formatPkrShort(SALARY_MIN)}–{formatPkrShort(SALARY_MAX)} per month. Many
              listings do not disclose pay; those are still shown and labelled “Salary not
              disclosed” rather than hidden.
            </p>
          </div>

          {/* Searchable Pakistan location */}
          <div className="space-y-3">
            <label
              htmlFor="pref-location"
              className="block text-sm font-semibold text-slate-800 dark:text-slate-200"
            >
              Preferred Location (Pakistan)
            </label>
            <input
              id="pref-location"
              type="text"
              list="pakistan-locations"
              value={draft.location}
              onChange={(e) => {
                setDraft({ ...draft, location: e.target.value });
                if (error) setError('');
              }}
              placeholder="Start typing a city, e.g. Lahore, or Remote - Pakistan"
              autoComplete="off"
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 focus:border-[#6d28d9] dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <datalist id="pakistan-locations">
              {LOCATION_OPTIONS.map((loc) => (
                <option key={loc} value={loc} />
              ))}
            </datalist>
            <div className="flex flex-wrap gap-2">
              {QUICK_LOCATIONS.map((loc) => (
                <button
                  key={loc}
                  type="button"
                  onClick={() => {
                    setDraft({ ...draft, location: loc });
                    setError('');
                  }}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    draft.location === loc
                      ? 'border-[#6d28d9] bg-violet-50 text-[#6d28d9] dark:bg-violet-950/60 dark:text-violet-300'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-800'
                  }`}
                >
                  {loc}
                </button>
              ))}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Pakistan listings are ranked first, then remote roles open to Pakistan/worldwide.
              Current providers carry limited Pakistan on-site listings, so remote roles may
              still appear below local ones.
            </p>
          </div>

          {/* Work mode */}
          <div className="space-y-2.5">
            <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200">
              Work Mode
            </label>
            <div className="grid grid-cols-3 gap-3" role="radiogroup" aria-label="Work mode">
              {(['Remote', 'Hybrid', 'On-site'] as const).map((mode) => {
                const selected = draft.remoteMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setDraft({ ...draft, remoteMode: mode })}
                    className={`rounded-xl border py-3 px-4 text-sm font-semibold transition-colors whitespace-nowrap ${
                      selected
                        ? 'border-[#6d28d9] bg-violet-50 text-[#6d28d9] dark:bg-violet-950/60 dark:text-violet-300'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300'
                    }`}
                  >
                    {mode}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Experience + industry */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="pref-experience" className="field-label">Experience level</label>
              <select id="pref-experience" value={draft.experienceLevel ?? EXPERIENCE_LEVELS[1]}
                onChange={(e) => setDraft({ ...draft, experienceLevel: e.target.value })} className="input-field mt-1.5">
                {EXPERIENCE_LEVELS.map((x) => <option key={x}>{x}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="pref-industry" className="field-label">Industry (optional)</label>
              <select id="pref-industry" value={draft.industry ?? ''}
                onChange={(e) => setDraft({ ...draft, industry: e.target.value })} className="input-field mt-1.5">
                {INDUSTRIES.map((x) => <option key={x || 'any'} value={x}>{x || 'Any industry'}</option>)}
              </select>
            </div>
          </div>

          {/* Countries multi-select */}
          <fieldset className="space-y-2.5">
            <legend className="text-sm font-semibold text-slate-800 dark:text-slate-200">Countries to search</legend>
            <div className="flex flex-wrap gap-2">
              {COUNTRIES.map((country) => {
                const selected = (draft.countries ?? []).includes(country);
                return (
                  <button key={country} type="button" aria-pressed={selected}
                    onClick={() => setDraft({ ...draft, countries: selected ? (draft.countries ?? []).filter((c) => c !== country) : [...(draft.countries ?? []), country] })}
                    className={`chip ${selected ? 'chip-selected' : ''}`}>
                    {country}
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Pakistan listings are ranked first. Other countries mostly add remote/international
              roles from the providers — Pathway never invents local jobs for any country.
              {(draft.countries ?? []).length === 0 ? ' No country selected: search will use your preferred location above.' : ''}
            </p>
          </fieldset>

          {/* Skills */}
          <div className="space-y-2.5">
            <label htmlFor="pref-skills" className="field-label">Skills to match (comma separated)</label>
            <input id="pref-skills" type="text" value={skillsText}
              onChange={(e) => { setSkillsText(e.target.value); setDraft({ ...draft, skills: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) }); }}
              placeholder="e.g., React, TypeScript, SQL" autoComplete="off" className="input-field mt-1.5" />
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Used for the explainable match score. Add only skills you honestly have — missing
              skills are shown on each job so you know what to learn next.
            </p>
          </div>

          {error && (
            <p role="alert" className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end border-t border-slate-100 pt-5 dark:border-slate-800">
            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-xl bg-[#6d28d9] px-6 py-3.5 text-sm sm:text-base font-semibold text-white hover:bg-violet-800 transition-colors whitespace-nowrap"
            >
              <span>Find Matching Jobs</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
