/**
 * Structured AI (Gemini) error diagnosis — pure helpers, no side effects.
 *
 * Importing this module never starts the server, so tests can import it
 * directly:
 *
 *   import { classifyAiError, isPlaceholderGeminiApiKey } from './server/aiErrors';
 *
 * Contract returned to the browser for every AI failure:
 *   { error, code, aiStatus, action, fallback: true }
 *
 * - `error`  : short, simple-English message (easy for Roman-Urdu speakers).
 * - `code`   : one of AiErrorCode below — branch on this, not on `error`.
 * - `aiStatus`: short status word ('missing' | 'invalid' | 'quota' |
 *               'model-unavailable' | 'network' | 'unknown'). The health
 *               endpoint uses 'configured' | 'missing' from the same family.
 * - `action` : the concrete next step for the user.
 * - `fallback: true` : the client may offer its offline/local fallback.
 *
 * The raw upstream error and the API key are NEVER included in these
 * objects; the server logs only the sanitised code/aiStatus category.
 */

export type AiErrorCode =
  | 'AI_KEY_MISSING'
  | 'AI_KEY_INVALID'
  | 'AI_QUOTA'
  | 'AI_MODEL_UNAVAILABLE'
  | 'AI_NETWORK'
  | 'AI_UNKNOWN';

export type AiStatus =
  | 'missing'
  | 'invalid'
  | 'quota'
  | 'model-unavailable'
  | 'network'
  | 'unknown';

export interface AiErrorInfo {
  code: AiErrorCode;
  aiStatus: AiStatus;
  /** HTTP status the server should respond with. */
  httpStatus: number;
  /** User-friendly message (simple English). */
  error: string;
  /** Concrete next action for the user. */
  action: string;
  fallback: true;
}

/** Exact JSON body shape sent to the browser. */
export interface AiErrorResponseBody {
  error: string;
  code: AiErrorCode;
  aiStatus: AiStatus;
  action: string;
  fallback: true;
}

const RESTART_STEP =
  'save the file, restart the server (press Ctrl+C in the terminal, then run npm run dev again), then press Retry.';

const ERROR_CATALOGUE: Record<AiErrorCode, Omit<AiErrorInfo, 'code' | 'fallback'>> = {
  AI_KEY_MISSING: {
    aiStatus: 'missing',
    httpStatus: 503,
    error:
      'AI is not set up yet. GEMINI_API_KEY is missing, or the .env file still has a placeholder value instead of a real key.',
    action: `Add GEMINI_API_KEY in the .env file in the project root (the same folder as package.json), ${RESTART_STEP}`,
  },
  AI_KEY_INVALID: {
    aiStatus: 'invalid',
    httpStatus: 503,
    error:
      'AI key was not accepted. GEMINI_API_KEY may be wrong, expired, copied incompletely, or not allowed for this Google project.',
    action: `Create or copy the correct key from Google AI Studio, paste it as GEMINI_API_KEY in the .env file in the project root, ${RESTART_STEP} Never share your key with anyone.`,
  },
  AI_QUOTA: {
    aiStatus: 'quota',
    httpStatus: 429,
    error:
      'AI limit is finished for now (quota or rate limit). Yeh aap ke jawab ki ghalti nahi hai — the free AI limit is used up.',
    action:
      'Wait a little and press Retry. If this keeps happening, check your quota or billing in Google AI Studio, or use a key that still has quota left.',
  },
  AI_MODEL_UNAVAILABLE: {
    aiStatus: 'model-unavailable',
    httpStatus: 503,
    error:
      'The AI model is not available for this key or region right now, so AI could not answer.',
    action:
      'Press Retry after some time. If it keeps happening, check in Google AI Studio which Gemini models your key can use. Meanwhile you can continue with offline practice where it is offered.',
  },
  AI_NETWORK: {
    aiStatus: 'network',
    httpStatus: 502,
    error:
      'AI tak connection nahi ban saka. It looks like an internet or network problem between the server and Google.',
    action:
      'Check your internet connection, then press Retry. If you are on a VPN or office/college network, try without it or on another network.',
  },
  AI_UNKNOWN: {
    aiStatus: 'unknown',
    httpStatus: 502,
    error: 'AI se jawab nahi aya. Something went wrong on the AI side, and the exact reason is not clear.',
    action:
      'Press Retry once. If it keeps failing, restart the server (Ctrl+C, then npm run dev) and check that GEMINI_API_KEY in .env is correct and still has quota.',
  },
};

function makeInfo(code: AiErrorCode): AiErrorInfo {
  return { code, fallback: true, ...ERROR_CATALOGUE[code] };
}

/** Error info for a missing/placeholder key (no upstream call was made). */
export function missingAiKeyError(): AiErrorInfo {
  return makeInfo('AI_KEY_MISSING');
}

/** Convert internal info to the exact JSON body sent to the browser. */
export function toAiErrorResponseBody(info: AiErrorInfo): AiErrorResponseBody {
  return {
    error: info.error,
    code: info.code,
    aiStatus: info.aiStatus,
    action: info.action,
    fallback: true,
  };
}

/**
 * True when the configured key is absent or an obvious placeholder, e.g.
 * '', 'MY_GEMINI_API_KEY', 'your_gemini_api_key_here', '<your-key>',
 * 'replace_with_your_key', 'xxxxxxxx'. Real keys are never matched:
 * they contain no spaces/underscores-as-words and none of these markers.
 */
export function isPlaceholderGeminiApiKey(value: unknown): boolean {
  if (typeof value !== 'string') return true;
  const key = value.trim().replace(/^["']|["']$/g, '').trim();
  if (!key) return true;
  const lower = key.toLowerCase();
  if (
    lower === 'my_gemini_api_key' ||
    lower === 'your_gemini_api_key_here' ||
    lower === 'your_gemini_api_key' ||
    lower === 'gemini_api_key' ||
    lower === 'api_key' ||
    lower === 'placeholder' ||
    lower === 'todo' ||
    lower === 'changeme' ||
    lower === 'change-me'
  ) {
    return true;
  }
  return (
    /^<[^>]+>$/.test(key) || // <paste-key-here>
    /^x{3,}$/i.test(key) || // xxxxxxxx
    /placeholder/.test(lower) ||
    /(^|[-_ ])(your|my)[-_ ]?(gemini[-_ ]?)?api[-_ ]?key/.test(lower) ||
    /replace[-_ ]?with/.test(lower) ||
    /^(insert|enter|paste|add)[-_ ]/.test(lower) ||
    /_here$/.test(lower) ||
    /example/.test(lower) ||
    /\s/.test(key) // a real key never contains spaces
  );
}

/** 'configured' when a non-placeholder key is present, else 'missing'. */
export function geminiKeyStatus(value: unknown): 'configured' | 'missing' {
  return isPlaceholderGeminiApiKey(value) ? 'missing' : 'configured';
}

// ---- Upstream error inspection (classification only; never sent out) ----

function collectStatus(err: unknown, depth = 0): number | null {
  if (!err || typeof err !== 'object' || depth > 3) return null;
  const e = err as Record<string, unknown>;
  for (const field of ['status', 'statusCode', 'httpStatus']) {
    const n = Number(e[field]);
    if (Number.isInteger(n) && n >= 100 && n <= 599) return n;
  }
  // Some SDKs put a numeric HTTP status in `code`; string codes are handled
  // via the message text instead.
  const codeNum = Number(e.code);
  if (Number.isInteger(codeNum) && codeNum >= 100 && codeNum <= 599) return codeNum;
  return (
    collectStatus(e.response, depth + 1) ??
    collectStatus(e.error, depth + 1) ??
    collectStatus(e.cause, depth + 1)
  );
}

function collectText(err: unknown, depth = 0): string {
  if (err == null || depth > 3) return '';
  if (typeof err === 'string') return err;
  if (typeof err !== 'object') return String(err);
  const e = err as Record<string, unknown>;
  const parts: string[] = [];
  for (const field of ['name', 'code', 'statusText', 'message']) {
    if (typeof e[field] === 'string') parts.push(e[field] as string);
  }
  parts.push(collectText(e.error, depth + 1));
  parts.push(collectText(e.cause, depth + 1));
  // Last resort for plain objects (e.g. { error: { status: 'RESOURCE_EXHAUSTED' } }).
  if (!parts.join(' ').trim()) {
    try {
      parts.push(JSON.stringify(err).slice(0, 2000));
    } catch {
      /* circular etc. — ignore */
    }
  }
  return parts.join(' ');
}

/**
 * Classify any upstream Gemini/fetch failure into the structured contract.
 *
 * Rules (first match wins):
 * - quota:  HTTP 429, or quota / resource-exhausted / rate-limit wording
 * - model:  HTTP 404, or model not-found / not-supported wording
 * - key:    HTTP 401/403, HTTP 400 with key/permission wording, or
 *           "API key not valid" / permission-denied wording at any status
 * - missing: explicit missing-key wording (GEMINI_API_KEY not set, etc.)
 * - network: fetch/network/timeout/DNS/socket wording or codes
 *           (ECONNRESET, ENOTFOUND, ETIMEDOUT, ...)
 * - otherwise AI_UNKNOWN
 */
export function classifyAiError(err: unknown): AiErrorInfo {
  const status = collectStatus(err);
  const text = collectText(err).toLowerCase();

  if (
    status === 429 ||
    /resource[_ ]?exhausted|quota|rate[_ ]?limit|too many requests/.test(text)
  ) {
    return makeInfo('AI_QUOTA');
  }

  if (
    status === 404 ||
    /model[^.]{0,60}(not found|not supported|unavailable|does not exist)|not found[^.]{0,60}model|unsupported model|model_not_found|no longer available/.test(
      text
    )
  ) {
    return makeInfo('AI_MODEL_UNAVAILABLE');
  }

  if (
    /api[_ ]?key[^.]{0,40}(not valid|invalid|expired|missing|not set|not configured)|invalid[^.]{0,20}api[_ ]?key|api_key_invalid|permission[_ ]?denied|unauthenticated|unauthorized|forbidden/.test(
      text
    ) ||
    status === 401 ||
    status === 403 ||
    (status === 400 && /api[_ ]?key|permission|auth|credential/.test(text))
  ) {
    // A "missing/not set" key wording is a setup problem, not a bad key.
    if (/api[_ ]?key[^.]{0,40}(missing|not set|not configured)|gemini_api_key[^.]{0,40}(missing|not set|not configured|placeholder)/.test(text)) {
      return makeInfo('AI_KEY_MISSING');
    }
    return makeInfo('AI_KEY_INVALID');
  }

  if (
    /gemini_api_key[^.]{0,40}(missing|not set|not configured|placeholder)|ai (is )?not configured|no api key/.test(
      text
    )
  ) {
    return makeInfo('AI_KEY_MISSING');
  }

  if (
    /fetch failed|network|timed? ?out|timeout|econnreset|econnrefused|enotfound|eai_again|etimedout|socket hang up|dns|getaddrinfo|connection (reset|refused|closed|error)|aborterror|the operation was aborted/.test(
      text
    )
  ) {
    return makeInfo('AI_NETWORK');
  }

  return makeInfo('AI_UNKNOWN');
}
