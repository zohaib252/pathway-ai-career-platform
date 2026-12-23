/**
 * Structured AI error handling shared by the interview, report and CV flows.
 *
 * Server contract for AI failures:
 *   { error, code, aiStatus, action, fallback }
 * with code one of AI_KEY_MISSING / AI_KEY_INVALID / AI_QUOTA /
 * AI_MODEL_UNAVAILABLE / AI_NETWORK / AI_UNKNOWN.
 *
 * Everything here is defensive: older servers (plain `{ error }`), non-JSON
 * bodies and network failures all normalise to an AiErrorInfo with a specific
 * reason and a concrete next action, so the UI never has to fall back to a
 * generic "AI unavailable" message.
 */

import type { AiErrorCode, AiErrorInfo } from '../types';

export const AI_ERROR_CODES: AiErrorCode[] = [
  'AI_KEY_MISSING',
  'AI_KEY_INVALID',
  'AI_QUOTA',
  'AI_MODEL_UNAVAILABLE',
  'AI_NETWORK',
  'AI_UNKNOWN',
];

/** Short headline per code, used in banners/toasts before the server detail. */
export const AI_ERROR_HEADLINES: Record<AiErrorCode, string> = {
  AI_KEY_MISSING: 'AI key missing',
  AI_KEY_INVALID: 'AI key invalid',
  AI_QUOTA: 'AI quota reached',
  AI_MODEL_UNAVAILABLE: 'AI model unavailable',
  AI_NETWORK: 'Could not reach the AI service',
  AI_UNKNOWN: 'AI request failed',
};

/**
 * Sensible default action per code, used only when the server did not send
 * its own `action`. Key fixes always mention restarting the server, because
 * the key is read from the server environment at startup.
 */
const DEFAULT_ACTIONS: Record<AiErrorCode, string> = {
  AI_KEY_MISSING:
    'Add GEMINI_API_KEY to the server .env file, then restart the server. Until then, offline practice still works, but there is no AI feedback.',
  AI_KEY_INVALID:
    'Check that GEMINI_API_KEY in the server .env file is a valid, active key, then restart the server.',
  AI_QUOTA:
    'The AI quota for this key is used up for now. Wait for the quota to reset or use a key with available quota, then try again.',
  AI_MODEL_UNAVAILABLE:
    'The configured AI model is not available for this key. Check the model setting on the server, then restart the server and try again.',
  AI_NETWORK:
    'Check that the Pathway server is running and your connection is working, then try again.',
  AI_UNKNOWN: 'Try again in a moment. If it keeps failing, check the server logs for the AI error.',
};

const DEFAULT_MESSAGES: Record<AiErrorCode, string> = {
  AI_KEY_MISSING: 'No Gemini API key is configured on the server.',
  AI_KEY_INVALID: 'The Gemini API key configured on the server was rejected.',
  AI_QUOTA: 'The Gemini API quota for this key has been reached.',
  AI_MODEL_UNAVAILABLE: 'The configured Gemini model is unavailable for this key.',
  AI_NETWORK: 'The request to the AI service failed over the network.',
  AI_UNKNOWN: 'The AI service returned an unexpected error.',
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function cleanString(value: unknown, maxLen = 600): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLen) : '';
}

export function isAiErrorCode(value: unknown): value is AiErrorCode {
  return typeof value === 'string' && (AI_ERROR_CODES as string[]).includes(value);
}

/**
 * Normalise any server payload into an AiErrorInfo, or null when the payload
 * carries no error at all (so success bodies pass through untouched).
 * `fallbackMessage` is used when the body has no usable `error` text.
 */
export function parseAiError(payload: unknown, fallbackMessage?: string): AiErrorInfo | null {
  const record = asRecord(payload);
  // Some endpoints may nest the error: { error: { code, message, action } }.
  const nested = asRecord(record.error);
  const source = Object.keys(nested).length > 0 ? { ...record, ...nested } : record;

  const rawCode = source.code ?? source.errorCode;
  const code: AiErrorCode = isAiErrorCode(rawCode) ? rawCode : 'AI_UNKNOWN';
  const message =
    cleanString(source.error) ||
    cleanString(source.message) ||
    cleanString(source.detail) ||
    '';
  const hasErrorSignal =
    isAiErrorCode(rawCode) || Boolean(message) || cleanString(source.action) !== '';
  if (!hasErrorSignal && !fallbackMessage) return null;

  const fallbackRaw = source.fallback;
  return {
    code,
    message: message || fallbackMessage || DEFAULT_MESSAGES[code],
    action: cleanString(source.action) || DEFAULT_ACTIONS[code],
    aiStatus: cleanString(source.aiStatus, 60) || undefined,
    fallback:
      typeof fallbackRaw === 'boolean'
        ? fallbackRaw
        : fallbackRaw != null && fallbackRaw !== false
          ? true
          : undefined,
    at: new Date().toISOString(),
  };
}

/** AiErrorInfo for a fetch that never got a usable response (offline/server down). */
export function networkAiError(detail?: string): AiErrorInfo {
  return {
    code: 'AI_NETWORK',
    message: detail?.trim() || DEFAULT_MESSAGES.AI_NETWORK,
    action: DEFAULT_ACTIONS.AI_NETWORK,
    fallback: true,
    at: new Date().toISOString(),
  };
}

/** One-line "Headline — reason. Action" text for toasts and activity logs. */
export function describeAiError(info: AiErrorInfo): string {
  const headline = AI_ERROR_HEADLINES[info.code];
  const reason = info.message.trim();
  const action = info.action.trim();
  const withPeriod = (text: string) => (/[.!?]$/.test(text) ? text : `${text}.`);
  const details: string[] = [];
  if (reason && reason.toLowerCase() !== headline.toLowerCase()) details.push(withPeriod(reason));
  if (action) details.push(withPeriod(action));
  return details.length ? `${headline}: ${details.join(' ')}` : headline;
}

/**
 * Read a fetch Response body as JSON without throwing, returning both the
 * parsed payload and (when present) the structured AI error inside it.
 */
export async function readJsonWithAiError(
  response: Response,
  fallbackMessage?: string
): Promise<{ data: Record<string, unknown>; aiError: AiErrorInfo | null }> {
  const data = asRecord(await response.json().catch(() => null));
  const aiError = parseAiError(
    data,
    response.ok ? undefined : fallbackMessage || `The server responded with status ${response.status}.`
  );
  return { data, aiError };
}
