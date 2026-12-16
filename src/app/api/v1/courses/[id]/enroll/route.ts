import crypto from "crypto";
import { NextResponse } from "next/server";
import { getServerActor } from "@/lib/auth";
import { enrollUserRecord, getCourseRecord } from "@/lib/repository";
import { recordAuditEvent } from "@/lib/audit";

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = crypto.randomUUID();
  const actor = await getServerActor();
  if (!actor.userId) {
    return NextResponse.json({ error: "Unauthorized", requestId }, { status: 401 });
  }
  const { id: courseId } = await context.params;

  const course = await getCourseRecord(courseId);
  if (!course) {
    return NextResponse.json({ error: "Course not found", requestId }, { status: 404 });
  }
  if (course.status !== "PUBLISHED") {
    return NextResponse.json(
      { error: "Course is not open for enrollment", requestId },
      { status: 409 },
    );
  }

  const enrolledCourseIds = await enrollUserRecord(
    actor.userId,
    courseId,
    course.code,
    course.title,
  );

  recordAuditEvent({
    actorId: actor.userId,
    action: "COURSE_ENROLLED",
    resource: "CourseEnrollment",
    resourceId: courseId,
    outcome: "SUCCESS",
    requestId,
  });

  return NextResponse.json({
    requestId,
    enrolled: true,
    courseId,
    enrolledCourseIds,
  });
}
