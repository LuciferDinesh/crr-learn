import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerActor } from "@/lib/auth";
import { hasAnyRole } from "@/lib/rbac";
import { lmsStore } from "@/lib/lms-service";
import { getPrisma, isDatabaseConfigured } from "@/lib/db";
import { ensureFallbackStateLoaded, saveFallbackState } from "@/lib/fallback-state";
import { recordAuditEvent } from "@/lib/audit";

const settingsSchema = z.object({
  requireAdminApproval: z.boolean().optional(),
  videoProvider: z.enum(["CRR Native Stream", "Mux", "Cloudflare Stream"]).optional(),
  signedPlaybackTtlMinutes: z.number().int().min(1).max(120).optional(),
  retentionAcademicYears: z.number().int().min(1).max(15).optional(),
  certificateSignatory: z.string().trim().min(5).max(160).optional(),
});

export async function GET() {
  const actor = await getServerActor();
  if (!hasAnyRole(actor, ["COLLEGE_ADMIN", "SUPER_ADMIN"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  await ensureFallbackStateLoaded();

  if (isDatabaseConfigured()) {
    try {
      const row = await getPrisma().platformSetting.findUnique({ where: { id: "singleton" } });
      if (row) {
        return NextResponse.json({
          settings: {
            requireAdminApproval: row.requireAdminApproval,
            videoProvider: row.videoProvider,
            signedPlaybackTtlMinutes: row.signedPlaybackTtlMinutes,
            retentionAcademicYears: row.retentionAcademicYears,
            certificateSignatory: row.certificateSignatory,
          },
        });
      }
    } catch {
      // Fallback to store defaults
    }
  }

  return NextResponse.json({ settings: lmsStore.settings });
}

export async function PATCH(req: Request) {
  const requestId = crypto.randomUUID();
  const actor = await getServerActor();
  if (!hasAnyRole(actor, ["COLLEGE_ADMIN", "SUPER_ADMIN"])) {
    return NextResponse.json({ error: "Forbidden", requestId }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = settingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid settings payload", requestId }, { status: 400 });
  }

  await ensureFallbackStateLoaded(true);

  lmsStore.settings = { ...lmsStore.settings, ...parsed.data };

  if (isDatabaseConfigured()) {
    const saved = await getPrisma().platformSetting.upsert({
      where: { id: "singleton" },
      update: parsed.data,
      create: { id: "singleton", ...lmsStore.settings },
    });
    lmsStore.settings = {
      requireAdminApproval: saved.requireAdminApproval,
      videoProvider: saved.videoProvider as typeof lmsStore.settings.videoProvider,
      signedPlaybackTtlMinutes: saved.signedPlaybackTtlMinutes,
      retentionAcademicYears: saved.retentionAcademicYears,
      certificateSignatory: saved.certificateSignatory,
    };
  }

  recordAuditEvent({
    actorId: actor.userId,
    action: "PLATFORM_SETTINGS_UPDATED",
    resource: "Settings",
    outcome: "SUCCESS",
    requestId,
  });

  await saveFallbackState();

  return NextResponse.json({ requestId, settings: lmsStore.settings });
}
