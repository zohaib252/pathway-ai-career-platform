/**
 * Screen 9: Smart Evaluation & Final Interview Report
 * Displays:
 *  - Overall Score + Circular "Practice Readiness" gauge
 *  - 5-Dimension Rubric Breakdown (Relevance, Clarity, Structure, Confidence, Examples)
 *  - Voice & Delivery Analytics (Speaking speed WPM, filler word detection, length balance)
 *  - Score History Chart tracking progress across saved interviews
 *  - Strengths, Weaknesses, Per-Question Feedback + Better Sample Answers, and PDF Export
 */

import { useState } from 'react';
import {
  Download,
  CheckCircle2,
  AlertTriangle,
  History,
  Mic,
  Scale,
  Trash2,
  Lightbulb,
  TrendingUp,
} from 'lucide-react';
import { InterviewReport, ScreenId } from '../types';
import { downloadInterviewReportPdf } from '../utils/pdfExport';
import {
  computeMeasuredAnalytics,
  RUBRIC_DEFINITIONS,
  SCALE_ANCHORS,
} from '../utils/reportAnalytics';
import { ScoreHistoryChart } from './ScoreHistoryChart';
import { AI_ERROR_HEADLINES, parseAiError } from '../utils/aiErrors';

interface ReportScreenProps {
  reports: InterviewReport[];
  isEvaluating: boolean;
  isRetryingEvaluation?: boolean;
  onRetryEvaluation?: (report: InterviewReport) => void;
  onNavigate: (screen: ScreenId) => void;
  onToast: (type: 'success' | 'warning' | 'info', text: string) => void;
  /** Optional (v1.4.0): open this report first (set by Reports History). */
  activeReportId?: string;
  /** Optional (v1.4.0): delete the shown report. */
  onDeleteReport?: (id: string) => void;
}

function roundLabel(report: InterviewReport): string {
  if (!report.round) return 'Mock interview';
  return report.round === 'Full' ? 'Full mock interview' : `${report.round} round`;
}

export function ReportScreen({
  reports,
  isEvaluating,
  isRetryingEvaluation,
  onRetryEvaluation,
  onNavigate,
  onToast,
  activeReportId,
  onDeleteReport,
}: ReportScreenProps) {
  const initialIndex = Math.max(0, reports.findIndex((r) => r.id === activeReportId));
  const [selectedIndex, setSelectedIndex] = useState(initialIndex);
  const [compareId, setCompareId] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (isEvaluating) {
    return (
      <div
        aria-busy="true"
        aria-label="Scoring interview across 5 rubric dimensions"
        className="space-y-6"
      >
        <div className="rounded-2xl border border-slate-200 bg-white p-8 space-y-5 animate-pulse dark:border-slate-800 dark:bg-slate-900">
          <div className="h-6 w-2/5 rounded bg-slate-200 dark:bg-slate-800" />
          <div className="h-4 w-3/4 rounded bg-slate-100 dark:bg-slate-800" />
          <div className="grid grid-cols-1 gap-6 md:grid-cols-3 pt-4">
            <div className="h-40 rounded-xl bg-slate-100 dark:bg-slate-800" />
            <div className="h-40 rounded-xl bg-slate-100 dark:bg-slate-800" />
            <div className="h-40 rounded-xl bg-slate-100 dark:bg-slate-800" />
          </div>
        </div>
      </div>
    );
  }

  if (reports.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center space-y-4 dark:border-slate-800 dark:bg-slate-900">
        <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
          No interview reports saved yet
        </h1>
        <p className="mx-auto max-w-md text-sm text-slate-500 dark:text-slate-400">
          No report exists until you finish a mock interview — nothing here is pre-filled or estimated in advance. Choose a round (HR, Technical, Behavioural or Full), difficulty and length, then answer by voice or typing. Your report shows evidence-based feedback on your actual answers, measured speaking pace and filler-word count — and if AI feedback is unavailable, measured analytics only with no invented score.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('interview')}
          className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-violet-700"
        >
          <Mic className="h-4 w-4" />
          <span>Start Mock Interview</span>
        </button>
      </div>
    );
  }

  const activeReport = reports[Math.min(selectedIndex, reports.length - 1)];
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (activeReport.practiceReadinessScore / 100) * circumference;
  const isStrong = activeReport.practiceReadinessScore >= 75;

  const rubricItems = RUBRIC_DEFINITIONS.map((def) => ({
    label: def.label,
    val: activeReport.rubric[def.key],
  }));
  // AI unavailable: analytics-only report. No scores are shown anywhere.
  const analyticsOnly = activeReport.evaluationSource === 'local-estimate';
  const measured = activeReport.turns?.length
    ? computeMeasuredAnalytics(activeReport.turns)
    : null;
  const scoredReports = reports.filter(
    (r) => r.evaluationSource === 'ai' || r.evaluationSource === undefined
  );
  const canRetry = analyticsOnly && Boolean(activeReport.turns?.length) && Boolean(onRetryEvaluation);
  // Specific structured error stored when evaluation failed (absent on older
  // saved reports, which fall back to the generic explanation below).
  const evaluationError = analyticsOnly ? parseAiError(activeReport.evaluationError) : null;

  return (
    <div className="space-y-8">
      {/* Header & Session Switcher */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-medium text-violet-700 dark:text-violet-400">
            Step 6 of 6 · {roundLabel(activeReport)} · {activeReport.company} · {activeReport.mode} difficulty · {activeReport.createdAt}
          </p>
          {activeReport.interviewerName && (
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              AI practice interviewer: {activeReport.interviewerName}
              {activeReport.interviewerRole ? ` (${activeReport.interviewerRole})` : ''}
            </p>
          )}
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Interview Practice Report: {activeReport.jobTitle}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {reports.length > 1 && (
            <select
              aria-label="Select saved interview session"
              value={selectedIndex}
              onChange={(e) => setSelectedIndex(Number(e.target.value))}
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs sm:text-sm font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              {reports.map((rep, i) => (
                <option key={rep.id} value={i}>
                  {rep.createdAt} · {rep.company} · {roundLabel(rep)} ({rep.evaluationSource === 'local-estimate' ? 'not scored' : `${rep.overallScore}/100`})
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => onNavigate('interview')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
          >
            <Mic className="h-4 w-4" />
            <span>New Session</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
          >
            <History className="h-4 w-4" />
            <span>All reports</span>
          </button>

          {onDeleteReport && (confirmDelete ? (
            <>
              <button type="button"
                onClick={() => { onDeleteReport(activeReport.id); setConfirmDelete(false); setSelectedIndex(0); onToast('info', 'Report deleted.'); }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-rose-700 whitespace-nowrap">
                <Trash2 className="h-4 w-4" /><span>Confirm delete</span>
              </button>
              <button type="button" onClick={() => setConfirmDelete(false)}
                className="inline-flex items-center rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">Cancel</button>
            </>
          ) : (
            <button type="button" onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-4 py-2.5 text-xs sm:text-sm font-semibold text-rose-700 hover:bg-rose-50 transition-colors whitespace-nowrap dark:border-rose-900 dark:bg-slate-900 dark:text-rose-300">
              <Trash2 className="h-4 w-4" /><span>Delete report</span>
            </button>
          ))}

          <button
            type="button"
            onClick={() => {
              downloadInterviewReportPdf(activeReport);
              onToast('success', 'Downloaded your complete PDF evaluation report.');
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-violet-700 transition-colors whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            <span>Download PDF</span>
          </button>
        </div>
      </div>

      {/* Evaluation source banner — always explicit about where feedback came from */}
      <div
        role="note"
        className={`rounded-2xl border p-4 text-sm leading-relaxed ${
          analyticsOnly
            ? 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
            : activeReport.evaluationSource === 'demo'
              ? 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
              : 'border-violet-200 bg-violet-50 text-violet-900 dark:border-violet-800 dark:bg-violet-950/40 dark:text-violet-200'
        }`}
      >
        {analyticsOnly ? (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1.5">
              <p>
                <strong>AI feedback unavailable — measured analytics only.</strong> No score,
                readiness percentage or sample answer has been invented for this session. Below is
                your actual transcript and the delivery metrics measured from it.
              </p>
              {evaluationError ? (
                <>
                  <p>
                    <strong>{AI_ERROR_HEADLINES[evaluationError.code]}:</strong>{' '}
                    {evaluationError.message}{' '}
                    <span className="font-mono text-[11px] opacity-75">({evaluationError.code})</span>
                  </p>
                  <p>
                    <strong>What to do:</strong> {evaluationError.action}
                  </p>
                </>
              ) : (
                <p>
                  This report was saved before detailed AI error reasons were recorded, so the
                  exact cause is not stored. If the AI key was missing or invalid, fix it in the
                  server .env file and restart the server — AI feedback stays unavailable until
                  then. Retry below re-runs evaluation on these exact answers.
                </p>
              )}
            </div>
            {canRetry && (
              <button
                type="button"
                disabled={isRetryingEvaluation}
                onClick={() => onRetryEvaluation?.(activeReport)}
                className="shrink-0 rounded-xl bg-violet-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-60"
              >
                {isRetryingEvaluation ? 'Retrying AI evaluation…' : 'Retry AI evaluation'}
              </button>
            )}
          </div>
        ) : activeReport.evaluationSource === 'demo' ? (
          <p>
            <strong>Demo report.</strong> This is fictional sample data for exploring the app —
            it is not your own session and is excluded from your score history.
          </p>
        ) : (
          <p>
            <strong>AI evaluation based on your actual answers.</strong> Every feedback point
            below quotes or paraphrases what you said. Practice readiness is a transparent
            aggregation (80% mean per-question rubric score + 20% measured delivery), not a
            hiring or passing probability.
          </p>
        )}
      </div>

      {/* Top Row: Practice Readiness Score Gauge + 5-Axis Rubric + Executive Summary */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Practice Readiness Score & Overall Score (hidden when not scored) */}
        <div className="lg:col-span-4 rounded-2xl border border-slate-200 bg-white p-7 flex flex-col items-center justify-center text-center dark:border-slate-800 dark:bg-slate-900">
          {analyticsOnly ? (
            <>
              <span className="font-display text-4xl font-bold text-slate-400 dark:text-slate-500" aria-label="Not scored">—</span>
              <p className="mt-2 text-sm font-semibold text-slate-700 dark:text-slate-300">
                Not scored
              </p>
              <p className="mt-2 max-w-xs text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                AI feedback was unavailable for this session, so no overall score or practice
                readiness percentage exists. The measured analytics on this page are real;
                retry AI evaluation to get evidence-based scoring of these exact answers.
              </p>
              {measured && (
                <p className="mt-3 font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                  Answered {measured.answeredCount}/{measured.totalQuestions} · {measured.totalWords} words
                  {measured.averageWpm > 0 ? ` · ${measured.averageWpm} WPM` : ' · pace not measured'}
                </p>
              )}
            </>
          ) : (
            <>
              <div className="relative flex h-36 w-36 items-center justify-center">
                <svg className="h-36 w-36 -rotate-90" viewBox="0 0 128 128" aria-hidden="true">
                  <circle cx="64" cy="64" r={radius} stroke="currentColor" strokeWidth="10" fill="transparent" className="text-slate-100 dark:text-slate-800" />
                  <circle
                    cx="64" cy="64" r={radius} stroke="currentColor" strokeWidth="10"
                    strokeDasharray={circumference} strokeDashoffset={offset} strokeLinecap="round" fill="transparent"
                    className={isStrong ? 'text-violet-600 dark:text-violet-400' : 'text-amber-500 dark:text-amber-400'}
                  />
                </svg>
                <div className="absolute flex flex-col items-center">
                  <span className="font-display text-3xl font-bold text-slate-900 tabular-nums dark:text-white">
                    {activeReport.practiceReadinessScore}%
                  </span>
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Practice Readiness
                  </span>
                </div>
              </div>
              <p className={`mt-3 text-sm font-semibold ${isStrong ? 'text-violet-700 dark:text-violet-400' : 'text-amber-700 dark:text-amber-400'}`}>
                {activeReport.readinessLabel}
              </p>
              <p className="mt-1 font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                Overall Rubric Score: {activeReport.overallScore}/100
              </p>
              <p className="mt-2 max-w-xs text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                Formula: overall = mean of the per-question scores below. Practice readiness =
                80% × that mean + 20% × measured delivery (pace, filler words, answer length and
                completion). It is a study guide, not a prediction of being hired or passing.
                {activeReport.evaluationSource === 'demo' ? ' Note: this is a demo report, not your own session.' : ''}
              </p>
            </>
          )}
        </div>

        {/* 5-Axis Rubric + Delivery Summary */}
        <div className="lg:col-span-8 rounded-2xl border border-slate-200 bg-white p-7 space-y-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="space-y-1.5">
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              {analyticsOnly ? 'Measured Analytics (No Scores)' : '5-Dimension Answer Rubric & Delivery'}
            </h2>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {activeReport.overallSummary}
            </p>
          </div>

          {analyticsOnly ? (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              {[
                { label: 'Questions answered', value: measured ? `${measured.answeredCount}/${measured.totalQuestions}` : '—' },
                { label: 'Skipped', value: measured ? String(measured.skippedCount) : '—' },
                { label: 'Total words', value: measured ? String(measured.totalWords) : '—' },
                { label: 'Measured duration', value: measured && measured.totalDurationSec > 0 ? `${measured.totalDurationSec}s` : 'Not measured' },
                { label: 'Speaking pace (WPM)', value: activeReport.speechSummary.averageWpm > 0 ? String(activeReport.speechSummary.averageWpm) : 'Not measured' },
                { label: 'Filler words', value: String(activeReport.speechSummary.totalFillerWords) },
                ...(measured && measured.totalPauseSec !== null
                  ? [{ label: 'Measured pause time', value: `${measured.totalPauseSec}s` }]
                  : []),
              ].map((stat) => (
                <div key={stat.label}>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{stat.label}</p>
                  <p className="mt-0.5 font-mono text-lg font-bold text-slate-900 tabular-nums dark:text-white">{stat.value}</p>
                </div>
              ))}
            </div>
          ) : (
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            {rubricItems.map((item) => (
              <div key={item.label} className="space-y-1">
                <div className="flex justify-between text-xs font-medium">
                  <span className="text-slate-700 dark:text-slate-300">{item.label}</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums dark:text-white">
                    {item.val}/100
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    style={{ width: `${Math.min(100, Math.max(5, item.val))}%` }}
                    className={`h-full rounded-full ${
                      item.val >= 80
                        ? 'bg-violet-600 dark:bg-violet-400'
                        : item.val >= 65
                        ? 'bg-indigo-600 dark:bg-indigo-400'
                        : 'bg-amber-500'
                    }`}
                  />
                </div>
              </div>
            ))}
          </div>

          )}

          {!analyticsOnly && (
            <div className="space-y-1.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              <p>{SCALE_ANCHORS}</p>
              {RUBRIC_DEFINITIONS.map((def) => (
                <p key={def.key}>
                  <strong className="text-slate-700 dark:text-slate-300">{def.label}:</strong> {def.definition}
                </p>
              ))}
            </div>
          )}

          {/* Speech Speed & Filler Word Telemetry */}
          <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-5 sm:grid-cols-3 dark:border-slate-800">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Speaking Speed</p>
              <p className="mt-0.5 font-mono text-lg font-bold text-slate-900 tabular-nums dark:text-white">
                {activeReport.speechSummary.averageWpm > 0
                  ? `${activeReport.speechSummary.averageWpm} WPM`
                  : 'Typed'}
              </p>
              <p className="text-[11px] text-slate-500">Target: 120–160 WPM</p>
            </div>

            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Filler Words Detected</p>
              <p className="mt-0.5 font-mono text-lg font-bold text-slate-900 tabular-nums dark:text-white">
                {activeReport.speechSummary.totalFillerWords}
              </p>
              <p className="text-[11px] text-slate-500 truncate">
                {activeReport.speechSummary.topFillers.length > 0
                  ? activeReport.speechSummary.topFillers.join(' · ')
                  : 'None detected'}
              </p>
            </div>

            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Vocal Coaching Note</p>
              <p className="mt-0.5 text-xs leading-snug text-slate-700 dark:text-slate-300">
                {activeReport.speechSummary.deliveryAdvice}
              </p>
            </div>
          </div>
        </div>
      </section>

      <p className="-mt-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
        How delivery is measured: word count comes from the transcript; WPM = total words ÷
        (measured speaking seconds ÷ 60); filler words are counted in the transcript; length is
        Too Short under 25 words and Too Long over 240 words; completion counts answered vs
        skipped questions. Pause time is shown only when the recorder actually measured it.
        Limits: speech-recognition errors, accent and microphone quality can change the
        transcript, so WPM and filler counts are measurements of the transcript, not of your
        voice itself. Typed answers have no measured pace.
      </p>

      {/* Progress Over Time Score History Chart */}
      <section className="rounded-2xl border border-slate-200 bg-white p-7 space-y-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2 text-violet-700 dark:text-violet-400">
          <TrendingUp className="h-5 w-5 shrink-0" aria-hidden="true" />
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
            Practice Score Progress Over Time
          </h2>
        </div>
        {scoredReports.length > 0 ? (
          <ScoreHistoryChart reports={scoredReports} />
        ) : (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            No scored sessions yet. Analytics-only and demo reports are excluded — the chart
            only plots real, AI-evaluated practice sessions.
          </p>
        )}
      </section>

      {/* Strengths & Weaknesses */}
      <section className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-7 space-y-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-violet-700 dark:text-violet-400">
            <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
            <h2 className="font-display text-lg font-semibold">{analyticsOnly ? 'Measured Observations' : 'Strengths Demonstrated'}</h2>
          </div>
          {activeReport.strengths.length === 0 && (
            <p className="text-sm text-slate-500 dark:text-slate-400">No specific strengths were recorded for this session.</p>
          )}
          <ul className="space-y-3 text-sm text-slate-700 dark:text-slate-300">
            {activeReport.strengths.map((item, idx) => (
              <li key={idx} className="leading-relaxed">
                {idx + 1}. {item}
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-7 space-y-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400">
            <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
            <h2 className="font-display text-lg font-semibold">{analyticsOnly ? 'Measured Gaps to Address' : 'Areas to Refine'}</h2>
          </div>
          {activeReport.weaknesses.length === 0 && (
            <p className="text-sm text-slate-500 dark:text-slate-400">No specific areas to refine were recorded for this session.</p>
          )}
          <ul className="space-y-3 text-sm text-slate-700 dark:text-slate-300">
            {activeReport.weaknesses.map((item, idx) => (
              <li key={idx} className="leading-relaxed">
                {idx + 1}. {item}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Per-Question Evaluation & Better Sample Answers */}
      <section className="rounded-2xl border border-slate-200 bg-white p-7 space-y-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
          {analyticsOnly
            ? 'Your Transcript & Measured Delivery Per Question'
            : 'Per-Question Breakdown, Evidence & Stronger Sample Answers'}
        </h2>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {activeReport.questionFeedback.map((qf, idx) => (
            <article key={idx} className="py-6 first:pt-0 last:pb-0 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
                <div>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {qf.phaseLabel} · {qf.wpm > 0 ? `${qf.wpm} WPM` : 'Pace not measured'} · {qf.fillerCount}{' '}
                    filler word(s) · Length: {qf.lengthStatus}
                  </p>
                  <h3 className="mt-0.5 font-display text-base font-semibold text-slate-900 dark:text-white">
                    Q{idx + 1}. {qf.question}
                  </h3>
                  {(qf.isCounterQuestion || activeReport.turns?.[idx]?.isCounterQuestion) && (
                    <span className="mt-1.5 inline-flex items-center gap-1 rounded-full border border-violet-200 bg-violet-50 px-2.5 py-0.5 text-[11px] font-semibold text-violet-800 dark:border-violet-800 dark:bg-violet-950/50 dark:text-violet-300">
                      Follow-up based on your answer
                      {(qf.topic || activeReport.turns?.[idx]?.topic)
                        ? ` · ${qf.topic || activeReport.turns?.[idx]?.topic}`
                        : ''}
                    </span>
                  )}
                </div>
                <span
                  className={`font-mono text-sm font-semibold tabular-nums shrink-0 ${
                    qf.score >= 80
                      ? 'text-violet-600 dark:text-violet-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {analyticsOnly ? 'Not scored' : `Score: ${qf.score}/100`}
                </span>
              </div>

              {!analyticsOnly && (
                <p className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                  Relevance {qf.rubric.relevance} · Clarity {qf.rubric.clarity} · Structure{' '}
                  {qf.rubric.structure} · Delivery confidence (measured) {qf.rubric.confidence} ·
                  Examples {qf.rubric.examples}
                </p>
              )}

              <div className="space-y-3 text-sm">
                <blockquote className="rounded-r-xl border-l-4 border-violet-500 bg-violet-50/60 px-4 py-3 text-slate-700 dark:bg-violet-950/30 dark:text-slate-300">
                  <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-violet-700 dark:text-violet-400">
                    Your answer (transcript)
                  </span>
                  {qf.userAnswer || '(Skipped)'}
                </blockquote>

                {!analyticsOnly && qf.evidence && (
                  <p className="text-slate-600 dark:text-slate-400">
                    <strong className="font-semibold text-slate-800 dark:text-slate-200">
                      Evidence used:{' '}
                    </strong>
                    “{qf.evidence}”
                  </p>
                )}

                <p className="text-slate-700 dark:text-slate-300">
                  <strong className="font-semibold text-violet-700 dark:text-violet-400">
                    {analyticsOnly ? 'Measured note: ' : 'Evaluation: '}
                  </strong>
                  {qf.feedback}
                </p>

                {!analyticsOnly && qf.sampleStrongAnswer && (
                  <p className="text-slate-700 dark:text-slate-300">
                    <strong className="font-semibold text-indigo-700 dark:text-indigo-400">
                      Stronger version of your answer (suggested structure, your own facts only):{' '}
                    </strong>
                    {qf.sampleStrongAnswer}
                  </p>
                )}
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Compare with another saved report */}
      {reports.length > 1 && (() => {
        const other = reports.find((r) => r.id === compareId && r.id !== activeReport.id);
        const rows: Array<{ label: string; value: (r: InterviewReport) => string }> = [
          { label: 'Overall score', value: (r) => r.evaluationSource === 'local-estimate' ? 'Not scored' : `${r.overallScore}/100` },
          { label: 'Practice readiness', value: (r) => r.evaluationSource === 'local-estimate' ? 'Not scored' : `${r.practiceReadinessScore}%` },
          { label: 'Relevance', value: (r) => r.evaluationSource === 'local-estimate' ? '—' : `${r.rubric.relevance}/100` },
          { label: 'Clarity', value: (r) => r.evaluationSource === 'local-estimate' ? '—' : `${r.rubric.clarity}/100` },
          { label: 'Structure', value: (r) => r.evaluationSource === 'local-estimate' ? '—' : `${r.rubric.structure}/100` },
          { label: 'Delivery confidence (measured)', value: (r) => r.evaluationSource === 'local-estimate' ? '—' : `${r.rubric.confidence}/100` },
          { label: 'Examples', value: (r) => r.evaluationSource === 'local-estimate' ? '—' : `${r.rubric.examples}/100` },
          { label: 'Speaking pace', value: (r) => r.speechSummary.averageWpm > 0 ? `${r.speechSummary.averageWpm} WPM` : 'Not measured' },
          { label: 'Filler words', value: (r) => String(r.speechSummary.totalFillerWords) },
        ];
        return (
          <section aria-label="Compare reports" className="rounded-2xl border border-slate-200 bg-white p-7 space-y-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-slate-900 dark:text-white">
                <Scale className="h-5 w-5 shrink-0 text-violet-700 dark:text-violet-400" aria-hidden="true" />
                Compare with another report
              </h2>
              <select aria-label="Choose a report to compare with" value={compareId}
                onChange={(e) => setCompareId(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs sm:text-sm font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                <option value="">Select a report…</option>
                {reports.filter((r) => r.id !== activeReport.id).map((r) => (
                  <option key={r.id} value={r.id}>{r.createdAt} · {r.jobTitle} · {roundLabel(r)}</option>
                ))}
              </select>
            </div>
            {other ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[30rem] text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                      <th scope="col" className="py-2.5 pr-4 font-semibold">Measure</th>
                      <th scope="col" className="py-2.5 pr-4 font-semibold">This report<span className="block font-normal">{activeReport.createdAt}</span></th>
                      <th scope="col" className="py-2.5 pr-4 font-semibold">{other.jobTitle}<span className="block font-normal">{other.createdAt}</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {rows.map((row) => (
                      <tr key={row.label}>
                        <th scope="row" className="py-2.5 pr-4 font-medium text-slate-600 dark:text-slate-300">{row.label}</th>
                        <td className="py-2.5 pr-4 font-mono font-semibold tabular-nums text-slate-900 dark:text-white">{row.value(activeReport)}</td>
                        <td className="py-2.5 pr-4 font-mono font-semibold tabular-nums text-slate-900 dark:text-white">{row.value(other)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" onClick={() => { downloadInterviewReportPdf(other); onToast('success', 'Downloaded the comparison report PDF.'); }} className="btn-secondary px-4 py-2 text-xs">
                    <Download className="h-3.5 w-3.5" aria-hidden="true" /><span>Download compared report PDF</span>
                  </button>
                  <button type="button" onClick={() => onNavigate('reports')} className="btn-link">Open full reports history</button>
                </div>
              </div>
            ) : (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Pick an earlier session to see rubric, readiness and speaking pace side by side.
                Analytics-only reports show “Not scored” — no score is invented for comparison.
              </p>
            )}
          </section>
        );
      })()}

      {/* Actionable Improvement Plan */}
      <section className="rounded-2xl border border-slate-200 bg-white p-7 space-y-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2 text-violet-700 dark:text-violet-400">
          <Lightbulb className="h-5 w-5 shrink-0" aria-hidden="true" />
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
            Improvement Plan — Next-Session Practice
          </h2>
        </div>

        <ol className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-sm text-slate-700 dark:text-slate-300">
          {activeReport.improvementTips.map((tip, idx) => (
            <li key={idx} className="leading-relaxed">
              <strong className="font-mono text-xs text-violet-700 dark:text-violet-400 mr-1.5">
                0{idx + 1}.
              </strong>
              {tip}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
