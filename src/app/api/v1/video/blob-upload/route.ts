import { NextResponse } from "next/server";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { getServerActor } from "@/lib/auth";
import { canEditCourse } from "@/lib/rbac";
import { getCourseRecord, persistNativeVideoReady } from "@/lib/repository";
import { isTrustedVercelBlobUrl, sanitizeAssetId } from "@/lib/security";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const body = (await req.json()) as HandleUploadBody;

  try {
    const jsonResponse = await handleUpload({
      body,
      request: req,
      onBeforeGenerateToken: async (_pathname, clientPayload) => {
        const actor = await getServerActor();
        const meta = clientPayload
          ? (JSON.parse(clientPayload) as { courseId?: string; lessonId?: string; assetId?: string })
          : {};
        if (!meta.courseId || !meta.lessonId) {
          throw new Error("Missing courseId or lessonId");
        }
        const course = await getCourseRecord(meta.courseId);
        if (
          !course ||
          !canEditCourse(actor, {
            courseId: course.id,
            departmentCode: course.departmentCode,
            status: course.status,
            instructorIds: [course.instructorId],
          })
        ) {
          throw new Error("Forbidden");
        }

        return {
          allowedContentTypes: ["video/mp4", "video/webm", "video/quicktime"],
          maximumSizeInBytes: 4 * 1024 * 1024 * 1024,
          addRandomSuffix: true,
          tokenPayload: JSON.stringify({
            courseId: meta.courseId,
            lessonId: meta.lessonId,
            assetId: meta.assetId ?? `vid_${meta.lessonId}`,
          }),
        };
      },
      onUploadCompleted: async ({ blob, tokenPayload }) => {
        if (!tokenPayload) return;
        const meta = JSON.parse(tokenPayload) as {
          courseId: string;
          lessonId: string;
          assetId: string;
        };
        await persistNativeVideoReady({
          assetId: meta.assetId,
          lessonId: meta.lessonId,
          courseId: meta.courseId,
          fileName: blob.pathname.split("/").pop() || "lecture.mp4",
          mimeType: blob.contentType || "video/mp4",
          sizeBytes: 0,
          blobUrl: blob.url,
          pathname: blob.pathname,
        });
      },
    });

    return NextResponse.json(jsonResponse);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Blob upload error";
    const status = msg === "Forbidden" ? 403 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}

export async function PUT(req: Request) {
  const actor = await getServerActor();
  const body = (await req.json().catch(() => null)) as {
    courseId?: string;
    lessonId?: string;
    assetId?: string;
    blobUrl?: string;
    pathname?: string;
    fileName?: string;
    mimeType?: string;
    sizeBytes?: number;
  } | null;

  if (!body?.courseId || !body?.lessonId || !body?.blobUrl) {
    return NextResponse.json({ error: "Missing blob completion payload" }, { status: 400 });
  }
  if (!isTrustedVercelBlobUrl(body.blobUrl)) {
    return NextResponse.json({ error: "Untrusted Blob storage origin" }, { status: 400 });
  }
  const safeAssetId = body.assetId ? sanitizeAssetId(body.assetId) : sanitizeAssetId(`vid_${body.lessonId}`);
  if (!safeAssetId) {
    return NextResponse.json({ error: "Invalid assetId format" }, { status: 400 });
  }

  const course = await getCourseRecord(body.courseId);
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

  await persistNativeVideoReady({
    assetId: safeAssetId,
    lessonId: body.lessonId,
    courseId: body.courseId,
    fileName: body.fileName || "lecture.mp4",
    mimeType: body.mimeType || "video/mp4",
    sizeBytes: body.sizeBytes ?? 0,
    blobUrl: body.blobUrl,
    pathname: body.pathname,
  });

  return NextResponse.json({ ok: true, assetId: safeAssetId, status: "READY" });
}
