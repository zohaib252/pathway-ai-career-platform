/**
 * Real, measured interview analytics — no invented scores.
 *
 * Everything here is computed from the actual transcript and measured
 * recording durations:
 *  - word count      = words in the transcript
 *  - WPM             = total words / (total measured seconds / 60)
 *  - filler count    = filler words found in the transcript (see speechAnalytics)
 *  - length          = Too Short (<25 words) / Balanced / Too Long (>240 words)
 *  - completion      = answered questions / total questions (skipped counted)
 *  - pause time      = only when the recorder actually measured it (pauseSec)
 *
 * Practice readiness is a transparent aggregation, never an opaque AI number
 * and never a hiring/passing probability:
 *   readiness = 80% x (mean per-question rubric score)
 *             + 20% x (measured delivery component)
 * The delivery component is the mean of the measured sub-scores that exist:
 * pace, filler rate, completion and answer-length balance (see below).
 *
 * When AI evaluation is unavailable there are NO scores at all: the report is
 * analytics-only (transcript + measured metrics) and can be re-evaluated later
 * from the stored turns.
 */

import {
  AiErrorInfo,
  AnswerRubricScores,
  InterviewMode,
  InterviewReport,
  InterviewRound,
  InterviewTurnRecord,
} from '../types';
import { describeAiError } from './aiErrors';

export const RUBRIC_AXES = ['relevance', 'clarity', 'structure', 'confidence', 'examples'] as const;

export const RUBRIC_DEFINITIONS: Array<{ key: (typeof RUBRIC_AXES)[number]; label: string; definition: string }> = [
  { key: 'relevance', label: 'Relevance', definition: 'Did the answer address the actual question and the target role, using evidence from the answer itself?' },
  { key: 'clarity', label: 'Clarity', definition: 'Was the answer easy to follow, with a clear point and no rambling or contradictions?' },
  { key: 'structure', label: 'Structure (STAR)', definition: 'Was there a recognisable structure, such as situation, your own action, and the result?' },
  { key: 'confidence', label: 'Delivery confidence (measured)', definition: 'Measured delivery only: speaking pace, filler-word count and answer completion. Never emotion, accent or body language.' },
  { key: 'examples', label: 'Use of examples', definition: 'Did the candidate give a concrete example from their own experience, rather than general claims?' },
];

export const SCALE_ANCHORS =
  'Scale anchors: 0–39 insufficient/weak evidence · 40–59 developing · 60–74 adequate · 75–89 strong · 90–100 excellent.';

export function clampScore(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : fallback;
}

export function wordCountOf(answer: string): number {
  return answer.trim() ? answer.trim().split(/\s+/).filter(Boolean).length : 0;
}

/** Skipped or under 15 words: not enough evidence to score fairly. */
export function isInsufficientEvidence(answer: string, skipped: boolean): boolean {
  return skipped || wordCountOf(answer) < 15;
}

export interface MeasuredAnalytics {
  totalQuestions: number;
  answeredCount: number;
  skippedCount: number;
  insufficientCount: number;
  totalWords: number;
  totalDurationSec: number;
  /** totalWords / (totalDurationSec / 60); 0 when no duration was measured (e.g. typed). */
  averageWpm: number;
  totalFillerWords: number;
  topFillers: string[];
  balancedCount: number;
  tooShortCount: number;
  tooLongCount: number;
  /** Sum of measured pause seconds, or null when pause was never measured. */
  totalPauseSec: number | null;
  deliveryAdvice: string;
}

export function computeMeasuredAnalytics(turns: InterviewTurnRecord[]): MeasuredAnalytics {
  const answered = turns.filter((t) => !t.skipped && t.delivery.wordCount > 0);
  const totalWords = turns.reduce((s, t) => s + (t.skipped ? 0 : t.delivery.wordCount), 0);
  const totalDurationSec = answered.reduce((s, t) => s + Math.max(0, t.delivery.durationSec || 0), 0);
  const averageWpm = totalDurationSec > 0 ? Math.round(totalWords / (totalDurationSec / 60)) : 0;
  const totalFillerWords = turns.reduce((s, t) => s + t.delivery.fillerCount, 0);

  const tally = new Map<string, number>();
  for (const t of turns) {
    for (const entry of t.delivery.fillerWordsFound || []) {
      const match = entry.match(/^(.+)\s+\((\d+)\)$/);
      if (match) tally.set(match[1], (tally.get(match[1]) || 0) + Number(match[2]));
    }
  }
  const topFillers = Array.from(tally.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([w, c]) => `${w} (${c}×)`);

  const pauseValues = turns
    .map((t) => t.delivery.pauseSec)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const totalPauseSec = pauseValues.length
    ? Math.round(pauseValues.reduce((s, v) => s + v, 0) * 10) / 10
    : null;

  const skippedCount = turns.filter((t) => t.skipped).length;
  const tooShortCount = turns.filter((t) => !t.skipped && t.delivery.lengthStatus === 'Too Short').length;

  let deliveryAdvice: string;
  if (answered.length === 0) {
    deliveryAdvice = 'No spoken answers were recorded, so no pace or filler measurement is available.';
  } else if (averageWpm === 0) {
    deliveryAdvice = `Answers were typed or untimed, so speaking pace was not measured. ${totalFillerWords} filler word(s) were found in the transcript.`;
  } else if (totalFillerWords >= 5) {
    deliveryAdvice = `Measured pace ${averageWpm} WPM with ${totalFillerWords} filler words. Try replacing fillers with a short silent pause.`;
  } else if (averageWpm > 170) {
    deliveryAdvice = `Measured pace ${averageWpm} WPM is fast; slowing down slightly helps key points land.`;
  } else if (averageWpm < 105) {
    deliveryAdvice = `Measured pace ${averageWpm} WPM is slow; a conversational 120–160 WPM usually sounds more energetic.`;
  } else {
    deliveryAdvice = `Measured pace ${averageWpm} WPM is within the conversational 120–160 WPM target range, with ${totalFillerWords} filler word(s) detected.`;
  }
  if (skippedCount > 0) deliveryAdvice += ` ${skippedCount} question(s) were skipped.`;
  if (tooShortCount > 0) deliveryAdvice += ` ${tooShortCount} answer(s) were under 25 words.`;

  return {
    totalQuestions: turns.length,
    answeredCount: answered.length,
    skippedCount,
    insufficientCount: turns.filter((t) => isInsufficientEvidence(t.answer, t.skipped)).length,
    totalWords,
    totalDurationSec: Math.round(totalDurationSec),
    averageWpm,
    totalFillerWords,
    topFillers,
    balancedCount: turns.filter((t) => !t.skipped && t.delivery.lengthStatus === 'Balanced').length,
    tooShortCount,
    tooLongCount: turns.filter((t) => !t.skipped && t.delivery.lengthStatus === 'Too Long').length,
    totalPauseSec,
    deliveryAdvice,
  };
}

/**
 * Measured delivery component (0–100): mean of the sub-scores that were
 * actually measured. Pace is excluded when no duration exists (typed answers),
 * so nothing is estimated.
 */
export function deliveryComponentScore(analytics: MeasuredAnalytics): number {
  const parts: number[] = [];
  if (analytics.averageWpm > 0) {
    const wpm = analytics.averageWpm;
    parts.push(
      wpm >= 120 && wpm <= 160 ? 100
      : (wpm >= 105 && wpm < 120) || (wpm > 160 && wpm <= 180) ? 75
      : (wpm >= 90 && wpm < 105) || (wpm > 180 && wpm <= 200) ? 50
      : 25
    );
  }
  if (analytics.answeredCount > 0) {
    const fillersPerAnswer = analytics.totalFillerWords / analytics.answeredCount;
    parts.push(
      fillersPerAnswer === 0 ? 100
      : fillersPerAnswer <= 1 ? 85
      : fillersPerAnswer <= 2 ? 70
      : fillersPerAnswer <= 4 ? 45
      : 25
    );
    parts.push(Math.round((analytics.balancedCount / analytics.answeredCount) * 100));
  }
  if (analytics.totalQuestions > 0) {
    parts.push(Math.round((analytics.answeredCount / analytics.totalQuestions) * 100));
  }
  if (!parts.length) return 0;
  return Math.round(parts.reduce((s, p) => s + p, 0) / parts.length);
}

/** Transparent readiness aggregation: 80% mean rubric + 20% measured delivery. */
export function aggregatePracticeReadiness(
  questionScores: number[],
  analytics: MeasuredAnalytics
): { readiness: number; rubricMean: number; deliveryComponent: number } {
  const rubricMean = questionScores.length
    ? Math.round(questionScores.reduce((s, v) => s + clampScore(v), 0) / questionScores.length)
    : 0;
  const deliveryComponent = deliveryComponentScore(analytics);
  const readiness = clampScore(0.8 * rubricMean + 0.2 * deliveryComponent);
  return { readiness, rubricMean, deliveryComponent };
}

export function aggregateRubric(
  rubrics: AnswerRubricScores[]
): AnswerRubricScores {
  const out = {} as AnswerRubricScores;
  for (const axis of RUBRIC_AXES) {
    out[axis] = rubrics.length
      ? clampScore(rubrics.reduce((s, r) => s + clampScore(r[axis]), 0) / rubrics.length)
      : 0;
  }
  return out;
}

export function readinessLabelFor(score: number): string {
  if (score >= 75) return 'Strong practice readiness';
  if (score >= 60) return 'Adequate practice readiness';
  if (score >= 40) return 'Developing — keep practising';
  return 'Needs more practice';
}

const ZERO_RUBRIC: AnswerRubricScores = { relevance: 0, clarity: 0, structure: 0, confidence: 0, examples: 0 };

/**
 * Analytics-only report for when AI evaluation is unavailable.
 * No scores, no sample answers, no invented strengths: only the transcript
 * and measured metrics, plus factual observations derived from those metrics.
 * evaluationSource stays 'local-estimate' (existing union) but the UI labels
 * it "AI feedback unavailable — measured analytics only" and hides all scores.
 */
export function buildAnalyticsOnlyReport(params: {
  id: string;
  jobTitle: string;
  company: string;
  mode: InterviewMode;
  round?: InterviewRound;
  interviewerName?: string;
  interviewerRole?: string;
  createdAt: string;
  timestampMs: number;
  turns: InterviewTurnRecord[];
  /** Specific structured AI error that prevented evaluation, when known. */
  evaluationError?: AiErrorInfo;
}): InterviewReport {
  const { turns } = params;
  const analytics = computeMeasuredAnalytics(turns);

  const observations: string[] = [
    `Answered ${analytics.answeredCount} of ${analytics.totalQuestions} questions (${analytics.skippedCount} skipped).`,
    `Total answer length: ${analytics.totalWords} words across ${analytics.answeredCount} answered question(s).`,
  ];
  if (analytics.averageWpm > 0) {
    observations.push(
      `Measured speaking pace: ${analytics.averageWpm} WPM (${analytics.totalWords} words in ${analytics.totalDurationSec} measured seconds).`
    );
  } else {
    observations.push('Speaking pace was not measured (typed or untimed answers), so no WPM is reported.');
  }
  observations.push(
    analytics.totalFillerWords === 0
      ? 'No filler words were detected in the transcript.'
      : `${analytics.totalFillerWords} filler word(s) detected in the transcript${analytics.topFillers.length ? ` (${analytics.topFillers.join(', ')})` : ''}.`
  );
  if (analytics.totalPauseSec !== null) {
    observations.push(`Measured pause time totalled ${analytics.totalPauseSec} seconds.`);
  }

  const gaps: string[] = [];
  if (analytics.skippedCount > 0) gaps.push(`${analytics.skippedCount} question(s) were skipped, so there is no evidence to evaluate for them.`);
  if (analytics.insufficientCount > analytics.skippedCount) {
    gaps.push(`${analytics.insufficientCount - analytics.skippedCount} answer(s) were under 15 words — insufficient evidence for fair feedback.`);
  }
  if (analytics.tooLongCount > 0) gaps.push(`${analytics.tooLongCount} answer(s) were over 240 words, which is usually too long for one interview answer.`);
  if (analytics.totalFillerWords >= 5) gaps.push(`Filler words appeared ${analytics.totalFillerWords} times; short silent pauses usually sound calmer.`);
  if (!gaps.length) gaps.push('No measured delivery gaps were detected; content feedback still needs AI evaluation.');

  return {
    id: params.id,
    jobTitle: params.jobTitle,
    company: params.company,
    mode: params.mode,
    round: params.round,
    interviewerName: params.interviewerName,
    interviewerRole: params.interviewerRole,
    createdAt: params.createdAt,
    timestampMs: params.timestampMs,
    overallScore: 0,
    practiceReadinessScore: 0,
    evaluationSource: 'local-estimate',
    evaluationError: params.evaluationError,
    readinessLabel: 'Not scored — AI feedback unavailable',
    overallSummary:
      `AI feedback unavailable — measured analytics only. No score has been assigned to this session. ` +
      (params.evaluationError ? `Reason: ${describeAiError(params.evaluationError)} ` : '') +
      `You answered ${analytics.answeredCount} of ${analytics.totalQuestions} questions for ${params.jobTitle} at ${params.company}` +
      `${params.round ? ` (${params.round} round, ${params.mode} difficulty)` : ` (${params.mode} difficulty)`}. ` +
      `Use “Retry AI evaluation” when AI is available to get evidence-based feedback on these exact answers.`,
    rubric: { ...ZERO_RUBRIC },
    speechSummary: {
      averageWpm: analytics.averageWpm,
      totalFillerWords: analytics.totalFillerWords,
      topFillers: analytics.topFillers,
      deliveryAdvice: analytics.deliveryAdvice,
    },
    strengths: observations,
    weaknesses: gaps,
    questionFeedback: turns.map((turn) => ({
      phaseLabel: turn.phaseLabel,
      question: turn.question,
      userAnswer: turn.skipped ? '(Skipped)' : turn.answer,
      score: 0,
      rubric: { ...ZERO_RUBRIC },
      wpm: turn.delivery.wpm,
      fillerCount: turn.delivery.fillerCount,
      lengthStatus: turn.delivery.lengthStatus,
      feedback: turn.skipped
        ? 'Insufficient evidence — this question was skipped, so no feedback or score is given.'
        : isInsufficientEvidence(turn.answer, turn.skipped)
          ? `Insufficient evidence — only ${wordCountOf(turn.answer)} words, so no content feedback or score is given.`
          : `Not scored — AI feedback unavailable. Measured: ${turn.delivery.wordCount} words` +
            `${turn.delivery.wpm > 0 ? `, ${turn.delivery.wpm} WPM` : ', pace not measured'}` +
            `, ${turn.delivery.fillerCount} filler word(s), length ${turn.delivery.lengthStatus}.`,
      sampleStrongAnswer: '',
      evidence: turn.skipped ? '' : turn.answer.trim().slice(0, 240),
      topic: turn.topic,
      isCounterQuestion: turn.isCounterQuestion,
    })),
    improvementTips: [
      params.evaluationError
        ? `${params.evaluationError.action} Then use “Retry AI evaluation” on this report — it will assess these exact answers.`
        : 'Retry AI evaluation from this report when AI is available — it will assess these exact answers.',
      ...(analytics.skippedCount + analytics.tooShortCount > 0
        ? ['Re-practise the skipped or very short answers with a concrete example from your own experience.']
        : []),
      ...(analytics.totalFillerWords >= 5
        ? ['Practise replacing filler words with a one-second silent pause.']
        : []),
    ],
    turns,
  };
}
