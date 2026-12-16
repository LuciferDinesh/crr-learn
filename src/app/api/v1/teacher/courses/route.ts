import crypto from "crypto";
import { NextResponse } from "next/server";
import { getServerActor } from "@/lib/auth";
import { canPublishCourse, hasAnyRole } from "@/lib/rbac";
import { createCourseSchema } from "@/lib/validation";
import {
  createCourseRecord,
  getCourseRecord,
  listManagedCoursesRecord,
  updateCourseStatusRecord,
} from "@/lib/repository";
import { recordAuditEvent } from "@/lib/audit";

export async function GET() {
  const actor = await getServerActor();
  if (!hasAnyRole(actor, ["TEACHER", "COORDINATOR", "COLLEGE_ADMIN", "SUPER_ADMIN"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const courses = await listManagedCoursesRecord(actor);
  return NextResponse.json({ items: courses });
}

export async function POST(req: Request) {
  const requestId = crypto.randomUUID();
  const actor = await getServerActor();
  if (!hasAnyRole(actor, ["TEACHER", "COORDINATOR", "COLLEGE_ADMIN", "SUPER_ADMIN"])) {
    return NextResponse.json({ error: "Forbidden", requestId }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = createCourseSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid course payload", requestId, details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const result = await createCourseRecord(actor, parsed.data);
  if (result.conflict) {
    return NextResponse.json(
      { error: `Course code ${parsed.data.code} already exists`, requestId },
      { status: 409 },
    );
  }
  if (!result.course) {
    return NextResponse.json({ error: "Department not found", requestId }, { status: 404 });
  }

  recordAuditEvent({
    actorId: actor.userId,
    action: "COURSE_CREATED",
    resource: "Course",
    resourceId: result.course.id,
    outcome: "SUCCESS",
    requestId,
  });

  return NextResponse.json({ requestId, course: result.course }, { status: 201 });
}

export async function PATCH(req: Request) {
  const requestId = crypto.randomUUID();
  const actor = await getServerActor();
  const body = (await req.json().catch(() => ({}))) as {
    courseId?: string;
    action?: "SUBMIT_FOR_REVIEW";
  };

  if (!body.courseId || body.action !== "SUBMIT_FOR_REVIEW") {
    return NextResponse.json({ error: "Invalid action", requestId }, { status: 400 });
  }

  const course = await getCourseRecord(body.courseId);
  if (!course) {
    return NextResponse.json({ error: "Course not found", requestId }, { status: 404 });
  }
  if (
    course.instructorId !== actor.userId &&
    !hasAnyRole(actor, ["COLLEGE_ADMIN", "SUPER_ADMIN"])
  ) {
    return NextResponse.json({ error: "Forbidden", requestId }, { status: 403 });
  }

  const videoStatuses = course.lessons
    .filter((l) => l.type === "VIDEO")
    .map((l) => l.videoStatus)
    .filter((s): s is "UPLOAD_PENDING" | "PROCESSING" | "READY" | "FAILED" => s !== "NA");

  const gate = canPublishCourse(videoStatuses);
  if (!gate.ok) {
    return NextResponse.json({ error: gate.reason, requestId }, { status: 409 });
  }

  const updated = await updateCourseStatusRecord(course.id, "IN_REVIEW");
  recordAuditEvent({
    actorId: actor.userId,
    action: "COURSE_SUBMITTED_FOR_REVIEW",
    resource: "Course",
    resourceId: course.id,
    outcome: "SUCCESS",
    requestId,
  });

  return NextResponse.json({ requestId, course: updated ?? course });
}
