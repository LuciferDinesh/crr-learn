import { NextResponse } from "next/server";
import { getServerActor } from "@/lib/auth";
import { canViewCourseContent } from "@/lib/rbac";
import { lmsStore } from "@/lib/lms-service";
import { getPrisma, isDatabaseConfigured } from "@/lib/db";
import { ensureFallbackStateLoaded } from "@/lib/fallback-state";

export async function GET(req: Request) {
  const actor = await getServerActor();
  const { searchParams } = new URL(req.url);
  const courseId = searchParams.get("courseId");

  if (isDatabaseConfigured()) {
    const rows = await getPrisma().quiz.findMany({
      where: courseId ? { lesson: { section: { courseId } } } : undefined,
      include: {
        lesson: {
          include: {
            section: {
              include: {
                course: {
                  include: { department: true, instructors: true },
                },
              },
            },
          },
        },
        questions: { include: { options: true } },
      },
    });

    const visible = rows
      .filter((q) => {
        const c = q.lesson.section.course;
        return canViewCourseContent(actor, {
          courseId: c.id,
          departmentCode: c.department.code,
          status: c.status,
          instructorIds: c.instructors.map((i) => i.userId),
        });
      })
      .map((q) => ({
        id: q.id,
        courseId: q.lesson.section.courseId,
        title: q.title,
        durationMin: q.durationMin,
        maxAttempts: q.maxAttempts,
        passPercent: q.passPercent,
        // Never leak answer keys to client
        questions: q.questions.map((question) => ({
          id: question.id,
          prompt: question.prompt,
          type: question.type,
          marks: question.marks,
          options: question.options.map((o) => ({ id: o.id, label: o.label })),
        })),
      }));

    return NextResponse.json({ items: visible });
  }

  await ensureFallbackStateLoaded(true);
  const visibleQuizzes = lmsStore.quizzes
    .filter((q) => !courseId || q.courseId === courseId)
    .filter((q) => {
      const course = lmsStore.courses.find((c) => c.id === q.courseId);
      if (!course) return false;
      return canViewCourseContent(actor, {
        courseId: course.id,
        departmentCode: course.departmentCode,
        status: course.status,
        instructorIds: [course.instructorId],
      });
    })
    .map((q) => ({
      id: q.id,
      courseId: q.courseId,
      title: q.title,
      durationMin: q.durationMin,
      maxAttempts: q.maxAttempts,
      passPercent: q.passPercent,
      questions: q.questions.map((question) => ({
        id: question.id,
        prompt: question.prompt,
        type: question.type,
        marks: question.marks,
        options: question.options,
      })),
    }));

  return NextResponse.json({ items: visibleQuizzes });
}
