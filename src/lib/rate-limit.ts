import { isRedisConfigured, upstashPipeline } from "./redis";

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Sliding-window in-memory rate limiter (used synchronously and as local fallback).
 */
export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
): RateLimitResult {
  const now = Date.now();
  const current = buckets.get(key);

  if (!current || now >= current.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return {
      allowed: true,
      remaining: Math.max(0, limit - 1),
      retryAfterSeconds: Math.ceil(windowMs / 1000),
    };
  }

  if (current.count >= limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((current.resetAt - now) / 1000)),
    };
  }

  current.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, limit - current.count),
    retryAfterSeconds: Math.max(1, Math.ceil((current.resetAt - now) / 1000)),
  };
}

/**
 * Distributed rate limiter backed by Upstash Redis REST API on Vercel,
 * seamlessly falling back to local memory when Redis env vars are absent.
 */
export async function checkRateLimitAsync(
  key: string,
  limit: number,
  windowMs: number,
): Promise<RateLimitResult> {
  if (!isRedisConfigured()) {
    return checkRateLimit(key, limit, windowMs);
  }

  const redisKey = `rl:${key}`;
  const res = await upstashPipeline([
    ["INCR", redisKey],
    ["PTTL", redisKey],
  ]);

  const count = Number(res?.[0]?.result ?? 0);
  const pttl = Number(res?.[1]?.result ?? -1);

  if (!count) {
    return checkRateLimit(key, limit, windowMs);
  }

  if (pttl < 0) {
    await upstashPipeline([["PEXPIRE", redisKey, windowMs]]);
  }

  const remainingMs = pttl > 0 ? pttl : windowMs;
  const retryAfterSeconds = Math.max(1, Math.ceil(remainingMs / 1000));

  return {
    allowed: count <= limit,
    remaining: Math.max(0, limit - count),
    retryAfterSeconds,
  };
}

export function resetRateLimiterForTests(): void {
  buckets.clear();
}
