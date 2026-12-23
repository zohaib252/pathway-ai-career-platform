import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
// Node 22.5+/24 built-in SQLite: no native npm dependency to compile.
import { DatabaseSync } from 'node:sqlite';

export interface DbUser { id: number; name: string; email: string; passwordHash: string; createdAt: string; }

const dbPath = process.env.DATABASE_PATH || path.join(process.cwd(), 'data', 'pathway.sqlite');
if (dbPath !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
export const db = new DatabaseSync(dbPath);
db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS profiles (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  payload_json TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS resumes (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  builder_json TEXT NOT NULL,
  enhanced_json TEXT NOT NULL,
  target_job_title TEXT NOT NULL DEFAULT '',
  cvs_created_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS job_preferences (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  payload_json TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS saved_jobs (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  job_id TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, job_id)
);
CREATE TABLE IF NOT EXISTS interview_reports (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  report_id TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, report_id)
);
CREATE TABLE IF NOT EXISTS activities (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  PRIMARY KEY (user_id, item_id)
);
CREATE TABLE IF NOT EXISTS notifications (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  PRIMARY KEY (user_id, item_id)
);
CREATE TABLE IF NOT EXISTS workflow_state (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  completed_steps_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
-- v5: password reset tokens. Only the SHA-256 hash is stored, never the token.
CREATE TABLE IF NOT EXISTS password_resets (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
-- v5: profile picture bytes (validated PNG/JPEG/WebP, <= 1.5 MB).
CREATE TABLE IF NOT EXISTS profile_pictures (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  mime_type TEXT NOT NULL,
  data BLOB NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
-- v5: generic app state. Any top-level state field the typed tables do
-- not know about (cvVersions, analyzer results, settings, ...) is kept
-- here as JSON so new frontend state survives save/load without a
-- schema change. Backwards compatible: old rows simply have none.
CREATE TABLE IF NOT EXISTS app_state (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  payload_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
`);

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${hash}`;
}
export function verifyPassword(password: string, stored: string): boolean {
  const [kind, salt, expected] = String(stored || '').split(':');
  if (kind !== 'scrypt' || !salt || !expected) return false;
  const actual = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expected, 'hex');
  return actual.length === expectedBuf.length && crypto.timingSafeEqual(actual, expectedBuf);
}
function rowToUser(row: any): DbUser | null {
  return row ? { id: Number(row.id), name: row.name, email: row.email, passwordHash: row.password_hash, createdAt: row.created_at } : null;
}
export function createUser(name: string, email: string, password: string): DbUser {
  const info = db.prepare('INSERT INTO users (name,email,password_hash) VALUES (?,?,?)').run(name, email.toLowerCase(), hashPassword(password));
  return getUserById(Number(info.lastInsertRowid))!;
}
export function getUserByEmail(email: string): DbUser | null {
  return rowToUser(db.prepare('SELECT * FROM users WHERE email = ? COLLATE NOCASE').get(email.trim()));
}
export function getUserById(id: number): DbUser | null {
  return rowToUser(db.prepare('SELECT * FROM users WHERE id = ?').get(id));
}
export function createSession(userId: number): string {
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const expires = new Date(Date.now() + 1000 * 60 * 60 * 24 * 14).toISOString();
  db.prepare('INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,?)').run(tokenHash, userId, expires);
  return token;
}
export function getSessionUser(token: string | undefined): DbUser | null {
  if (!token) return null;
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const row: any = db.prepare('SELECT user_id, expires_at FROM sessions WHERE token_hash = ?').get(tokenHash);
  if (!row || new Date(row.expires_at).getTime() < Date.now()) return null;
  return getUserById(Number(row.user_id));
}
export function deleteSession(token: string | undefined): void {
  if (!token) return;
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
}
export function deleteUser(userId: number): void {
  db.prepare('DELETE FROM users WHERE id = ?').run(userId);
}
const parse = (value: unknown, fallback: any) => { try { return value ? JSON.parse(String(value)) : fallback; } catch { return fallback; } };
export function loadUserState(userId: number): any | null {
  const profile: any = db.prepare('SELECT payload_json FROM profiles WHERE user_id=?').get(userId);
  if (!profile) return null;
  const resume: any = db.prepare('SELECT * FROM resumes WHERE user_id=?').get(userId);
  const prefs: any = db.prepare('SELECT payload_json FROM job_preferences WHERE user_id=?').get(userId);
  const workflow: any = db.prepare('SELECT completed_steps_json FROM workflow_state WHERE user_id=?').get(userId);
  const list = (table: string) => (db.prepare(`SELECT payload_json FROM ${table} WHERE user_id=?`).all(userId) as any[]).map((r) => parse(r.payload_json, null)).filter(Boolean);
  const appState: any = db.prepare('SELECT payload_json FROM app_state WHERE user_id=?').get(userId);
  const extra = parse(appState?.payload_json, {});
  return {
    // Generic extra fields first; the typed fields below always win.
    ...(extra && typeof extra === 'object' && !Array.isArray(extra) ? extra : {}),
    user: parse(profile.payload_json, null),
    targetJobTitle: resume?.target_job_title || '',
    enhancedCV: parse(resume?.enhanced_json, null),
    builderData: parse(resume?.builder_json, null),
    cvsCreatedCount: Number(resume?.cvs_created_count || 0),
    preferences: parse(prefs?.payload_json, null),
    savedJobs: list('saved_jobs'),
    reports: list('interview_reports'),
    activities: list('activities'),
    notifications: list('notifications'),
    completedSteps: parse(workflow?.completed_steps_json, {}),
  };
}
export function saveUserState(userId: number, state: any): void {
  const tx = db.prepare('BEGIN'); tx.run();
  try {
    db.prepare(`INSERT INTO profiles(user_id,payload_json,updated_at) VALUES(?,?,CURRENT_TIMESTAMP)
      ON CONFLICT(user_id) DO UPDATE SET payload_json=excluded.payload_json, updated_at=CURRENT_TIMESTAMP`).run(userId, JSON.stringify(state.user || {}));
    db.prepare(`INSERT INTO resumes(user_id,builder_json,enhanced_json,target_job_title,cvs_created_count,updated_at) VALUES(?,?,?,?,?,CURRENT_TIMESTAMP)
      ON CONFLICT(user_id) DO UPDATE SET builder_json=excluded.builder_json, enhanced_json=excluded.enhanced_json,
      target_job_title=excluded.target_job_title, cvs_created_count=excluded.cvs_created_count, updated_at=CURRENT_TIMESTAMP`)
      .run(userId, JSON.stringify(state.builderData || {}), JSON.stringify(state.enhancedCV || {}), String(state.targetJobTitle || ''), Number(state.cvsCreatedCount || 0));
    db.prepare(`INSERT INTO job_preferences(user_id,payload_json,updated_at) VALUES(?,?,CURRENT_TIMESTAMP)
      ON CONFLICT(user_id) DO UPDATE SET payload_json=excluded.payload_json, updated_at=CURRENT_TIMESTAMP`).run(userId, JSON.stringify(state.preferences || {}));
    db.prepare(`INSERT INTO workflow_state(user_id,completed_steps_json,updated_at) VALUES(?,?,CURRENT_TIMESTAMP)
      ON CONFLICT(user_id) DO UPDATE SET completed_steps_json=excluded.completed_steps_json, updated_at=CURRENT_TIMESTAMP`).run(userId, JSON.stringify(state.completedSteps || {}));
    const replaceList = (table: string, idKey: string, items: any[]) => {
      db.prepare(`DELETE FROM ${table} WHERE user_id=?`).run(userId);
      const stmt = db.prepare(`INSERT INTO ${table}(user_id,${idKey},payload_json) VALUES(?,?,?)`);
      for (const item of Array.isArray(items) ? items.slice(0, 500) : []) {
        if (item && typeof item === 'object') stmt.run(userId, String(item.id || crypto.randomUUID()), JSON.stringify(item));
      }
    };
    db.prepare(`INSERT INTO app_state(user_id,payload_json,updated_at) VALUES(?,?,CURRENT_TIMESTAMP)
      ON CONFLICT(user_id) DO UPDATE SET payload_json=excluded.payload_json, updated_at=CURRENT_TIMESTAMP`)
      .run(userId, JSON.stringify(extractExtraState(state)));
    replaceList('saved_jobs', 'job_id', state.savedJobs);
    replaceList('interview_reports', 'report_id', state.reports);
    replaceList('activities', 'item_id', state.activities);
    replaceList('notifications', 'item_id', state.notifications);
    db.prepare('COMMIT').run();
  } catch (err) {
    try { db.prepare('ROLLBACK').run(); } catch {}
    throw err;
  }
}

// ---------------------------------------------------------------------------
// v5 additions: generic state, password reset, password change, pictures
// ---------------------------------------------------------------------------

/** Top-level state keys stored in the typed tables above. */
export const KNOWN_STATE_KEYS = [
  'user', 'targetJobTitle', 'enhancedCV', 'builderData', 'cvsCreatedCount',
  'preferences', 'savedJobs', 'reports', 'activities', 'notifications',
  'completedSteps',
] as const;

/**
 * Every top-level state field the typed tables do not handle
 * (e.g. cvVersions, analyzerHistory, settings). Persisted generically
 * in app_state so frontend state additions never silently disappear.
 */
export function extractExtraState(state: any): Record<string, unknown> {
  const extra: Record<string, unknown> = {};
  if (!state || typeof state !== 'object' || Array.isArray(state)) return extra;
  const known = new Set<string>(KNOWN_STATE_KEYS as readonly string[]);
  for (const [key, value] of Object.entries(state)) {
    if (!known.has(key) && value !== undefined) extra[key] = value;
  }
  return extra;
}

export function deleteAllSessions(userId: number): void {
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
}

/** Update a user's password; by default every session is invalidated. */
export function updateUserPassword(
  userId: number,
  newPassword: string,
  options: { deleteSessions?: boolean } = {},
): void {
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?')
    .run(hashPassword(newPassword), userId);
  if (options.deleteSessions !== false) deleteAllSessions(userId);
}

export const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;

/** SHA-256 hex of a reset token. Only this hash is ever stored. */
export function hashResetToken(token: string): string {
  return crypto.createHash('sha256').update(String(token || '')).digest('hex');
}

/** ISO expiry for a reset token issued at `now` (30 minutes). */
export function resetTokenExpiry(now: Date = new Date()): string {
  return new Date(now.getTime() + PASSWORD_RESET_TTL_MS).toISOString();
}

/** Pure expiry check, exported for tests. */
export function isResetTokenExpired(expiresAt: string, now: Date = new Date()): boolean {
  const at = new Date(expiresAt).getTime();
  return !Number.isFinite(at) || at <= now.getTime();
}

/**
 * Create a single-use password reset token for a user. Any previous
 * tokens for that user are invalidated. Returns the raw token (to be
 * emailed, or shown only in documented local dev mode) and its expiry;
 * the database stores only the token's SHA-256 hash.
 */
export function createPasswordReset(
  userId: number,
  now: Date = new Date(),
): { token: string; expiresAt: string } {
  const token = crypto.randomBytes(32).toString('base64url');
  const expiresAt = resetTokenExpiry(now);
  db.prepare('DELETE FROM password_resets WHERE user_id = ?').run(userId);
  db.prepare('INSERT INTO password_resets (token_hash,user_id,expires_at) VALUES (?,?,?)')
    .run(hashResetToken(token), userId, expiresAt);
  return { token, expiresAt };
}

/**
 * Consume a reset token: validates hash + expiry, sets the new
 * password, deletes the token (single-use) and every session.
 * Returns the user on success, null for an invalid/expired token.
 */
export function consumePasswordReset(
  token: string,
  newPassword: string,
  now: Date = new Date(),
): DbUser | null {
  if (!token) return null;
  const tokenHash = hashResetToken(token);
  const row: any = db.prepare(
    'SELECT user_id, expires_at FROM password_resets WHERE token_hash = ?',
  ).get(tokenHash);
  if (!row) return null;
  if (isResetTokenExpired(row.expires_at, now)) {
    db.prepare('DELETE FROM password_resets WHERE token_hash = ?').run(tokenHash);
    return null;
  }
  const userId = Number(row.user_id);
  db.prepare('DELETE FROM password_resets WHERE user_id = ?').run(userId);
  updateUserPassword(userId, newPassword, { deleteSessions: true });
  return getUserById(userId);
}

export const MAX_PROFILE_PICTURE_BYTES = Math.floor(1.5 * 1024 * 1024);

export type ProfilePictureParse =
  | { ok: true; mimeType: 'image/png' | 'image/jpeg' | 'image/webp'; data: Buffer }
  | { ok: false; error: string };

type PictureMime = 'image/png' | 'image/jpeg' | 'image/webp';
function sniffImageMime(data: Buffer): PictureMime | null {
  if (data.length >= 8
    && data[0] === 0x89 && data[1] === 0x50 && data[2] === 0x4e && data[3] === 0x47
    && data[4] === 0x0d && data[5] === 0x0a && data[6] === 0x1a && data[7] === 0x0a) {
    return 'image/png';
  }
  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) {
    return 'image/jpeg';
  }
  if (data.length >= 12
    && data.toString('ascii', 0, 4) === 'RIFF'
    && data.toString('ascii', 8, 12) === 'WEBP') {
    return 'image/webp';
  }
  return null;
}

/**
 * Validate a profile-picture data URL: declared type must be
 * PNG/JPEG/WebP, the file signature must match that type, and the
 * decoded size must be <= 1.5 MB. Exported for tests.
 */
export function parseProfilePictureDataUrl(dataUrl: unknown): ProfilePictureParse {
  const text = String(dataUrl || '');
  const match = text.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) {
    return { ok: false, error: 'Please upload a PNG, JPEG or WebP image.' };
  }
  const declared = match[1] as 'image/png' | 'image/jpeg' | 'image/webp';
  let data: Buffer;
  try {
    data = Buffer.from(match[2].replace(/\s/g, ''), 'base64');
  } catch {
    return { ok: false, error: 'That image could not be read. Please try another file.' };
  }
  if (!data.length) return { ok: false, error: 'That image file is empty.' };
  if (data.length > MAX_PROFILE_PICTURE_BYTES) {
    return { ok: false, error: 'Profile picture must be 1.5 MB or smaller.' };
  }
  const sniffed = sniffImageMime(data);
  if (!sniffed || sniffed !== declared) {
    return { ok: false, error: 'That file does not look like a valid PNG, JPEG or WebP image.' };
  }
  return { ok: true, mimeType: declared, data };
}

export function saveProfilePicture(userId: number, mimeType: string, data: Buffer): string {
  db.prepare(`INSERT INTO profile_pictures(user_id,mime_type,data,updated_at) VALUES(?,?,?,CURRENT_TIMESTAMP)
    ON CONFLICT(user_id) DO UPDATE SET mime_type=excluded.mime_type, data=excluded.data, updated_at=CURRENT_TIMESTAMP`)
    .run(userId, mimeType, data);
  const row: any = db.prepare('SELECT updated_at FROM profile_pictures WHERE user_id=?').get(userId);
  return String(row?.updated_at || new Date().toISOString());
}

export function getProfilePicture(
  userId: number,
): { mimeType: string; data: Buffer; updatedAt: string } | null {
  const row: any = db.prepare(
    'SELECT mime_type, data, updated_at FROM profile_pictures WHERE user_id=?',
  ).get(userId);
  if (!row) return null;
  return {
    mimeType: String(row.mime_type),
    data: Buffer.from(row.data),
    updatedAt: String(row.updated_at),
  };
}

export function deleteProfilePicture(userId: number): void {
  db.prepare('DELETE FROM profile_pictures WHERE user_id = ?').run(userId);
}
