import { Database } from "bun:sqlite";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { normalizeProfile, type SearchProfile } from "./profile.ts";

const dbPath = process.env.JOB_ENGINE_DB_PATH || join(import.meta.dir, "data", process.env.JOB_ENGINE_LOCAL === "1" ? "profile.sqlite" : "accounts.sqlite");
mkdirSync(dirname(dbPath), { recursive: true });
const db = new Database(dbPath, { create: true });
db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
    recovery_hash TEXT NOT NULL, created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL, created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS sessions_user_id ON sessions(user_id);
  CREATE TABLE IF NOT EXISTS profiles (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    profile_json TEXT NOT NULL, updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS local_profile (
    id INTEGER PRIMARY KEY CHECK(id = 1), profile_json TEXT NOT NULL, updated_at TEXT NOT NULL
  );
`);

const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const validEmail = (value: unknown) => typeof value === "string" && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
const emailKey = (value: string) => value.trim().toLowerCase();
const validPassword = (value: unknown) => typeof value === "string" && value.length >= 12 && value.length <= 256;
const SESSION_AGE = 30 * 24 * 60 * 60;
const attempts = new Map<string, { count: number; until: number }>();

export function authAllowed(key: string, limit = 8) {
  const now = Date.now();
  if (attempts.size > 10000) for (const [id, value] of attempts) if (value.until < now) attempts.delete(id);
  const entry = attempts.get(key);
  if (!entry || entry.until < now) { attempts.set(key, { count: 1, until: now + 15 * 60_000 }); return true; }
  entry.count++;
  return entry.count <= limit;
}

export function secureCookie(request: Request) {
  return process.env.JOB_ENGINE_HTTPS === "1" || new URL(request.url).protocol === "https:";
}
function cookieName(request: Request) { return secureCookie(request) ? "__Host-coop_session" : "coop_session"; }
export function sessionCookie(request: Request, token: string, maxAge = SESSION_AGE) {
  return `${cookieName(request)}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secureCookie(request) ? "; Secure" : ""}`;
}
export function clearSessionCookie(request: Request) { return sessionCookie(request, "", 0); }

export type Account = { id: string; email: string };
export function currentAccount(request: Request): Account | null {
  const token = request.headers.get("cookie")?.split(";").map(part => part.trim())
    .find(part => part.startsWith(cookieName(request) + "="))?.slice(cookieName(request).length + 1);
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const row = db.query(`SELECT users.id, users.email FROM sessions JOIN users ON users.id=sessions.user_id
    WHERE sessions.token_hash=? AND sessions.expires_at>?`).get(digest(token), Date.now()) as Account | null;
  return row || null;
}
export function startSession(request: Request, userId: string) {
  const token = randomBytes(32).toString("hex");
  db.query("DELETE FROM sessions WHERE expires_at<=?").run(Date.now());
  db.query("INSERT INTO sessions (token_hash,user_id,expires_at,created_at) VALUES (?,?,?,?)")
    .run(digest(token), userId, Date.now() + SESSION_AGE * 1000, new Date().toISOString());
  return sessionCookie(request, token);
}
export function endSession(request: Request) {
  const token = request.headers.get("cookie")?.split(";").map(part => part.trim())
    .find(part => part.startsWith(cookieName(request) + "="))?.slice(cookieName(request).length + 1);
  if (token) db.query("DELETE FROM sessions WHERE token_hash=?").run(digest(token));
}
export function endAllSessions(userId: string) { db.query("DELETE FROM sessions WHERE user_id=?").run(userId); }

export async function createAccount(email: unknown, password: unknown) {
  if (!validEmail(email)) throw new Error("Enter a valid email address.");
  if (!validPassword(password)) throw new Error("Use a password of 12 to 256 characters.");
  const normalized = emailKey(email as string);
  if (db.query("SELECT id FROM users WHERE email=?").get(normalized)) throw new Error("An account with this email already exists.");
  const id = randomUUID();
  const recoveryCode = randomBytes(24).toString("hex");
  const passwordHash = await Bun.password.hash(password as string, { algorithm: "argon2id" });
  db.query("INSERT INTO users (id,email,password_hash,recovery_hash,created_at) VALUES (?,?,?,?,?)")
    .run(id, normalized, passwordHash, digest(recoveryCode), new Date().toISOString());
  return { account: { id, email: normalized }, recoveryCode };
}
export async function verifyAccount(email: unknown, password: unknown): Promise<Account | null> {
  if (!validEmail(email) || typeof password !== "string") return null;
  const row = db.query("SELECT id,email,password_hash FROM users WHERE email=?")
    .get(emailKey(email as string)) as (Account & { password_hash: string }) | null;
  if (!row || !await Bun.password.verify(password, row.password_hash)) return null;
  return { id: row.id, email: row.email };
}
export async function changePassword(userId: string, oldPassword: unknown, newPassword: unknown) {
  if (!validPassword(newPassword)) throw new Error("Use a new password of 12 to 256 characters.");
  const row = db.query("SELECT password_hash FROM users WHERE id=?").get(userId) as { password_hash: string } | null;
  if (!row || typeof oldPassword !== "string" || !await Bun.password.verify(oldPassword, row.password_hash)) throw new Error("Current password is incorrect.");
  const hash = await Bun.password.hash(newPassword as string, { algorithm: "argon2id" });
  db.query("UPDATE users SET password_hash=? WHERE id=?").run(hash, userId);
  endAllSessions(userId);
}
export async function recoverAccount(email: unknown, recoveryCode: unknown, newPassword: unknown) {
  if (!validPassword(newPassword)) throw new Error("Use a new password of 12 to 256 characters.");
  const row = validEmail(email) ? db.query("SELECT id,recovery_hash FROM users WHERE email=?")
    .get(emailKey(email as string)) as { id: string; recovery_hash: string } | null : null;
  if (!row || typeof recoveryCode !== "string" || !/^[a-f0-9]{48}$/.test(recoveryCode) || digest(recoveryCode) !== row.recovery_hash)
    throw new Error("Email or recovery code is incorrect.");
  const passwordHash = await Bun.password.hash(newPassword as string, { algorithm: "argon2id" });
  const newCode = randomBytes(24).toString("hex");
  db.query("UPDATE users SET password_hash=?,recovery_hash=? WHERE id=?").run(passwordHash, digest(newCode), row.id);
  endAllSessions(row.id);
  return { recoveryCode: newCode };
}
export async function rotateRecoveryCode(userId: string, password: unknown) {
  const row = db.query("SELECT password_hash FROM users WHERE id=?").get(userId) as { password_hash: string } | null;
  if (!row || typeof password !== "string" || !await Bun.password.verify(password, row.password_hash)) throw new Error("Password is incorrect.");
  const recoveryCode = randomBytes(24).toString("hex");
  db.query("UPDATE users SET recovery_hash=? WHERE id=?").run(digest(recoveryCode), userId);
  return { recoveryCode };
}
export function deleteAccount(userId: string) { db.query("DELETE FROM users WHERE id=?").run(userId); }

export function getProfile(userId: string): { profile: SearchProfile; updatedAt: string } | null {
  const row = db.query("SELECT profile_json,updated_at FROM profiles WHERE user_id=?")
    .get(userId) as { profile_json: string; updated_at: string } | null;
  return row ? { profile: normalizeProfile(JSON.parse(row.profile_json)), updatedAt: row.updated_at } : null;
}
export function putProfile(userId: string, input: Record<string, unknown>) {
  if (typeof input.location !== "string" || !input.location.trim()) throw new Error("Add a search location.");
  const profile = normalizeProfile(input);
  if (!profile.targetRoles.length) throw new Error("Add at least one role to explore.");
  const updatedAt = new Date().toISOString();
  db.query(`INSERT INTO profiles (user_id,profile_json,updated_at) VALUES (?,?,?)
    ON CONFLICT(user_id) DO UPDATE SET profile_json=excluded.profile_json,updated_at=excluded.updated_at`)
    .run(userId, JSON.stringify(profile), updatedAt);
  return { profile, updatedAt };
}

export function getLocalProfile(): { profile: SearchProfile; updatedAt: string } | null {
  const row = db.query("SELECT profile_json,updated_at FROM local_profile WHERE id=1")
    .get() as { profile_json: string; updated_at: string } | null;
  return row ? { profile: normalizeProfile(JSON.parse(row.profile_json)), updatedAt: row.updated_at } : null;
}

export function putLocalProfile(input: Record<string, unknown>) {
  if (typeof input.location !== "string" || !input.location.trim()) throw new Error("Add a search location.");
  const profile = normalizeProfile(input);
  if (!profile.targetRoles.length) throw new Error("Add at least one role to explore.");
  const updatedAt = new Date().toISOString();
  db.query(`INSERT INTO local_profile (id,profile_json,updated_at) VALUES (1,?,?)
    ON CONFLICT(id) DO UPDATE SET profile_json=excluded.profile_json,updated_at=excluded.updated_at`)
    .run(JSON.stringify(profile), updatedAt);
  return { profile, updatedAt };
}
