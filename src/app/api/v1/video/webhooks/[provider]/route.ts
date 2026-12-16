import crypto from "crypto";
import { NextResponse } from "next/server";
import { verifyWebhookSignature } from "@/lib/video";
import { recordAuditEvent } from "@/lib/audit";
import { lmsStore } from "@/lib/lms-service";
import { getPrisma, isDatabaseConfigured } from "@/lib/db";

const processedEventIds = new Set<string>();

export async function POST(
  req: Request,
  context: { params: Promise<{ provider: string }> },
) {
  const requestId = crypto.randomUUID();
  const { provider } = await context.params;
  const rawBody = await req.text();
  const sig = req.headers.get("x-crr-webhook-signature") ?? "";
  const secret =
    process.env.VIDEO_WEBHOOK_SECRET ||
    (process.env.NODE_ENV === "production" ? "" : "dev-webhook-secret-placeholder");

  if (!secret) {
    return NextResponse.json(
      { error: "Video webhook secret is not configured on server", requestId },
      { status: 503 },
    );
  }

  if (!verifyWebhookSignature(rawBody, sig, secret)) {
    recordAuditEvent({
      actorId: null,
      action: "VIDEO_WEBHOOK_FORGED",
      resource: "VideoWebhook",
      resourceId: provider,
      outcome: "DENIED",
      requestId,
    });
    return NextResponse.json({ error: "Invalid webhook signature", requestId }, { status: 401 });
  }

  const payload = JSON.parse(rawBody) as {
    eventId?: string;
    eventType?: string;
    assetId?: string;
    lessonId?: string;
    status?: "PROCESSING" | "READY" | "FAILED";
  };

  if (!payload.eventId) {
    return NextResponse.json({ error: "Missing eventId", requestId }, { status: 400 });
  }

  if (isDatabaseConfigured()) {
    try {
      const prisma = getPrisma();
      const exists = await prisma.videoWebhookEvent.findUnique({
        where: { eventId: payload.eventId },
      });
      if (exists) {
        return NextResponse.json({ deduplicated: true, eventId: payload.eventId, requestId });
      }
      await prisma.videoWebhookEvent.create({
        data: {
          provider,
          eventId: payload.eventId,
          eventType: payload.eventType ?? "unknown",
        },
      });
      if (payload.lessonId && payload.status) {
        await prisma.videoAsset.upsert({
          where: { lessonId: payload.lessonId },
          update: {
            status: payload.status,
            ...(payload.assetId ? { providerAssetId: payload.assetId } : {}),
          },
          create: {
            lessonId: payload.lessonId,
            provider,
            providerAssetId: payload.assetId ?? null,
            status: payload.status,
          },
        });
      }
    } catch {
      // Fallback to in-memory deduplication
    }
  }

  if (processedEventIds.has(payload.eventId)) {
    return NextResponse.json({ deduplicated: true, eventId: payload.eventId, requestId });
  }
  processedEventIds.add(payload.eventId);

  if (payload.lessonId && payload.status) {
    for (const course of lmsStore.courses) {
      const lesson = course.lessons.find((l) => l.id === payload.lessonId);
      if (lesson) {
        lesson.videoStatus = payload.status;
      }
    }
  }

  recordAuditEvent({
    actorId: null,
    action: "VIDEO_WEBHOOK_PROCESSED",
    resource: "VideoAsset",
    resourceId: payload.assetId,
    outcome: "SUCCESS",
    requestId,
    safeMeta: { provider, eventType: payload.eventType ?? "unknown" },
  });

  return NextResponse.json({ received: true, eventId: payload.eventId, requestId });
}
