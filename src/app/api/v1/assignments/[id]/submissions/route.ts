import crypto from "crypto";
import { NextResponse } from "next/server";
import { getServerActor } from "@/lib/auth";
import { canEditCourse, canViewCourseContent } from "@/lib/rbac";
import { assignmentGradeSchema, assignmentSubmitSchema } from "@/lib/validation";
import { lmsStore } from "@/lib/lms-service";
import { getPrisma, isDatabaseConfigured } from "@/lib/db";
import { getCourseRecord } from "@/lib/repository";
import { recordAuditEvent } from "@/lib/audit";
import { ensureFallbackStateLoaded, saveFallbackState } from "@/lib/fallback-state";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = crypto.randomUUID();
  const actor = await getServerActor();
  const { id: assignmentId } = await context.params;
  const body = await req.json().catch(() => null);
  const parsed = assignmentSubmitSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid submission payload", requestId, details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const course = await getCourseRecord(parsed.data.courseId);
  if (
    !course ||
    !canViewCourseContent(actor, {
      courseId: course.id,
      departmentCode: course.departmentCode,
      status: course.status,
      instructorIds: [course.instructorId],
    })
  ) {
    return NextResponse.json({ error: "Forbidden", requestId }, { status: 403 });
  }

  if (isDatabaseConfigured()) {
    const prisma = getPrisma();
    const asg = await prisma.assignment.findUnique({ where: { id: assignmentId } });
    if (!asg) {
      return NextResponse.json({ error: "Assignment not found", requestId }, { status: 404 });
    }
    const existingCount = await prisma.submission.count({
      where: { assignmentId, userId: actor.userId },
    });
    const receiptCode = `ASG-2026-${crypto.randomInt(1000, 9999)}`;
    const created = await prisma.submission.create({
      data: {
        assignmentId,
        userId: actor.userId,
        receiptCode,
        objectKey: `submissions/${course.id}/${actor.userId}/${parsed.data.fileName}`,
        version: existingCount + 1,
        status: "SUBMITTED",
      },
      include: { user: true },
    });

    recordAuditEvent({
      actorId: actor.userId,
      action: "ASSIGNMENT_SUBMITTED",
      resource: "Submission",
      resourceId: created.id,
      outcome: "SUCCESS",
      requestId,
    });

    return NextResponse.json(
      {
        requestId,
        submission: {
          id: created.id,
          assignmentId,
          courseId: course.id,
          userId: actor.userId,
          studentName: created.user.fullName,
          rollNo: created.user.rollOrEmpId ?? "CRRE",
          fileName: parsed.data.fileName,
          receiptCode: created.receiptCode,
          version: created.version,
          status: created.status,
          maxMarks: asg.maxMarks,
          submittedAt: created.submittedAt.toISOString(),
        },
      },
      { status: 201 },
    );
  }

  await ensureFallbackStateLoaded(true);
  const existingVersions = lmsStore.submissions.filter(
    (s) => s.assignmentId === assignmentId && s.userId === actor.userId,
  );
  const nextVersion = existingVersions.length + 1;
  const studentUser = lmsStore.users.find((u) => u.id === actor.userId);
  const assignmentMeta = lmsStore.assignments.find((a) => a.id === assignmentId);
  const rollFromName = /\(([^)]+)\)\s*$/.exec(actor.fullName)?.[1]?.trim();
  const submission = {
    id: `sub_${crypto.randomBytes(4).toString("hex")}`,
    assignmentId,
    courseId: course.id,
    userId: actor.userId,
    studentName: actor.fullName,
    rollNo: studentUser?.rollOrEmpId ?? actor.rollOrEmpId ?? rollFromName ?? "CRRE",
    fileName: parsed.data.fileName,
    receiptCode: `ASG-2026-${crypto.randomInt(1000, 9999)}`,
    version: nextVersion,
    status: "SUBMITTED" as const,
    maxMarks: assignmentMeta?.maxMarks ?? 25,
    submittedAt: new Date().toISOString(),
  };

  lmsStore.submissions.unshift(submission);
  await saveFallbackState();
  recordAuditEvent({
    actorId: actor.userId,
    action: "ASSIGNMENT_SUBMITTED",
    resource: "Submission",
    resourceId: submission.id,
    outcome: "SUCCESS",
    requestId,
  });

  return NextResponse.json({ requestId, submission }, { status: 201 });
}

export async function PATCH(req: Request) {
  const requestId = crypto.randomUUID();
  const actor = await getServerActor();
  const body = await req.json().catch(() => null);
  const parsed = assignmentGradeSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid grade payload", requestId, details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  if (isDatabaseConfigured()) {
    const prisma = getPrisma();
    const sub = await prisma.submission.findUnique({
      where: { id: parsed.data.submissionId },
      include: {
        assignment: {
          include: {
            lesson: {
              include: {
                section: {
                  include: { course: { include: { department: true, instructors: true } } },
                },
              },
            },
          },
        },
      },
    });
    if (!sub) {
      return NextResponse.json({ error: "Submission not found", requestId }, { status: 404 });
    }
    const course = sub.assignment.lesson.section.course;
    if (
      !canEditCourse(actor, {
        courseId: course.id,
        departmentCode: course.department.code,
        status: course.status,
        instructorIds: course.instructors.map((i) => i.userId),
      })
    ) {
      return NextResponse.json({ error: "Forbidden", requestId }, { status: 403 });
    }
    if (parsed.data.score > sub.assignment.maxMarks) {
      return NextResponse.json(
        { error: `Score cannot exceed maxMarks (${sub.assignment.maxMarks})`, requestId },
        { status: 400 },
      );
    }

    const updated = await prisma.submission.update({
      where: { id: sub.id },
      data: {
        score: parsed.data.score,
        feedback: parsed.data.feedback,
        status: "GRADED",
        gradedAt: new Date(),
      },
    });
    recordAuditEvent({
      actorId: actor.userId,
      action: "GRADE_RELEASED",
      resource: "Submission",
      resourceId: updated.id,
      outcome: "SUCCESS",
      requestId,
    });
    return NextResponse.json({ requestId, submission: updated });
  }

  await ensureFallbackStateLoaded(true);
  const submission = lmsStore.submissions.find((s) => s.id === parsed.data.submissionId);
  if (!submission) {
    return NextResponse.json({ error: "Submission not found", requestId }, { status: 404 });
  }

  const course = lmsStore.courses.find((c) => c.id === submission.courseId);
  if (
    !course ||
    !canEditCourse(actor, {
      courseId: course.id,
      departmentCode: course.departmentCode,
      status: course.status,
      instructorIds: [course.instructorId],
    })
  ) {
    return NextResponse.json({ error: "Forbidden", requestId }, { status: 403 });
  }

  if (parsed.data.score > submission.maxMarks) {
    return NextResponse.json(
      { error: `Score cannot exceed maxMarks (${submission.maxMarks})`, requestId },
      { status: 400 },
    );
  }

  submission.score = parsed.data.score;
  submission.feedback = parsed.data.feedback;
  submission.status = "GRADED";
  await saveFallbackState();

  recordAuditEvent({
    actorId: actor.userId,
    action: "GRADE_RELEASED",
    resource: "Submission",
    resourceId: submission.id,
    outcome: "SUCCESS",
    requestId,
  });

  return NextResponse.json({ requestId, submission });
}
