/**
 * Screen 6: Job Results (Step 4 of 6)
 * Real provider listings, Pakistan-first, with monthly-PKR salary filters,
 * Pakistan/remote location filters, explainable match breakdown, and
 * honest handling of undisclosed salaries. No sample jobs are ever shown.
 */

import {
  Bookmark,
  ExternalLink,
  MapPin,
  RefreshCw,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { useState } from 'react';
import { JobListing, JobPreferences, SavedJob, SavedJobStage, ScreenId } from '../types';
import { buildExternalJobSearchLinks, JOB_COUNTRIES } from '../shared/jobSources';
import {
  PAKISTAN_CITIES,
  formatPkrShort,
  isPakistanLocation,
  isRemotePakistanOrWorldwide,
} from '../shared/pakistan';

interface JobsScreenProps {
  targetJobTitle: string;
  preferences: JobPreferences;
  jobs: JobListing[];
  savedJobs: SavedJob[];
  isLoading: boolean;
  jobsError?: string;
  globalSearchQuery: string;
  onRefreshJobs: () => void;
  onSetJobStage: (job: JobListing, stage: SavedJobStage) => void;
  onNavigate: (screen: ScreenId) => void;
}

const COUNTRY_OPTIONS = JOB_COUNTRIES;
const SALARY_FILTERS = [
  { value: 0, label: 'Any Salary' },
  { value: 50000, label: 'Rs 50k+ / month' },
  { value: 100000, label: 'Rs 100k+ / month' },
  { value: 150000, label: 'Rs 150k+ / month' },
  { value: 250000, label: 'Rs 250k+ / month' },
] as const;

type TypeFilter = 'All' | 'Full-time' | 'Part-time' | 'Internship';

/** Defensive salary label: legacy/undisclosed listings never show a fake figure. */
function salaryLabel(job: JobListing): string {
  if (!job.salaryDisclosed || job.minMonthlyPkr == null) return 'Salary not disclosed';
  return job.salaryRange || 'Salary not disclosed';
}

function matchesLocationFilter(job: JobListing, filter: string): boolean {
  if (!filter) return true;
  const text = `${job.location} ${job.workMode}`.toLowerCase();
  if (filter === '__pakistan') return isPakistanLocation(job.location);
  if (filter === '__remote_pakistan') return /remote/.test(text) && /pakistan/.test(text);
  if (filter === '__remote_worldwide') return isRemotePakistanOrWorldwide(job.location, job.workMode);
  if (filter === '__remote') return /remote/.test(text);
  return job.location.toLowerCase().includes(filter.toLowerCase());
}

export function JobsScreen({
  targetJobTitle,
  preferences,
  jobs,
  savedJobs,
  isLoading,
  jobsError,
  globalSearchQuery,
  onRefreshJobs,
  onSetJobStage,
  onNavigate,
}: JobsScreenProps) {
  const [sourceFilter, setSourceFilter] = useState<string>('All');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('All');
  const [locationFilter, setLocationFilter] = useState<string>('');
  const [minSalaryFilter, setMinSalaryFilter] = useState<number>(0);
  const [includeUndisclosed, setIncludeUndisclosed] = useState(true);
  const [localQuery, setLocalQuery] = useState('');
  const [countryFilter, setCountryFilter] = useState('');
  const [cityFilter, setCityFilter] = useState('');
  const [levelFilter, setLevelFilter] = useState('');
  const [companyFilter, setCompanyFilter] = useState('');
  const [dateFilter, setDateFilter] = useState<'all' | '7' | '30'>('all');
  const [remoteFilter, setRemoteFilter] = useState('');
  const sourceOptions = ['All', ...Array.from(new Set(jobs.map((j) => j.source).filter(Boolean)))];
  const companyOptions = Array.from(new Set(jobs.map((j) => j.company).filter(Boolean))).sort();
  const levelOptions = Array.from(new Set(jobs.map((j) => j.level).filter(Boolean) as string[])).sort();
  const latestRetrieved = jobs.map((j) => j.retrievedAt).filter(Boolean).sort().at(-1);
  const externalPlace = preferences.countries?.[0] || preferences.location || '';
  const externalLinks = buildExternalJobSearchLinks({ query: targetJobTitle, country: preferences.countries?.[0] || '', city: preferences.location?.split(',')[0]?.trim() || '' });

  const combinedQuery = (localQuery || globalSearchQuery).trim().toLowerCase();
  const pakistanCount = jobs.filter((j) => isPakistanLocation(j.location)).length;
  const remoteEligibleCount = jobs.filter(
    (j) => !isPakistanLocation(j.location) && isRemotePakistanOrWorldwide(j.location, j.workMode),
  ).length;
  const undisclosedCount = jobs.filter((j) => !j.salaryDisclosed).length;

  const filteredJobs = jobs.filter((job) => {
    const matchesSource = sourceFilter === 'All' || job.source === sourceFilter;
    const jobType = job.employmentType.toLowerCase();
    const matchesType =
      typeFilter === 'All'
      || (typeFilter === 'Internship' ? jobType.includes('intern') : jobType.includes(typeFilter.toLowerCase()));
    const matchesLocation = matchesLocationFilter(job, locationFilter);
    const matchesSalary =
      minSalaryFilter === 0
      || (job.salaryDisclosed && job.minMonthlyPkr != null
        ? job.minMonthlyPkr >= minSalaryFilter
        : includeUndisclosed);
    const matchesText =
      !combinedQuery
      || job.title.toLowerCase().includes(combinedQuery)
      || job.company.toLowerCase().includes(combinedQuery)
      || job.keySkills.some((s) => s.toLowerCase().includes(combinedQuery))
      || (job.description ?? '').toLowerCase().includes(combinedQuery);
    const countryText = `${job.country ?? ''} ${job.location}`.toLowerCase();
    const matchesCountry = !countryFilter
      || (countryFilter === 'Remote' ? /remote/.test(`${countryText} ${job.workMode.toLowerCase()}`)
        : countryFilter === 'Pakistan' ? isPakistanLocation(job.location) || countryText.includes('pakistan')
        : countryText.includes(countryFilter.toLowerCase())
          || (countryFilter === 'United States' && /\b(usa|u\.s\.)\b/.test(countryText))
          || (countryFilter === 'United Kingdom' && /\b(uk|united kingdom)\b/.test(countryText))
          || (countryFilter === 'United Arab Emirates' && /\b(uae|dubai|abu dhabi)\b/.test(countryText)));
    const matchesCity = !cityFilter.trim() || job.location.toLowerCase().includes(cityFilter.trim().toLowerCase());
    const matchesLevel = !levelFilter || (job.level ?? '').toLowerCase() === levelFilter.toLowerCase();
    const matchesCompany = !companyFilter || job.company === companyFilter;
    const postedMs = job.postedAt ? Date.parse(job.postedAt) : NaN;
    const matchesDate = dateFilter === 'all'
      || (Number.isFinite(postedMs) && Date.now() - postedMs <= Number(dateFilter) * 86400000);
    const matchesRemote = !remoteFilter || job.workMode.toLowerCase().includes(remoteFilter.toLowerCase())
      || (remoteFilter === 'Remote' && /remote/.test(job.location.toLowerCase()));

    return matchesSource && matchesType && matchesLocation && matchesSalary && matchesText
      && matchesCountry && matchesCity && matchesLevel && matchesCompany && matchesDate && matchesRemote;
  });

  const getSavedState = (jobId: string, company: string, title: string) =>
    savedJobs.find((s) => s.id === jobId || (s.company === company && s.title === title));

  const resetFilters = () => {
    setSourceFilter('All'); setTypeFilter('All'); setLocationFilter('');
    setMinSalaryFilter(0); setIncludeUndisclosed(true); setLocalQuery('');
    setCountryFilter(''); setCityFilter(''); setLevelFilter('');
    setCompanyFilter(''); setDateFilter('all'); setRemoteFilter('');
  };

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-medium text-[#6d28d9] dark:text-violet-300">
            Step 4 of 6 · {preferences.employmentType} · {preferences.remoteMode} ·{' '}
            {preferences.location} · {formatPkrShort(preferences.minSalary)}–
            {formatPkrShort(preferences.maxSalary)} / month
          </p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Matched Jobs for {targetJobTitle}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('preferences')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
          >
            <SlidersHorizontal className="h-4 w-4" />
            <span>Match Preferences</span>
          </button>

          <button
            type="button"
            onClick={onRefreshJobs}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#6d28d9] px-4 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-violet-800 disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
            <span>{isLoading ? 'Matching...' : 'Refresh Matches'}</span>
          </button>
        </div>
      </div>

      {jobsError && (
        <div role="alert" className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <strong>Real job providers unavailable.</strong> {jobsError} No sample jobs are shown instead — please refresh later.
        </div>
      )}

      {!isLoading && jobs.length > 0 && pakistanCount < 3 && (
        <div className="rounded-2xl border border-violet-200 bg-violet-50 p-4 text-sm text-violet-900 dark:border-violet-900 dark:bg-violet-950/40 dark:text-violet-200">
          <strong>Limited Pakistan on-site listings right now.</strong>{' '}
          {pakistanCount === 0
            ? 'Arbeitnow and Remotive returned no Pakistan-based roles for this search'
            : `Only ${pakistanCount} Pakistan-based role${pakistanCount === 1 ? '' : 's'} came back for this search`}
          {remoteEligibleCount > 0
            ? `, so ${remoteEligibleCount} remote role${remoteEligibleCount === 1 ? '' : 's'} open to Pakistan/worldwide candidates ${remoteEligibleCount === 1 ? 'is' : 'are'} shown below Pakistan listings.`
            : '. Remote roles are shown below any Pakistan listings.'}{' '}
          Pathway never invents local jobs to fill the gap.
        </div>
      )}

      <p className="text-xs text-slate-500 dark:text-slate-400">
        Real listings from Arbeitnow and Remotive, linked to the original posting, ranked
        Pakistan-first. Salaries are shown as approximate monthly PKR (original figure in
        parentheses); {undisclosedCount} of {jobs.length} listings did not disclose pay.
        Match score is deterministic: required skills 50, title-skill overlap 15, title
        relevance 15, location/work mode 10, employment type 10.
        {latestRetrieved ? ` Listings last retrieved ${new Date(latestRetrieved).toLocaleString()}.` : ''}
      </p>

      {/* Filter bar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={localQuery}
              onChange={(e) => setLocalQuery(e.target.value)}
              placeholder="Role, company, or skill..."
              aria-label="Search jobs by keyword"
              className="w-full rounded-xl border border-slate-200 bg-[#FBF9F5] pl-10 pr-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#6d28d9] focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>

          <select
            aria-label="Filter by Pakistan city or remote"
            value={locationFilter}
            onChange={(e) => setLocationFilter(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-[#FBF9F5] px-3.5 py-2 text-sm text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="">All Locations (Pakistan first)</option>
            <optgroup label="Pakistan & Remote">
              <option value="__pakistan">Pakistan (any city)</option>
              <option value="__remote_pakistan">Remote - Pakistan</option>
              <option value="__remote_worldwide">Remote - Worldwide / Pakistan-eligible</option>
              <option value="__remote">Any Remote</option>
            </optgroup>
            <optgroup label="Pakistani Cities">
              {PAKISTAN_CITIES.map((city) => (
                <option key={city} value={city}>
                  {city}, Pakistan
                </option>
              ))}
            </optgroup>
          </select>

          <select
            aria-label="Filter by employment type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as TypeFilter)}
            className="w-full rounded-xl border border-slate-200 bg-[#FBF9F5] px-3.5 py-2 text-sm text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="All">All Job Types</option>
            <option value="Full-time">Full-time Only</option>
            <option value="Part-time">Part-time Only</option>
            <option value="Internship">Internship Only</option>
          </select>

          <select
            aria-label="Filter by minimum monthly salary in PKR"
            value={minSalaryFilter}
            onChange={(e) => setMinSalaryFilter(Number(e.target.value))}
            className="w-full rounded-xl border border-slate-200 bg-[#FBF9F5] px-3.5 py-2 text-sm text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            {SALARY_FILTERS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <select aria-label="Filter by country" value={countryFilter} onChange={(e) => setCountryFilter(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-[#FBF9F5] px-3.5 py-2 text-sm text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200">
            <option value="">All countries</option>
            {COUNTRY_OPTIONS.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <input type="text" value={cityFilter} onChange={(e) => setCityFilter(e.target.value)}
            placeholder="Filter by city, e.g. Lahore" aria-label="Filter by city"
            className="w-full rounded-xl border border-slate-200 bg-[#FBF9F5] px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#6d28d9] focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
          <select aria-label="Filter by company" value={companyFilter} onChange={(e) => setCompanyFilter(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-[#FBF9F5] px-3.5 py-2 text-sm text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200">
            <option value="">All companies</option>
            {companyOptions.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select aria-label="Filter by experience level" value={levelFilter} onChange={(e) => setLevelFilter(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-[#FBF9F5] px-3.5 py-2 text-sm text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200">
            <option value="">All levels{levelOptions.length === 0 ? ' (level not reported by providers)' : ''}</option>
            {levelOptions.map((l) => <option key={l} value={l}>{l}</option>)}
          </select>
          <select aria-label="Filter by date posted" value={dateFilter} onChange={(e) => setDateFilter(e.target.value as 'all' | '7' | '30')}
            className="w-full rounded-xl border border-slate-200 bg-[#FBF9F5] px-3.5 py-2 text-sm text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200">
            <option value="all">Posted: any time</option>
            <option value="7">Posted: last 7 days</option>
            <option value="30">Posted: last 30 days</option>
          </select>
          <select aria-label="Filter by remote or on-site" value={remoteFilter} onChange={(e) => setRemoteFilter(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-[#FBF9F5] px-3.5 py-2 text-sm text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200">
            <option value="">Remote / hybrid / on-site: all</option>
            <option value="Remote">Remote only</option>
            <option value="Hybrid">Hybrid only</option>
            <option value="On-site">On-site only</option>
          </select>
        </div>
        {dateFilter !== 'all' && (
          <p className="text-xs text-slate-500 dark:text-slate-400">Date filter uses the provider's posted date; listings without one are hidden while it is on.</p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div
            role="group"
            aria-label="Filter by job board source"
            className="flex items-center gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1 dark:bg-slate-800"
          >
            {sourceOptions.map((src) => (
              <button
                key={src}
                type="button"
                onClick={() => setSourceFilter(src)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  sourceFilter === src
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                {src}
              </button>
            ))}
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={includeUndisclosed}
              onChange={(e) => setIncludeUndisclosed(e.target.checked)}
              className="h-4 w-4 accent-[#6d28d9]"
            />
            Include “Salary not disclosed”
          </label>

          <span className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
            Showing {filteredJobs.length} of {jobs.length} roles · {pakistanCount} in Pakistan
          </span>
        </div>
      </div>

      {isLoading ? (
        <div
          aria-busy="true"
          aria-label="Loading matched jobs"
          className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3"
        >
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 animate-pulse dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="h-4 w-1/3 rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-6 w-3/4 rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-4 w-1/2 rounded bg-slate-100 dark:bg-slate-800" />
              <div className="h-14 w-full rounded bg-slate-100 dark:bg-slate-800" />
              <div className="flex gap-2 pt-2">
                <div className="h-10 flex-1 rounded-xl bg-slate-200 dark:bg-slate-800" />
                <div className="h-10 flex-1 rounded-xl bg-slate-100 dark:bg-slate-800" />
              </div>
            </div>
          ))}
        </div>
      ) : filteredJobs.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center space-y-4 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
            {jobs.length === 0 ? 'No real matching openings found' : 'No jobs match these filters'}
          </h2>
          <p className="mx-auto max-w-md text-sm text-slate-500 dark:text-slate-400">
            {jobs.length === 0
              ? 'Try a broader job title, a different Pakistani city, or Remote - Pakistan / Remote - Worldwide, or refresh later. Pathway only shows real provider listings, so an empty result is possible.'
              : 'Try lowering the monthly PKR salary filter, including undisclosed salaries, or choosing a broader location.'}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={resetFilters}
              className="rounded-xl bg-[#6d28d9] px-4 py-2.5 text-sm font-semibold text-white hover:bg-violet-800"
            >
              Reset All Filters
            </button>
            <button
              type="button"
              onClick={() => onNavigate('preferences')}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Change Preferences
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {filteredJobs.map((job) => {
            const existing = getSavedState(job.id, job.company, job.title);
            const inPakistan = isPakistanLocation(job.location);
            const remoteEligible = !inPakistan
              && isRemotePakistanOrWorldwide(job.location, job.workMode);

            return (
              <article
                key={job.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 transition-all duration-150 hover:-translate-y-0.5 hover:border-slate-300 shadow-xs dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="rounded-full bg-violet-50 px-2 py-0.5 font-semibold text-[#6d28d9] dark:bg-violet-950/60 dark:text-violet-300">
                      {job.source}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {job.employmentType}
                    </span>
                    {inPakistan && (
                      <span className="rounded-full bg-violet-50 px-2 py-0.5 font-semibold text-violet-700 dark:bg-violet-950/50 dark:text-violet-300">
                        Pakistan
                      </span>
                    )}
                    {remoteEligible && (
                      <span className="rounded-full bg-violet-50 px-2 py-0.5 font-semibold text-violet-700 dark:bg-violet-950/50 dark:text-violet-300">
                        Remote · Pakistan-eligible
                      </span>
                    )}
                    {job.level && (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">{job.level}</span>
                    )}
                    {job.country && (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">{job.country}</span>
                    )}
                    <span className="ml-auto text-slate-500 dark:text-slate-400">{job.postedAgo}</span>
                  </div>
                  <p className="text-[11px] text-slate-400 dark:text-slate-500">
                    Source: {job.source}
                    {job.retrievedAt ? ` · Retrieved ${new Date(job.retrievedAt).toLocaleString()}` : ''}
                    {job.postedAt ? ` · Posted ${new Date(job.postedAt).toLocaleDateString()}` : ''}
                  </p>

                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-900 leading-snug dark:text-white">
                      {job.title}
                    </h2>
                    <p className="mt-1 text-sm font-medium text-slate-600 dark:text-slate-300">
                      {job.company}
                    </p>
                    <p className="mt-0.5 inline-flex items-center gap-1 text-sm text-slate-500 dark:text-slate-400">
                      <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                      {job.location} ({job.workMode})
                    </p>
                  </div>

                  <p
                    className={`text-sm font-semibold tabular-nums ${
                      job.salaryDisclosed
                        ? 'text-slate-900 dark:text-white'
                        : 'text-slate-500 italic dark:text-slate-400'
                    }`}
                  >
                    {salaryLabel(job)}
                  </p>

                  <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    {job.summary}
                  </p>

                  {job.keySkills.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {job.keySkills.slice(0, 8).map((skill) => (
                        <span
                          key={skill}
                          className="rounded-md bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-950 dark:text-slate-300"
                        >
                          {skill}
                        </span>
                      ))}
                    </div>
                  )}

                  {job.match && (
                    <div className="rounded-xl bg-slate-50 p-3 text-xs space-y-1.5 dark:bg-slate-950">
                      <div className="flex items-center justify-between">
                        <p className="font-semibold text-slate-800 dark:text-slate-100">
                          Match score: {job.match.score}/100
                        </p>
                        <span
                          className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
                          aria-hidden="true"
                        >
                          <span
                            className="block h-full rounded-full bg-[#6d28d9]"
                            style={{ width: `${Math.min(100, Math.max(0, job.match.score))}%` }}
                          />
                        </span>
                      </div>
                      <p className="text-slate-500 dark:text-slate-400">
                        Skills {job.match.breakdown.requiredSkills}/50 · Title skills{' '}
                        {job.match.breakdown.preferredSkills}/15 · Title{' '}
                        {job.match.breakdown.titleRelevance}/15 · Location{' '}
                        {job.match.breakdown.locationWorkMode}/10 · Type{' '}
                        {job.match.breakdown.employmentType}/10
                      </p>
                      <p>
                        <span className="font-medium text-violet-700 dark:text-violet-400">Matched:</span>{' '}
                        {job.match.matchedSkills.join(', ') || 'None yet'}
                      </p>
                      <p>
                        <span className="font-medium text-amber-700 dark:text-amber-400">Missing:</span>{' '}
                        {job.match.missingSkills.join(', ') || 'None detected'}
                      </p>
                    </div>
                  )}
                </div>

                <div className="mt-6 flex flex-wrap items-center gap-2.5 border-t border-slate-100 pt-4 dark:border-slate-800">
                  <a
                    href={job.applyUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#6d28d9] px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-violet-800 transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>Apply on {job.source}</span>
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>

                  {existing ? (
                    <select
                      aria-label={`Application status for ${job.title}`}
                      value={existing.stage}
                      onChange={(e) => onSetJobStage(job, e.target.value as SavedJobStage)}
                      className="flex-1 rounded-xl border border-violet-200 bg-violet-50 px-3 py-2.5 text-xs font-semibold text-violet-800 dark:border-violet-900 dark:bg-violet-950/50 dark:text-violet-300"
                    >
                      <option value="Saved">Status: Saved</option>
                      <option value="Applied">Status: Applied</option>
                      <option value="Interview">Status: Interview</option>
                      <option value="Offer">Status: Offer</option>
                    </select>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => onSetJobStage(job, 'Applied')}
                        className="inline-flex flex-1 items-center justify-center rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                      >
                        Mark as Applied
                      </button>

                      <button
                        type="button"
                        onClick={() => onSetJobStage(job, 'Saved')}
                        aria-label={`Save ${job.title} at ${job.company}`}
                        title="Save job"
                        className="inline-flex items-center justify-center rounded-xl border border-slate-200 p-2.5 text-slate-600 hover:bg-slate-50 hover:text-[#6d28d9] transition-colors dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800"
                      >
                        <Bookmark className="h-4 w-4" />
                      </button>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* External searches — clearly labelled, not Pathway listings */}
      <section aria-label="Search on external job sites" className="card p-6 sm:p-7">
        <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
          Search elsewhere for {targetJobTitle}
        </h2>
        <p className="mt-1 max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-slate-400">
          Pathway's providers carry limited Pakistan on-site listings, so here are direct
          searches on well-known job sites{externalPlace ? ` for ${externalPlace}` : ''}.
          These open <strong>external</strong> websites in a new tab — results there are not
          Pathway listings, are not match-scored, and Pathway cannot verify them. Always
          check the employer and never pay anyone to apply.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {externalLinks.map((link) => (
            <a key={link.name} href={link.url} target="_blank" rel="noopener noreferrer"
              className="btn-secondary px-4 py-2.5 text-xs sm:text-sm">
              <span>{link.label}</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          ))}
        </div>
      </section>
    </div>
  );
}
