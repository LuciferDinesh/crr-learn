/**
 * Lightweight Upstash Redis REST adapter for Vercel serverless functions.
 * Requires UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN (provisioned via
 * `vercel integration add upstash`), falling back safely when unconfigured.
 */
export function isRedisConfigured(): boolean {
  return Boolean(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);
}

export async function upstashPipeline(
  commands: Array<Array<string | number>>,
): Promise<Array<{ result?: unknown; error?: string }> | null> {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;

  try {
    const res = await fetch(`${url.replace(/\/$/, "")}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(commands),
      cache: "no-store",
    });
    if (!res.ok) return null;
    return (await res.json()) as Array<{ result?: unknown; error?: string }>;
  } catch {
    return null;
  }
}

export async function upstashGet(key: string): Promise<string | null> {
  const res = await upstashPipeline([["GET", key]]);
  const value = res?.[0]?.result;
  return typeof value === "string" ? value : null;
}

export async function upstashSetEx(key: string, seconds: number, value: string): Promise<boolean> {
  const res = await upstashPipeline([["SETEX", key, seconds, value]]);
  return Boolean(res && res[0]?.result === "OK");
}
