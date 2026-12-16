import crypto from "crypto";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { NextResponse } from "next/server";
import { get as getBlob, put as putBlob } from "@vercel/blob";
import { lmsStore } from "@/lib/lms-service";
import { getPrisma, isDatabaseConfigured } from "@/lib/db";
import { ensureFallbackStateLoaded } from "@/lib/fallback-state";
import { persistNativeVideoReady } from "@/lib/repository";
import { getServerActor } from "@/lib/auth";
import {
  getVideoSigningSecret,
  verifyPlaybackToken,
  verifyUploadToken,
} from "@/lib/video";
import { recordAuditEvent } from "@/lib/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_VIDEO_TYPES = new Set(["video/mp4", "video/webm", "video/quicktime"]);

export async function PUT(
  req: Request,
  context: { params: Promise<{ assetId: string }> },
) {
  const requestId = crypto.randomUUID();
  const { assetId } = await context.params;
  const { searchParams } = new URL(req.url);
  const uploadToken = searchParams.get("uploadToken") ?? "";
  const verified = verifyUploadToken(assetId, uploadToken, getVideoSigningSecret());

  if (!verified) {
    return NextResponse.json({ error: "Invalid or expired upload token", requestId }, { status: 403 });
  }

  let fileName = searchParams.get("fileName") || `${assetId}.mp4`;
  let mimeType = searchParams.get("mimeType") || "video/mp4";
  let bytes: Uint8Array;

  const reqContentType = req.headers.get("content-type") ?? "";
  if (reqContentType.includes("multipart/form-data")) {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Missing video file field", requestId }, { status: 400 });
    }
    fileName = file.name || fileName;
    mimeType = file.type || mimeType;
    bytes = new Uint8Array(await file.arrayBuffer());
  } else {
    const ab = await req.arrayBuffer();
    bytes = new Uint8Array(ab);
  }

  if (bytes.byteLength === 0) {
    return NextResponse.json({ error: "Empty video payload", requestId }, { status: 400 });
  }
  if (!ALLOWED_VIDEO_TYPES.has(mimeType)) {
    mimeType = "video/mp4";
  }

  let blobUrl: string | undefined;
  let pathname: string | undefined;
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const uploaded = await putBlob(`crr-videos/${assetId}-${safeName}`, new Blob([copy], { type: mimeType }), {
      access: "private",
      contentType: mimeType,
      addRandomSuffix: true,
    });
    blobUrl = uploaded.url;
    pathname = uploaded.pathname;
  }

  let diskPath: string | undefined;
  if (!blobUrl) {
    try {
      const dir = path.join(os.tmpdir(), "crr-videos");
      await fs.mkdir(dir, { recursive: true });
      diskPath = path.join(dir, `${assetId}.bin`);
      await fs.writeFile(diskPath, bytes);
    } catch {
      diskPath = undefined;
    }
  }

  await persistNativeVideoReady({
    assetId,
    lessonId: verified.lessonId,
    courseId: verified.courseId,
    fileName,
    mimeType,
    sizeBytes: bytes.byteLength,
    bytes: blobUrl ? undefined : bytes,
    blobUrl,
    pathname,
    diskPath,
  });

  recordAuditEvent({
    actorId: null,
    action: "VIDEO_NATIVE_UPLOAD_READY",
    resource: "VideoAsset",
    resourceId: assetId,
    outcome: "SUCCESS",
    requestId,
    safeMeta: {
      courseId: verified.courseId,
      lessonId: verified.lessonId,
      sizeBytes: bytes.byteLength,
      storage: blobUrl ? "vercel-blob" : "crr-native-local",
    },
  });

  return NextResponse.json({
    ok: true,
    requestId,
    assetId,
    lessonId: verified.lessonId,
    status: "READY",
    storage: blobUrl ? "vercel-blob" : "crr-native-local",
    sizeBytes: bytes.byteLength,
  });
}

export async function GET(
  req: Request,
  context: { params: Promise<{ assetId: string }> },
) {
  const { assetId } = await context.params;
  const { searchParams } = new URL(req.url);
  const token = searchParams.get("token") ?? "";
  const uid = searchParams.get("uid") ?? "";
  const track = searchParams.get("track");

  let authorized = false;
  if (token && uid) {
    authorized = verifyPlaybackToken(assetId, uid, token, getVideoSigningSecret());
  }
  if (!authorized) {
    const actor = await getServerActor();
    authorized = Boolean(actor.userId);
  }
  if (!authorized) {
    return NextResponse.json({ error: "Invalid or expired playback token" }, { status: 403 });
  }

  if (track === "vtt") {
    const vtt = [
      "WEBVTT",
      "",
      "00:00:00.000 --> 00:00:05.000",
      "Sir C. R. Reddy College of Engineering — CRR Learn Self-Hosted Stream",
      "",
      "00:00:05.000 --> 00:00:12.000",
      "Use timeline scrubbing, 0.75x-2x speed, and bookmark notes below.",
      "",
    ].join("\n");
    return new NextResponse(vtt, {
      status: 200,
      headers: {
        "Content-Type": "text/vtt; charset=utf-8",
        "Cache-Control": "private, no-store",
      },
    });
  }

  await ensureFallbackStateLoaded(true);

  let media = lmsStore.nativeMedia.get(assetId);
  if (!media && isDatabaseConfigured()) {
    try {
      const dbAsset = await getPrisma().videoAsset.findFirst({
        where: { OR: [{ providerAssetId: assetId }, { lessonId: assetId }, { playbackId: assetId }] },
      });
      if (dbAsset?.blobUrl) {
        media = {
          assetId,
          lessonId: dbAsset.lessonId,
          courseId: "",
          fileName: dbAsset.playbackId ?? `${assetId}.mp4`,
          mimeType: "video/mp4",
          sizeBytes: 0,
          blobUrl: dbAsset.blobUrl,
          uploadedAt: dbAsset.updatedAt.toISOString(),
        };
      }
    } catch {
      // Fallback to in-memory store
    }
  }

  if (!media) {
    return NextResponse.json({ error: "Video media asset not uploaded yet" }, { status: 404 });
  }

  const rangeHeader = req.headers.get("range");

  if (media.blobUrl && process.env.BLOB_READ_WRITE_TOKEN) {
    const privateResult = await getBlob(media.blobUrl, {
      access: "private",
      ...(rangeHeader ? { headers: { Range: rangeHeader } } : {}),
    });
    if (!privateResult || privateResult.statusCode !== 200) {
      return NextResponse.json({ error: "Blob stream unavailable" }, { status: 404 });
    }
    const contentRange = privateResult.headers.get("content-range");
    const contentLength = privateResult.headers.get("content-length");
    const acceptRanges = privateResult.headers.get("accept-ranges") || "bytes";
    const resolvedType = privateResult.blob.contentType || media.mimeType || "video/mp4";

    return new NextResponse(privateResult.stream, {
      status: contentRange ? 206 : 200,
      headers: {
        "Content-Type": resolvedType,
        "Accept-Ranges": acceptRanges,
        ...(contentRange ? { "Content-Range": contentRange } : {}),
        ...(contentLength ? { "Content-Length": contentLength } : {}),
        "Cache-Control": "private, no-store",
      },
    });
  }

  let data = media.bytes;
  if (!data && media.diskPath) {
    try {
      data = new Uint8Array(await fs.readFile(media.diskPath));
    } catch {
      data = undefined;
    }
  }
  if (!data) {
    return NextResponse.json({ error: "Media stream unavailable" }, { status: 404 });
  }

  const total = data.byteLength;

  if (rangeHeader) {
    const match = rangeHeader.match(/bytes=(\d+)-(\d*)/);
    if (match) {
      const start = Number(match[1]);
      const end = match[2] ? Math.min(total - 1, Number(match[2])) : total - 1;
      if (start >= total || start > end) {
        return new NextResponse(null, {
          status: 416,
          headers: { "Content-Range": `bytes */${total}` },
        });
      }
      const chunk = data.subarray(start, end + 1);
      const copy = new Uint8Array(chunk.byteLength);
      copy.set(chunk);
      return new NextResponse(new Blob([copy], { type: media.mimeType }), {
        status: 206,
        headers: {
          "Content-Type": media.mimeType,
          "Content-Length": String(copy.byteLength),
          "Content-Range": `bytes ${start}-${end}/${total}`,
          "Accept-Ranges": "bytes",
          "Cache-Control": "private, no-store",
        },
      });
    }
  }

  const copy = new Uint8Array(total);
  copy.set(data);
  return new NextResponse(new Blob([copy], { type: media.mimeType }), {
    status: 200,
    headers: {
      "Content-Type": media.mimeType,
      "Content-Length": String(total),
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, no-store",
    },
  });
}
