import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerActor } from "@/lib/auth";
import { hasAnyRole } from "@/lib/rbac";
import { deptCodeEnum } from "@/lib/validation";
import { cohortEnrollRecord, getCourseRecord } from "@/lib/repository";
import { recordAuditEvent } from "@/lib/audit";

const cohortEnrollSchema = z.object({
  courseId: z.string().min(1),
  departmentCode: z.union([deptCodeEnum, z.literal("ALL")]).default("ALL"),
  classSection: z.string().trim().min(1).max(60).optional(),
  enrollmentType: z.enum(["MANDATORY", "SELF"]).default("MANDATORY"),
});

export async function POST(req: Request) {
  const requestId = crypto.randomUUID();
  const actor = await getServerActor();
  if (!hasAnyRole(actor, ["COLLEGE_ADMIN", "SUPER_ADMIN"])) {
    return NextResponse.json({ error: "Forbidden", requestId }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = cohortEnrollSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid cohort enrollment payload", requestId, details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const course = await getCourseRecord(parsed.data.courseId);
  if (!course || course.status !== "PUBLISHED") {
    return NextResponse.json(
      { error: "Published course not found", requestId },
      { status: 404 },
    );
  }

  const enrolledCount = await cohortEnrollRecord(
    course.id,
    parsed.data.departmentCode,
    parsed.data.enrollmentType,
    parsed.data.classSection,
  );

  recordAuditEvent({
    actorId: actor.userId,
    action: "COHORT_ENROLLED",
    resource: "CourseEnrollment",
    resourceId: course.id,
    outcome: "SUCCESS",
    requestId,
    safeMeta: {
      departmentCode: parsed.data.departmentCode,
      ...(parsed.data.classSection ? { classSection: parsed.data.classSection } : {}),
      enrollmentType: parsed.data.enrollmentType,
      affectedStudents: enrolledCount,
    },
  });

  return NextResponse.json({
    requestId,
    courseId: course.id,
    departmentCode: parsed.data.departmentCode,
    classSection: parsed.data.classSection,
    enrolledStudents: enrolledCount,
  });
}
