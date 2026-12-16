import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerActor } from "@/lib/auth";
import { canEditCourse } from "@/lib/rbac";
import { createLessonSchema } from "@/lib/validation";
import {
  addLessonRecord,
  getCourseRecord,
  updateCurriculumRecord,
} from "@/lib/repository";

const patchSectionSchema = z.object({
  orderedLessonIds: z.array(z.string().min(1)).optional(),
  deleteLessonId: z.string().min(1).optional(),
  deleteSectionTitle: z.string().trim().min(1).max(120).optional(),
  editLesson: z
    .object({
      lessonId: z.string().min(1),
      sectionTitle: z.string().trim().min(2).max(120).optional(),
      title: z.string().trim().min(2).max(160).optional(),
      type: z.enum(["VIDEO", "ARTICLE", "RESOURCE", "QUIZ", "ASSIGNMENT"]).optional(),
      duration: z.string().trim().min(1).max(40).optional(),
      isPreview: z.boolean().optional(),
      videoStatus: z.enum(["UPLOAD_PENDING", "PROCESSING", "READY", "FAILED", "NA"]).optional(),
      textContent: z.string().max(200_000).optional(),
      resourceName: z.string().trim().max(200).optional(),
    })
    .optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = crypto.randomUUID();
  const actor = await getServerActor();
  const { id: courseId } = await context.params;
  const course = await getCourseRecord(courseId);

  if (!course) {
    return NextResponse.json({ error: "Course not found", requestId }, { status: 404 });
  }

  const allowed = canEditCourse(actor, {
    courseId: course.id,
    departmentCode: course.departmentCode,
    status: course.status,
    instructorIds: [course.instructorId],
  });
  if (!allowed) {
    return NextResponse.json({ error: "Forbidden", requestId }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = createLessonSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid lesson payload", requestId, details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const lesson = await addLessonRecord(courseId, parsed.data);
  return NextResponse.json({ requestId, lesson }, { status: 201 });
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = crypto.randomUUID();
  const actor = await getServerActor();
  const { id: courseId } = await context.params;
  const course = await getCourseRecord(courseId);

  if (!course) {
    return NextResponse.json({ error: "Course not found", requestId }, { status: 404 });
  }

  const allowed = canEditCourse(actor, {
    courseId: course.id,
    departmentCode: course.departmentCode,
    status: course.status,
    instructorIds: [course.instructorId],
  });
  if (!allowed) {
    return NextResponse.json({ error: "Forbidden", requestId }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = patchSectionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid curriculum update", requestId }, { status: 400 });
  }

  const updatedCourse = await updateCurriculumRecord(courseId, parsed.data);
  return NextResponse.json({ requestId, course: updatedCourse ?? course });
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = crypto.randomUUID();
  const actor = await getServerActor();
  const { id: courseId } = await context.params;
  const course = await getCourseRecord(courseId);

  if (!course) {
    return NextResponse.json({ error: "Course not found", requestId }, { status: 404 });
  }

  const allowed = canEditCourse(actor, {
    courseId: course.id,
    departmentCode: course.departmentCode,
    status: course.status,
    instructorIds: [course.instructorId],
  });
  if (!allowed) {
    return NextResponse.json({ error: "Forbidden", requestId }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const body = (await req.json().catch(() => ({}))) as {
    lessonId?: string;
    sectionTitle?: string;
  };
  const lessonId = searchParams.get("lessonId") ?? body.lessonId;
  const sectionTitle = searchParams.get("sectionTitle") ?? body.sectionTitle;

  if (!lessonId && !sectionTitle) {
    return NextResponse.json(
      { error: "Provide lessonId or sectionTitle to delete", requestId },
      { status: 400 },
    );
  }

  const updatedCourse = await updateCurriculumRecord(courseId, {
    deleteLessonId: lessonId,
    deleteSectionTitle: sectionTitle,
  });

  return NextResponse.json({ requestId, course: updatedCourse ?? course });
}
