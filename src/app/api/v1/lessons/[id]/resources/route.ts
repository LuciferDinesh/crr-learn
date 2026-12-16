import crypto from "crypto";
import { NextResponse } from "next/server";
import { get as getBlob, put as putBlob } from "@vercel/blob";
import { z } from "zod";
import { getServerActor } from "@/lib/auth";
import { canEditCourse, canViewCourseContent } from "@/lib/rbac";
import { ensureFallbackStateLoaded } from "@/lib/fallback-state";
import { getCourseRecord, saveLessonResourceRecord } from "@/lib/repository";
import {
  isSafeUploadFile,
  isTrustedVercelBlobUrl,
  sanitizeDownloadFilename,
} from "@/lib/security";
import { recordAuditEvent } from "@/lib/audit";

const inlineTextSchema = z.object({
  courseId: z.string().min(1),
  textContent: z.string().max(200_000),
  resourceName: z.string().trim().min(1).max(200).default("Lesson_Notes.txt"),
});

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  await ensureFallbackStateLoaded();
  const actor = await getServerActor();
  const { id: lessonId } = await context.params;
  const { searchParams } = new URL(req.url);
  const courseId = searchParams.get("courseId") ?? "course-cs301";

  const course = await getCourseRecord(courseId);
  if (
    !course ||
    !canViewCourseContent(actor, {
      courseId: course.id,
      departmentCode: course.departmentCode,
      status: course.status,
      instructorIds: [course.instructorId],
    })
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const lesson = course.lessons.find((l) => l.id === lessonId);
  if (!lesson) {
    return NextResponse.json({ error: "Lesson not found" }, { status: 404 });
  }

  if (lesson.resourceBlobUrl && process.env.BLOB_READ_WRITE_TOKEN && isTrustedVercelBlobUrl(lesson.resourceBlobUrl)) {
    try {
      const privateResult = await getBlob(lesson.resourceBlobUrl, { access: "private" });
      if (privateResult && privateResult.statusCode === 200) {
        const downloadName = sanitizeDownloadFilename(
          lesson.resourceName || `${course.code}_${lesson.id}_Notes.txt`,
        );
        return new NextResponse(privateResult.stream, {
          status: 200,
          headers: {
            "Content-Type": privateResult.blob.contentType || lesson.resourceMimeType || "text/plain; charset=utf-8",
            "Content-Disposition": `attachment; filename="${downloadName}"`,
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "sandbox",
            "Cache-Control": "private, no-store",
          },
        });
      }
    } catch {
      // Fall through to inline text content
    }
  }

  const content =
    lesson.textContent ??
    [
      "Sir C. R. Reddy College of Engineering (Autonomous) - CRR Learn",
      `Course: ${course.code} - ${course.title}`,
      `Lesson: ${lesson.title}`,
      `Instructor: ${course.instructorName}`,
      "",
      "Summary Notes (Private Signed Resource Preview):",
      "- Review lecture key concepts and derivations covered in class.",
      "- Complete related quizzes and lab exercises for full mastery.",
    ].join("\n");

  const fileNameSafe = sanitizeDownloadFilename(
    lesson.resourceName || `${course.code}_${lesson.id}_Notes.txt`,
  );
  return new NextResponse(content, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": `attachment; filename="${fileNameSafe}"`,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox",
    },
  });
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = crypto.randomUUID();
  const actor = await getServerActor();
  const { id: lessonId } = await context.params;
  const contentType = req.headers.get("content-type") ?? "";

  let courseId = "";
  let fileName = "Lesson_Notes.txt";
  let mimeType = "text/plain; charset=utf-8";
  let sizeBytes = 0;
  let textContent: string | undefined;
  let fileBytes: Uint8Array | undefined;

  if (contentType.includes("multipart/form-data")) {
    const form = await req.formData();
    courseId = String(form.get("courseId") ?? "");
    const file = form.get("file");
    if (!(file instanceof File) || !courseId) {
      return NextResponse.json({ error: "Missing courseId or file", requestId }, { status: 400 });
    }
    if (file.size > 25 * 1024 * 1024) {
      return NextResponse.json({ error: "File exceeds 25 MB limit", requestId }, { status: 400 });
    }
    fileName = sanitizeDownloadFilename(file.name || fileName);
    mimeType = file.type || (fileName.endsWith(".pdf") ? "application/pdf" : "text/plain; charset=utf-8");
    if (!isSafeUploadFile(fileName, mimeType)) {
      return NextResponse.json({ error: "Blocked unsafe file type", requestId }, { status: 400 });
    }
    sizeBytes = file.size;
    fileBytes = new Uint8Array(await file.arrayBuffer());
    const looksText =
      mimeType.startsWith("text/") ||
      /\.(txt|md|csv|json)$/i.test(fileName);
    if (looksText && sizeBytes <= 500_000) {
      textContent = new TextDecoder("utf-8", { fatal: false }).decode(fileBytes);
    }
  } else {
    const body = await req.json().catch(() => null);
    const parsed = inlineTextSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid text note payload", requestId }, { status: 400 });
    }
    courseId = parsed.data.courseId;
    textContent = parsed.data.textContent;
    fileName = sanitizeDownloadFilename(parsed.data.resourceName);
    if (!isSafeUploadFile(fileName, mimeType)) {
      return NextResponse.json({ error: "Blocked unsafe file type", requestId }, { status: 400 });
    }
    sizeBytes = Buffer.byteLength(textContent, "utf8");
    fileBytes = new TextEncoder().encode(textContent);
  }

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
  if (!course.lessons.some((l) => l.id === lessonId)) {
    return NextResponse.json({ error: "Lesson not found", requestId }, { status: 404 });
  }

  let blobUrl: string | undefined;
  if (fileBytes && process.env.BLOB_READ_WRITE_TOKEN && process.env.NODE_ENV !== "test") {
    const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
    const copy = new Uint8Array(fileBytes.byteLength);
    copy.set(fileBytes);
    const uploaded = await putBlob(
      `crr-resources/${courseId}/${lessonId}-${safeName}`,
      new Blob([copy], { type: mimeType }),
      {
        access: "private",
        contentType: mimeType,
        addRandomSuffix: true,
      },
    );
    blobUrl = uploaded.url;
  }

  const updatedLesson = await saveLessonResourceRecord(courseId, lessonId, {
    fileName,
    mimeType,
    sizeBytes,
    textContent,
    blobUrl,
  });

  recordAuditEvent({
    actorId: actor.userId,
    action: "LESSON_RESOURCE_UPLOADED",
    resource: "Lesson",
    resourceId: lessonId,
    outcome: "SUCCESS",
    requestId,
    safeMeta: { courseId, fileName, sizeBytes, blobStored: Boolean(blobUrl) },
  });

  return NextResponse.json({
    ok: true,
    requestId,
    lesson: updatedLesson,
    resourceName: fileName,
    hasTextContent: Boolean(textContent),
    blobStored: Boolean(blobUrl),
  });
}
