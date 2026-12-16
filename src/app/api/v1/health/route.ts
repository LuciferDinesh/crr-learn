import { NextResponse } from "next/server";
import { getPrisma, isDatabaseConfigured } from "@/lib/db";
import { isRedisConfigured } from "@/lib/redis";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const databaseConfigured = isDatabaseConfigured();
  let databaseConnected = false;

  if (databaseConfigured) {
    try {
      await getPrisma().$queryRaw`SELECT 1`;
      databaseConnected = true;
    } catch {
      databaseConnected = false;
    }
  }

  return NextResponse.json({
    ok: true,
    service: "crr-learn",
    institution: "Sir C. R. Reddy College of Engineering (CRRE)",
    deploymentRegion: process.env.VERCEL_REGION ?? "local",
    databaseConfigured,
    databaseConnected,
    redisConfigured: isRedisConfigured(),
    blobConfigured: Boolean(process.env.BLOB_READ_WRITE_TOKEN),
    videoProvider: process.env.VIDEO_PROVIDER || "crr-native",
    videoProviderConfigured: true,
    timestamp: new Date().toISOString(),
  });
}
