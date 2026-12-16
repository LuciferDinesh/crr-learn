import crypto from "crypto";
import { NextResponse } from "next/server";
import { getServerActor } from "@/lib/auth";
import { canReviewCourse } from "@/lib/rbac";
import { courseReviewSchema } from "@/lib/validation";
import { getCourseRecord, updateCourseStatusRecord } from "@/lib/repository";
import { recordAuditEvent } from "@/lib/audit";

export async function POST(req: Request) {
  const requestId = crypto.randomUUID();
  const actor = await getServerActor();
  const body = await req.json().catch(() => null);
  const parsed = courseReviewSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid review payload", requestId, details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const course = await getCourseRecord(parsed.data.courseId);
  if (!course) {
    return NextResponse.json({ error: "Course not found", requestId }, { status: 404 });
  }

  if (!canReviewCourse(actor, course.departmentCode)) {
    return NextResponse.json({ error: "Forbidden", requestId }, { status: 403 });
  }

  const nextStatus =
    parsed.data.decision === "APPROVE"
      ? "PUBLISHED"
      : parsed.data.decision === "REQUEST_CHANGES"
        ? "CHANGES_REQUESTED"
        : "DRAFT";

  await updateCourseStatusRecord(course.id, nextStatus, parsed.data.reason);

  recordAuditEvent({
    actorId: actor.userId,
    action: `COURSE_${parsed.data.decision}`,
    resource: "Course",
    resourceId: course.id,
    outcome: "SUCCESS",
    requestId,
    safeMeta: { department: course.departmentCode, newStatus: nextStatus },
  });

  return NextResponse.json({
    requestId,
    courseId: course.id,
    status: nextStatus,
    decision: parsed.data.decision,
    audited: true,
  });
}
