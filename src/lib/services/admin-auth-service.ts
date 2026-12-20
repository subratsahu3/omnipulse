import crypto from "node:crypto";
import type { NextRequest } from "next/server";
import {
  hashPasswordScrypt,
  signAdminSessionToken,
  verifyAdminSessionToken,
  verifyPasswordScrypt,
} from "../crypto";
import { getDb } from "../db";

export const ADMIN_SESSION_COOKIE_NAME = "omnipulse_admin_session";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

// Seeded scrypt hash for initial administrator account ("Senku.exe"); zero plaintext in source
const DEFAULT_ADMIN_USERNAME = "Senku.exe";
const DEFAULT_ADMIN_SCRYPT_HASH =
  "274916896a357a5ea89c999ed2697d87:307c86977c25d62d4060ed56f95db0bbbe437791eae8ded9f00bd66bf9685710a00416c4672618950f3740243ef14ab09966a0c3445ef139ea67e279c2bc4519";

interface AdminUserRow {
  id: string;
  username: string;
  password_hash: string;
  role: string;
  session_version: number;
  created_at: string;
  updated_at: string;
}

const failedAttempts = new Map<
  string,
  { count: number; windowResetAt: number }
>();

export function ensureDefaultAdmin(): void {
  const db = getDb();
  const countRow = db
    .prepare("SELECT COUNT(*) as count FROM admin_users")
    .get() as { count: number } | undefined;

  if (countRow && countRow.count > 0) return;

  const username =
    process.env.OMNIPULSE_ADMIN_USERNAME?.trim() || DEFAULT_ADMIN_USERNAME;
  const passwordHash = process.env.OMNIPULSE_ADMIN_PASSWORD
    ? hashPasswordScrypt(process.env.OMNIPULSE_ADMIN_PASSWORD)
    : DEFAULT_ADMIN_SCRYPT_HASH;

  const now = new Date().toISOString();
  db.prepare(
    `
    INSERT OR IGNORE INTO admin_users (
      id, username, password_hash, role, session_version, created_at, updated_at
    ) VALUES (?, ?, ?, 'admin', 1, ?, ?)
  `,
  ).run(`adm_${crypto.randomBytes(6).toString("hex")}`, username, passwordHash, now, now);
}

export function clearAdminRateLimitsForTests(): void {
  failedAttempts.clear();
}

export function authenticateAdmin(params: {
  username: string;
  password: string;
  rateKey?: string;
}):
  | { ok: true; username: string; token: string }
  | { ok: false; status: number; error: string } {
  ensureDefaultAdmin();

  const rateKey = params.rateKey || "default";
  const nowMs = Date.now();
  const rec = failedAttempts.get(rateKey);
  if (rec && nowMs < rec.windowResetAt && rec.count >= 10) {
    return {
      ok: false,
      status: 429,
      error: "Too many sign-in attempts. Wait a few minutes before retrying.",
    };
  }
  if (rec && nowMs >= rec.windowResetAt) {
    failedAttempts.delete(rateKey);
  }

  const cleanUsername = params.username.trim();
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM admin_users WHERE username = ? LIMIT 1")
    .get(cleanUsername) as AdminUserRow | undefined;

  // Constant-style dummy check if username wasn't found so timing stays uniform
  const valid = row
    ? verifyPasswordScrypt(params.password, row.password_hash)
    : verifyPasswordScrypt(params.password, DEFAULT_ADMIN_SCRYPT_HASH) && false;

  if (!row || !valid) {
    const cur = failedAttempts.get(rateKey);
    if (!cur || nowMs >= cur.windowResetAt) {
      failedAttempts.set(rateKey, {
        count: 1,
        windowResetAt: nowMs + 10 * 60 * 1000,
      });
    } else {
      cur.count += 1;
    }
    return {
      ok: false,
      status: 401,
      error: "Invalid username or password",
    };
  }

  failedAttempts.delete(rateKey);

  // Rotate session_version on login (authn-session-hardening: fresh session on login)
  const nextVer = row.session_version + 1;
  db.prepare(
    "UPDATE admin_users SET session_version = ?, updated_at = ? WHERE id = ?",
  ).run(nextVer, new Date().toISOString(), row.id);

  const token = signAdminSessionToken({
    sub: row.id,
    username: row.username,
    role: "admin",
    ver: nextVer,
    iat: nowMs,
    exp: nowMs + SESSION_TTL_MS,
  });

  return {
    ok: true,
    username: row.username,
    token,
  };
}

export function verifyAdminSessionCookie(
  rawCookie: string | undefined | null,
): { authenticated: true; userId: string; username: string } | { authenticated: false; username: null } {
  ensureDefaultAdmin();
  const parsed = verifyAdminSessionToken(rawCookie);
  if (!parsed) {
    return { authenticated: false, username: null };
  }

  const db = getDb();
  const row = db
    .prepare(
      "SELECT id, username, session_version FROM admin_users WHERE id = ? LIMIT 1",
    )
    .get(parsed.sub) as
    | { id: string; username: string; session_version: number }
    | undefined;

  if (!row || row.session_version !== parsed.ver) {
    return { authenticated: false, username: null };
  }

  return {
    authenticated: true,
    userId: row.id,
    username: row.username,
  };
}

export function getAdminSessionFromRequest(req: NextRequest) {
  const rawCookie = req.cookies.get(ADMIN_SESSION_COOKIE_NAME)?.value;
  return verifyAdminSessionCookie(rawCookie);
}

export function revokeAdminSession(userId: string): void {
  const db = getDb();
  db.prepare(
    "UPDATE admin_users SET session_version = session_version + 1, updated_at = ? WHERE id = ?",
  ).run(new Date().toISOString(), userId);
}

export function changeAdminPassword(params: {
  userId: string;
  currentPassword: string;
  newPassword: string;
}):
  | { ok: true; username: string; token: string }
  | { ok: false; status: number; error: string } {
  if (!params.newPassword || params.newPassword.length < 8) {
    return {
      ok: false,
      status: 400,
      error: "New password must be at least 8 characters",
    };
  }
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM admin_users WHERE id = ? LIMIT 1")
    .get(params.userId) as AdminUserRow | undefined;

  if (!row || !verifyPasswordScrypt(params.currentPassword, row.password_hash)) {
    return {
      ok: false,
      status: 401,
      error: "Current password is incorrect",
    };
  }

  const nextHash = hashPasswordScrypt(params.newPassword);
  const nextVer = row.session_version + 1;
  const nowMs = Date.now();
  db.prepare(
    "UPDATE admin_users SET password_hash = ?, session_version = ?, updated_at = ? WHERE id = ?",
  ).run(nextHash, nextVer, new Date(nowMs).toISOString(), row.id);

  const token = signAdminSessionToken({
    sub: row.id,
    username: row.username,
    role: "admin",
    ver: nextVer,
    iat: nowMs,
    exp: nowMs + SESSION_TTL_MS,
  });

  return { ok: true, username: row.username, token };
}
