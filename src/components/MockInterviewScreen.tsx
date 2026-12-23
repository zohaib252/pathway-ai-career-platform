/**
 * Mock interview: a calm, immersive VOICE-CONVERSATION room (not a video call).
 *
 * Lobby = simple preparation (round / difficulty / length / voice, mic test,
 * speaker test, answer mode). Active room = animated AI interviewer presence,
 * prominent question/captions, live editable transcript, real mic level,
 * timer/progress, and simple controls (Done answering, mute speaker, repeat,
 * hint, skip, type instead, end). No camera is ever requested or used.
 *
 * Turn-taking: the interviewer speaks (TTS, interruptible), then listening
 * auto-starts in voice mode. Answers are recorded with MediaRecorder plus
 * live SpeechRecognition (en-PK); if no transcript arrives, the recorded blob
 * is sent to /api/interview/transcribe before submitting. Next turns come
 * from /api/interview/next-turn, falling back to the on-device engine in
 * shared/interview (labelled "Offline practice mode" when that happens).
 *
 * Measurements are real only: recording duration from start/stop timestamps,
 * longest pause from the analyser, typed answers marked as typed with no
 * claimed WPM. No invented confidence/emotion metrics are shown.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Captions,
  CaptionsOff,
  CheckCircle2,
  Hand,
  Keyboard,
  Lightbulb,
  Mic,
  MicOff,
  PanelRightClose,
  PanelRightOpen,
  PhoneOff,
  RefreshCw,
  SkipForward,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AiErrorInfo,
  AnswerDeliveryMetrics,
  InterviewLength,
  InterviewMode,
  InterviewOrbState,
  InterviewPhase,
  InterviewPlanItem,
  InterviewRound,
  InterviewTurnRecord,
  VoicePersonaOption,
} from '../types';
import {
  buildInterviewContextSummary,
  buildLocalNextTurn,
  buildOpeningGreeting,
  cleanSpokenText,
  extractCvSignals,
  getDifficultyConfig,
  getHintForPhase,
  getInterviewPlan,
  getInterviewerRole,
  getSilencePrompt,
  INTERVIEW_LENGTHS,
  INTERVIEW_ROUNDS,
  shouldAskFollowUp,
} from '../shared/interview';
import { analyzeAnswerDelivery } from '../utils/speechAnalytics';
import {
  AI_ERROR_HEADLINES,
  describeAiError,
  networkAiError,
  parseAiError,
  readJsonWithAiError,
} from '../utils/aiErrors';
import {
  speakInterviewerTurn,
  stopInterviewerSpeech,
  VOICE_PERSONAS,
} from '../utils/voiceEngine';

interface MockInterviewScreenProps {
  candidateName: string;
  candidateLocation?: string;
  jobTitle: string;
  company: string;
  jobDescription?: string;
  jobSkills?: string[];
  salaryExpectationPkr?: number;
  cvSummary: string;
  onFinishInterview: (payload: {
    mode: InterviewMode;
    round: InterviewRound;
    interviewerName: string;
    interviewerRole: string;
    turns: InterviewTurnRecord[];
  }) => void;
  onToast: (type: 'success' | 'warning' | 'info', text: string) => void;
}

type AnswerMode = 'voice' | 'text';
type Stage = 'lobby' | 'preparing' | 'active';

/* ------------------------------------------------------------------ */
/* Defensive adapters around the shared interview contract.            */
/* The shared module is the source of truth; these normalisers only    */
/* tolerate harmless shape variations and never invent content.        */
/* ------------------------------------------------------------------ */

type AnyFn = (...args: unknown[]) => unknown;

function callSafely(fn: unknown, ...args: unknown[]): unknown {
  try {
    return (fn as AnyFn)(...args);
  } catch {
    return undefined;
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function firstString(record: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return '';
}

function firstNumber(record: Record<string, unknown>, keys: string[]): number | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value;
  }
  return undefined;
}

function firstBoolean(record: Record<string, unknown>, keys: string[]): boolean | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'boolean') return value;
  }
  return undefined;
}

interface RoundOption {
  id: InterviewRound;
  label: string;
  description: string;
}

const FALLBACK_ROUNDS: RoundOption[] = [
  { id: 'HR', label: 'HR Round', description: 'Background, motivation, availability and salary expectations.' },
  { id: 'Technical', label: 'Technical Round', description: 'Role skills, projects and problem-solving depth.' },
  { id: 'Behavioural', label: 'Behavioural Round', description: 'STAR stories about teamwork, conflict and ownership.' },
  { id: 'Full', label: 'Full Interview', description: 'A complete mix of HR, technical and behavioural questions.' },
];

function roundOptions(): RoundOption[] {
  const raw = INTERVIEW_ROUNDS as unknown;
  if (!Array.isArray(raw) || raw.length === 0) return FALLBACK_ROUNDS;
  const options = raw
    .map((entry) => {
      if (typeof entry === 'string') {
        const fallback = FALLBACK_ROUNDS.find((r) => r.id === entry);
        return fallback ?? { id: entry as InterviewRound, label: entry, description: '' };
      }
      const record = asRecord(entry);
      const id = firstString(record, ['id', 'value', 'round', 'key']);
      if (!id) return null;
      const fallback = FALLBACK_ROUNDS.find((r) => r.id === id);
      return {
        id: id as InterviewRound,
        label: firstString(record, ['label', 'title', 'name']) || fallback?.label || id,
        description:
          firstString(record, ['description', 'desc', 'summary']) || fallback?.description || '',
      };
    })
    .filter((option): option is RoundOption => option !== null);
  return options.length > 0 ? options : FALLBACK_ROUNDS;
}

interface LengthOption {
  id: InterviewLength;
  label: string;
  description: string;
}

const FALLBACK_LENGTHS: LengthOption[] = [
  { id: 'Short', label: 'Short', description: 'A quick practice round.' },
  { id: 'Standard', label: 'Standard', description: 'A realistic full round.' },
  { id: 'Long', label: 'Long', description: 'A deep, thorough session.' },
];

function lengthOptions(): LengthOption[] {
  const raw = INTERVIEW_LENGTHS as unknown;
  if (!Array.isArray(raw) || raw.length === 0) return FALLBACK_LENGTHS;
  const options = raw
    .map((entry) => {
      if (typeof entry === 'string') {
        const fallback = FALLBACK_LENGTHS.find((l) => l.id === entry);
        return fallback ?? { id: entry as InterviewLength, label: entry, description: '' };
      }
      const record = asRecord(entry);
      const id = firstString(record, ['id', 'value', 'length', 'key']);
      if (!id) return null;
      const fallback = FALLBACK_LENGTHS.find((l) => l.id === id);
      return {
        id: id as InterviewLength,
        label: firstString(record, ['label', 'title', 'name']) || fallback?.label || id,
        description:
          firstString(record, ['description', 'desc', 'summary']) || fallback?.description || '',
      };
    })
    .filter((option): option is LengthOption => option !== null);
  return options.length > 0 ? options : FALLBACK_LENGTHS;
}

/** Planned question slots (greeting/closing are handled separately). */
function planFor(round: InterviewRound, length: InterviewLength): InterviewPlanItem[] {
  const raw = callSafely(getInterviewPlan, round, length);
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry) => {
      const record = asRecord(entry);
      const phase = firstString(record, ['phase', 'id', 'key']) as InterviewPhase;
      if (!phase || phase === 'closing' || phase === 'greeting') return null;
      return {
        phase,
        label: firstString(record, ['label', 'title', 'name']) || phase,
      } as InterviewPlanItem;
    })
    .filter((item): item is InterviewPlanItem => item !== null);
}

interface DifficultySettings {
  answerSeconds: number;
  hintsAllowed: boolean;
  followUpsAllowed: boolean;
}

function difficultyFor(mode: InterviewMode): DifficultySettings {
  const record = asRecord(callSafely(getDifficultyConfig, mode));
  const defaults: Record<InterviewMode, DifficultySettings> = {
    Easy: { answerSeconds: 150, hintsAllowed: true, followUpsAllowed: true },
    Normal: { answerSeconds: 120, hintsAllowed: true, followUpsAllowed: true },
    Hard: { answerSeconds: 90, hintsAllowed: false, followUpsAllowed: true },
  };
  return {
    answerSeconds:
      firstNumber(record, [
        'answerSeconds',
        'perAnswerSeconds',
        'softAnswerSeconds',
        'questionSeconds',
        'timeLimitSeconds',
        'secondsPerAnswer',
      ]) ?? defaults[mode].answerSeconds,
    hintsAllowed:
      firstBoolean(record, ['hintsAllowed', 'allowHints', 'hintAllowed', 'showHints']) ??
      defaults[mode].hintsAllowed,
    followUpsAllowed:
      firstBoolean(record, ['followUpsAllowed', 'allowFollowUps', 'allowFollowUp']) ??
      defaults[mode].followUpsAllowed,
  };
}

function interviewerRoleFor(round: InterviewRound, company: string): string {
  const direct = callSafely(getInterviewerRole, round);
  if (typeof direct === 'string' && direct.trim()) return direct.trim();
  const fromObject = firstString(asRecord(direct), ['role', 'label', 'title', 'name']);
  if (fromObject) return fromObject;
  const withContext = callSafely(getInterviewerRole, { round, company });
  if (typeof withContext === 'string' && withContext.trim()) return withContext.trim();
  const fallback: Record<InterviewRound, string> = {
    HR: 'HR Interviewer',
    Technical: 'Technical Interviewer',
    Behavioural: 'Hiring Manager',
    Full: 'Hiring Manager',
  };
  return fallback[round];
}

function personaName(persona: VoicePersonaOption): string {
  const record = asRecord(persona);
  const explicit = firstString(record, ['name', 'firstName']);
  if (explicit) return explicit;
  return persona.label.split(/[·•|—-]/)[0].trim().split(' ')[0] || 'Interviewer';
}

function personaDetail(persona: VoicePersonaOption): string {
  const parts = persona.label.split(/[·•|]/).map((part) => part.trim()).filter(Boolean);
  if (parts.length > 1) return parts.slice(1).join(' · ');
  const accent = persona.accent === 'PK' ? 'Pakistani English' : `${persona.accent} English`;
  return `${persona.gender === 'female' ? 'Female' : 'Male'} · ${accent}`;
}

function spokenText(text: string): string {
  const cleaned = callSafely(cleanSpokenText, text);
  return typeof cleaned === 'string' && cleaned.trim() ? cleaned : text;
}

interface NextTurn {
  reaction: string;
  question: string;
  isFollowUp: boolean;
  /** Adaptive counter-question probing the candidate's previous answer. */
  isCounterQuestion: boolean;
  /** Topic being probed, when the server/local engine provides one. */
  topic?: string;
  /** Why this counter-question was asked, when provided. */
  counterReason?: string;
  shouldEnd: boolean;
  phase?: InterviewPhase;
  phaseLabel?: string;
}

function normaliseNextTurn(raw: unknown): NextTurn | null {
  const record = asRecord(raw);
  const question = firstString(record, ['question', 'prompt', 'text']);
  if (!question) return null;
  const isCounterQuestion =
    firstBoolean(record, ['isCounterQuestion', 'counterQuestion', 'isCounter']) ?? false;
  return {
    reaction: firstString(record, ['reaction', 'acknowledgement', 'acknowledgment']),
    question,
    // A counter-question is always a follow-up on the previous answer.
    isFollowUp: (firstBoolean(record, ['isFollowUp', 'followUp']) ?? false) || isCounterQuestion,
    isCounterQuestion,
    topic: firstString(record, ['topic', 'currentTopic', 'probeTopic']) || undefined,
    counterReason:
      firstString(record, ['counterReason', 'followUpReason', 'reason']) || undefined,
    shouldEnd: firstBoolean(record, ['shouldEnd', 'isClosing', 'closing', 'ended']) ?? false,
    phase: (firstString(record, ['nextPhase', 'phase']) || undefined) as
      | InterviewPhase
      | undefined,
    phaseLabel: firstString(record, ['nextPhaseLabel', 'phaseLabel', 'label']) || undefined,
  };
}

/** Unique topics already probed, from history plus the current question. */
function coveredTopicsOf(
  history: InterviewTurnRecord[],
  currentTopic?: string
): string[] {
  const topics = new Set<string>();
  for (const turn of history) {
    if (turn.topic?.trim()) topics.add(turn.topic.trim());
  }
  if (currentTopic?.trim()) topics.add(currentTopic.trim());
  return Array.from(topics);
}

/**
 * Follow-up depth per topic: how many counter/follow-up questions have
 * already probed each topic. Sent to the server so it can cap probing of
 * one topic and move on to uncovered ground.
 */
function topicFollowUpDepthOf(
  history: InterviewTurnRecord[]
): Record<string, number> {
  const depth: Record<string, number> = {};
  for (const turn of history) {
    if ((turn.isCounterQuestion || turn.isFollowUp) && turn.topic?.trim()) {
      const topic = turn.topic.trim();
      depth[topic] = (depth[topic] ?? 0) + 1;
    }
  }
  return depth;
}

type AiHealthState = 'checking' | 'connected' | 'missing' | 'unavailable';

function openingTurn(args: {
  candidateName: string;
  interviewerName: string;
  interviewerRole: string;
  jobTitle: string;
  company: string;
  round: InterviewRound;
  mode: InterviewMode;
  questionCount: number;
}): { reaction: string; question: string } {
  const raw = callSafely(buildOpeningGreeting, args);
  if (typeof raw === 'string' && raw.trim()) return { reaction: raw.trim(), question: '' };
  const record = asRecord(raw);
  const reaction = firstString(record, ['reaction', 'greeting', 'opening']);
  const question = firstString(record, ['question', 'prompt']);
  if (reaction || question) return { reaction, question };
  const firstName = args.candidateName.split(' ')[0] || 'there';
  return {
    reaction: `Assalam-o-Alaikum ${firstName}, thank you for joining. I am ${args.interviewerName}, ${args.interviewerRole} for ${args.company}.`,
    question: `Before we begin, how are you doing today, and what interested you in the ${args.jobTitle} role?`,
  };
}

function silencePromptText(candidateName: string, phase: InterviewPhase): string {
  void phase;
  const attempts: unknown[] = [callSafely(getSilencePrompt, 18, false)];
  for (const attempt of attempts) {
    if (typeof attempt === 'string' && attempt.trim()) return attempt.trim();
    const fromObject = firstString(asRecord(attempt), ['prompt', 'text', 'message']);
    if (fromObject) return fromObject;
  }
  const firstName = candidateName.split(' ')[0] || 'there';
  return `Take your time, ${firstName}. Whenever you are ready, you can start with whatever comes to mind first — or skip this question, or type your answer instead.`;
}

function hintText(phase: InterviewPhase, round: InterviewRound, mode: InterviewMode): string {
  void round;
  const attempts: unknown[] = [callSafely(getHintForPhase, phase, mode)];
  for (const attempt of attempts) {
    if (typeof attempt === 'string' && attempt.trim()) return attempt.trim();
    const fromObject = firstString(asRecord(attempt), ['hint', 'text', 'message']);
    if (fromObject) return fromObject;
  }
  return 'Structure your answer simply: situation, what you personally did, and the result. One concrete example is enough.';
}

function cvSignalChips(cvSummary: string): string[] {
  const raw = callSafely(extractCvSignals, cvSummary);
  const collect = (value: unknown): string[] => {
    if (Array.isArray(value)) {
      return value.filter((v): v is string => typeof v === 'string' && v.trim().length > 1);
    }
    if (typeof value === 'string' && value.trim()) return [value.trim()];
    return [];
  };
  const record = asRecord(raw);
  const chips = [
    ...collect(raw),
    ...collect(record.skills),
    ...collect(record.technologies),
    ...collect(record.projects),
    ...collect(record.highlights),
    ...collect(record.keywords),
  ];
  return Array.from(new Set(chips.map((chip) => chip.trim()))).slice(0, 6);
}

function contextSummaryFor(args: Record<string, unknown>): string {
  const raw = callSafely(buildInterviewContextSummary, args);
  if (typeof raw === 'string') return raw;
  return firstString(asRecord(raw), ['summary', 'text', 'context']);
}

/* ------------------------------------------------------------------ */
/* Browser speech-recognition typing (not in the standard lib types)   */
/* ------------------------------------------------------------------ */

interface BrowserSpeechRecognitionEvent {
  results: {
    length: number;
    [index: number]: { isFinal: boolean; 0: { transcript: string } };
  };
}

interface BrowserSpeechRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
}

function getSupportedMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  for (const type of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']) {
    if (MediaRecorder.isTypeSupported(type)) return type;
  }
  return '';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || '').split(',')[1] || '');
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`;
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'You';
  return parts.slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('');
}

/* ------------------------------------------------------------------ */
/* Animated abstract interviewer presence (clearly AI, no photo)       */
/* ------------------------------------------------------------------ */

function InterviewerAvatar({
  state,
  name,
  gender,
  size = 'large',
}: {
  state: InterviewOrbState;
  name: string;
  gender: 'female' | 'male';
  size?: 'large' | 'small';
}) {
  const dimension = size === 'large' ? 'h-44 w-44 sm:h-52 sm:w-52' : 'h-28 w-28';
  return (
    <div className={`relative ${dimension}`} role="img" aria-label={`${name}, AI practice interviewer, currently ${state}`}>
      {/* Presence rings */}
      <div
        aria-hidden="true"
        className={`absolute inset-0 rounded-full border-2 ${
          state === 'speaking'
            ? 'interview-ring-pulse border-violet-400/70'
            : state === 'listening'
              ? 'interview-ring-pulse border-indigo-300/60'
              : 'border-violet-400/25'
        }`}
      />
      <div
        aria-hidden="true"
        className={`absolute inset-3 rounded-full ${
          state === 'thinking'
            ? 'bg-gradient-to-br from-indigo-500/25 via-violet-600/20 to-slate-800/40'
            : 'bg-gradient-to-br from-violet-500/30 via-indigo-600/20 to-slate-800/40'
        }`}
      />
      <svg viewBox="0 0 200 200" className="interview-avatar-breathe relative h-full w-full" aria-hidden="true">
        <defs>
          <linearGradient id="interview-avatar-body" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#7c3aed" />
            <stop offset="100%" stopColor="#4338ca" />
          </linearGradient>
          <linearGradient id="interview-avatar-face" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f5f3ff" />
            <stop offset="100%" stopColor="#ddd6fe" />
          </linearGradient>
        </defs>
        {/* Shoulders */}
        <path d="M100 128c-34 0-58 18-64 44l-2 14h132l-2-14c-6-26-30-44-64-44z" fill="url(#interview-avatar-body)" opacity="0.95" />
        {/* Collar */}
        <path d="M84 132l16 18 16-18-6-6H90z" fill="#2e1065" opacity="0.55" />
        {/* Hair behind face (female personas) */}
        {gender === 'female' && (
          <path d="M58 78c0-30 18-48 42-48s42 18 42 48c0 22-4 40-10 52H68c-6-12-10-30-10-52z" fill="#4c1d95" />
        )}
        {/* Face */}
        <ellipse cx="100" cy="82" rx="34" ry="38" fill="url(#interview-avatar-face)" />
        {/* Hair cap */}
        {gender === 'female' ? (
          <path d="M66 78c-2-26 14-42 34-42s36 16 34 42c-8-16-20-22-34-22s-26 6-34 22z" fill="#5b21b6" />
        ) : (
          <path d="M67 74c0-22 14-34 33-34s33 12 33 34c-9-13-20-18-33-18s-24 5-33 18z" fill="#5b21b6" />
        )}
        {/* Eyes (blink via CSS) */}
        <g className="interview-eye">
          <ellipse cx="87" cy="84" rx="3.4" ry="4.2" fill="#2e1065" />
          <ellipse cx="113" cy="84" rx="3.4" ry="4.2" fill="#2e1065" />
        </g>
        {/* Brows: attentive while listening */}
        <path
          d={state === 'listening' ? 'M80 74q7-4 14 0M106 74q7-4 14 0' : 'M80 75q7-3 14 0M106 75q7-3 14 0'}
          stroke="#5b21b6"
          strokeWidth="2.4"
          strokeLinecap="round"
          fill="none"
        />
        {/* Nose */}
        <path d="M100 88v8q0 3-4 3" stroke="#7c3aed" strokeWidth="2" strokeLinecap="round" fill="none" opacity="0.7" />
        {/* Mouth: animated while speaking, gentle smile otherwise */}
        {state === 'speaking' ? (
          <ellipse className="interview-mouth" cx="100" cy="108" rx="7" ry="5" fill="#5b21b6" />
        ) : state === 'thinking' ? (
          <path d="M93 109h14" stroke="#5b21b6" strokeWidth="2.6" strokeLinecap="round" />
        ) : (
          <path d="M90 106q10 8 20 0" stroke="#5b21b6" strokeWidth="2.6" strokeLinecap="round" fill="none" />
        )}
        {/* Headset */}
        <path d="M62 84c0-30 16-48 38-48s38 18 38 48" stroke="#0f172a" strokeWidth="5" strokeLinecap="round" fill="none" opacity="0.85" />
        <rect x="54" y="80" width="12" height="24" rx="6" fill="#0f172a" opacity="0.9" />
        <rect x="134" y="80" width="12" height="24" rx="6" fill="#0f172a" opacity="0.9" />
        <path d="M140 102q2 16-22 20" stroke="#0f172a" strokeWidth="4" strokeLinecap="round" fill="none" opacity="0.9" />
        <circle cx="114" cy="122" r="4.5" fill={state === 'listening' ? '#a78bfa' : '#0f172a'} />
      </svg>
      {/* Initials badge */}
      <div
        aria-hidden="true"
        className="absolute -bottom-1 right-2 flex h-10 w-10 items-center justify-center rounded-full border-2 border-slate-950 bg-violet-500 text-sm font-bold text-white"
      >
        {initialsOf(name)}
      </div>
      {/* Thinking dots */}
      {state === 'thinking' && (
        <div aria-hidden="true" className="absolute -top-2 right-4 flex gap-1 rounded-full bg-white/10 px-2.5 py-1.5">
          {[0, 1, 2].map((index) => (
            <span
              key={index}
              className="interview-thinking-dot h-1.5 w-1.5 rounded-full bg-violet-300"
              style={{ animationDelay: `${index * 0.18}s` }}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function SpeakingBars() {
  return (
    <div aria-hidden="true" className="flex h-5 items-center gap-1">
      {[0.5, 0.9, 0.65, 1, 0.55].map((scale, index) => (
        <span
          key={index}
          className="interview-speaking-bar w-1 rounded-full bg-violet-400"
          style={{ height: `${Math.round(scale * 20)}px`, animationDelay: `${index * 0.12}s` }}
        />
      ))}
    </div>
  );
}

function LevelMeter({ level, label }: { level: number; label: string }) {
  const segments = 12;
  const lit = Math.round((Math.min(100, Math.max(0, level)) / 100) * segments);
  return (
    <div className="flex items-center gap-2" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(level)}>
      <div aria-hidden="true" className="flex items-end gap-0.5">
        {Array.from({ length: segments }, (_, index) => (
          <span
            key={index}
            className={`w-1.5 rounded-sm transition-colors ${
              index < lit ? (index > 9 ? 'bg-amber-400' : 'bg-violet-500') : 'bg-slate-300 dark:bg-slate-700'
            }`}
            style={{ height: `${6 + index}px` }}
          />
        ))}
      </div>
      <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">{Math.round(level)}%</span>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Main screen                                                         */
/* ------------------------------------------------------------------ */

export function MockInterviewScreen({
  candidateName,
  candidateLocation,
  jobTitle,
  company,
  jobDescription,
  jobSkills,
  salaryExpectationPkr,
  cvSummary,
  onFinishInterview,
  onToast,
}: MockInterviewScreenProps) {
  const rounds = useMemo(roundOptions, []);
  const lengths = useMemo(lengthOptions, []);

  const [stage, setStage] = useState<Stage>('lobby');
  const [round, setRound] = useState<InterviewRound>(rounds[0]?.id ?? 'HR');
  const [mode, setMode] = useState<InterviewMode>('Normal');
  const [length, setLength] = useState<InterviewLength>(
    lengths.find((option) => option.id === 'Standard')?.id ?? lengths[0]?.id ?? 'Standard'
  );
  const [personaId, setPersonaId] = useState<string>(VOICE_PERSONAS[0]?.id ?? '');
  const [answerMode, setAnswerMode] = useState<AnswerMode>('voice');
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [captionsOn, setCaptionsOn] = useState(true);
  const [transcriptOpen, setTranscriptOpen] = useState(true);

  // Editable only when the caller did not supply a role/company.
  const [targetRole, setTargetRole] = useState(jobTitle ?? '');
  const [targetCompany, setTargetCompany] = useState(company ?? '');

  // AI availability from GET /api/health; never blocks starting practice.
  const [aiHealth, setAiHealth] = useState<AiHealthState>('checking');
  const [aiHealthError, setAiHealthError] = useState<AiErrorInfo | null>(null);

  const [micTestStatus, setMicTestStatus] = useState<'untested' | 'testing' | 'ready' | 'blocked' | 'missing'>('untested');
  const [micTestError, setMicTestError] = useState('');
  const [speakerTesting, setSpeakerTesting] = useState(false);
  const [preparingStep, setPreparingStep] = useState(0);

  const [orbState, setOrbState] = useState<InterviewOrbState>('idle');
  const [phase, setPhase] = useState<InterviewPhase>('greeting');
  const [phaseLabel, setPhaseLabel] = useState('Warm Greeting');
  const [isFollowUp, setIsFollowUp] = useState(false);
  // Metadata for the question currently on screen (counter-question badge,
  // topic tracking sent back to the server with the next turn request).
  const [isCounterQuestion, setIsCounterQuestion] = useState(false);
  const [followUpBadge, setFollowUpBadge] = useState(false);
  const [currentTopic, setCurrentTopic] = useState<string | undefined>(undefined);
  const [counterReason, setCounterReason] = useState<string | undefined>(undefined);
  const [reaction, setReaction] = useState('');
  const [question, setQuestion] = useState('');
  const [history, setHistory] = useState<InterviewTurnRecord[]>([]);
  const [plan, setPlan] = useState<InterviewPlanItem[]>([]);
  const [planIndex, setPlanIndex] = useState(-1);
  const [closingReached, setClosingReached] = useState(false);
  const [offlineMode, setOfflineMode] = useState(false);
  // Specific structured reason offline practice kicked in, when known.
  const [offlineError, setOfflineError] = useState<AiErrorInfo | null>(null);

  const [answer, setAnswer] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [recordingSec, setRecordingSec] = useState(0);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [silencePrompt, setSilencePrompt] = useState<string | null>(null);
  const [endConfirm, setEndConfirm] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [softSecondsLeft, setSoftSecondsLeft] = useState(difficultyFor('Normal').answerSeconds);

  const persona = VOICE_PERSONAS.find((option) => option.id === personaId) ?? VOICE_PERSONAS[0];
  const interviewerName = persona ? personaName(persona) : 'Interviewer';
  const displayJob = targetRole.trim() || 'your target role';
  const displayCompany = targetCompany.trim() || 'the hiring team';
  const interviewerRole = interviewerRoleFor(round, displayCompany);
  const difficulty = difficultyFor(mode);
  const lobbyPlan = useMemo(() => planFor(round, length), [round, length]);
  const cvChips = useMemo(() => cvSignalChips(cvSummary), [cvSummary]);
  const questionCount = plan.length > 0 ? plan.length : lobbyPlan.length;

  /* Refs mirroring state for async handlers */
  const settingsRef = useRef({ answerMode, voiceEnabled, mode, round, persona });
  settingsRef.current = { answerMode, voiceEnabled, mode, round, persona };
  const answerRef = useRef('');
  answerRef.current = answer;
  const historyRef = useRef<InterviewTurnRecord[]>([]);
  historyRef.current = history;
  const planRef = useRef<InterviewPlanItem[]>([]);
  planRef.current = plan;
  const orbRef = useRef<InterviewOrbState>('idle');
  orbRef.current = orbState;
  const closingRef = useRef(false);
  closingRef.current = closingReached;
  const recordingRef = useRef(false);
  const micMutedRef = useRef(false);

  /* Hardware / async refs */
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const lastBlobRef = useRef<{ blob: Blob; mimeType: string } | null>(null);
  const recorderWaitersRef = useRef<Array<(blob: Blob | null) => void>>([]);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const recognitionRestartRef = useRef<number | null>(null);
  const speakTokenRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const prepareTimeoutRef = useRef<number | null>(null);
  const prepareStepTimerRef = useRef<number | null>(null);
  const recordedUrlRef = useRef<string | null>(null);

  /* Real measurement refs (per turn) */
  const turnReadyAtRef = useRef(0);
  const recordStartedAtRef = useRef(0);
  const accumulatedRecordMsRef = useRef(0);
  const recordedThisTurnRef = useRef(false);
  const speechDetectedRef = useRef(false);
  const lastSpeechAtRef = useRef(0);
  const silenceStartRef = useRef<number | null>(null);
  const longestPauseSecRef = useRef(0);
  const silencePromptedRef = useRef(false);
  const softNudgeShownRef = useRef(false);

  const setRecordedAudioUrl = useCallback((url: string | null) => {
    if (recordedUrlRef.current) URL.revokeObjectURL(recordedUrlRef.current);
    recordedUrlRef.current = url;
    setRecordedUrl(url);
  }, []);

  const stopRecognition = useCallback(() => {
    if (recognitionRestartRef.current) {
      window.clearTimeout(recognitionRestartRef.current);
      recognitionRestartRef.current = null;
    }
    if (recognitionRef.current) {
      recognitionRef.current.onend = null;
      recognitionRef.current.onerror = null;
      recognitionRef.current.onresult = null;
      try {
        recognitionRef.current.stop();
      } catch {
        /* already stopped */
      }
      recognitionRef.current = null;
    }
  }, []);

  /** Stops mic stream / analyser / recognition. Recorder blob is kept. */
  const stopMicHardware = useCallback(() => {
    stopRecognition();
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
    setMicLevel(0);
  }, [stopRecognition]);

  const cleanupAll = useCallback(() => {
    speakTokenRef.current += 1;
    stopInterviewerSpeech();
    abortRef.current?.abort();
    abortRef.current = null;
    if (prepareTimeoutRef.current) {
      window.clearTimeout(prepareTimeoutRef.current);
      prepareTimeoutRef.current = null;
    }
    if (prepareStepTimerRef.current) {
      window.clearInterval(prepareStepTimerRef.current);
      prepareStepTimerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        /* already stopped */
      }
    }
    recorderRef.current = null;
    recordingRef.current = false;
    stopMicHardware();
    if (recordedUrlRef.current) {
      URL.revokeObjectURL(recordedUrlRef.current);
      recordedUrlRef.current = null;
    }
  }, [stopMicHardware]);

  useEffect(() => cleanupAll, [cleanupAll]);

  /* Toast each distinct AI failure once, not on every turn. */
  const lastOfflineToastCodeRef = useRef<string | null>(null);
  const lastTtsToastCodeRef = useRef<string | null>(null);

  const notifyTtsAiError = useCallback(
    (error: AiErrorInfo) => {
      if (lastTtsToastCodeRef.current === error.code) return;
      lastTtsToastCodeRef.current = error.code;
      onToast(
        'warning',
        `AI voice unavailable — ${describeAiError(error)} The browser voice is being used instead.`
      );
    },
    [onToast]
  );

  /* Lobby AI status: GET /api/health { ok, aiConfigured, aiStatus }. */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch('/api/health');
        const { data, aiError } = await readJsonWithAiError(
          response,
          'The AI status check failed on the server.'
        );
        if (cancelled) return;
        const aiStatus = typeof data.aiStatus === 'string' ? data.aiStatus : '';
        if (response.ok && (data.aiConfigured === true || aiStatus === 'configured')) {
          setAiHealth('connected');
          setAiHealthError(null);
        } else if (aiStatus === 'missing' || data.aiConfigured === false) {
          setAiHealth('missing');
          setAiHealthError(
            aiError ||
              parseAiError({
                code: 'AI_KEY_MISSING',
                error: 'No Gemini API key is configured on the server.',
                aiStatus: 'missing',
                fallback: true,
              })
          );
        } else {
          setAiHealth('unavailable');
          setAiHealthError(
            aiError ||
              networkAiError('The server did not report a usable AI status.')
          );
        }
      } catch {
        if (cancelled) return;
        setAiHealth('unavailable');
        setAiHealthError(
          networkAiError('Could not reach the Pathway server to check AI status.')
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  /* Analyser loop: live level + real pause/silence measurement. */
  const startAnalyserLoop = useCallback(() => {
    const analyser = analyserRef.current;
    if (!analyser) return;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    const data = new Uint8Array(analyser.fftSize);
    let lastLevelUpdate = 0;
    const tick = () => {
      rafRef.current = requestAnimationFrame(tick);
      analyser.getByteTimeDomainData(data);
      let sumSquares = 0;
      for (let i = 0; i < data.length; i += 1) {
        const normalised = (data[i] - 128) / 128;
        sumSquares += normalised * normalised;
      }
      const rms = Math.sqrt(sumSquares / data.length);
      const now = performance.now();
      if (now - lastLevelUpdate > 100) {
        lastLevelUpdate = now;
        setMicLevel(micMutedRef.current ? 0 : Math.min(100, Math.round(rms * 360)));
      }
      if (recordingRef.current && !micMutedRef.current) {
        if (rms > 0.02) {
          speechDetectedRef.current = true;
          lastSpeechAtRef.current = Date.now();
          if (silenceStartRef.current !== null) {
            longestPauseSecRef.current = Math.max(
              longestPauseSecRef.current,
              (now - silenceStartRef.current) / 1000
            );
            silenceStartRef.current = null;
          }
        } else if (speechDetectedRef.current && silenceStartRef.current === null) {
          silenceStartRef.current = now;
        } else if (silenceStartRef.current !== null) {
          longestPauseSecRef.current = Math.max(
            longestPauseSecRef.current,
            (now - silenceStartRef.current) / 1000
          );
        }
      }
    };
    tick();
  }, []);

  const acquireMic = useCallback(async (): Promise<MediaStream> => {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new DOMException('MediaDevices unavailable', 'NotFoundError');
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
    });
    streamRef.current = stream;
    const AudioContextCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const audioCtx = new AudioContextCtor();
    audioCtxRef.current = audioCtx;
    const source = audioCtx.createMediaStreamSource(stream);
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 256;
    source.connect(analyser);
    analyserRef.current = analyser;
    startAnalyserLoop();
    return stream;
  }, [startAnalyserLoop]);

  /* ------------------------- Lobby: mic test ------------------------- */

  const handleMicTest = async () => {
    if (micTestStatus === 'ready') {
      stopMicHardware();
      setMicTestStatus('untested');
      return;
    }
    stopMicHardware();
    setMicTestError('');
    setMicTestStatus('testing');
    try {
      await acquireMic();
      setMicTestStatus('ready');
    } catch (error) {
      const name = error instanceof DOMException ? error.name : '';
      if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setMicTestStatus('missing');
        setMicTestError(
          'No microphone was found on this device. Connect a headset or microphone, or choose "Type my answers" — typing works fully.'
        );
      } else {
        setMicTestStatus('blocked');
        setMicTestError(
          'Microphone access was blocked or the mic is busy in another app. Allow microphone access from the browser address bar, then test again — or choose "Type my answers".'
        );
      }
    }
  };

  const handleSpeakerTest = async () => {
    if (!persona || speakerTesting) return;
    setSpeakerTesting(true);
    const firstName = candidateName.split(' ')[0] || 'there';
    try {
      await speakInterviewerTurn(
        spokenText(
          `Assalam-o-Alaikum ${firstName}, I am ${interviewerName}, your ${interviewerRole} for the ${displayJob} role at ${displayCompany}. This is how I will sound during our practice interview.`
        ),
        persona,
        { onAiError: notifyTtsAiError }
      );
    } finally {
      setSpeakerTesting(false);
    }
  };

  /* ------------------------- Recording ------------------------- */

  const startRecognition = useCallback(() => {
    const win = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognition;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
    };
    const SpeechRecognitionCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRecognitionCtor) return;
    stopRecognition();
    const recognition = new SpeechRecognitionCtor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'en-PK';
    const prefix = answerRef.current.trim() ? `${answerRef.current.trim()} ` : '';
    recognition.onresult = (event) => {
      let finalText = '';
      let interimText = '';
      for (let i = 0; i < event.results.length; i += 1) {
        const piece = event.results[i][0].transcript;
        if (event.results[i].isFinal) finalText += `${piece} `;
        else interimText += piece;
      }
      const next = `${prefix}${finalText}${interimText}`.trim();
      if (next) {
        setAnswer(next);
        lastSpeechAtRef.current = Date.now();
        speechDetectedRef.current = true;
      }
    };
    recognition.onerror = (event) => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        onToast(
          'warning',
          'Live transcription was blocked by the browser. Your audio is still recording and will be transcribed when you finish answering.'
        );
      }
    };
    recognition.onend = () => {
      // Chrome stops recognition after silence; restart while still recording.
      if (recordingRef.current && !micMutedRef.current && recognitionRef.current === recognition) {
        recognitionRestartRef.current = window.setTimeout(() => {
          if (recordingRef.current && !micMutedRef.current) startRecognition();
        }, 300);
      }
    };
    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      /* recognition already running; MediaRecorder still captures audio */
    }
  }, [onToast, stopRecognition]);

  const startRecording = useCallback(async (): Promise<boolean> => {
    if (recordingRef.current || closingRef.current) return recordingRef.current;
    stopInterviewerSpeech();
    try {
      const stream = await acquireMic();
      const mimeType = getSupportedMimeType();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        const finalMime = recorder.mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: finalMime });
        lastBlobRef.current = blob.size > 0 ? { blob, mimeType: finalMime } : null;
        if (blob.size > 0) setRecordedAudioUrl(URL.createObjectURL(blob));
        const waiters = recorderWaitersRef.current;
        recorderWaitersRef.current = [];
        waiters.forEach((resolve) => resolve(blob.size > 0 ? blob : null));
      };
      recorderRef.current = recorder;
      recorder.start(250);
      recordingRef.current = true;
      recordedThisTurnRef.current = true;
      recordStartedAtRef.current = Date.now();
      silenceStartRef.current = null;
      micMutedRef.current = false;
      setIsMicMuted(false);
      setIsRecording(true);
      setOrbState('listening');
      startRecognition();
      return true;
    } catch {
      recordingRef.current = false;
      setIsRecording(false);
      setOrbState('idle');
      stopMicHardware();
      setAnswerMode('text');
      onToast(
        'warning',
        'Microphone is unavailable, so we switched you to typing. You can still complete the full interview and report.'
      );
      return false;
    }
  }, [acquireMic, onToast, setRecordedAudioUrl, startRecognition, stopMicHardware]);

  /** Stops recording, returns the captured blob, keeps the transcript. */
  const stopRecording = useCallback(async (): Promise<Blob | null> => {
    stopRecognition();
    if (recordingRef.current && !micMutedRef.current && recordStartedAtRef.current > 0) {
      accumulatedRecordMsRef.current += Date.now() - recordStartedAtRef.current;
    }
    recordStartedAtRef.current = 0;
    const wasRecording = recordingRef.current;
    recordingRef.current = false;
    setIsRecording(false);
    setRecordingSec(Math.round(accumulatedRecordMsRef.current / 1000));
    if (orbRef.current === 'listening') setOrbState('idle');

    const recorder = recorderRef.current;
    let blob: Blob | null = lastBlobRef.current?.blob ?? null;
    if (wasRecording && recorder && recorder.state !== 'inactive') {
      blob = await new Promise<Blob | null>((resolve) => {
        recorderWaitersRef.current.push(resolve);
        try {
          recorder.stop();
        } catch {
          resolve(lastBlobRef.current?.blob ?? null);
        }
        window.setTimeout(() => resolve(lastBlobRef.current?.blob ?? null), 3000);
      });
    }
    recorderRef.current = null;
    stopMicHardware();
    return blob;
  }, [stopMicHardware, stopRecognition]);

  const toggleMicMute = () => {
    if (!isRecording) return;
    const nextMuted = !isMicMuted;
    micMutedRef.current = nextMuted;
    streamRef.current?.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted;
    });
    if (nextMuted) {
      if (recordStartedAtRef.current > 0) {
        accumulatedRecordMsRef.current += Date.now() - recordStartedAtRef.current;
        recordStartedAtRef.current = 0;
      }
      silenceStartRef.current = null;
      stopRecognition();
      setMicLevel(0);
    } else {
      recordStartedAtRef.current = Date.now();
      startRecognition();
    }
    setIsMicMuted(nextMuted);
  };

  /* ------------------------- Turn delivery ------------------------- */

  const beginAnswerPhase = useCallback(() => {
    if (closingRef.current) {
      setOrbState('idle');
      return;
    }
    if (!turnReadyAtRef.current) turnReadyAtRef.current = Date.now();
    lastSpeechAtRef.current = Date.now();
    if (settingsRef.current.answerMode === 'voice') {
      if (recordingRef.current) {
        // Already recording (e.g. interrupting the silence prompt): resume
        // live transcription instead of starting a second recorder.
        setOrbState('listening');
        if (!micMutedRef.current) startRecognition();
      } else {
        void startRecording();
      }
    } else {
      setOrbState('idle');
    }
  }, [startRecording, startRecognition]);

  const deliverInterviewerTurn = useCallback(
    async (
      nextReaction: string,
      nextQuestion: string,
      options: { closing?: boolean; preserveAnswer?: boolean } = {}
    ) => {
      const token = ++speakTokenRef.current;
      setReaction(nextReaction);
      setQuestion(nextQuestion);
      setEndConfirm(false);
      if (!options.preserveAnswer) {
        setAnswer('');
        answerRef.current = '';
        setHint(null);
        setSilencePrompt(null);
        silencePromptedRef.current = false;
        softNudgeShownRef.current = false;
        setSoftSecondsLeft(difficultyFor(settingsRef.current.mode).answerSeconds);
        accumulatedRecordMsRef.current = 0;
        recordedThisTurnRef.current = false;
        speechDetectedRef.current = false;
        silenceStartRef.current = null;
        longestPauseSecRef.current = 0;
        lastBlobRef.current = null;
        setRecordingSec(0);
        setRecordedAudioUrl(null);
        turnReadyAtRef.current = 0;
      }
      const { voiceEnabled: voiceOn, persona: activePersona } = settingsRef.current;
      const speech = spokenText([nextReaction, nextQuestion].filter(Boolean).join(' '));
      if (voiceOn && activePersona && speech) {
        setOrbState('speaking');
        await speakInterviewerTurn(speech, activePersona, {
          onStart: () => {
            if (speakTokenRef.current === token) setOrbState('speaking');
          },
          onAiError: notifyTtsAiError,
        });
        if (speakTokenRef.current !== token) return; // interrupted / superseded
      }
      if (options.closing) {
        setOrbState('idle');
        return;
      }
      beginAnswerPhase();
    },
    [beginAnswerPhase, notifyTtsAiError, setRecordedAudioUrl]
  );

  const interruptSpeaking = () => {
    speakTokenRef.current += 1;
    stopInterviewerSpeech();
    beginAnswerPhase();
  };

  const toggleSpeaker = () => {
    if (voiceEnabled) {
      setVoiceEnabled(false);
      settingsRef.current.voiceEnabled = false;
      if (orbRef.current === 'speaking') interruptSpeaking();
      else stopInterviewerSpeech();
    } else {
      setVoiceEnabled(true);
      settingsRef.current.voiceEnabled = true;
    }
  };

  const repeatQuestion = async () => {
    if (orbRef.current === 'thinking' || isSubmitting) return;
    if (recordingRef.current) await stopRecording();
    void deliverInterviewerTurn(reaction, question, {
      closing: closingReached,
      preserveAnswer: true,
    });
  };

  const switchAnswerMode = async (nextMode: AnswerMode) => {
    setAnswerMode(nextMode);
    settingsRef.current.answerMode = nextMode;
    setSilencePrompt(null);
    if (stage !== 'active' || closingReached) return;
    if (nextMode === 'text') {
      if (recordingRef.current) await stopRecording();
      setOrbState('idle');
    } else if (orbRef.current !== 'speaking' && orbRef.current !== 'thinking') {
      void startRecording();
    }
  };

  /* ------------------------- Start / finish ------------------------- */

  const startInterview = () => {
    stopMicHardware();
    stopInterviewerSpeech();
    const interviewPlan = planFor(round, length);
    setPlan(interviewPlan);
    planRef.current = interviewPlan;
    setHistory([]);
    historyRef.current = [];
    setPlanIndex(-1);
    setPhase('greeting');
    setPhaseLabel('Warm Greeting');
    setIsFollowUp(false);
    setIsCounterQuestion(false);
    setFollowUpBadge(false);
    setCurrentTopic(undefined);
    setCounterReason(undefined);
    setClosingReached(false);
    closingRef.current = false;
    lastOfflineToastCodeRef.current = null;
    // Known-missing/unavailable AI starts in honest offline practice mode;
    // a later successful AI turn clears this again.
    if (aiHealth === 'missing' || aiHealth === 'unavailable') {
      setOfflineMode(true);
      setOfflineError(aiHealthError);
    } else {
      setOfflineMode(false);
      setOfflineError(null);
    }
    setElapsedSec(0);
    setAnswer('');
    setStage('preparing');
    setPreparingStep(0);
    prepareStepTimerRef.current = window.setInterval(() => {
      setPreparingStep((step) => Math.min(step + 1, 2));
    }, 420);
    prepareTimeoutRef.current = window.setTimeout(() => {
      if (prepareStepTimerRef.current) {
        window.clearInterval(prepareStepTimerRef.current);
        prepareStepTimerRef.current = null;
      }
      setStage('active');
      const opening = openingTurn({
        candidateName,
        interviewerName,
        interviewerRole,
        jobTitle: displayJob,
        company: displayCompany,
        round,
        mode,
        questionCount: interviewPlan.length,
      });
      void deliverInterviewerTurn(opening.reaction, opening.question);
    }, 1250);
  };

  const finishInterview = useCallback(() => {
    const turns = historyRef.current;
    cleanupAll();
    onFinishInterview({ mode, round, interviewerName, interviewerRole, turns });
  }, [cleanupAll, interviewerName, interviewerRole, mode, onFinishInterview, round]);

  /* ------------------------- Submit a turn ------------------------- */

  const buildDelivery = (answerText: string): AnswerDeliveryMetrics => {
    const recordedMs = accumulatedRecordMsRef.current;
    const isVoiceAnswer = recordedThisTurnRef.current && recordedMs >= 1000;
    const pauseSec = isVoiceAnswer ? Math.round(longestPauseSecRef.current * 10) / 10 : 0;
    if (isVoiceAnswer) {
      const durationSec = Math.max(1, Math.round(recordedMs / 1000));
      const measured = analyzeAnswerDelivery(answerText, durationSec);
      return {
        ...measured,
        durationSec,
        // Extra real measurements; cast because the shared type may lag.
        ...({ pauseSec, answerMode: 'voice', typed: false } as Record<string, unknown>),
      } as AnswerDeliveryMetrics;
    }
    // Typed answer: real time from question-ready to submit, but no WPM claim.
    const typingSec = turnReadyAtRef.current
      ? Math.max(0, Math.round((Date.now() - turnReadyAtRef.current) / 1000))
      : 0;
    const measured = analyzeAnswerDelivery(answerText, 0);
    return {
      ...measured,
      durationSec: typingSec,
      wpm: 0,
      paceLabel: 'No Speech',
      ...({ pauseSec: 0, answerMode: 'typed', typed: true } as Record<string, unknown>),
    } as AnswerDeliveryMetrics;
  };

  const applyNextTurn = useCallback(
    (next: NextTurn, nextIndex: number, allowFollowUp: boolean) => {
      const currentPlan = planRef.current;
      const suggested = currentPlan[nextIndex];
      // Remember what this question is, for the badge, the transcript and
      // the topic/depth tracking sent back with the next turn request.
      const rememberQuestionMeta = (followUp: boolean) => {
        setIsCounterQuestion(next.isCounterQuestion);
        setFollowUpBadge(followUp || next.isFollowUp || next.isCounterQuestion);
        setCurrentTopic(next.topic);
        setCounterReason(next.counterReason);
      };
      if (next.shouldEnd || (!suggested && !next.isFollowUp)) {
        setClosingReached(true);
        closingRef.current = true;
        setPhase('closing');
        setPhaseLabel('Closing');
        setIsFollowUp(false);
        rememberQuestionMeta(false);
        setFollowUpBadge(false);
        void deliverInterviewerTurn(next.reaction, next.question, { closing: true });
        return;
      }
      // Adaptive counter-questions always stay on the current topic (the
      // server caps depth using the coveredTopics/depth we send); plain
      // follow-ups stay only when this turn allowed one.
      if (next.isCounterQuestion || (next.isFollowUp && allowFollowUp)) {
        setIsFollowUp(true);
        rememberQuestionMeta(true);
        setPhaseLabel((label) => `${label.replace(/ \(Follow-Up\)$/, '')} (Follow-Up)`);
        void deliverInterviewerTurn(next.reaction, next.question);
        return;
      }
      // Advance to the next planned slot (syncing if the engine jumped ahead).
      let targetIndex = nextIndex;
      if (next.phase) {
        const found = currentPlan.findIndex(
          (item, index) => index >= nextIndex && item.phase === next.phase
        );
        if (found >= 0) targetIndex = found;
      }
      const target = currentPlan[targetIndex];
      if (!target) {
        setClosingReached(true);
        closingRef.current = true;
        setPhase('closing');
        setPhaseLabel('Closing');
        setIsFollowUp(false);
        rememberQuestionMeta(false);
        setFollowUpBadge(false);
        void deliverInterviewerTurn(next.reaction, next.question, { closing: true });
        return;
      }
      setPlanIndex(targetIndex);
      setPhase(target.phase);
      setPhaseLabel(next.phaseLabel && next.phase === target.phase ? next.phaseLabel : target.label);
      setIsFollowUp(false);
      rememberQuestionMeta(false);
      void deliverInterviewerTurn(next.reaction, next.question);
    },
    [deliverInterviewerTurn]
  );

  const submitAnswer = async (skipped = false) => {
    if (isSubmitting || isTranscribing || orbRef.current === 'thinking' || closingReached) return;
    setIsSubmitting(true);
    speakTokenRef.current += 1;
    stopInterviewerSpeech();
    setSilencePrompt(null);
    try {
      const blob = await stopRecording();
      let answerText = skipped ? '' : answerRef.current.trim();

      // No live transcript (e.g. Firefox): transcribe the recorded audio first.
      let transcribeError: AiErrorInfo | null = null;
      if (!skipped && !answerText && blob && blob.size > 0 && blob.size < 8 * 1024 * 1024) {
        setIsTranscribing(true);
        setOrbState('thinking');
        try {
          const audioBase64 = await blobToBase64(blob);
          const response = await fetch('/api/interview/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              audioBase64,
              mimeType: lastBlobRef.current?.mimeType || blob.type || 'audio/webm',
            }),
          });
          const { data, aiError } = await readJsonWithAiError(
            response,
            'AI transcription failed on the server.'
          );
          const transcript = typeof data.transcript === 'string' ? data.transcript.trim() : '';
          if (response.ok && transcript) {
            answerText = transcript;
            setAnswer(answerText);
            answerRef.current = answerText;
          } else if (!response.ok) {
            transcribeError = aiError;
          }
        } catch {
          transcribeError = networkAiError(
            'Could not reach the Pathway server to transcribe your recording.'
          );
        } finally {
          setIsTranscribing(false);
        }
      }

      if (!skipped && !answerText) {
        setOrbState('idle');
        onToast(
          'warning',
          transcribeError
            ? `Transcription failed — ${describeAiError(transcribeError)} Type your answer instead, record again, or skip this question.`
            : 'We could not hear an answer yet. Record again, type your answer, or skip this question.'
        );
        return;
      }

      const turnRecord: InterviewTurnRecord = {
        id: `turn-${Date.now()}-${historyRef.current.length}`,
        phase,
        phaseLabel,
        isFollowUp,
        topic: currentTopic,
        isCounterQuestion,
        counterReason,
        interviewerReaction: reaction,
        question,
        answer: answerText,
        skipped,
        delivery: buildDelivery(answerText),
      };
      const updatedHistory = [...historyRef.current, turnRecord];
      setHistory(updatedHistory);
      historyRef.current = updatedHistory;
      setOrbState('thinking');

      const currentPlan = planRef.current;
      const nextIndex = phase === 'greeting' ? 0 : planIndex + 1;
      const suggested = currentPlan[nextIndex] ?? { phase: 'closing' as InterviewPhase, label: 'Closing' };

      // Topic coverage/depth so far, sent to the server so counter-questions
      // probe new ground instead of circling one topic.
      const coveredTopics = coveredTopicsOf(updatedHistory, currentTopic);
      const topicFollowUpDepth = topicFollowUpDepthOf(updatedHistory);
      const currentTopicFollowUpDepth = currentTopic
        ? (topicFollowUpDepth[currentTopic] ?? 0)
        : 0;

      // Counter-questions may chain up to depth 2 on one topic, so answering
      // a follow-up does not by itself block the next counter-question.
      let allowFollowUp =
        !skipped &&
        currentTopicFollowUpDepth < 2 &&
        difficulty.followUpsAllowed &&
        phase !== 'greeting' &&
        phase !== 'candidate-questions' &&
        phase !== 'closing';
      if (allowFollowUp) {
        const decision = callSafely(shouldAskFollowUp, {
          mode,
          phase,
          answer: answerText,
          skipped,
          isFollowUp,
          topic: currentTopic,
          coveredTopics,
          topicFollowUpDepth,
          currentTopicFollowUpDepth,
          followUpDepth: currentTopicFollowUpDepth,
        });
        if (typeof decision === 'boolean') allowFollowUp = decision;
        else allowFollowUp = turnRecord.delivery.wordCount < 35;
      }

      const payload = {
        candidateName,
        interviewerName,
        interviewerRole,
        jobTitle: displayJob,
        company: displayCompany,
        mode,
        round,
        cvSummary,
        jobDescription: jobDescription ?? '',
        jobSkills: jobSkills ?? [],
        keySkills: jobSkills ?? [],
        candidateLocation: candidateLocation ?? '',
        salaryExpectationPkr: salaryExpectationPkr ?? null,
        plan: currentPlan,
        nextSuggestedPhase: suggested.phase,
        nextSuggestedPhaseLabel: suggested.label,
        allowFollowUp,
        coveredTopics,
        currentTopic: currentTopic ?? null,
        topic: currentTopic ?? null,
        topicFollowUpDepth,
        currentTopicFollowUpDepth,
        followUpDepth: currentTopicFollowUpDepth,
        questionIndex: Math.min(nextIndex, currentPlan.length),
        questionCount: currentPlan.length,
        history: updatedHistory.map((turn) => ({
          phase: turn.phase,
          phaseLabel: turn.phaseLabel,
          isFollowUp: turn.isFollowUp,
          topic: turn.topic,
          isCounterQuestion: turn.isCounterQuestion,
          counterReason: turn.counterReason,
          question: turn.question,
          answer: turn.answer,
          skipped: turn.skipped,
        })),
        contextSummary: contextSummaryFor({
          jobTitle: displayJob,
          company: displayCompany,
          round,
          mode,
          jobDescription: jobDescription ?? '',
          jobSkills: jobSkills ?? [],
          cvSummary,
        }),
      };

      let next: NextTurn | null = null;
      let nextTurnError: AiErrorInfo | null = null;
      const controller = new AbortController();
      abortRef.current = controller;
      const timeout = window.setTimeout(() => controller.abort(), 25000);
      try {
        const response = await fetch('/api/interview/next-turn', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });
        const { data, aiError } = await readJsonWithAiError(
          response,
          'The AI interviewer could not generate the next question.'
        );
        if (response.ok) {
          next = normaliseNextTurn(data);
          // A 200 can still carry a structured error + offline fallback turn.
          if (!next) next = normaliseNextTurn(data.fallback) || normaliseNextTurn(data.nextTurn);
          if (aiError && (aiError.fallback || !normaliseNextTurn(data))) {
            nextTurnError = aiError;
          }
          if (!next && !nextTurnError) {
            nextTurnError = parseAiError(
              {},
              'The AI interviewer response did not include a next question.'
            );
          }
        } else {
          nextTurnError = aiError;
          // Server may include a ready-made offline fallback turn.
          next = normaliseNextTurn(data.fallback) || normaliseNextTurn(data.nextTurn);
        }
      } catch {
        next = null;
        nextTurnError = networkAiError(
          controller.signal.aborted
            ? 'The AI interviewer took too long to respond (timed out after 25 seconds).'
            : 'Could not reach the Pathway server for the next interview question.'
        );
      } finally {
        window.clearTimeout(timeout);
        if (abortRef.current === controller) abortRef.current = null;
      }

      if (next && !nextTurnError) {
        setOfflineMode(false);
        setOfflineError(null);
        lastOfflineToastCodeRef.current = null;
        applyNextTurn(next, nextIndex, allowFollowUp);
        return;
      }

      // Offline practice fallback: on-device engine (or the server's own
      // fallback turn), clearly labelled with the specific AI error.
      setOfflineMode(true);
      setOfflineError(nextTurnError);
      if (nextTurnError && lastOfflineToastCodeRef.current !== nextTurnError.code) {
        lastOfflineToastCodeRef.current = nextTurnError.code;
        onToast(
          'warning',
          `${describeAiError(nextTurnError)} Continuing in offline practice mode — follow-ups will reference keywords from your answers, and AI feedback stays unavailable until this is fixed.`
        );
      }
      if (next) {
        applyNextTurn(next, nextIndex, allowFollowUp);
        return;
      }
      const localRaw = callSafely(buildLocalNextTurn, {
        candidateName,
        interviewerName,
        interviewerRole,
        jobTitle: displayJob,
        company: displayCompany,
        mode,
        round,
        cvSummary,
        jobDescription: jobDescription ?? '',
        jobSkills: jobSkills ?? [],
        keySkills: jobSkills ?? [],
        candidateLocation: candidateLocation ?? '',
        salaryExpectationPkr: salaryExpectationPkr ?? undefined,
        plan: currentPlan,
        history: updatedHistory,
        coveredTopics,
        currentTopic,
        topicFollowUpDepth,
        currentTopicFollowUpDepth,
        followUpDepth: currentTopicFollowUpDepth,
        allowFollowUp,
      });
      const localNext = normaliseNextTurn(localRaw);
      if (localNext) {
        applyNextTurn(localNext, nextIndex, allowFollowUp);
      } else if (suggested.phase === 'closing') {
        applyNextTurn(
          {
            reaction: `Thank you for your time today, ${candidateName.split(' ')[0] || 'there'}.`,
            question:
              'That brings us to the end of our practice interview. Your report is ready whenever you are.',
            isFollowUp: false,
            isCounterQuestion: false,
            shouldEnd: true,
          },
          nextIndex,
          false
        );
      } else {
        applyNextTurn(
          {
            reaction: 'Thank you, that is helpful context.',
            question: `Let us move on. How would you approach the core responsibilities of the ${displayJob} role at ${displayCompany}?`,
            isFollowUp: false,
            isCounterQuestion: false,
            shouldEnd: false,
            phase: suggested.phase,
            phaseLabel: suggested.label,
          },
          nextIndex,
          false
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  /* ------------------------- Timers & silence prompt ------------------------- */

  useEffect(() => {
    if (stage !== 'active') return undefined;
    const interval = window.setInterval(() => {
      if (!closingRef.current) setElapsedSec((seconds) => seconds + 1);
      if (recordingRef.current && !micMutedRef.current && recordStartedAtRef.current > 0) {
        setRecordingSec(
          Math.round(
            (accumulatedRecordMsRef.current + Date.now() - recordStartedAtRef.current) / 1000
          )
        );
      }
      const answering =
        !closingRef.current &&
        orbRef.current !== 'speaking' &&
        orbRef.current !== 'thinking' &&
        turnReadyAtRef.current > 0;
      if (answering) {
        setSoftSecondsLeft((seconds) => {
          if (seconds <= 0) return 0;
          if (seconds === 1 && !softNudgeShownRef.current) softNudgeShownRef.current = true;
          return seconds - 1;
        });
      }
    }, 1000);
    return () => window.clearInterval(interval);
  }, [stage]);

  useEffect(() => {
    if (stage !== 'active') return undefined;
    const interval = window.setInterval(() => {
      if (
        closingRef.current ||
        silencePromptedRef.current ||
        orbRef.current === 'speaking' ||
        orbRef.current === 'thinking' ||
        !turnReadyAtRef.current ||
        answerRef.current.trim()
      ) {
        return;
      }
      const quietSince = Math.max(turnReadyAtRef.current, lastSpeechAtRef.current || 0);
      if (Date.now() - quietSince < 18000) return;
      silencePromptedRef.current = true;
      const prompt = silencePromptText(candidateName, phase);
      setSilencePrompt(prompt);
      if (settingsRef.current.voiceEnabled && settingsRef.current.persona) {
        const token = speakTokenRef.current;
        const wasRecording = recordingRef.current;
        if (wasRecording) stopRecognition();
        setOrbState('speaking');
        void speakInterviewerTurn(spokenText(prompt), settingsRef.current.persona).then(() => {
          if (speakTokenRef.current !== token) return;
          if (recordingRef.current && !micMutedRef.current) {
            setOrbState('listening');
            startRecognition();
          } else {
            setOrbState('idle');
          }
          lastSpeechAtRef.current = Date.now();
        });
      }
    }, 1000);
    return () => window.clearInterval(interval);
  }, [candidateName, phase, stage, startRecognition, stopRecognition]);

  /* ------------------------- Derived display values ------------------------- */

  const answeredMain = history.filter((turn) => !turn.isFollowUp && turn.phase !== 'greeting').length;
  const currentQuestionNumber = closingReached
    ? questionCount
    : isFollowUp
      ? Math.max(1, Math.min(answeredMain, questionCount || 1))
      : Math.min(answeredMain + 1, questionCount || 1);
  const statusLabel = closingReached
    ? 'Interview complete'
    : orbState === 'speaking'
      ? `${interviewerName} is speaking`
      : orbState === 'thinking'
        ? isTranscribing
          ? 'Transcribing your answer'
          : `${interviewerName} is thinking`
        : orbState === 'listening'
          ? isMicMuted
            ? 'Microphone muted'
            : 'Listening — your turn'
          : 'Your turn';
  const liveWordCount = answer.trim() ? answer.trim().split(/\s+/).length : 0;
  const liveMetrics = analyzeAnswerDelivery(answer, recordingSec);
  const showLiveWpm = recordedThisTurnRef.current && recordingSec >= 5 && liveWordCount > 0;
  const roundLabel = rounds.find((option) => option.id === round)?.label ?? round;
  const salaryLabel =
    salaryExpectationPkr && salaryExpectationPkr > 0
      ? `PKR ${salaryExpectationPkr.toLocaleString('en-PK')} / month expectation`
      : null;

  const controlButtonClass =
    'inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800';

  /* ================================================================== */
  /* Lobby: simple preparation screen                                    */
  /* ================================================================== */
  if (stage === 'lobby' || stage === 'preparing') {
    const preparingSteps = [
      `Preparing your ${roundLabel.toLowerCase()} questions`,
      `Briefing ${interviewerName} on the ${displayJob} role`,
      'Checking your answer settings',
    ];
    return (
      <div className="mx-auto max-w-6xl space-y-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-violet-700 dark:text-violet-400">
            Mock interview · Voice conversation practice
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
            Prepare for your interview
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600 dark:text-slate-400">
            A calm spoken conversation with an AI practice interviewer — questions, reactions and
            follow-ups, just like a real round. No camera is used.
          </p>
        </div>

        {/* AI status indicator — informative only, never blocks starting. */}
        <div
          role="status"
          aria-live="polite"
          className={`flex items-start gap-3 rounded-2xl border p-4 text-sm leading-relaxed ${
            aiHealth === 'connected'
              ? 'border-violet-200 bg-violet-50 text-violet-900 dark:border-violet-800 dark:bg-violet-950/40 dark:text-violet-200'
              : aiHealth === 'checking'
                ? 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                : 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
          }`}
        >
          <span
            aria-hidden="true"
            className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${
              aiHealth === 'connected'
                ? 'bg-violet-500'
                : aiHealth === 'checking'
                  ? 'animate-pulse bg-slate-400'
                  : 'bg-amber-500'
            }`}
          />
          {aiHealth === 'checking' && (
            <p>
              <strong className="font-semibold">Checking AI status…</strong> You can set up and
              start either way — this only decides whether questions adapt to your answers.
            </p>
          )}
          {aiHealth === 'connected' && (
            <p>
              <strong className="font-semibold">AI connected.</strong> The interviewer can ask
              adaptive counter-questions based on what you actually say, and your report will
              include AI feedback on your real answers.
            </p>
          )}
          {aiHealth === 'missing' && (
            <p>
              <strong className="font-semibold">AI key missing — offline practice.</strong> You
              can still start: questions come from the on-device practice engine, whose
              follow-ups only reference keywords from your answers — it cannot truly understand
              them — and there will be no AI feedback, only measured analytics. To enable AI,
              add GEMINI_API_KEY to the server .env file and restart the server.
            </p>
          )}
          {aiHealth === 'unavailable' && (
            <p>
              <strong className="font-semibold">AI unavailable — offline practice.</strong>{' '}
              {aiHealthError
                ? `${aiHealthError.message} ${aiHealthError.action} `
                : ''}
              You can still start: questions come from the on-device practice engine, whose
              follow-ups only reference keywords from your answers — it cannot truly understand
              them — and AI feedback will be unavailable until the AI connection is fixed and
              the server restarted.
            </p>
          )}
        </div>

        {stage === 'preparing' ? (
          <section
            aria-live="polite"
            className="flex flex-col items-center gap-5 rounded-2xl bg-slate-950 px-6 py-16 text-center shadow-sm"
          >
            <InterviewerAvatar state="thinking" name={interviewerName} gender={persona?.gender ?? 'female'} size="small" />
            <div className="space-y-2">
              <p className="font-display text-lg font-semibold text-white">Preparing your interview…</p>
              <p className="interview-caption-fade text-sm text-violet-300" key={preparingStep}>
                {preparingSteps[preparingStep]}
              </p>
            </div>
          </section>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
            {/* Left: interviewer + job summary */}
            <section className="flex flex-col items-center rounded-2xl bg-slate-950 px-6 py-8 text-center shadow-sm">
              <InterviewerAvatar state="idle" name={interviewerName} gender={persona?.gender ?? 'female'} />
              <span className="mt-5 inline-flex items-center gap-1.5 rounded-full border border-violet-400/40 bg-violet-500/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-violet-300">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                AI practice interviewer
              </span>
              <h2 className="mt-3 font-display text-xl font-bold text-white">{interviewerName}</h2>
              <p className="text-sm text-slate-300">
                {interviewerRole} · {displayCompany}
              </p>

              <div className="mt-6 w-full space-y-3 rounded-2xl border border-white/10 bg-white/5 p-4 text-left text-sm">
                <p className="text-slate-200">
                  <span className="text-slate-400">Role: </span>
                  <strong className="font-semibold text-white">{displayJob}</strong>
                </p>
                <p className="text-slate-200">
                  <span className="text-slate-400">Company: </span>
                  <strong className="font-semibold text-white">{displayCompany}</strong>
                </p>
                {candidateLocation && (
                  <p className="text-slate-200">
                    <span className="text-slate-400">Your location: </span>
                    {candidateLocation}
                  </p>
                )}
                {salaryLabel && <p className="text-slate-200">{salaryLabel}</p>}
                {jobSkills && jobSkills.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {jobSkills.slice(0, 6).map((skill) => (
                      <span key={skill} className="rounded-full bg-violet-500/15 px-2.5 py-1 text-[11px] font-medium text-violet-200">
                        {skill}
                      </span>
                    ))}
                  </div>
                )}
                {cvChips.length > 0 && (
                  <div className="pt-1">
                    <p className="text-xs text-slate-400">From your CV, {interviewerName} may ask about:</p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {cvChips.map((chip) => (
                        <span key={chip} className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium text-slate-200">
                          {chip}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              <p className="mt-4 text-xs leading-relaxed text-slate-400">
                Questions may draw on the CV summary you provided. Your microphone is only used
                while you answer, to transcribe your words for practice feedback.
              </p>
            </section>

            {/* Right: setup */}
            <section className="space-y-7 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:p-8">
              {(!jobTitle.trim() || !company.trim()) && (
                <div className="grid gap-4 sm:grid-cols-2">
                  {!jobTitle.trim() && (
                    <div>
                      <label htmlFor="interview-target-role" className="field-label">
                        Target role
                      </label>
                      <input
                        id="interview-target-role"
                        className="input-field mt-1.5"
                        value={targetRole}
                        onChange={(event) => setTargetRole(event.target.value)}
                        placeholder="e.g. Frontend Developer"
                      />
                    </div>
                  )}
                  {!company.trim() && (
                    <div>
                      <label htmlFor="interview-target-company" className="field-label">
                        Company
                      </label>
                      <input
                        id="interview-target-company"
                        className="input-field mt-1.5"
                        value={targetCompany}
                        onChange={(event) => setTargetCompany(event.target.value)}
                        placeholder="e.g. TechNova, Lahore"
                      />
                    </div>
                  )}
                </div>
              )}

              <fieldset>
                <legend className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  1. Interview round
                </legend>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {rounds.map((option) => {
                    const active = round === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setRound(option.id)}
                        className={`rounded-2xl border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 ${
                          active
                            ? 'border-violet-600 bg-violet-50/70 dark:border-violet-500 dark:bg-violet-950/40'
                            : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60'
                        }`}
                      >
                        <span className={`font-display text-sm font-bold ${active ? 'text-violet-700 dark:text-violet-300' : 'text-slate-900 dark:text-white'}`}>
                          {option.label}
                        </span>
                        {option.description && (
                          <span className="mt-1 block text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                            {option.description}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              <div className="grid gap-6 md:grid-cols-2">
                <fieldset>
                  <legend className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                    2. Difficulty
                  </legend>
                  <div className="mt-3 grid grid-cols-3 gap-2" role="group" aria-label="Difficulty">
                    {(['Easy', 'Normal', 'Hard'] as InterviewMode[]).map((option) => {
                      const active = mode === option;
                      return (
                        <button
                          key={option}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setMode(option)}
                          className={`rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 ${
                            active
                              ? 'border-violet-600 bg-violet-600 text-white dark:border-violet-500 dark:bg-violet-600'
                              : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                          }`}
                        >
                          {option}
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                    About {formatClock(difficulty.answerSeconds)} per answer (a soft guide, never a
                    hard cutoff){difficulty.hintsAllowed ? ', hints available' : ', no hints'}.
                  </p>
                </fieldset>

                <fieldset>
                  <legend className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                    3. Length
                  </legend>
                  <div className="mt-3 grid grid-cols-3 gap-2" role="group" aria-label="Interview length">
                    {lengths.map((option) => {
                      const active = length === option.id;
                      const count = planFor(round, option.id).length;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setLength(option.id)}
                          className={`rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 ${
                            active
                              ? 'border-violet-600 bg-violet-600 text-white dark:border-violet-500 dark:bg-violet-600'
                              : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                          }`}
                        >
                          {option.label}
                          {count > 0 && <span className="block text-[11px] font-medium opacity-80">{count} questions</span>}
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                    Plus a warm greeting{questionCount > 0 ? ` and ${questionCount} planned questions` : ''}, with follow-ups when an answer is brief.
                  </p>
                </fieldset>
              </div>

              <fieldset>
                <legend className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  4. Interviewer voice
                </legend>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {VOICE_PERSONAS.map((option) => {
                    const active = persona?.id === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setPersonaId(option.id)}
                        className={`flex items-center justify-between rounded-xl border px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 ${
                          active
                            ? 'border-violet-600 bg-violet-50/70 dark:border-violet-500 dark:bg-violet-950/40'
                            : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60'
                        }`}
                      >
                        <span>
                          <span className="block text-sm font-semibold text-slate-900 dark:text-white">
                            {personaName(option)}
                          </span>
                          <span className="block text-xs text-slate-500 dark:text-slate-400">
                            {personaDetail(option)}
                          </span>
                        </span>
                        {active && <CheckCircle2 className="h-4 w-4 shrink-0 text-violet-600" aria-hidden="true" />}
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              <fieldset>
                <legend className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  5. How will you answer?
                </legend>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    aria-pressed={answerMode === 'voice'}
                    onClick={() => setAnswerMode('voice')}
                    className={`flex items-start gap-3 rounded-2xl border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 ${
                      answerMode === 'voice'
                        ? 'border-violet-600 bg-violet-50/70 dark:border-violet-500 dark:bg-violet-950/40'
                        : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <Mic className="mt-0.5 h-5 w-5 shrink-0 text-violet-700 dark:text-violet-400" aria-hidden="true" />
                    <span>
                      <span className="block text-sm font-semibold text-slate-900 dark:text-white">Speak my answers</span>
                      <span className="mt-0.5 block text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                        Listening starts automatically after each question. You can edit the live transcript before submitting.
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={answerMode === 'text'}
                    onClick={() => setAnswerMode('text')}
                    className={`flex items-start gap-3 rounded-2xl border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 ${
                      answerMode === 'text'
                        ? 'border-violet-600 bg-violet-50/70 dark:border-violet-500 dark:bg-violet-950/40'
                        : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <Keyboard className="mt-0.5 h-5 w-5 shrink-0 text-violet-700 dark:text-violet-400" aria-hidden="true" />
                    <span>
                      <span className="block text-sm font-semibold text-slate-900 dark:text-white">Type my answers</span>
                      <span className="mt-0.5 block text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                        No microphone needed. {interviewerName} will still speak each question aloud.
                      </span>
                    </span>
                  </button>
                </div>
              </fieldset>

              <div className="grid gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-5 dark:border-slate-800 dark:bg-slate-950 md:grid-cols-2">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Microphone test</h3>
                    <button type="button" onClick={() => void handleMicTest()} className={controlButtonClass} aria-label={micTestStatus === 'ready' ? 'Stop microphone test' : 'Test microphone'}>
                      <Mic className="h-4 w-4 text-violet-700 dark:text-violet-400" aria-hidden="true" />
                      {micTestStatus === 'ready' ? 'Stop test' : micTestStatus === 'testing' ? 'Checking…' : 'Test microphone'}
                    </button>
                  </div>
                  {micTestStatus === 'ready' ? (
                    <div className="space-y-2">
                      <p className="inline-flex items-center gap-1.5 text-xs font-medium text-violet-700 dark:text-violet-400">
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        Microphone connected — say a sentence and watch the level.
                      </p>
                      <LevelMeter level={micLevel} label="Live microphone input level" />
                    </div>
                  ) : micTestStatus === 'blocked' || micTestStatus === 'missing' ? (
                    <p role="alert" className="flex items-start gap-2 text-xs leading-relaxed text-amber-800 dark:text-amber-300">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      {micTestError}
                    </p>
                  ) : (
                    <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                      {answerMode === 'voice'
                        ? 'Recommended before you start, so there are no surprises mid-answer.'
                        : 'Optional in typing mode — only needed if you switch to speaking.'}
                    </p>
                  )}
                </div>
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Speaker test</h3>
                    <button
                      type="button"
                      onClick={() => void handleSpeakerTest()}
                      disabled={speakerTesting}
                      className={controlButtonClass}
                      aria-label={`Hear ${interviewerName} introduce the interview`}
                    >
                      <Volume2 className="h-4 w-4 text-violet-700 dark:text-violet-400" aria-hidden="true" />
                      {speakerTesting ? 'Playing…' : 'Hear greeting'}
                    </button>
                  </div>
                  <label className="flex cursor-pointer items-center justify-between gap-3 text-sm text-slate-700 dark:text-slate-300">
                    <span>
                      Interviewer voice
                      <span className="block text-xs text-slate-500 dark:text-slate-400">
                        Questions are also shown as captions either way.
                      </span>
                    </span>
                    <input
                      type="checkbox"
                      checked={voiceEnabled}
                      onChange={(event) => setVoiceEnabled(event.target.checked)}
                      className="h-5 w-5 shrink-0 accent-violet-600"
                      aria-label="Interviewer voice on or off"
                    />
                  </label>
                </div>
              </div>

              <button
                type="button"
                onClick={startInterview}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-violet-700 px-6 py-4 text-base font-semibold text-white shadow-sm transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2"
              >
                Start interview
                <ArrowRight className="h-5 w-5" aria-hidden="true" />
              </button>
              <p className="text-center text-xs text-slate-500 dark:text-slate-400">
                You can pause the conversation at any point by muting, switching to typing, or ending early for a report.
              </p>
            </section>
          </div>
        )}
      </div>
    );
  }

  /* ================================================================== */
  /* Active voice-conversation room                                      */
  /* ================================================================== */
  return (
    <div className={`mx-auto grid max-w-6xl gap-6 ${transcriptOpen ? 'lg:grid-cols-[1fr_340px]' : ''}`}>
      <div className="space-y-5">
        {/* Interviewer presence stage (dark in both themes) */}
        <section className="relative overflow-hidden rounded-2xl bg-slate-950 px-5 pb-7 pt-5 shadow-sm sm:px-8">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(16,185,129,0.22),transparent_60%)]"
          />
          <div className="relative flex flex-wrap items-center justify-between gap-3 text-xs text-slate-300">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-white/15 bg-white/5 px-3 py-1 font-semibold text-slate-100">
                {roundLabel} · {mode}
              </span>
              <span className="rounded-full border border-white/15 bg-white/5 px-3 py-1">
                {phase === 'greeting' && !closingReached
                  ? `Warm-up · ${questionCount} questions ahead`
                  : closingReached
                    ? 'Closing'
                    : `Question ${currentQuestionNumber} of ${questionCount}${isFollowUp ? ' · Follow-up' : ''}`}
              </span>
              <span className="hidden rounded-full border border-white/15 bg-white/5 px-3 py-1 sm:inline">
                {phaseLabel}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span
                role="status"
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold ${
                  orbState === 'listening'
                    ? 'bg-violet-500/20 text-violet-200'
                    : orbState === 'speaking'
                      ? 'bg-indigo-500/20 text-indigo-200'
                      : 'bg-white/10 text-slate-200'
                }`}
              >
                <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${orbState === 'idle' ? 'bg-slate-400' : 'bg-violet-300'}`} />
                {statusLabel}
              </span>
              <span className="rounded-full border border-white/15 bg-white/5 px-3 py-1 font-mono tabular-nums" aria-label={`Elapsed time ${formatClock(elapsedSec)}`}>
                {formatClock(elapsedSec)}
              </span>
            </div>
          </div>

          {/* Progress bar */}
          {questionCount > 0 && (
            <div
              className="relative mt-4 h-1.5 overflow-hidden rounded-full bg-white/10"
              role="progressbar"
              aria-label="Interview progress"
              aria-valuemin={0}
              aria-valuemax={questionCount}
              aria-valuenow={closingReached ? questionCount : Math.min(answeredMain, questionCount)}
            >
              <div
                className="h-full rounded-full bg-violet-700 transition-all duration-500"
                style={{
                  width: `${Math.round(((closingReached ? questionCount : Math.min(answeredMain, questionCount)) / questionCount) * 100)}%`,
                }}
              />
            </div>
          )}

          <div className="relative mt-6 flex flex-col items-center text-center">
            <InterviewerAvatar state={orbState} name={interviewerName} gender={persona?.gender ?? 'female'} />
            <div className="mt-4 flex h-5 items-center" aria-hidden="true">
              {orbState === 'speaking' && <SpeakingBars />}
              {orbState === 'listening' && !isMicMuted && (
                <span className="text-xs font-medium text-violet-300">Listening to you…</span>
              )}
            </div>
            <h1 className="mt-1 font-display text-lg font-bold text-white">{interviewerName}</h1>
            <p className="text-sm text-slate-300">
              {interviewerRole} · {displayCompany}
            </p>
            <span className="mt-2 inline-flex items-center gap-1 rounded-full border border-violet-400/40 bg-violet-500/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-violet-300">
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              AI practice interviewer
            </span>
          </div>

          {/* Counter-question / follow-up badge */}
          {followUpBadge && !closingReached && (
            <div className="relative mt-5 flex justify-center">
              <span
                title={counterReason || undefined}
                className="inline-flex items-center gap-1.5 rounded-full border border-violet-400/40 bg-violet-500/10 px-3 py-1 text-[11px] font-semibold text-violet-200"
              >
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                Follow-up based on your answer
                {currentTopic ? <span className="font-medium text-violet-300/90">· {currentTopic}</span> : null}
              </span>
            </div>
          )}

          {/* Captions: reaction + question, prominent */}
          {captionsOn ? (
            <div aria-live="polite" className="interview-caption-fade relative mx-auto mt-6 max-w-2xl space-y-2 text-center" key={`${phase}-${question}`}>
              {reaction && <p className="text-sm italic leading-relaxed text-violet-200/90">{reaction}</p>}
              <p className="font-display text-xl font-semibold leading-relaxed text-white sm:text-2xl" style={{ textWrap: 'balance' }}>
                {question}
              </p>
            </div>
          ) : (
            <p className="relative mt-6 text-center text-xs text-slate-400">
              Captions are off. Turn them on below to read each question.
            </p>
          )}

          {offlineMode && (
            <div role="status" className="relative mx-auto mt-5 max-w-xl space-y-1.5 rounded-xl border border-amber-400/40 bg-amber-500/10 px-4 py-3 text-center text-xs leading-relaxed text-amber-200">
              <p>
                <strong className="font-semibold">Offline practice mode.</strong>{' '}
                {offlineError
                  ? `${AI_ERROR_HEADLINES[offlineError.code]}: ${offlineError.message}`
                  : 'The AI interviewer is unreachable, so questions are being generated on this device.'}
              </p>
              <p>
                Be aware: offline practice cannot truly understand your answers — follow-ups
                only reference keywords from what you said. Your transcript and measured
                analytics are still real, but AI feedback is unavailable until the AI key /
                connection is fixed and the server is restarted.
                {offlineError ? ` ${offlineError.action}` : ''}
              </p>
            </div>
          )}
        </section>

        {/* Answer area */}
        {closingReached ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-7 text-center shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <CheckCircle2 className="mx-auto h-10 w-10 text-violet-600" aria-hidden="true" />
            <h2 className="mt-3 font-display text-xl font-bold text-slate-900 dark:text-white">
              Interview complete
            </h2>
            <p className="mx-auto mt-1 max-w-md text-sm text-slate-600 dark:text-slate-400">
              You answered {history.filter((turn) => !turn.skipped).length} of {history.length}{' '}
              questions in {formatClock(elapsedSec)}. Your practice report has per-question
              feedback and delivery measurements from your actual answers.
            </p>
            <button
              type="button"
              onClick={finishInterview}
              className="mt-5 inline-flex items-center gap-2 rounded-2xl bg-violet-700 px-7 py-3.5 text-base font-semibold text-white shadow-sm transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2"
            >
              View report
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </button>
          </section>
        ) : (
          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:p-6">
            {silencePrompt && (
              <div role="status" className="interview-caption-fade rounded-2xl border border-violet-200 bg-violet-50/80 p-4 dark:border-violet-900 dark:bg-violet-950/40">
                <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-100">{silencePrompt}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {answerMode === 'voice' && (
                    <button type="button" className={controlButtonClass} onClick={() => void switchAnswerMode('text')}>
                      <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
                      Type instead
                    </button>
                  )}
                  <button type="button" className={controlButtonClass} onClick={() => void submitAnswer(true)} disabled={isSubmitting}>
                    <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
                    Skip question
                  </button>
                  <button type="button" className={controlButtonClass} onClick={() => setSilencePrompt(null)}>
                    I need a moment
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label htmlFor="interview-answer" className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                Your answer
                {isTranscribing && <span className="ml-2 font-normal text-violet-700 dark:text-violet-400">Transcribing your recording…</span>}
              </label>
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                {liveWordCount > 0 && (
                  <span className="font-mono tabular-nums">
                    {liveWordCount} words
                    {showLiveWpm ? ` · ~${liveMetrics.wpm} WPM` : ''}
                    {liveMetrics.fillerCount > 0
                      ? ` · ${liveMetrics.fillerCount} filler ${liveMetrics.fillerCount === 1 ? 'word' : 'words'}`
                      : ''}
                  </span>
                )}
                <span
                  className={`font-mono tabular-nums ${softSecondsLeft === 0 ? 'font-semibold text-amber-600 dark:text-amber-400' : ''}`}
                  title="A soft guide for answer length — there is no hard cutoff"
                >
                  {softSecondsLeft > 0 ? `Guide: ${formatClock(softSecondsLeft)}` : 'Take your time — wrap up when ready'}
                </span>
              </div>
            </div>

            <textarea
              id="interview-answer"
              rows={5}
              value={answer}
              onChange={(event) => setAnswer(event.target.value)}
              disabled={orbState === 'thinking' || isTranscribing}
              placeholder={
                answerMode === 'voice'
                  ? 'Your words will appear here as you speak. You can edit them before submitting — or type instead at any time.'
                  : 'Type your answer here. Aim for a concrete example: situation, what you did, and the result.'
              }
              className="input-field resize-y leading-relaxed"
              aria-describedby="interview-answer-help"
            />
            <p id="interview-answer-help" className="text-xs text-slate-500 dark:text-slate-400">
              This transcript is your actual answer and is what gets evaluated. Edit it freely
              before pressing Done answering.
            </p>

            {hint && (
              <div role="status" className="interview-caption-fade flex items-start gap-2.5 rounded-2xl border border-indigo-200 bg-indigo-50/80 p-4 text-sm leading-relaxed text-slate-800 dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-slate-100">
                <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-indigo-700 dark:text-indigo-300" aria-hidden="true" />
                <span>
                  <strong className="font-semibold">Hint: </strong>
                  {hint}
                </span>
              </div>
            )}

            {/* Primary turn controls */}
            <div className="flex flex-wrap items-center gap-3">
              {orbState === 'speaking' ? (
                <button
                  type="button"
                  onClick={interruptSpeaking}
                  className="inline-flex items-center gap-2 rounded-2xl bg-violet-700 px-6 py-3.5 text-sm font-semibold text-white shadow-sm transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2"
                  aria-label={`Interrupt ${interviewerName} and start answering`}
                >
                  <Hand className="h-5 w-5" aria-hidden="true" />
                  Interrupt &amp; answer
                </button>
              ) : answerMode === 'voice' && !isRecording ? (
                <button
                  type="button"
                  onClick={() => void startRecording()}
                  disabled={orbState === 'thinking' || isSubmitting || isTranscribing}
                  className="inline-flex items-center gap-2 rounded-2xl bg-violet-700 px-6 py-3.5 text-sm font-semibold text-white shadow-sm transition-opacity hover:opacity-95 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2"
                  aria-label={recordingSec > 0 ? 'Resume recording your answer' : 'Start recording your answer'}
                >
                  <Mic className="h-5 w-5" aria-hidden="true" />
                  {recordingSec > 0 ? 'Resume recording' : 'Start answering'}
                </button>
              ) : null}

              {isRecording && (
                <div className="flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-2 text-sm font-medium text-rose-600 dark:text-rose-400">
                    <span aria-hidden="true" className="h-2.5 w-2.5 animate-pulse rounded-full bg-rose-500" />
                    Recording {formatClock(recordingSec)}
                  </span>
                  <LevelMeter level={micLevel} label="Your microphone level" />
                  <button
                    type="button"
                    onClick={toggleMicMute}
                    className={controlButtonClass}
                    aria-label={isMicMuted ? 'Unmute microphone' : 'Mute microphone'}
                    aria-pressed={isMicMuted}
                  >
                    {isMicMuted ? <MicOff className="h-4 w-4" aria-hidden="true" /> : <Mic className="h-4 w-4" aria-hidden="true" />}
                    {isMicMuted ? 'Unmute mic' : 'Mute mic'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void stopRecording()}
                    className={controlButtonClass}
                    aria-label="Stop recording and review your transcript"
                  >
                    <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                    Stop &amp; review
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => void submitAnswer(false)}
                disabled={orbState === 'thinking' || isSubmitting || isTranscribing || orbState === 'speaking'}
                className="ml-auto inline-flex items-center gap-2 rounded-2xl bg-violet-600 px-6 py-3.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2"
                aria-label="Done answering, submit and continue"
              >
                {orbState === 'thinking' || isSubmitting
                  ? isTranscribing
                    ? 'Transcribing…'
                    : 'Thinking…'
                  : 'Done answering'}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {recordedUrl && !isRecording && (
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                <span>Your recorded answer ({formatClock(recordingSec)}):</span>
                <audio controls src={recordedUrl} className="h-8 max-w-[240px]" aria-label="Playback of your recorded answer" />
              </div>
            )}

            {/* Simple secondary controls */}
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
              <button
                type="button"
                onClick={toggleSpeaker}
                className={controlButtonClass}
                aria-label={voiceEnabled ? 'Mute interviewer voice' : 'Unmute interviewer voice'}
                aria-pressed={!voiceEnabled}
              >
                {voiceEnabled ? <Volume2 className="h-4 w-4" aria-hidden="true" /> : <VolumeX className="h-4 w-4" aria-hidden="true" />}
                {voiceEnabled ? 'Mute speaker' : 'Speaker muted'}
              </button>
              <button
                type="button"
                onClick={() => void repeatQuestion()}
                disabled={orbState === 'thinking' || isSubmitting}
                className={controlButtonClass}
                aria-label="Repeat the current question"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                Repeat
              </button>
              {difficulty.hintsAllowed && (
                <button
                  type="button"
                  onClick={() => setHint(hintText(phase, round, mode))}
                  disabled={orbState === 'thinking'}
                  className={controlButtonClass}
                  aria-label="Show a hint for this question"
                >
                  <Lightbulb className="h-4 w-4" aria-hidden="true" />
                  Hint
                </button>
              )}
              <button
                type="button"
                onClick={() => setCaptionsOn((on) => !on)}
                className={controlButtonClass}
                aria-label={captionsOn ? 'Hide captions' : 'Show captions'}
                aria-pressed={captionsOn}
              >
                {captionsOn ? <Captions className="h-4 w-4" aria-hidden="true" /> : <CaptionsOff className="h-4 w-4" aria-hidden="true" />}
                Captions
              </button>
              <button
                type="button"
                onClick={() => void switchAnswerMode(answerMode === 'voice' ? 'text' : 'voice')}
                disabled={orbState === 'thinking' || isSubmitting}
                className={controlButtonClass}
                aria-label={answerMode === 'voice' ? 'Type your answer instead' : 'Speak your answer instead'}
              >
                {answerMode === 'voice' ? <Keyboard className="h-4 w-4" aria-hidden="true" /> : <Mic className="h-4 w-4" aria-hidden="true" />}
                {answerMode === 'voice' ? 'Type instead' : 'Speak instead'}
              </button>
              <button
                type="button"
                onClick={() => void submitAnswer(true)}
                disabled={orbState === 'thinking' || isSubmitting || isTranscribing}
                className={controlButtonClass}
                aria-label="Skip this question"
              >
                <SkipForward className="h-4 w-4" aria-hidden="true" />
                Skip
              </button>
              <button
                type="button"
                onClick={() => setTranscriptOpen((open) => !open)}
                className={controlButtonClass}
                aria-label={transcriptOpen ? 'Hide conversation transcript' : 'Show conversation transcript'}
                aria-pressed={transcriptOpen}
              >
                {transcriptOpen ? <PanelRightClose className="h-4 w-4" aria-hidden="true" /> : <PanelRightOpen className="h-4 w-4" aria-hidden="true" />}
                Transcript
              </button>
              <button
                type="button"
                onClick={() => setEndConfirm(true)}
                className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 dark:border-rose-900 dark:bg-slate-900 dark:text-rose-300 dark:hover:bg-rose-950/40"
                aria-label="End interview"
              >
                <PhoneOff className="h-4 w-4" aria-hidden="true" />
                End interview
              </button>
            </div>

            {endConfirm && (
              <div role="alertdialog" aria-label="Confirm ending the interview" className="interview-caption-fade rounded-2xl border border-rose-200 bg-rose-50/80 p-4 dark:border-rose-900 dark:bg-rose-950/40">
                <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-100">
                  {history.length === 0
                    ? 'You have not answered a question yet, so there is nothing to score. Answer or skip at least one question first, then end for a report.'
                    : `End the interview now and view your report? Your ${history.length} answered ${history.length === 1 ? 'question' : 'questions'} will be scored${answer.trim() ? '; the answer you are currently writing will not be included' : ''}.`}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {history.length > 0 && (
                    <button
                      type="button"
                      onClick={finishInterview}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                    >
                      Yes, end &amp; view report
                    </button>
                  )}
                  <button type="button" onClick={() => setEndConfirm(false)} className={controlButtonClass}>
                    Keep going
                  </button>
                </div>
              </div>
            )}
          </section>
        )}
      </div>

      {/* Collapsible conversation transcript */}
      {transcriptOpen && (
        <aside
          aria-label="Conversation transcript"
          className="h-fit rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 lg:sticky lg:top-6"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Conversation so far
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {history.length} {history.length === 1 ? 'exchange' : 'exchanges'}
            </span>
          </div>
          <div className="mt-4 max-h-[32rem] space-y-4 overflow-y-auto pr-1">
            {history.length === 0 && (
              <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Your conversation with {interviewerName} will appear here as you answer.
              </p>
            )}
            {history.map((turn, index) => (
              <div key={turn.id} className="space-y-1.5 text-xs leading-relaxed">
                <p className="font-semibold text-slate-500 dark:text-slate-400">
                  {index + 1}. {turn.phaseLabel}
                  {(turn.isCounterQuestion || turn.isFollowUp) && (
                    <span className="ml-2 inline-flex items-center rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-violet-800 dark:border-violet-800 dark:bg-violet-950/50 dark:text-violet-300">
                      Follow-up based on your answer{turn.topic ? ` · ${turn.topic}` : ''}
                    </span>
                  )}
                </p>
                <p className="rounded-xl bg-slate-50 p-3 text-slate-800 dark:bg-slate-950 dark:text-slate-200">
                  <span className="font-semibold text-violet-700 dark:text-violet-400">{interviewerName}: </span>
                  {turn.question}
                </p>
                <p className="rounded-xl bg-violet-50/70 p-3 text-slate-800 dark:bg-violet-950/30 dark:text-slate-200">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">You: </span>
                  {turn.skipped ? <em className="text-slate-500">Skipped</em> : turn.answer}
                </p>
              </div>
            ))}
            {!closingReached && question && (
              <div className="space-y-1.5 text-xs leading-relaxed">
                <p className="font-semibold text-violet-700 dark:text-violet-400">
                  Now · {phaseLabel}
                  {followUpBadge && (
                    <span className="ml-2 inline-flex items-center rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-violet-800 dark:border-violet-800 dark:bg-violet-950/50 dark:text-violet-300">
                      Follow-up based on your answer{currentTopic ? ` · ${currentTopic}` : ''}
                    </span>
                  )}
                </p>
                <p className="rounded-xl border border-violet-200 bg-violet-50/50 p-3 text-slate-800 dark:border-violet-900 dark:bg-violet-950/20 dark:text-slate-200">
                  <span className="font-semibold text-violet-700 dark:text-violet-400">{interviewerName}: </span>
                  {question}
                </p>
                {answer.trim() && (
                  <p className="rounded-xl bg-slate-50 p-3 text-slate-800 dark:bg-slate-950 dark:text-slate-200">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">You (live): </span>
                    {answer.trim()}
                  </p>
                )}
              </div>
            )}
          </div>
        </aside>
      )}
    </div>
  );
}
