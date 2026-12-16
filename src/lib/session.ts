import crypto from "crypto";
import type { Role } from "./rbac";
import { isRedisConfigured, upstashGet, upstashSetEx } from "./redis";

export interface SessionPayload {
  sid: string;
  userId: string;
  role: Role;
  exp: number;
}

const revokedSessionIds = new Set<string>();

const globalSecretHolder = globalThis as unknown as {
  __crrEphemeralAuthSecret?: string;
};

function getAuthSecret(): string {
  if (process.env.AUTH_SECRET && process.env.AUTH_SECRET.length >= 16) {
    return process.env.AUTH_SECRET;
  }
  if (process.env.NODE_ENV === "production") {
    // Derive an instance-consistent cryptographic secret from private Blob credentials if AUTH_SECRET wasn't explicitly set,
    // or generate a CSPRNG secret so public repository placeholders are NEVER accepted in production.
    if (process.env.BLOB_READ_WRITE_TOKEN) {
      return crypto
        .createHmac("sha256", process.env.BLOB_READ_WRITE_TOKEN)
        .update("crr-learn-auth-session-key-v1")
        .digest("hex");
    }
    if (!globalSecretHolder.__crrEphemeralAuthSecret) {
      globalSecretHolder.__crrEphemeralAuthSecret = crypto.randomBytes(32).toString("hex");
    }
    return globalSecretHolder.__crrEphemeralAuthSecret;
  }
  return "crr-learn-dev-auth-secret-local-only";
}

export function signSessionToken(userId: string, role: Role, ttlSeconds = 86400): {
  token: string;
  sid: string;
  expiresAt: string;
} {
  const sid = `sess_${crypto.randomBytes(8).toString("hex")}`;
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload: SessionPayload = { sid, userId, role, exp };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getAuthSecret())
    .update(encoded)
    .digest("base64url");
  return {
    token: `${encoded}.${sig}`,
    sid,
    expiresAt: new Date(exp * 1000).toISOString(),
  };
}

export function verifySessionToken(token: string): SessionPayload | null {
  const [encoded, sig] = token.split(".");
  if (!encoded || !sig) return null;
  const expected = crypto
    .createHmac("sha256", getAuthSecret())
    .update(encoded)
    .digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length === 0 || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as SessionPayload;
    if (!parsed.sid || !parsed.userId || !parsed.exp) return null;
    if (Date.now() / 1000 > parsed.exp) return null;
    if (revokedSessionIds.has(parsed.sid)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function revokeSessionById(sid: string): void {
  revokedSessionIds.add(sid);
}

export function isSessionRevoked(sid: string): boolean {
  return revokedSessionIds.has(sid);
}

export function exportRevokedSessionIds(): string[] {
  return [...revokedSessionIds];
}

export function mergeRevokedSessionIds(ids: string[]): void {
  for (const id of ids) {
    if (id) revokedSessionIds.add(id);
  }
}

export async function revokeSessionAsync(sid: string, ttlSeconds = 86400): Promise<void> {
  revokedSessionIds.add(sid);
  if (isRedisConfigured()) {
    await upstashSetEx(`revoked_sess:${sid}`, ttlSeconds, "1");
  }
}

export async function isSessionRevokedAsync(sid: string): Promise<boolean> {
  if (revokedSessionIds.has(sid)) return true;
  if (isRedisConfigured()) {
    const hit = await upstashGet(`revoked_sess:${sid}`);
    if (hit === "1") {
      revokedSessionIds.add(sid);
      return true;
    }
  }
  return false;
}
