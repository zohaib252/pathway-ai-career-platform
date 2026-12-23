/**
 * Screen 7: Saved Jobs (Kanban & Table Pipeline)
 * Organizes tracked roles across 4 stages (Saved, Applied, Interview, Offer)
 * with both Kanban and Table views, stage progression controls, and a
 * "Start Mock Interview" button on every job.
 */

import React, { useState } from 'react';
import { Mic, ExternalLink, Trash2, Plus, LayoutGrid, Table as TableIcon } from 'lucide-react';
import { SavedJob, SavedJobStage, ScreenId } from '../types';
import { isPakistanLocation } from '../shared/pakistan';

/** PKR display via the pre-formatted salaryRange; undisclosed/legacy = honest label. */
function salaryLabel(job: SavedJob): string {
  if (!job.salaryDisclosed || job.minMonthlyPkr == null) return 'Salary not disclosed';
  return job.salaryRange || 'Salary not disclosed';
}

interface SavedJobsScreenProps {
  savedJobs: SavedJob[];
  onChangeStage: (jobId: string, nextStage: SavedJobStage) => void;
  onRemoveSavedJob: (jobId: string) => void;
  onStartInterviewForJob: (job: SavedJob) => void;
  onNavigate: (screen: ScreenId) => void;
}

const STAGES: SavedJobStage[] = ['Saved', 'Applied', 'Interview', 'Offer'];

function fmtWhen(value?: string): string | null {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? new Date(ms).toLocaleString() : value;
}

/**
 * Application history for one job. Stage changes go through the existing
 * onChangeStage prop; the parent (App) is responsible for appending to
 * stageHistory / setting appliedAt when it applies the change — this screen
 * displays whatever history is actually stored, and says so when none is.
 */
function ApplicationHistory({ job }: { job: SavedJob }) {
  const history = job.stageHistory ?? [];
  const saved = fmtWhen(job.savedAt);
  const applied = fmtWhen(job.appliedAt);
  if (!saved && !applied && history.length === 0) {
    return <p className="text-[11px] text-slate-400 dark:text-slate-500">No application history recorded for this job yet.</p>;
  }
  return (
    <div className="rounded-xl bg-slate-50 p-3 text-[11px] leading-relaxed text-slate-600 dark:bg-slate-950 dark:text-slate-400">
      <p className="font-semibold text-slate-700 dark:text-slate-300">Application history</p>
      <ul className="mt-1 space-y-0.5">
        {saved && <li>Saved · {saved}</li>}
        {applied && <li>Applied · {applied}</li>}
        {history.map((h, i) => (
          <li key={`${h.stage}-${h.at}-${i}`}>Moved to {h.stage} · {fmtWhen(h.at) ?? h.at}</li>
        ))}
        {history.length === 0 && <li>Stage changes will be listed here as you move this job.</li>}
      </ul>
    </div>
  );
}

export function SavedJobsScreen({
  savedJobs,
  onChangeStage,
  onRemoveSavedJob,
  onStartInterviewForJob,
  onNavigate,
}: SavedJobsScreenProps) {
  const [viewMode, setViewMode] = useState<'kanban' | 'table'>('kanban');
  const [draggedJobId, setDraggedJobId] = useState<string | null>(null);

  const handleDropOnStage = (e: React.DragEvent, stage: SavedJobStage) => {
    e.preventDefault();
    if (draggedJobId) {
      onChangeStage(draggedJobId, stage);
      setDraggedJobId(null);
    }
  };

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Header + View Switcher */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Saved Jobs & Pipeline
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Move applications across stages or launch a tailored voice mock interview for any role.
            Salaries are monthly PKR where the provider disclosed them.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div
            role="group"
            aria-label="Pipeline display mode"
            className="flex items-center gap-1 rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800"
          >
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                viewMode === 'kanban'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>Kanban</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                viewMode === 'table'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
              }`}
            >
              <TableIcon className="h-3.5 w-3.5" />
              <span>Table</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('jobs')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#6d28d9] px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-violet-800 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>Add Jobs</span>
          </button>
        </div>
      </div>

      {savedJobs.length > 0 && (
        <div className="flex flex-wrap gap-2 text-xs text-slate-600 dark:text-slate-300">
          <span className="rounded-full bg-slate-100 px-3 py-1.5 font-medium dark:bg-slate-800">
            {savedJobs.length} tracked role{savedJobs.length === 1 ? '' : 's'}
          </span>
          <span className="rounded-full bg-violet-50 px-3 py-1.5 font-medium text-violet-700 dark:bg-violet-950/50 dark:text-violet-300">
            {savedJobs.filter((j) => isPakistanLocation(j.location)).length} in Pakistan
          </span>
          <span className="rounded-full bg-slate-100 px-3 py-1.5 font-medium dark:bg-slate-800">
            {savedJobs.filter((j) => j.salaryDisclosed).length} with disclosed monthly PKR salary ·{' '}
            {savedJobs.filter((j) => !j.salaryDisclosed).length} not disclosed
          </span>
          {STAGES.map((stage) => (
            <span key={stage} className="rounded-full bg-slate-100 px-3 py-1.5 font-medium tabular-nums dark:bg-slate-800">
              {stage}: {savedJobs.filter((j) => j.stage === stage).length}
            </span>
          ))}
        </div>
      )}

      {/* Empty State */}
      {savedJobs.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center space-y-4 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
            Your application tracker is empty
          </h2>
          <p className="mx-auto max-w-md text-sm text-slate-500 dark:text-slate-400">
            Browse Pakistan-first matched roles and click &ldquo;Mark as Applied&rdquo; or bookmark
            openings to track them across Saved, Applied, Interview, and Offer stages. Only real
            provider listings you save will appear here — nothing is pre-filled.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('jobs')}
            className="inline-flex items-center gap-2 rounded-xl bg-[#6d28d9] px-5 py-2.5 text-sm font-semibold text-white hover:bg-violet-800"
          >
            <span>Browse Matched Jobs</span>
          </button>
        </div>
      ) : viewMode === 'kanban' ? (
        /* 4-Column Kanban View */
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-4">
          {STAGES.map((stage) => {
            const stageJobs = savedJobs.filter((j) => j.stage === stage);

            return (
              <section
                key={stage}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => handleDropOnStage(e, stage)}
                aria-label={`${stage} column`}
                className="flex flex-col rounded-2xl border border-slate-200 bg-slate-100/70 p-4 min-h-[380px] dark:border-slate-800 dark:bg-slate-900/50"
              >
                <div className="mb-3 flex items-center justify-between px-1">
                  <h2 className="font-display text-sm font-bold text-slate-800 dark:text-slate-200">
                    {stage}
                  </h2>
                  <span className="font-mono text-xs font-semibold text-slate-500 tabular-nums dark:text-slate-400">
                    {stageJobs.length}
                  </span>
                </div>

                <div className="flex-1 space-y-3">
                  {stageJobs.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-300/80 p-6 text-center text-xs text-slate-400 dark:border-slate-800">
                      Drag or move a job to {stage}
                    </div>
                  ) : (
                    stageJobs.map((job) => (
                      <article
                        key={job.id}
                        draggable
                        onDragStart={() => setDraggedJobId(job.id)}
                        className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 shadow-xs cursor-grab active:cursor-grabbing dark:border-slate-800 dark:bg-slate-900"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="font-display text-sm font-bold text-slate-900 leading-snug dark:text-white">
                              {job.title}
                            </h3>
                            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                              {job.company} · {job.location}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => onRemoveSavedJob(job.id)}
                            aria-label={`Remove ${job.title}`}
                            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-rose-600 transition-colors dark:hover:bg-slate-800"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <p className={`text-xs font-medium tabular-nums ${job.salaryDisclosed ? 'text-slate-700 dark:text-slate-200' : 'italic text-slate-500 dark:text-slate-400'}`}>
                          {salaryLabel(job)}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {job.source} · {job.employmentType} · {job.workMode}
                          {job.match ? ` · Match ${job.match.score}/100` : ''}
                          {job.savedAt ? ` · Saved ${job.savedAt}` : ''}
                        </p>

                        <ApplicationHistory job={job} />

                        {/* Stage Selector */}
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <label htmlFor={`stage-${job.id}`} className="sr-only">
                            Change stage for {job.title}
                          </label>
                          <select
                            id={`stage-${job.id}`}
                            value={job.stage}
                            onChange={(e) =>
                              onChangeStage(job.id, e.target.value as SavedJobStage)
                            }
                            className="rounded-lg border border-slate-200 bg-[#FBF9F5] px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                          >
                            {STAGES.map((st) => (
                              <option key={st} value={st}>
                                Stage: {st}
                              </option>
                            ))}
                          </select>

                          <a
                            href={job.applyUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-[#6d28d9] dark:hover:text-violet-300"
                          >
                            <span>Listing</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>

                        {/* Start Mock Interview CTA */}
                        <button
                          type="button"
                          onClick={() => onStartInterviewForJob(job)}
                          className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-violet-700 px-3 py-2.5 text-xs font-semibold text-white hover:opacity-95 transition-opacity whitespace-nowrap"
                        >
                          <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Start Mock Interview</span>
                        </button>
                      </article>
                    ))
                  )}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        /* High-Density Table View */
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="py-3.5 px-5">Role & Company</th>
                <th className="py-3.5 px-4">Location</th>
                <th className="py-3.5 px-4 text-right">Salary</th>
                <th className="py-3.5 px-4">Stage</th>
                <th className="py-3.5 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
              {savedJobs.map((job) => (
                <tr
                  key={job.id}
                  className="hover:bg-slate-50/80 transition-colors dark:hover:bg-slate-800/40"
                >
                  <td className="py-3.5 px-5">
                    <p className="font-semibold text-slate-900 dark:text-white">{job.title}</p>
                    <p className="text-xs text-slate-500">
                      {job.company} · {job.source}
                    </p>
                    <div className="mt-2 max-w-xs"><ApplicationHistory job={job} /></div>
                  </td>
                  <td className="py-3.5 px-4 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                    {job.location} ({job.workMode})
                  </td>
                  <td className={`py-3.5 px-4 text-right text-xs sm:text-sm tabular-nums ${job.salaryDisclosed ? 'font-medium text-slate-800 dark:text-slate-200' : 'italic text-slate-500 dark:text-slate-400'}`}>
                    {salaryLabel(job)}
                  </td>
                  <td className="py-3.5 px-4">
                    <select
                      aria-label={`Stage for ${job.title}`}
                      value={job.stage}
                      onChange={(e) =>
                        onChangeStage(job.id, e.target.value as SavedJobStage)
                      }
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                    >
                      {STAGES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-3.5 px-5 text-right">
                    <div className="inline-flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => onStartInterviewForJob(job)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#6d28d9] px-3 py-2 text-xs font-semibold text-white hover:bg-violet-800 whitespace-nowrap"
                      >
                        <Mic className="h-3.5 w-3.5" />
                        <span>Start Mock Interview</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveSavedJob(job.id)}
                        aria-label={`Remove ${job.title}`}
                        className="rounded-lg p-2 text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
