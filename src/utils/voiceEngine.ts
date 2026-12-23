/**
 * Interviewer Voice Engine
 *
 * Speaks the AI practice interviewer's turns in a calm, natural voice.
 * Two routes, in order:
 *   1. Server neural TTS (/api/interview/tts, Gemini) when available.
 *   2. Browser SpeechSynthesis, preferring en-PK, then en-IN, then en-GB
 *      natural voices that match the persona's gender.
 *
 * Text is always passed through cleanSpokenText first, so markdown, emojis,
 * links, and abbreviations like "PKR" are never read aloud literally.
 * Callbacks are reliable: onStart fires at most once and onEnd fires exactly
 * once per speakInterviewerTurn call — including on error, on stop, and when
 * a newer turn supersedes this one.
 */

import { AiErrorInfo, VoicePersonaOption } from '../types';
import { cleanSpokenText } from '../shared/interview';
import { parseAiError } from './aiErrors';

export { cleanSpokenText };

export const VOICE_PERSONAS: VoicePersonaOption[] = [
  {
    id: 'mahnoor-pk',
    label: 'Mahnoor · HR voice (Pakistani English)',
    gender: 'female',
    accent: 'PK',
    geminiVoice: 'Kore',
    langPrefix: 'en-PK',
    pitch: 1.02,
    rate: 0.97,
  },
  {
    id: 'hamza-pk',
    label: 'Hamza · Technical voice (Pakistani English)',
    gender: 'male',
    accent: 'PK',
    geminiVoice: 'Puck',
    langPrefix: 'en-PK',
    pitch: 0.96,
    rate: 0.98,
  },
  {
    id: 'sana-pk',
    label: 'Sana · Warm voice (Pakistani English)',
    gender: 'female',
    accent: 'PK',
    geminiVoice: 'Zephyr',
    langPrefix: 'en-PK',
    pitch: 1.0,
    rate: 0.96,
  },
  {
    id: 'ali-pk',
    label: 'Ali · Calm voice (Pakistani English)',
    gender: 'male',
    accent: 'PK',
    geminiVoice: 'Charon',
    langPrefix: 'en-PK',
    pitch: 0.94,
    rate: 0.96,
  },
];

/* ------------------------------------------------------------------ */
/* Session control: stop must interrupt fetch, audio, and synthesis    */
/* ------------------------------------------------------------------ */

interface SpeechSession {
  stopped: boolean;
  abortFetch: (() => void) | null;
  wakeWaiter: (() => void) | null;
}

let activeSession: SpeechSession | null = null;
let activeAudioElement: HTMLAudioElement | null = null;

/**
 * Stops any ongoing neural audio, pending TTS request, or browser speech
 * synthesis immediately. The interrupted turn still receives its onEnd.
 */
export function stopInterviewerSpeech(): void {
  if (activeSession) {
    activeSession.stopped = true;
    activeSession.abortFetch?.();
    activeSession.wakeWaiter?.();
  }
  if (activeAudioElement) {
    activeAudioElement.pause();
    activeAudioElement.currentTime = 0;
    activeAudioElement = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

/** Resolves after `ms`, or immediately when the session is stopped. */
function waitOrStop(session: SpeechSession, ms: number): Promise<void> {
  if (session.stopped) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      session.wakeWaiter = null;
      resolve();
    }, ms);
    session.wakeWaiter = () => {
      window.clearTimeout(timer);
      session.wakeWaiter = null;
      resolve();
    };
  });
}

/* ------------------------------------------------------------------ */
/* Browser voice selection                                             */
/* ------------------------------------------------------------------ */

const FEMALE_HINTS = [
  'female', 'neerja', 'uzma', 'heera', 'priya', 'sonia', 'libby', 'aria',
  'jenny', 'zira', 'samantha', 'karen', 'serena', 'ava', 'google uk english female',
];
const MALE_HINTS = [
  'male', 'prabhat', 'asad', 'ravi', 'ryan', 'guy', 'christopher', 'daniel',
  'david', 'aaron', 'oliver', 'arthur', 'google uk english male',
];

/**
 * Picks the most natural installed voice for the persona, preferring
 * Pakistani English, then Indian English, then British English — the closest
 * matches to how English is spoken in Pakistan.
 */
function pickBestBrowserVoice(persona: VoicePersonaOption): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;

  const englishVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
  const pool = englishVoices.length > 0 ? englishVoices : voices;
  const targetHints = persona.gender === 'female' ? FEMALE_HINTS : MALE_HINTS;

  let bestVoice: SpeechSynthesisVoice | null = null;
  let bestScore = -Infinity;

  for (const voice of pool) {
    const nameLower = voice.name.toLowerCase();
    const langLower = voice.lang.toLowerCase().replace('_', '-');
    let score = 0;

    // Accent proximity to Pakistani English.
    if (langLower.startsWith('en-pk')) score += 60;
    else if (langLower.startsWith('en-in')) score += 45;
    else if (langLower.startsWith('en-gb')) score += 35;
    else if (langLower.startsWith('en')) score += 10;

    // Natural / neural voices over robotic system defaults.
    if (nameLower.includes('natural') || nameLower.includes('neural')) score += 45;
    if (nameLower.includes('online')) score += 30;
    if (nameLower.includes('google')) score += 32;
    if (nameLower.includes('premium') || nameLower.includes('enhanced')) score += 25;
    if (!voice.localService) score += 8;
    if (nameLower.includes('espeak')) score -= 60;

    if (targetHints.some((hint) => nameLower.includes(hint))) score += 25;

    if (score > bestScore) {
      bestScore = score;
      bestVoice = voice;
    }
  }

  return bestVoice;
}

/** Voices sometimes load asynchronously; wait briefly for them if needed. */
async function ensureVoicesLoaded(session: SpeechSession): Promise<void> {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  if (window.speechSynthesis.getVoices().length > 0) return;
  await new Promise<void>((resolve) => {
    const timer = window.setTimeout(resolve, 600);
    const onVoicesChanged = () => {
      window.clearTimeout(timer);
      window.speechSynthesis.removeEventListener('voiceschanged', onVoicesChanged);
      if (session.wakeWaiter === onVoicesChanged) session.wakeWaiter = null;
      resolve();
    };
    window.speechSynthesis.addEventListener('voiceschanged', onVoicesChanged);
    // A stop while waiting ends the wait immediately; the caller's
    // stopped check then ends the turn.
    session.wakeWaiter = onVoicesChanged;
    if (session.stopped) onVoicesChanged();
  });
}

/* ------------------------------------------------------------------ */
/* Sentence chunking                                                   */
/* ------------------------------------------------------------------ */

/**
 * Splits cleaned text into speakable sentences so the voice can breathe
 * naturally between a short reaction and the main question. Very long
 * sentences are split further at commas.
 */
function splitIntoNaturalChunks(text: string): string[] {
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  for (const sentence of sentences) {
    if (sentence.length <= 200) {
      chunks.push(sentence);
      continue;
    }
    let current = '';
    for (const part of sentence.split(/(?<=,)\s+/)) {
      if (current && current.length + part.length > 200) {
        chunks.push(current.trim());
        current = part;
      } else {
        current = current ? `${current} ${part}` : part;
      }
    }
    if (current.trim()) chunks.push(current.trim());
  }
  return chunks;
}

/* ------------------------------------------------------------------ */
/* Speaking                                                            */
/* ------------------------------------------------------------------ */

export async function speakInterviewerTurn(
  text: string,
  persona: VoicePersonaOption,
  callbacks?: {
    onStart?: () => void;
    onEnd?: () => void;
    /**
     * Structured AI error when server TTS failed and the browser voice is
     * being used instead. Callers should surface it at most once per session.
     */
    onAiError?: (error: AiErrorInfo) => void;
  }
): Promise<void> {
  // A new turn supersedes whatever is currently speaking.
  stopInterviewerSpeech();

  const session: SpeechSession = { stopped: false, abortFetch: null, wakeWaiter: null };
  activeSession = session;

  let started = false;
  let ended = false;
  const fireStart = () => {
    if (!started) {
      started = true;
      callbacks?.onStart?.();
    }
  };
  const fireEnd = () => {
    if (!ended) {
      ended = true;
      callbacks?.onEnd?.();
    }
  };

  try {
    const cleaned = cleanSpokenText(text);
    if (!cleaned) return;

    /* 1. Server Gemini TTS first, with cleaned text only. */
    let spokeWithNeural = false;
    try {
      const controller = new AbortController();
      session.abortFetch = () => controller.abort();
      const res = await fetch('/api/interview/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: cleaned, voiceName: persona.geminiVoice }),
        signal: controller.signal,
      });
      session.abortFetch = null;

      if (!session.stopped && res.ok) {
        const data = (await res.json()) as { audioBase64?: string };
        if (!session.stopped && data.audioBase64) {
          spokeWithNeural = await playNeuralAudio(session, data.audioBase64, fireStart);
        }
      } else if (!session.stopped) {
        // Structured AI error (e.g. key missing/quota): report the specific
        // reason, then fall back to the browser voice below.
        const data = await res.json().catch(() => null);
        const aiError = parseAiError(
          data,
          `AI voice request failed (server status ${res.status}); using the browser voice instead.`
        );
        if (aiError) callbacks?.onAiError?.(aiError);
      }
    } catch {
      // Network/abort/server error: fall through to browser speech below,
      // unless this turn was deliberately stopped.
      session.abortFetch = null;
    }

    if (spokeWithNeural || session.stopped) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    /* 2. Browser SpeechSynthesis with natural sentence pauses. */
    await ensureVoicesLoaded(session);
    if (session.stopped) return;

    const chunks = splitIntoNaturalChunks(cleaned);
    const chosenVoice = pickBestBrowserVoice(persona);

    for (let i = 0; i < chunks.length; i++) {
      if (session.stopped) break;

      await new Promise<void>((resolve) => {
        const utter = new SpeechSynthesisUtterance(chunks[i]);
        if (chosenVoice) {
          utter.voice = chosenVoice;
          utter.lang = chosenVoice.lang;
        } else {
          utter.lang = persona.langPrefix;
        }
        utter.pitch = persona.pitch;
        // The opening reaction is spoken a touch slower and warmer than
        // the question that follows it.
        utter.rate = i === 0 && chunks.length > 1 ? persona.rate - 0.03 : persona.rate;

        let settled = false;
        const settle = () => {
          if (!settled) {
            settled = true;
            session.wakeWaiter = null;
            resolve();
          }
        };
        utter.onstart = () => fireStart();
        utter.onend = settle;
        utter.onerror = settle;
        // stopInterviewerSpeech cancels synthesis, which does not fire
        // onend in every browser — wake the waiter directly as well.
        session.wakeWaiter = settle;

        fireStart();
        window.speechSynthesis.speak(utter);
      });

      if (!session.stopped && i < chunks.length - 1) {
        await waitOrStop(session, 220);
      }
    }
  } finally {
    if (activeSession === session) activeSession = null;
    fireEnd();
  }
}

/**
 * Plays Gemini TTS audio. Resolves true when playback finished (or was
 * stopped mid-playback), false when playback failed and the caller should
 * fall back to browser speech.
 */
function playNeuralAudio(
  session: SpeechSession,
  audioBase64: string,
  fireStart: () => void
): Promise<boolean> {
  return new Promise((resolve) => {
    const audio = new Audio(`data:audio/wav;base64,${audioBase64}`);
    activeAudioElement = audio;

    let settled = false;
    const settle = (played: boolean) => {
      if (!settled) {
        settled = true;
        session.wakeWaiter = null;
        if (activeAudioElement === audio) activeAudioElement = null;
        resolve(played);
      }
    };

    audio.onplay = () => fireStart();
    audio.onended = () => settle(true);
    audio.onerror = () => settle(false);
    // Stopping pauses the element without firing onended; wake directly.
    // A deliberate stop counts as handled — no browser-voice fallback.
    session.wakeWaiter = () => settle(true);

    audio.play().catch(() => settle(session.stopped));
  });
}
