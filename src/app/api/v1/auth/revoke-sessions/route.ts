import crypto from "crypto";
import { NextResponse } from "next/server";
import { getServerActor } from "@/lib/auth";
import { hasAnyRole } from "@/lib/rbac";
import { lmsStore } from "@/lib/lms-service";
import { getPrisma, isDatabaseConfigured } from "@/lib/db";
import { ensureFallbackStateLoaded, saveFallbackState } from "@/lib/fallback-state";
import { revokeSessionAsync } from "@/lib/session";
import { recordAuditEvent } from "@/lib/audit";

export async function POST(req: Request) {
  const requestId = crypto.randomUUID();
  const actor = await getServerActor();
  const body = (await req.json().catch(() => ({}))) as { userId?: string };

  const targetUserId = body.userId ?? actor.userId;
  if (
    targetUserId !== actor.userId &&
    !hasAnyRole(actor, ["COLLEGE_ADMIN", "SUPER_ADMIN"])
  ) {
    return NextResponse.json({ error: "Forbidden", requestId }, { status: 403 });
  }

  await ensureFallbackStateLoaded(true);

  let user = lmsStore.users.find((u) => u.id === targetUserId);
  if (!user && isDatabaseConfigured()) {
    try {
      const dbUser = await getPrisma().user.findUnique({ where: { id: targetUserId } });
      if (dbUser) {
        for (const cached of lmsStore.users) {
          if (cached.id === dbUser.id) {
            user = cached;
            break;
          }
        }
        recordAuditEvent({
          actorId: actor.userId,
          action: "SESSIONS_REVOKED",
          resource: "User",
          resourceId: dbUser.id,
          outcome: "SUCCESS",
          requestId,
          safeMeta: { revokedCount: 0 },
        });
        return NextResponse.json({ requestId, revokedCount: 0 });
      }
    } catch {
      // Fallback to store lookup below
    }
  }

  if (!user) {
    return NextResponse.json({ error: "User not found", requestId }, { status: 404 });
  }

  const count = user.activeSessionIds.length;
  for (const sid of user.activeSessionIds) {
    await revokeSessionAsync(sid);
  }
  user.activeSessionIds = [];
  await saveFallbackState();

  recordAuditEvent({
    actorId: actor.userId,
    action: "SESSIONS_REVOKED",
    resource: "User",
    resourceId: user.id,
    outcome: "SUCCESS",
    requestId,
    safeMeta: { revokedCount: count },
  });

  return NextResponse.json({ requestId, revokedCount: count });
}
