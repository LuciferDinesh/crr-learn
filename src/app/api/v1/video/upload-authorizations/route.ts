import crypto from "crypto";
import { NextResponse } from "next/server";
import { getCourseRecord } from "@/lib/repository";
import { getServerActor } from "@/lib/auth";
import { canEditCourse } from "@/lib/rbac";
import { uploadAuthorizationSchema } from "@/lib/validation";
import { getVideoSigningSecret, signUploadToken } from "@/lib/video";
import { recordAuditEvent } from "@/lib/audit";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const requestId = crypto.randomUUID();
  const actor = await getServerActor();
  const body = await req.json().catch(() => null);
  const parsed = uploadAuthorizationSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid upload request", requestId, details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const course = await getCourseRecord(parsed.data.courseId);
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
    recordAuditEvent({
      actorId: actor.userId,
      action: "VIDEO_UPLOAD_AUTH_DENIED",
      resource: "Course",
      resourceId: course.id,
      outcome: "DENIED",
      requestId,
    });
    return NextResponse.json({ error: "Forbidden", requestId }, { status: 403 });
  }

  const assetId = `vid_${crypto.randomBytes(6).toString("hex")}`;
  const uploadToken = signUploadToken(
    assetId,
    parsed.data.lessonId,
    course.id,
    getVideoSigningSecret(),
    900,
  );

  recordAuditEvent({
    actorId: actor.userId,
    action: "VIDEO_UPLOAD_AUTHORIZED",
    resource: "VideoAsset",
    resourceId: assetId,
    outcome: "SUCCESS",
    requestId,
    safeMeta: { courseId: course.id, lessonId: parsed.data.lessonId, provider: "crr-native" },
  });

  return NextResponse.json({
    requestId,
    assetId,
    provider: "crr-native",
    uploadMode: "DIRECT_BROWSER_TO_PROVIDER",
    blobUploadEnabled: Boolean(process.env.BLOB_READ_WRITE_TOKEN),
    blobHandleUploadUrl: "/api/v1/video/blob-upload",
    providerUploadUrl: `/api/v1/video/media/${assetId}?uploadToken=${encodeURIComponent(uploadToken)}&fileName=${encodeURIComponent(parsed.data.fileName)}&mimeType=${encodeURIComponent(parsed.data.mimeType)}`,
    expiresInSeconds: 900,
  });
}
