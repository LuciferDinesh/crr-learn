import crypto from "crypto";
import { NextResponse } from "next/server";
import { lmsStore } from "@/lib/lms-service";
import { getPrisma, isDatabaseConfigured } from "@/lib/db";
import { getCourseRecord } from "@/lib/repository";
import { ensureFallbackStateLoaded } from "@/lib/fallback-state";
import { getServerActor } from "@/lib/auth";
import { canViewCourseContent } from "@/lib/rbac";
import { playbackAuthorizationSchema } from "@/lib/validation";
import { getVideoSigningSecret, issueShortLivedPlaybackToken } from "@/lib/video";
import { recordAuditEvent } from "@/lib/audit";
import { checkRateLimitAsync } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const requestId = crypto.randomUUID();
  const actor = await getServerActor();
  const rl = await checkRateLimitAsync(`playback:${actor.userId}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many playback requests", requestId },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } },
    );
  }
  const body = await req.json().catch(() => null);
  const parsed = playbackAuthorizationSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid playback request", requestId },
      { status: 400 },
    );
  }

  const course = await getCourseRecord(parsed.data.courseId);
  if (!course) {
    return NextResponse.json({ error: "Course not found", requestId }, { status: 404 });
  }

  const lesson = course.lessons.find((l) => l.id === parsed.data.lessonId);
  if (!lesson) {
    return NextResponse.json({ error: "Lesson not found", requestId }, { status: 404 });
  }

  const allowed =
    lesson.isPreview ||
    canViewCourseContent(actor, {
      courseId: course.id,
      departmentCode: course.departmentCode,
      status: course.status,
      instructorIds: [course.instructorId],
    });

  if (!allowed) {
    recordAuditEvent({
      actorId: actor.userId,
      action: "PLAYBACK_AUTH_DENIED",
      resource: "Lesson",
      resourceId: lesson.id,
      outcome: "DENIED",
      requestId,
    });
    return NextResponse.json({ error: "Forbidden", requestId }, { status: 403 });
  }

  if (lesson.videoStatus !== "READY") {
    return NextResponse.json(
      { error: "Video asset is not ready for playback", status: lesson.videoStatus, requestId },
      { status: 409 },
    );
  }

  await ensureFallbackStateLoaded(true);

  let mappedAssetId = lmsStore.lessonAssetMap.get(lesson.id) ?? lesson.id;
  const mediaRecord = lmsStore.nativeMedia.get(mappedAssetId);
  let hasUploadedMedia = Boolean(
    mediaRecord && (mediaRecord.blobUrl || mediaRecord.bytes || mediaRecord.diskPath),
  );
  let ttlMinutes = lmsStore.settings.signedPlaybackTtlMinutes;

  if (isDatabaseConfigured()) {
    try {
      const dbAsset = await getPrisma().videoAsset.findUnique({
        where: { lessonId: lesson.id },
      });
      if (dbAsset?.providerAssetId) {
        mappedAssetId = dbAsset.providerAssetId;
        hasUploadedMedia = Boolean(dbAsset.blobUrl);
      }
      const dbSet = await getPrisma().platformSetting.findUnique({ where: { id: "singleton" } });
      if (dbSet) ttlMinutes = dbSet.signedPlaybackTtlMinutes;
    } catch {
      // Fallback to in-memory metadata
    }
  }

  const ttlSeconds = ttlMinutes * 60;
  const playback = issueShortLivedPlaybackToken(
    mappedAssetId,
    actor.userId,
    getVideoSigningSecret(),
    ttlSeconds,
  );

  return NextResponse.json({
    requestId,
    lessonId: lesson.id,
    assetId: mappedAssetId,
    provider: "crr-native",
    hasUploadedMedia,
    expiresAt: playback.expiresAt,
    hlsUrl: playback.hlsUrl,
    streamUrl: playback.hlsUrl,
    captionsUrl: `${playback.hlsUrl}&track=vtt`,
  });
}
