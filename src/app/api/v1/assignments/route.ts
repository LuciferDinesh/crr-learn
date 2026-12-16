import { NextResponse } from "next/server";
import { getServerActor } from "@/lib/auth";
import { hasAnyRole } from "@/lib/rbac";
import { lmsStore } from "@/lib/lms-service";
import { getPrisma, isDatabaseConfigured } from "@/lib/db";
import { ensureFallbackStateLoaded } from "@/lib/fallback-state";

export async function GET() {
  const actor = await getServerActor();
  const isAdmin = hasAnyRole(actor, ["COLLEGE_ADMIN", "SUPER_ADMIN"]);
  const isTeacher = actor.roles.includes("TEACHER");
  const visibleCourseIds = new Set(
    isAdmin
      ? lmsStore.courses.map((c) => c.id)
      : isTeacher
        ? actor.assignedCourseIds
        : actor.enrolledCourseIds,
  );

  if (isDatabaseConfigured()) {
    const prisma = getPrisma();
    const rows = await prisma.submission.findMany({
      where: isAdmin
        ? undefined
        : isTeacher
          ? { assignment: { lesson: { section: { courseId: { in: actor.assignedCourseIds } } } } }
          : { userId: actor.userId },
      include: {
        user: true,
        assignment: { include: { lesson: { include: { section: true } } } },
      },
      orderBy: { submittedAt: "desc" },
    });
    const assignmentRows = await prisma.assignment.findMany({
      where: isAdmin ? undefined : { lesson: { section: { courseId: { in: [...visibleCourseIds] } } } },
      include: { lesson: { include: { section: true } } },
    });

    return NextResponse.json({
      items: rows.map((s) => ({
        id: s.id,
        assignmentId: s.assignmentId,
        courseId: s.assignment.lesson.section.courseId,
        userId: s.userId,
        studentName: s.user.fullName,
        rollNo: s.user.rollOrEmpId ?? "CRRE",
        fileName: s.objectKey.split("/").pop() ?? s.objectKey,
        receiptCode: s.receiptCode,
        version: s.version,
        status: s.status,
        score: s.score ?? undefined,
        maxMarks: s.assignment.maxMarks,
        feedback: s.feedback ?? undefined,
        submittedAt: s.submittedAt.toISOString(),
      })),
      assignments: assignmentRows.map((a) => ({
        id: a.id,
        courseId: a.lesson.section.courseId,
        title: a.title,
        instructions: a.instructions,
        allowedExts: a.allowedExts,
        maxSizeMb: a.maxSizeMb,
        maxMarks: a.maxMarks,
        dueAt: a.dueAt?.toLocaleDateString("en-GB") ?? "TBD",
        latePolicy: "10% penalty/day up to 48 hrs",
      })),
    });
  }

  await ensureFallbackStateLoaded(true);
  const assignments = lmsStore.assignments.filter((a) =>
    isAdmin ? true : visibleCourseIds.has(a.courseId),
  );
  if (isAdmin) {
    return NextResponse.json({ items: lmsStore.submissions, assignments });
  }
  if (isTeacher) {
    const items = lmsStore.submissions.filter((s) =>
      actor.assignedCourseIds.includes(s.courseId),
    );
    return NextResponse.json({ items, assignments });
  }
  const own = lmsStore.submissions.filter((s) => s.userId === actor.userId);
  return NextResponse.json({ items: own, assignments });
}
