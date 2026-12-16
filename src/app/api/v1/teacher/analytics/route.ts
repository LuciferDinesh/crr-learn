import { NextResponse } from "next/server";
import { getServerActor } from "@/lib/auth";
import { canEditCourse, hasAnyRole } from "@/lib/rbac";
import { calculateCourseCompletion, lmsStore } from "@/lib/lms-service";
import { getPrisma, isDatabaseConfigured } from "@/lib/db";
import { getCourseRecord } from "@/lib/repository";
import { ensureFallbackStateLoaded } from "@/lib/fallback-state";

export async function GET(req: Request) {
  const actor = await getServerActor();
  if (!hasAnyRole(actor, ["TEACHER", "COORDINATOR", "COLLEGE_ADMIN", "SUPER_ADMIN"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const courseId = searchParams.get("courseId") ?? "course-cs301";
  const course = await getCourseRecord(courseId);

  if (
    !course ||
    !canEditCourse(actor, {
      courseId: course.id,
      departmentCode: course.departmentCode,
      status: course.status,
      instructorIds: [course.instructorId],
    })
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (isDatabaseConfigured()) {
    const prisma = getPrisma();
    const enrollments = await prisma.courseEnrollment.findMany({
      where: { courseId: course.id, revokedAt: null },
      include: {
        user: {
          include: {
            department: true,
            courseStates: { where: { courseId: course.id } },
          },
        },
      },
    });
    const learners = enrollments.map((e) => ({
      userId: e.userId,
      fullName: e.user.fullName,
      rollNo: e.user.rollOrEmpId ?? "CRRE",
      departmentCode: e.user.department?.code ?? course.departmentCode,
      completionPercent: e.user.courseStates[0]?.percent ?? 0,
    }));

    const sections = await prisma.courseSection.findMany({
      where: { courseId: course.id },
      include: { lessons: { select: { id: true } } },
      orderBy: { position: "asc" },
    });

    const sectionStats = await Promise.all(
      sections.map(async (sec) => {
        const lessonIds = sec.lessons.map((l) => l.id);
        const completedTotal =
          lessonIds.length > 0 && enrollments.length > 0
            ? await prisma.lessonProgress.count({
                where: { lessonId: { in: lessonIds }, completed: true },
              })
            : 0;
        const denom = Math.max(1, lessonIds.length * Math.max(1, enrollments.length));
        return {
          sectionTitle: sec.title,
          lessonCount: lessonIds.length,
          completionRate: Math.min(100, Math.round((completedTotal / denom) * 100)),
        };
      }),
    );

    return NextResponse.json({
      courseId: course.id,
      courseCode: course.code,
      enrolledCount: enrollments.length,
      learners,
      sectionStats,
    });
  }

  await ensureFallbackStateLoaded();
  const learners = lmsStore.users
    .filter((u) => u.role === "STUDENT")
    .filter((u) => lmsStore.enrollments.get(u.id)?.has(course.id))
    .map((u) => ({
      userId: u.id,
      fullName: u.fullName,
      rollNo: u.rollOrEmpId,
      departmentCode: u.departmentCode,
      completionPercent: calculateCourseCompletion(u.id, course.id),
    }));

  const sectionStats = [...new Set(course.lessons.map((l) => l.sectionTitle))].map((sec) => {
    const lessons = course.lessons.filter((l) => l.sectionTitle === sec);
    const completed = lessons.filter((l) => l.completed).length;
    return {
      sectionTitle: sec,
      lessonCount: lessons.length,
      completionRate: lessons.length > 0 ? Math.round((completed / lessons.length) * 100) : 0,
    };
  });

  return NextResponse.json({
    courseId: course.id,
    courseCode: course.code,
    enrolledCount: course.enrolledCount,
    learners,
    sectionStats,
  });
}
