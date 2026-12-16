import crypto from "crypto";

export interface SignedPlaybackToken {
  token: string;
  expiresAt: string;
  hlsUrl: string;
}

export interface SignedUploadTokenPayload {
  assetId: string;
  lessonId: string;
  courseId: string;
  exp: number;
}

const globalVideoSecretHolder = globalThis as unknown as {
  __crrEphemeralVideoSecret?: string;
};

export function getVideoSigningSecret(): string {
  if (process.env.VIDEO_SIGNING_PRIVATE_KEY && process.env.VIDEO_SIGNING_PRIVATE_KEY.length >= 16) {
    return process.env.VIDEO_SIGNING_PRIVATE_KEY;
  }
  if (process.env.AUTH_SECRET && process.env.AUTH_SECRET.length >= 16) {
    return crypto
      .createHmac("sha256", process.env.AUTH_SECRET)
      .update("crr-native-video-signing-v1")
      .digest("hex");
  }
  if (process.env.NODE_ENV === "production") {
    if (process.env.BLOB_READ_WRITE_TOKEN) {
      return crypto
        .createHmac("sha256", process.env.BLOB_READ_WRITE_TOKEN)
        .update("crr-native-video-signing-v1")
        .digest("hex");
    }
    if (!globalVideoSecretHolder.__crrEphemeralVideoSecret) {
      globalVideoSecretHolder.__crrEphemeralVideoSecret = crypto.randomBytes(32).toString("hex");
    }
    return globalVideoSecretHolder.__crrEphemeralVideoSecret;
  }
  return "crr-native-video-dev-signing-secret-local-only";
}

/**
 * Verifies an HMAC-SHA256 webhook signature using constant-time comparison.
 */
export function verifyWebhookSignature(
  rawBody: string,
  providedHexSignature: string,
  secret: string,
): boolean {
  if (!secret || !providedHexSignature) return false;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(rawBody, "utf8")
    .digest("hex");
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(providedHexSignature.trim().toLowerCase(), "hex");
  if (a.length === 0 || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Generates a short-lived signed playback authorization URL pointing to the
 * self-hosted CRR Native Video range-streaming endpoint (no Mux/Cloudflare needed).
 */
export function issueShortLivedPlaybackToken(
  playbackId: string,
  userId: string,
  signingSecret: string,
  ttlSeconds = 900,
): SignedPlaybackToken {
  const expUnix = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = `${playbackId}:${userId}:${expUnix}`;
  const sig = crypto
    .createHmac("sha256", signingSecret)
    .update(payload)
    .digest("base64url");
  const token = `${expUnix}.${sig}`;
  return {
    token,
    expiresAt: new Date(expUnix * 1000).toISOString(),
    hlsUrl: `/api/v1/video/media/${encodeURIComponent(playbackId)}?token=${encodeURIComponent(token)}&uid=${encodeURIComponent(userId)}`,
  };
}

export function verifyPlaybackToken(
  playbackId: string,
  userId: string,
  token: string,
  signingSecret: string,
): boolean {
  const [expRaw, sig] = token.split(".");
  if (!expRaw || !sig) return false;
  const expUnix = Number(expRaw);
  if (!Number.isFinite(expUnix) || Date.now() / 1000 > expUnix) return false;

  const expected = crypto
    .createHmac("sha256", signingSecret)
    .update(`${playbackId}:${userId}:${expUnix}`)
    .digest("base64url");

  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  return a.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function signUploadToken(
  assetId: string,
  lessonId: string,
  courseId: string,
  signingSecret: string,
  ttlSeconds = 900,
): string {
  const payload: SignedUploadTokenPayload = {
    assetId,
    lessonId,
    courseId,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", signingSecret)
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyUploadToken(
  assetId: string,
  token: string,
  signingSecret: string,
): SignedUploadTokenPayload | null {
  const [encoded, sig] = token.split(".");
  if (!encoded || !sig) return null;
  const expected = crypto
    .createHmac("sha256", signingSecret)
    .update(encoded)
    .digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length === 0 || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8"),
    ) as SignedUploadTokenPayload;
    if (
      parsed.assetId !== assetId ||
      !parsed.lessonId ||
      !parsed.courseId ||
      Date.now() / 1000 > parsed.exp
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
