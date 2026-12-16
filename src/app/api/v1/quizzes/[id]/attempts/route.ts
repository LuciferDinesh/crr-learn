import crypto from "crypto";
import { NextResponse } from "next/server";
import { getServerActor } from "@/lib/auth";
import { canViewCourseContent } from "@/lib/rbac";
import { quizSubmitSchema } from "@/lib/validation";
import { lmsStore } from "@/lib/lms-service";
import { getPrisma, isDatabaseConfigured } from "@/lib/db";
import { recordAuditEvent } from "@/lib/audit";
import { ensureFallbackStateLoaded, saveFallbackState } from "@/lib/fallback-state";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = crypto.randomUUID();
  const actor = await getServerActor();
  const { id: quizId } = await context.params;

  const body = await req.json().catch(() => ({}));
  const action = (body as { action?: string }).action;

  if (isDatabaseConfigured()) {
    const prisma = getPrisma();
    const quiz = await prisma.quiz.findUnique({
      where: { id: quizId },
      include: {
        lesson: {
          include: {
            section: {
              include: {
                course: { include: { department: true, instructors: true } },
              },
            },
          },
        },
        questions: { include: { options: true } },
      },
    });
    if (!quiz) {
      return NextResponse.json({ error: "Quiz not found", requestId }, { status: 404 });
    }
    const course = quiz.lesson.section.course;
    if (
      !canViewCourseContent(actor, {
        courseId: course.id,
        departmentCode: course.department.code,
        status: course.status,
        instructorIds: course.instructors.map((i) => i.userId),
      })
    ) {
      return NextResponse.json({ error: "Forbidden", requestId }, { status: 403 });
    }

    if (action === "START") {
      const priorCount = await prisma.quizAttempt.count({
        where: { quizId: quiz.id, userId: actor.userId },
      });
      if (priorCount >= quiz.maxAttempts) {
        return NextResponse.json(
          { error: `Maximum ${quiz.maxAttempts} attempt(s) reached`, requestId },
          { status: 409 },
        );
      }
      const now = Date.now();
      const maxScore = quiz.questions.reduce((acc, q) => acc + q.marks, 0);
      const created = await prisma.quizAttempt.create({
        data: {
          quizId: quiz.id,
          userId: actor.userId,
          attemptNum: priorCount + 1,
          expiresAt: new Date(now + quiz.durationMin * 60 * 1000),
          maxScore,
        },
      });
      return NextResponse.json({
        requestId,
        attempt: {
          id: created.id,
          quizId: created.quizId,
          userId: created.userId,
          attemptNum: created.attemptNum,
          startedAt: created.startedAt.getTime(),
          expiresAt: created.expiresAt.getTime(),
          maxScore: created.maxScore ?? maxScore,
        },
      });
    }

    const parsed = quizSubmitSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid quiz submission", requestId, details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const attempt = await prisma.quizAttempt.findUnique({
      where: { id: parsed.data.attemptId },
    });
    if (!attempt || attempt.quizId !== quiz.id || attempt.userId !== actor.userId) {
      return NextResponse.json({ error: "Attempt not found", requestId }, { status: 404 });
    }
    if (attempt.submittedAt) {
      return NextResponse.json({ requestId, idempotent: true, attempt });
    }
    if (Date.now() > attempt.expiresAt.getTime() + 15_000) {
      return NextResponse.json({ error: "Quiz attempt deadline expired", requestId }, { status: 409 });
    }

    let totalScore = 0;
    const maxScore = attempt.maxScore ?? quiz.questions.reduce((acc, q) => acc + q.marks, 0);
    const gradedAnswers = quiz.questions.map((question) => {
      const submitted = parsed.data.answers.find((a) => a.questionId === question.id);
      let awarded = 0;
      if (question.type === "SHORT_ANSWER" && question.correctText) {
        const normalized = (submitted?.shortText ?? "").replace(/\s+/g, "").toLowerCase();
        const target = question.correctText.replace(/\s+/g, "").toLowerCase();
        if (normalized && normalized === target) awarded = question.marks;
      } else if (question.type !== "DESCRIPTIVE") {
        const selected = [...(submitted?.selectedOptionIds ?? [])].sort();
        const key = question.options
          .filter((o) => o.isCorrect)
          .map((o) => o.id)
          .sort();
        const exactMatch =
          selected.length === key.length && selected.every((val, idx) => val === key[idx]);
        awarded = exactMatch ? question.marks : 0;
      }
      totalScore += awarded;
      return {
        questionId: question.id,
        selectedOptionIds: submitted?.selectedOptionIds,
        shortText: submitted?.shortText,
        awarded,
      };
    });

    const percent = maxScore > 0 ? (totalScore / maxScore) * 100 : 0;
    const passed = percent >= quiz.passPercent;

    await prisma.$transaction([
      prisma.quizAttempt.update({
        where: { id: attempt.id },
        data: { submittedAt: new Date(), score: totalScore, passed },
      }),
      ...gradedAnswers.map((ans) =>
        prisma.quizAnswer.upsert({
          where: { attemptId_questionId: { attemptId: attempt.id, questionId: ans.questionId } },
          update: {
            answerJson: JSON.stringify({
              selectedOptionIds: ans.selectedOptionIds,
              shortText: ans.shortText,
            }),
            awarded: ans.awarded,
          },
          create: {
            attemptId: attempt.id,
            questionId: ans.questionId,
            answerJson: JSON.stringify({
              selectedOptionIds: ans.selectedOptionIds,
              shortText: ans.shortText,
            }),
            awarded: ans.awarded,
          },
        }),
      ),
    ]);

    recordAuditEvent({
      actorId: actor.userId,
      action: "QUIZ_ATTEMPT_FINALIZED",
      resource: "QuizAttempt",
      resourceId: attempt.id,
      outcome: "SUCCESS",
      requestId,
      safeMeta: { quizId: quiz.id, passed },
    });

    return NextResponse.json({
      requestId,
      attempt: {
        id: attempt.id,
        quizId: quiz.id,
        userId: actor.userId,
        score: totalScore,
        maxScore,
        passed,
      },
      review: quiz.questions.map((q) => ({
        questionId: q.id,
        prompt: q.prompt,
        correctOptionIds: q.options.filter((o) => o.isCorrect).map((o) => o.id),
        explanation: q.explanation ?? "",
      })),
    });
  }

  await ensureFallbackStateLoaded(true);
  const quiz = lmsStore.quizzes.find((q) => q.id === quizId);
  if (!quiz) {
    return NextResponse.json({ error: "Quiz not found", requestId }, { status: 404 });
  }

  const course = lmsStore.courses.find((c) => c.id === quiz.courseId);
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

  if (action === "START") {
    const prior = lmsStore.quizAttempts.filter(
      (a) => a.quizId === quiz.id && a.userId === actor.userId,
    );
    if (prior.length >= quiz.maxAttempts) {
      return NextResponse.json(
        { error: `Maximum ${quiz.maxAttempts} attempt(s) reached`, requestId },
        { status: 409 },
      );
    }
    const now = Date.now();
    const maxScore = quiz.questions.reduce((acc, q) => acc + q.marks, 0);
    const attempt = {
      id: `att_${crypto.randomBytes(5).toString("hex")}`,
      quizId: quiz.id,
      userId: actor.userId,
      attemptNum: prior.length + 1,
      startedAt: now,
      expiresAt: now + quiz.durationMin * 60 * 1000,
      maxScore,
    };
    lmsStore.quizAttempts.push(attempt);
    await saveFallbackState();
    return NextResponse.json({ requestId, attempt });
  }

  const parsed = quizSubmitSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid quiz submission", requestId, details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const attempt = lmsStore.quizAttempts.find(
    (a) => a.id === parsed.data.attemptId && a.quizId === quiz.id && a.userId === actor.userId,
  );
  if (!attempt) {
    return NextResponse.json({ error: "Attempt not found", requestId }, { status: 404 });
  }
  if (attempt.submittedAt) {
    return NextResponse.json({ requestId, idempotent: true, attempt });
  }
  if (Date.now() > attempt.expiresAt + 15_000) {
    return NextResponse.json({ error: "Quiz attempt deadline expired", requestId }, { status: 409 });
  }

  let totalScore = 0;
  const gradedAnswers = quiz.questions.map((question) => {
    const submitted = parsed.data.answers.find((a) => a.questionId === question.id);
    let awarded = 0;
    if (question.type === "SHORT_ANSWER" && question.correctText) {
      const normalized = (submitted?.shortText ?? "").replace(/\s+/g, "").toLowerCase();
      const target = question.correctText.replace(/\s+/g, "").toLowerCase();
      if (normalized && normalized === target) awarded = question.marks;
    } else if (question.type !== "DESCRIPTIVE") {
      const selected = [...(submitted?.selectedOptionIds ?? [])].sort();
      const key = [...question.correctOptionIds].sort();
      const exactMatch =
        selected.length === key.length && selected.every((val, idx) => val === key[idx]);
      awarded = exactMatch ? question.marks : 0;
    }
    totalScore += awarded;
    return {
      questionId: question.id,
      selectedOptionIds: submitted?.selectedOptionIds,
      shortText: submitted?.shortText,
      awarded,
    };
  });

  const percent = attempt.maxScore > 0 ? (totalScore / attempt.maxScore) * 100 : 0;
  attempt.submittedAt = Date.now();
  attempt.score = totalScore;
  attempt.passed = percent >= quiz.passPercent;
  attempt.answers = gradedAnswers;
  await saveFallbackState();

  recordAuditEvent({
    actorId: actor.userId,
    action: "QUIZ_ATTEMPT_FINALIZED",
    resource: "QuizAttempt",
    resourceId: attempt.id,
    outcome: "SUCCESS",
    requestId,
    safeMeta: { quizId: quiz.id, passed: attempt.passed },
  });

  return NextResponse.json({
    requestId,
    attempt,
    review: quiz.questions.map((q) => ({
      questionId: q.id,
      prompt: q.prompt,
      correctOptionIds: q.correctOptionIds,
      explanation: q.explanation,
    })),
  });
}
