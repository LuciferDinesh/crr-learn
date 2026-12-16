import crypto from "crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { AUTH_SESSION_COOKIE, getServerActor } from "@/lib/auth";
import { revokeSessionAsync, verifySessionToken } from "@/lib/session";
import { saveFallbackState } from "@/lib/fallback-state";
import { recordAuditEvent } from "@/lib/audit";

export async function POST() {
  const requestId = crypto.randomUUID();
  const actor = await getServerActor();
  try {
    const store = await cookies();
    const token = store.get(AUTH_SESSION_COOKIE)?.value;
    if (token) {
      const payload = verifySessionToken(token);
      if (payload) {
        await revokeSessionAsync(payload.sid);
        await saveFallbackState();
      }
    }
  } catch {
    // Ignore cookie store errors outside request
  }

  recordAuditEvent({
    actorId: actor.userId,
    action: "AUTH_LOGOUT",
    resource: "Session",
    outcome: "SUCCESS",
    requestId,
  });

  const res = NextResponse.json({ ok: true, requestId });
  res.cookies.delete(AUTH_SESSION_COOKIE);
  return res;
}
