import { NextResponse } from "next/server";
import { getServerActor } from "@/lib/auth";
import { hasAnyRole } from "@/lib/rbac";
import { lmsStore } from "@/lib/lms-service";
import { getPrisma, isDatabaseConfigured } from "@/lib/db";

export async function GET() {
  const actor = await getServerActor();

  if (isDatabaseConfigured()) {
    const prisma = getPrisma();
    const isAdmin = hasAnyRole(actor, ["COLLEGE_ADMIN", "SUPER_ADMIN"]);
    const isTeacher = actor.roles.includes("TEACHER");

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
    });
  }

  if (hasAnyRole(actor, ["COLLEGE_ADMIN", "SUPER_ADMIN"])) {
    return NextResponse.json({ items: lmsStore.submissions });
  }
  if (actor.roles.includes("TEACHER")) {
    const items = lmsStore.submissions.filter((s) =>
      actor.assignedCourseIds.includes(s.courseId),
    );
    return NextResponse.json({ items });
  }
  const own = lmsStore.submissions.filter((s) => s.userId === actor.userId);
  return NextResponse.json({ items: own });
}
