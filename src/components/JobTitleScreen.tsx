/**
 * Screen 3: Job Title Step (Step 1 of 6) — v1.4.0 guided picker.
 * Browse role categories, search common roles, or type any custom title.
 * The chosen title is passed up unchanged via onSaveAndNext.
 */
import React, { useMemo, useState } from 'react';
import { ArrowRight, Compass, Search } from 'lucide-react';

interface JobTitleScreenProps {
  jobTitle: string;
  onSaveAndNext: (newTitle: string) => void;
}

const ROLE_CATEGORIES: Record<string, string[]> = {
  'Software & IT': [
    'Software Engineer', 'Frontend Developer (React)', 'Backend Developer (Node.js)',
    'Full-Stack Developer', 'Mobile App Developer (Flutter)', 'QA Engineer',
    'DevOps Engineer', 'IT Support Executive', 'WordPress Developer',
  ],
  'Data & AI': [
    'Data Analyst', 'Data Scientist', 'Machine Learning Engineer',
    'Business Intelligence Analyst', 'AI Engineer',
  ],
  'Design & Product': [
    'UI/UX Designer', 'Graphic Designer', 'Product Manager', 'Business Analyst',
  ],
  'Business & Finance': [
    'Accountant', 'HR Executive', 'Operations Executive', 'Sales Executive',
    'Business Development Executive', 'Finance Analyst',
  ],
  'Marketing & Support': [
    'Digital Marketing Executive', 'Content Writer', 'SEO Executive',
    'Social Media Executive', 'Customer Support Executive', 'Virtual Assistant',
  ],
};
const ALL_ROLES = Object.values(ROLE_CATEGORIES).flat();

export function JobTitleScreen({ jobTitle, onSaveAndNext }: JobTitleScreenProps) {
  const [draft, setDraft] = useState(jobTitle);
  const [error, setError] = useState('');
  const [category, setCategory] = useState<string>('All');
  const [roleSearch, setRoleSearch] = useState('');

  const visibleRoles = useMemo(() => {
    const pool = category === 'All' ? ALL_ROLES : ROLE_CATEGORIES[category] ?? [];
    const q = roleSearch.trim().toLowerCase();
    return q ? ALL_ROLES.filter((r) => r.toLowerCase().includes(q)) : pool;
  }, [category, roleSearch]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draft.trim();
    if (cleaned.length < 2) {
      setError('Please enter the job title you are targeting (at least 2 characters), or pick one of the suggestions below.');
      return;
    }
    setError('');
    onSaveAndNext(cleaned);
  };

  return (
    <div className="mx-auto max-w-3xl py-6 sm:py-10 animate-fade-up">
      <div className="card p-7 sm:p-12">
        <p className="eyebrow">
          <Compass className="h-3.5 w-3.5" aria-hidden="true" />
          Step 1 of 6 · Your target role
        </p>
        <h1 className="mt-4 font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-4xl dark:text-white" style={{ textWrap: 'balance' }}>
          What job are you looking for?
        </h1>
        <p className="mt-2.5 text-sm text-slate-600 sm:text-base dark:text-slate-400">
          Pathway uses this role to score your CV, match real job listings in Pakistan and
          remote roles, and tailor your mock interview questions. You can change it later.
        </p>

        <form onSubmit={handleSubmit} noValidate className="mt-8 space-y-6">
          <div>
            <label htmlFor="target-job-input" className="field-label">Target job title (custom titles welcome)</label>
            <input
              id="target-job-input" type="text" value={draft}
              onChange={(e) => { setDraft(e.target.value); if (error) setError(''); }}
              placeholder="e.g., Frontend Developer, Data Analyst, UI/UX Designer…"
              autoComplete="off"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? 'job-title-error' : 'job-title-hint'}
              className="input-field mt-2 px-5 py-4 text-lg font-medium sm:text-xl"
            />
            {error ? (
              <p id="job-title-error" role="alert" className="error-banner mt-2">{error}</p>
            ) : (
              <p id="job-title-hint" className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                Type your own title, search below, or browse a category. “Junior” and “Intern”
                titles work too — for example, “Junior Software Engineer”.
              </p>
            )}
          </div>

          <div className="space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input type="search" value={roleSearch} onChange={(e) => setRoleSearch(e.target.value)}
                placeholder="Search common roles…" aria-label="Search common roles"
                className="input-field pl-10" />
            </div>
            <div role="group" aria-label="Role categories" className="flex flex-wrap gap-2">
              {['All', ...Object.keys(ROLE_CATEGORIES)].map((cat) => (
                <button key={cat} type="button" aria-pressed={category === cat && !roleSearch}
                  onClick={() => { setCategory(cat); setRoleSearch(''); }}
                  className={`chip ${category === cat && !roleSearch ? 'chip-selected' : ''}`}>
                  {cat}
                </button>
              ))}
            </div>
            <fieldset>
              <legend className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                {roleSearch ? `Roles matching “${roleSearch.trim()}”` : category === 'All' ? 'Common roles in Pakistan' : category}
              </legend>
              {visibleRoles.length === 0 ? (
                <p className="empty-state mt-2.5">
                  No common role matches that search — type your exact title in the box above instead. Custom titles are fully supported.
                </p>
              ) : (
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {visibleRoles.map((role) => {
                    const isSelected = draft.trim().toLowerCase() === role.toLowerCase();
                    return (
                      <button key={role} type="button" aria-pressed={isSelected}
                        onClick={() => { setDraft(role); setError(''); }}
                        className={`chip ${isSelected ? 'chip-selected' : ''}`}>
                        {role}
                      </button>
                    );
                  })}
                </div>
              )}
            </fieldset>
          </div>

          <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
            <p className="text-xs text-slate-500 dark:text-slate-400">Next, you will build or upload your CV for this role.</p>
            <button type="submit" className="btn-primary px-6 py-3.5 text-sm sm:text-base">
              <span>Next: Build or upload CV</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
