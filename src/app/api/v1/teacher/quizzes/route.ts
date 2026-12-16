import crypto from "crypto";
import { NextResponse } from "next/server";
import { getServerActor } from "@/lib/auth";
import { canEditCourse, hasAnyRole } from "@/lib/rbac";
import { createQuizSchema } from "@/lib/validation";
import { lmsStore } from "@/lib/lms-service";
import { getPrisma, isDatabaseConfigured } from "@/lib/db";
import { getCourseRecord } from "@/lib/repository";
import { ensureFallbackStateLoaded, saveFallbackState } from "@/lib/fallback-state";

export async function GET() {
  const actor = await getServerActor();
  if (!hasAnyRole(actor, ["TEACHER", "COORDINATOR", "COLLEGE_ADMIN", "SUPER_ADMIN"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (isDatabaseConfigured()) {
    const rows = await getPrisma().quiz.findMany({
      include: {
        lesson: {
          include: {
            section: {
              include: { course: { include: { department: true, instructors: true } } },
            },
          },
        },
        questions: { include: { options: true } },
      },
    });
    const scopedRows = rows.filter((q) => {
      const c = q.lesson.section.course;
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
        courseId: q.lesson.section.courseId,
        title: q.title,
        durationMin: q.durationMin,
        maxAttempts: q.maxAttempts,
        passPercent: q.passPercent,
        shuffle: q.shuffle,
        releaseResults: q.releaseResults,
        questions: q.questions.map((qn) => ({
          id: qn.id,
          courseId: q.lesson.section.courseId,
          prompt: qn.prompt,
          type: qn.type,
          marks: qn.marks,
          options: qn.options.map((o) => ({ id: o.id, label: o.label })),
          correctOptionIds: qn.options.filter((o) => o.isCorrect).map((o) => o.id),
          correctText: qn.correctText ?? undefined,
          explanation: qn.explanation ?? "",
        })),
      })),
    });
  }

  await ensureFallbackStateLoaded();
  const items = lmsStore.quizzes.filter((q) => {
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
  const parsed = createQuizSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid quiz payload", requestId, details: parsed.error.flatten() },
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
    let section = await prisma.courseSection.findFirst({
      where: { courseId: course.id },
      orderBy: { position: "asc" },
    });
    if (!section) {
      section = await prisma.courseSection.create({
        data: { courseId: course.id, title: "Assessments", position: 1 },
      });
    }
    const lessonCount = await prisma.lesson.count({ where: { sectionId: section.id } });
    const lesson = await prisma.lesson.create({
      data: {
        sectionId: section.id,
        title: parsed.data.title,
        type: "QUIZ",
        position: lessonCount + 1,
        durationS: parsed.data.durationMin * 60,
      },
    });
    const created = await prisma.quiz.create({
      data: {
        lessonId: lesson.id,
        title: parsed.data.title,
        durationMin: parsed.data.durationMin,
        maxAttempts: parsed.data.maxAttempts,
        passPercent: parsed.data.passPercent,
        shuffle: parsed.data.shuffle,
        releaseResults: parsed.data.releaseResults,
      },
    });
    return NextResponse.json(
      {
        requestId,
        quiz: {
          id: created.id,
          courseId: course.id,
          title: created.title,
          durationMin: created.durationMin,
          maxAttempts: created.maxAttempts,
          passPercent: created.passPercent,
          questions: [],
        },
      },
      { status: 201 },
    );
  }

  await ensureFallbackStateLoaded(true);
  const quiz = {
    id: `quiz-${crypto.randomBytes(4).toString("hex")}`,
    ...parsed.data,
    questions: lmsStore.questionBank.filter((q) => q.courseId === course.id),
  };
  lmsStore.quizzes.push(quiz);
  await saveFallbackState();
  return NextResponse.json({ requestId, quiz }, { status: 201 });
}
