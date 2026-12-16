import crypto from "crypto";
import { NextResponse } from "next/server";
import { getServerActor } from "@/lib/auth";
import { canViewCourseContent } from "@/lib/rbac";
import { lessonProgressSchema } from "@/lib/validation";
import { getCourseRecord, saveLessonProgressRecord } from "@/lib/repository";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = crypto.randomUUID();
  const actor = await getServerActor();
  const { id: lessonId } = await context.params;

  const body = await req.json().catch(() => null);
  const parsed = lessonProgressSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid progress payload", requestId, details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const course = await getCourseRecord(parsed.data.courseId);
  if (!course) {
    return NextResponse.json({ error: "Course not found", requestId }, { status: 404 });
  }

  const lesson = course.lessons.find((l) => l.id === lessonId);
  if (!lesson) {
    return NextResponse.json({ error: "Lesson not found", requestId }, { status: 404 });
  }

  const allowed = canViewCourseContent(actor, {
    courseId: course.id,
    departmentCode: course.departmentCode,
    status: course.status,
    instructorIds: [course.instructorId],
  });

  if (!allowed) {
    return NextResponse.json({ error: "Forbidden", requestId }, { status: 403 });
  }

  const { completed, coursePercent } = await saveLessonProgressRecord(
    actor.userId,
    course.id,
    lessonId,
    parsed.data.positionSeconds,
    parsed.data.completed,
  );

  return NextResponse.json({
    requestId,
    lessonId,
    positionSeconds: parsed.data.positionSeconds,
    completed,
    coursePercent,
  });
}
