/**
 * Reports History (v1.4.0): every saved mock-interview report, open /
 * download (existing pdfExport) / delete, and side-by-side comparison of
 * any two selected reports. Analytics-only reports show "Not scored" —
 * comparison never invents a score for them.
 */
import { useMemo, useState } from 'react';
import { Download, FileText, Mic, Scale, Trash2 } from 'lucide-react';
import { InterviewReport, ScreenId } from '../types';
import { downloadInterviewReportPdf } from '../utils/pdfExport';

export interface ReportsHistoryScreenProps {
  reports: InterviewReport[];
  onOpenReport: (report: InterviewReport) => void;
  onDeleteReport: (id: string) => void;
  onNavigate: (screen: ScreenId) => void;
}

function roundLabel(r: InterviewReport): string {
  if (!r.round) return 'Mock interview';
  return r.round === 'Full' ? 'Full mock interview' : `${r.round} round`;
}
function durationLabel(r: InterviewReport): string | null {
  const sec = r.turns?.reduce((sum, t) => sum + (t.delivery?.durationSec || 0), 0) ?? 0;
  if (!sec) return null;
  return sec >= 60 ? `${Math.floor(sec / 60)}m ${Math.round(sec % 60)}s` : `${Math.round(sec)}s`;
}
const scored = (r: InterviewReport) => r.evaluationSource !== 'local-estimate';

export function ReportsHistoryScreen({ reports, onOpenReport, onDeleteReport, onNavigate }: ReportsHistoryScreenProps) {
  const [selected, setSelected] = useState<string[]>([]);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const sorted = useMemo(
    () => [...reports].sort((a, b) => (b.timestampMs || 0) - (a.timestampMs || 0)),
    [reports],
  );
  const compared = selected.map((id) => sorted.find((r) => r.id === id)).filter(Boolean) as InterviewReport[];

  const toggle = (id: string) =>
    setSelected((prev) => prev.includes(id) ? prev.filter((x) => x !== id)
      : prev.length >= 2 ? [prev[1], id] : [...prev, id]);

  if (sorted.length === 0) {
    return (
      <div className="card mx-auto max-w-2xl p-12 text-center animate-fade-up">
        <FileText className="mx-auto h-9 w-9 text-slate-300 dark:text-slate-600" aria-hidden="true" />
        <h1 className="mt-3 font-display text-xl font-bold text-slate-900 dark:text-white">No interview reports yet</h1>
        <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-slate-500 dark:text-slate-400">
          Finish a voice mock interview and its report will be saved here, so you can reopen,
          download, compare and delete past sessions. Nothing is pre-filled.
        </p>
        <button type="button" onClick={() => onNavigate('interview')} className="btn-primary mt-5 px-5 py-2.5">
          <Mic className="h-4 w-4" aria-hidden="true" /><span>Start a mock interview</span>
        </button>
      </div>
    );
  }

  const compareRows: Array<{ label: string; value: (r: InterviewReport) => string }> = [
    { label: 'Overall score', value: (r) => scored(r) ? `${r.overallScore}/100` : 'Not scored' },
    { label: 'Practice readiness', value: (r) => scored(r) ? `${r.practiceReadinessScore}% (${r.readinessLabel})` : 'Not scored' },
    { label: 'Relevance', value: (r) => scored(r) ? `${r.rubric.relevance}/100` : '—' },
    { label: 'Clarity', value: (r) => scored(r) ? `${r.rubric.clarity}/100` : '—' },
    { label: 'Structure', value: (r) => scored(r) ? `${r.rubric.structure}/100` : '—' },
    { label: 'Delivery confidence (measured)', value: (r) => scored(r) ? `${r.rubric.confidence}/100` : '—' },
    { label: 'Examples', value: (r) => scored(r) ? `${r.rubric.examples}/100` : '—' },
    { label: 'Speaking pace', value: (r) => r.speechSummary.averageWpm > 0 ? `${r.speechSummary.averageWpm} WPM` : 'Not measured' },
    { label: 'Filler words', value: (r) => String(r.speechSummary.totalFillerWords) },
    { label: 'Duration', value: (r) => durationLabel(r) ?? 'Not recorded' },
    { label: 'Questions', value: (r) => String(r.questionFeedback.length) },
  ];

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">Interview Reports</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {sorted.length} saved report{sorted.length === 1 ? '' : 's'} · select any two to compare them side by side.
          </p>
        </div>
        <button type="button" onClick={() => onNavigate('interview')} className="btn-primary px-5 py-2.5">
          <Mic className="h-4 w-4" aria-hidden="true" /><span>New mock interview</span>
        </button>
      </div>

      <ul className="space-y-3">
        {sorted.map((r) => {
          const dur = durationLabel(r);
          const isSel = selected.includes(r.id);
          return (
            <li key={r.id} className={`card card-hover p-5 ${isSel ? 'ring-2 ring-violet-600 dark:ring-violet-400' : ''}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    {r.jobTitle}{r.company ? ` · ${r.company}` : ''}
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {roundLabel(r)} · {r.mode} difficulty · {r.createdAt}
                    {dur ? ` · ${dur}` : ''}
                    {r.evaluationSource === 'demo' ? ' · Demo (fictional)' : ''}
                    {r.evaluationSource === 'local-estimate' ? ' · Analytics only' : ''}
                  </p>
                </div>
                <p className="text-right">
                  <span className="font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                    {scored(r) ? `${r.overallScore}` : '—'}
                  </span>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                    {scored(r) ? `overall · readiness ${r.practiceReadinessScore}%` : 'not scored'}
                  </span>
                </p>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                <button type="button" onClick={() => onOpenReport(r)} className="btn-primary px-4 py-2 text-xs sm:text-sm">Open report</button>
                <button type="button" onClick={() => downloadInterviewReportPdf(r)} className="btn-secondary px-4 py-2 text-xs sm:text-sm">
                  <Download className="h-3.5 w-3.5" aria-hidden="true" /><span>Download PDF</span>
                </button>
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200">
                  <input type="checkbox" checked={isSel} onChange={() => toggle(r.id)} className="h-4 w-4 accent-violet-700" />
                  Compare
                </label>
                {confirmDeleteId === r.id ? (
                  <>
                    <button type="button" onClick={() => { onDeleteReport(r.id); setSelected((p) => p.filter((x) => x !== r.id)); setConfirmDeleteId(null); }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700">
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Confirm delete
                    </button>
                    <button type="button" onClick={() => setConfirmDeleteId(null)} className="btn-secondary px-3.5 py-2 text-xs">Cancel</button>
                  </>
                ) : (
                  <button type="button" onClick={() => setConfirmDeleteId(r.id)} aria-label={`Delete report for ${r.jobTitle}`}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300 dark:hover:bg-rose-950/50">
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Delete
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {compared.length === 2 && (
        <section aria-label="Report comparison" className="card overflow-x-auto p-6 sm:p-7">
          <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-slate-900 dark:text-white">
            <Scale className="h-4.5 w-4.5 text-violet-700 dark:text-violet-400" aria-hidden="true" /> Side-by-side comparison
          </h2>
          <table className="mt-4 w-full min-w-[34rem] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th scope="col" className="py-2.5 pr-4 font-semibold">Measure</th>
                {compared.map((r) => (
                  <th key={r.id} scope="col" className="py-2.5 pr-4 font-semibold">
                    {r.jobTitle}<span className="block font-normal">{r.createdAt}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {compareRows.map((row) => (
                <tr key={row.label}>
                  <th scope="row" className="py-2.5 pr-4 font-medium text-slate-600 dark:text-slate-300">{row.label}</th>
                  {compared.map((r) => (
                    <td key={r.id} className="py-2.5 pr-4 font-mono font-semibold tabular-nums text-slate-900 dark:text-white">{row.value(r)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
            “Not scored” means AI feedback was unavailable for that session; only its measured
            delivery (pace, fillers, duration) can be compared. Practice readiness is a study
            guide, not a hiring probability.
          </p>
          <button type="button" onClick={() => setSelected([])} className="btn-link mt-2">Clear comparison</button>
        </section>
      )}
      {compared.length === 1 && (
        <p className="empty-state">One report selected for comparison — tick “Compare” on one more report to see them side by side.</p>
      )}
    </div>
  );
}
