import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerActor } from "@/lib/auth";
import { hasAnyRole } from "@/lib/rbac";
import { lmsStore, registerClassSection } from "@/lib/lms-service";
import { ensureFallbackStateLoaded, saveFallbackState } from "@/lib/fallback-state";
import { recordAuditEvent } from "@/lib/audit";

const sectionSchema = z.object({
  name: z.string().trim().min(2).max(60),
});

export async function GET() {
  const actor = await getServerActor();
  if (!hasAnyRole(actor, ["COLLEGE_ADMIN", "SUPER_ADMIN", "TEACHER", "COORDINATOR"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  await ensureFallbackStateLoaded(true);
  for (const u of lmsStore.users) {
    if (u.classSection) registerClassSection(u.classSection);
  }
  return NextResponse.json({ items: [...lmsStore.sections] });
}

export async function POST(req: Request) {
  const requestId = crypto.randomUUID();
  const actor = await getServerActor();
  if (!hasAnyRole(actor, ["COLLEGE_ADMIN", "SUPER_ADMIN"])) {
    return NextResponse.json({ error: "Forbidden", requestId }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = sectionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Section name must be 2–60 characters.", requestId },
      { status: 400 },
    );
  }

  await ensureFallbackStateLoaded(true);
  const existing = lmsStore.sections.find(
    (s) => s.toLowerCase() === parsed.data.name.toLowerCase(),
  );
  if (existing) {
    return NextResponse.json({ requestId, section: existing, items: [...lmsStore.sections], existing: true });
  }

  registerClassSection(parsed.data.name);
  await saveFallbackState();

  recordAuditEvent({
    actorId: actor.userId,
    action: "CLASS_SECTION_CREATED",
    resource: "ClassSection",
    resourceId: parsed.data.name,
    outcome: "SUCCESS",
    requestId,
  });

  return NextResponse.json(
    { requestId, section: parsed.data.name, items: [...lmsStore.sections] },
    { status: 201 },
  );
}

export async function DELETE(req: Request) {
  const requestId = crypto.randomUUID();
  const actor = await getServerActor();
  if (!hasAnyRole(actor, ["COLLEGE_ADMIN", "SUPER_ADMIN"])) {
    return NextResponse.json({ error: "Forbidden", requestId }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = sectionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid section name.", requestId }, { status: 400 });
  }

  await ensureFallbackStateLoaded(true);
  const assignedStudents = lmsStore.users.filter(
    (u) => (u.classSection ?? "").toLowerCase() === parsed.data.name.toLowerCase(),
  );
  if (assignedStudents.length > 0) {
    return NextResponse.json(
      {
        error: `Cannot delete section "${parsed.data.name}" while ${assignedStudents.length} student(s) are assigned to it.`,
        requestId,
      },
      { status: 409 },
    );
  }

  lmsStore.sections = lmsStore.sections.filter(
    (s) => s.toLowerCase() !== parsed.data.name.toLowerCase(),
  );
  await saveFallbackState();

  recordAuditEvent({
    actorId: actor.userId,
    action: "CLASS_SECTION_DELETED",
    resource: "ClassSection",
    resourceId: parsed.data.name,
    outcome: "SUCCESS",
    requestId,
  });

  return NextResponse.json({ requestId, items: [...lmsStore.sections] });
}
