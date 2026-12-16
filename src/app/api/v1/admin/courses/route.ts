import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerActor } from "@/lib/auth";
import { hasAnyRole } from "@/lib/rbac";
import { getCourseRecord, updateCourseStatusRecord } from "@/lib/repository";
import { recordAuditEvent } from "@/lib/audit";

const courseLifecycleSchema = z.object({
  courseId: z.string().min(1),
  status: z.enum(["PUBLISHED", "DRAFT", "ARCHIVED"]),
});

export async function PATCH(req: Request) {
  const requestId = crypto.randomUUID();
  const actor = await getServerActor();
  if (!hasAnyRole(actor, ["COLLEGE_ADMIN", "SUPER_ADMIN"])) {
    return NextResponse.json({ error: "Forbidden", requestId }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = courseLifecycleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid lifecycle payload", requestId }, { status: 400 });
  }

  const existing = await getCourseRecord(parsed.data.courseId);
  if (!existing) {
    return NextResponse.json({ error: "Course not found", requestId }, { status: 404 });
  }

  const course = await updateCourseStatusRecord(existing.id, parsed.data.status);
  recordAuditEvent({
    actorId: actor.userId,
    action: "COURSE_LIFECYCLE_UPDATED",
    resource: "Course",
    resourceId: existing.id,
    outcome: "SUCCESS",
    requestId,
    safeMeta: { status: parsed.data.status },
  });

  return NextResponse.json({ requestId, course: course ?? existing });
}
