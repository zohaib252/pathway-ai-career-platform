/**
 * Speech & Answer Delivery Analytics Utility
 * Analyzes spoken transcripts and recording durations to measure:
 *  - Filler words ("um", "uh", "like", "you know", "basically", "actually", etc.)
 *  - Speaking speed in Words Per Minute (WPM)
 *  - Answer length balance (detecting overly short or overly long answers)
 *  - Local fallback 5-dimension rubric scoring when offline
 */

import { AnswerDeliveryMetrics, AnswerRubricScores, InterviewTurnRecord } from '../types';

const FILLER_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'um', regex: /\bum+\b/gi },
  { label: 'uh', regex: /\buh+\b/gi },
  { label: 'er', regex: /\ber+\b/gi },
  { label: 'like', regex: /\blike\b/gi },
  { label: 'you know', regex: /\byou know\b/gi },
  { label: 'basically', regex: /\bbasically\b/gi },
  { label: 'actually', regex: /\bactually\b/gi },
  { label: 'sort of', regex: /\bsort of\b/gi },
  { label: 'kind of', regex: /\bkind of\b/gi },
  { label: 'literally', regex: /\bliterally\b/gi },
];

/**
 * Calculates WPM, filler word counts, and answer length diagnostics for a single answer.
 */
export function analyzeAnswerDelivery(
  transcript: string,
  durationSec: number
): AnswerDeliveryMetrics {
  const cleaned = transcript.trim();
  if (!cleaned) {
    return {
      wordCount: 0,
      durationSec: Math.max(0, Math.round(durationSec)),
      wpm: 0,
      paceLabel: 'No Speech',
      lengthStatus: 'Too Short',
      fillerCount: 0,
      fillerWordsFound: [],
    };
  }

  const words = cleaned.split(/\s+/).filter(Boolean);
  const wordCount = words.length;

  // Estimate effective duration (at least 4 seconds if typed or spoken very fast)
  const effectiveSeconds = durationSec >= 4 ? durationSec : Math.max(4, Math.round(wordCount / 2.3));
  const wpm = Math.round((wordCount / effectiveSeconds) * 60);

  let paceLabel: AnswerDeliveryMetrics['paceLabel'] = 'Ideal Pace';
  if (wpm < 105) {
    paceLabel = 'Too Slow';
  } else if (wpm <= 160) {
    paceLabel = 'Ideal Pace';
  } else if (wpm <= 185) {
    paceLabel = 'Slightly Fast';
  } else {
    paceLabel = 'Too Fast';
  }

  let lengthStatus: AnswerDeliveryMetrics['lengthStatus'] = 'Balanced';
  if (wordCount < 25) {
    lengthStatus = 'Too Short';
  } else if (wordCount > 240) {
    lengthStatus = 'Too Long';
  }

  let fillerCount = 0;
  const foundMap = new Map<string, number>();

  for (const item of FILLER_PATTERNS) {
    const matches = cleaned.match(item.regex);
    if (matches && matches.length > 0) {
      // Allow 1 natural occurrence of "like" or "actually" without penalty if long answer
      const adjusted =
        (item.label === 'like' || item.label === 'actually') && wordCount > 50
          ? Math.max(0, matches.length - 1)
          : matches.length;
      if (adjusted > 0) {
        fillerCount += adjusted;
        foundMap.set(item.label, (foundMap.get(item.label) || 0) + adjusted);
      }
    }
  }

  const fillerWordsFound = Array.from(foundMap.entries()).map(
    ([word, count]) => `${word} (${count})`
  );

  return {
    wordCount,
    durationSec: Math.round(effectiveSeconds),
    wpm,
    paceLabel,
    lengthStatus,
    fillerCount,
    fillerWordsFound,
  };
}

/**
 * Computes heuristic 5-dimension rubric scores for an answer (used as instant fallback
 * or merged with server-side Gemini evaluation).
 */
export function computeLocalRubric(
  answer: string,
  delivery: AnswerDeliveryMetrics
): AnswerRubricScores {
  if (!answer.trim()) {
    return {
      relevance: 20,
      clarity: 20,
      structure: 20,
      confidence: 20,
      examples: 15,
    };
  }

  const hasNumbers = /\d+%|\d+\s*(users|ms|seconds|days|weeks|months|clients|projects|k\b)/i.test(
    answer
  );
  const hasStarSignals =
    /\b(because|resulted|improved|built|led|designed|solved|learned|outcome|team|role)\b/i.test(
      answer
    );
  const hasConcreteExample = /\b(for example|instance|when i|at my|project|recently|shipped)\b/i.test(
    answer
  );

  const lengthBase =
    delivery.lengthStatus === 'Balanced' ? 82 : delivery.lengthStatus === 'Too Long' ? 72 : 56;
  const fillerPenalty = Math.min(18, delivery.fillerCount * 3);
  const paceBonus = delivery.paceLabel === 'Ideal Pace' ? 6 : -3;

  const relevance = Math.min(96, Math.max(40, lengthBase + (hasStarSignals ? 8 : 0)));
  const clarity = Math.min(96, Math.max(38, lengthBase - fillerPenalty + paceBonus));
  const structure = Math.min(
    95,
    Math.max(38, lengthBase + (hasStarSignals ? 7 : -4) - (delivery.lengthStatus === 'Too Long' ? 6 : 0))
  );
  const confidence = Math.min(96, Math.max(40, 84 - fillerPenalty + paceBonus));
  const examples = Math.min(
    96,
    Math.max(35, (hasConcreteExample ? 80 : 58) + (hasNumbers ? 12 : 0))
  );

  return { relevance, clarity, structure, confidence, examples };
}

/**
 * Summarizes delivery stats across all turns of a completed interview.
 */
export function summarizeInterviewDelivery(turns: InterviewTurnRecord[]) {
  const answered = turns.filter((t) => !t.skipped && t.delivery.wordCount > 0);
  const averageWpm =
    answered.length > 0
      ? Math.round(answered.reduce((sum, t) => sum + t.delivery.wpm, 0) / answered.length)
      : 0;
  const totalFillerWords = turns.reduce((sum, t) => sum + t.delivery.fillerCount, 0);

  const tally = new Map<string, number>();
  for (const t of turns) {
    for (const entry of t.delivery.fillerWordsFound) {
      const match = entry.match(/^(.+)\s+\((\d+)\)$/);
      if (match) {
        tally.set(match[1], (tally.get(match[1]) || 0) + Number(match[2]));
      }
    }
  }

  const topFillers = Array.from(tally.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([w, c]) => `${w} (${c}×)`);

  let deliveryAdvice =
    'Your speaking pace and vocal clarity sounded natural and composed.';
  if (totalFillerWords >= 5) {
    deliveryAdvice =
      'Try replacing filler words ("um", "like") with a calm 1-second silent pause while gathering your next thought.';
  } else if (averageWpm > 170) {
    deliveryAdvice =
      'You spoke slightly fast under pressure—slow down by ~15% on key metrics so the interviewer absorbs your impact.';
  } else if (averageWpm > 0 && averageWpm < 105) {
    deliveryAdvice =
      'Your delivery was quite slow—aim for a conversational 125–150 words per minute to project stronger energy.';
  }

  return {
    averageWpm,
    totalFillerWords,
    topFillers,
    deliveryAdvice,
  };
}
