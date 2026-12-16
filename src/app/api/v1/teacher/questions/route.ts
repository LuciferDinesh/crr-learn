import crypto from "crypto";
import { NextResponse } from "next/server";
import { getServerActor } from "@/lib/auth";
import { canEditCourse, hasAnyRole } from "@/lib/rbac";
import { createQuestionSchema } from "@/lib/validation";
import { lmsStore } from "@/lib/lms-service";
import { getPrisma, isDatabaseConfigured } from "@/lib/db";
import { getCourseRecord } from "@/lib/repository";
import { ensureFallbackStateLoaded, saveFallbackState } from "@/lib/fallback-state";

async function ensureCourseQuiz(courseId: string) {
  const prisma = getPrisma();
  const existing = await prisma.quiz.findFirst({
    where: { lesson: { section: { courseId } } },
  });
  if (existing) return existing;

  let section = await prisma.courseSection.findFirst({
    where: { courseId },
    orderBy: { position: "asc" },
  });
  if (!section) {
    section = await prisma.courseSection.create({
      data: { courseId, title: "Assessments & Quizzes", position: 1 },
    });
  }
  const lessonCount = await prisma.lesson.count({ where: { sectionId: section.id } });
  const lesson = await prisma.lesson.create({
    data: {
      sectionId: section.id,
      title: "Course Assessment Quiz",
      type: "QUIZ",
      position: lessonCount + 1,
      durationS: 1200,
    },
  });
  return prisma.quiz.create({
    data: { lessonId: lesson.id, title: "Course Assessment Quiz" },
  });
}

export async function GET(req: Request) {
  const actor = await getServerActor();
  if (!hasAnyRole(actor, ["TEACHER", "COORDINATOR", "COLLEGE_ADMIN", "SUPER_ADMIN"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const { searchParams } = new URL(req.url);
  const courseId = searchParams.get("courseId");

  if (isDatabaseConfigured()) {
    const rows = await getPrisma().question.findMany({
      where: courseId ? { quiz: { lesson: { section: { courseId } } } } : undefined,
      include: {
        options: true,
        quiz: {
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
    const scopedRows = rows.filter((q) => {
      const c = q.quiz.lesson.section.course;
      return canEditCourse(actor, {
        courseId: c.id,
        departmentCode: c.department.code,
        status: c.status,
        instructorIds: c.instructors.map((i) => i.userId),
      });
    });
    return NextResponse.json({
      items: scopedRows.map((q) => ({
        id: q.id,
        courseId: q.quiz.lesson.section.courseId,
        prompt: q.prompt,
        type: q.type,
        marks: q.marks,
        options: q.options.map((o) => ({ id: o.id, label: o.label })),
        correctOptionIds: q.options.filter((o) => o.isCorrect).map((o) => o.id),
        correctText: q.correctText ?? undefined,
        explanation: q.explanation ?? "Reviewed by course faculty.",
      })),
    });
  }

  await ensureFallbackStateLoaded();
  const items = lmsStore.questionBank.filter((q) => {
    if (courseId && q.courseId !== courseId) return false;
    const crs = lmsStore.courses.find((c) => c.id === q.courseId);
    if (!crs) return false;
    return canEditCourse(actor, {
      courseId: crs.id,
      departmentCode: crs.departmentCode,
      status: crs.status,
      instructorIds: [crs.instructorId],
    });
  });
  return NextResponse.json({ items });
}

export async function POST(req: Request) {
  const requestId = crypto.randomUUID();
  const actor = await getServerActor();
  const body = await req.json().catch(() => null);
  const parsed = createQuestionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid question payload", requestId, details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const course = await getCourseRecord(parsed.data.courseId);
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

  if (isDatabaseConfigured()) {
    const prisma = getPrisma();
    const quiz = await ensureCourseQuiz(course.id);
    const created = await prisma.question.create({
      data: {
        quizId: quiz.id,
        prompt: parsed.data.prompt,
        type: parsed.data.type,
        marks: parsed.data.marks,
        correctText: parsed.data.correctText ?? null,
        explanation: parsed.data.explanation,
        options: {
          create: parsed.data.options.map((opt) => ({
            label: opt.label,
            isCorrect: parsed.data.correctOptionIds.includes(opt.id),
          })),
        },
      },
      include: { options: true },
    });
    return NextResponse.json(
      {
        requestId,
        question: {
          id: created.id,
          courseId: course.id,
          prompt: created.prompt,
          type: created.type,
          marks: created.marks,
          options: created.options.map((o) => ({ id: o.id, label: o.label })),
          correctOptionIds: created.options.filter((o) => o.isCorrect).map((o) => o.id),
          correctText: created.correctText ?? undefined,
          explanation: created.explanation ?? "",
        },
      },
      { status: 201 },
    );
  }

  await ensureFallbackStateLoaded(true);
  const question = {
    id: `q-${crypto.randomBytes(4).toString("hex")}`,
    ...parsed.data,
  };
  lmsStore.questionBank.push(question);

  const quiz = lmsStore.quizzes.find((qz) => qz.courseId === course.id);
  if (quiz) {
    quiz.questions.push(question);
  }
  await saveFallbackState();

  return NextResponse.json({ requestId, question }, { status: 201 });
}
