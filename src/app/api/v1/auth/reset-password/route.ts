import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { lmsStore } from "@/lib/lms-service";
import { hashPassword } from "@/lib/password";
import { getPrisma, isDatabaseConfigured } from "@/lib/db";
import { ensureFallbackStateLoaded, saveFallbackState } from "@/lib/fallback-state";
import { revokeSessionAsync } from "@/lib/session";
import { checkRateLimitAsync } from "@/lib/rate-limit";
import { getClientIp, isStrongPassword } from "@/lib/security";
import { recordAuditEvent } from "@/lib/audit";

const resetTokens = new Map<string, { email: string; expiresAt: number }>();

function hashResetToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

const requestSchema = z.object({
  action: z.literal("REQUEST"),
  email: z.string().trim().email(),
});

const confirmSchema = z.object({
  action: z.literal("CONFIRM"),
  token: z.string().min(12).max(256),
  newPassword: z
    .string()
    .min(8)
    .max(128)
    .refine(isStrongPassword, "Password must include letters and at least one number or symbol"),
});

export async function POST(req: Request) {
  const requestId = crypto.randomUUID();
  const ip = getClientIp(req);
  const body = await req.json().catch(() => null);

  if ((body as { action?: string } | null)?.action === "CONFIRM") {
    const confirmRl = await checkRateLimitAsync(`reset:confirm:${ip}`, 10, 60_000);
    if (!confirmRl.allowed) {
      return NextResponse.json(
        { error: "Too many password reset confirmation attempts", requestId },
        { status: 429, headers: { "Retry-After": String(confirmRl.retryAfterSeconds) } },
      );
    }

    const parsed = confirmSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid password reset confirmation or weak password", requestId },
        { status: 400 },
      );
    }

    const newHash = hashPassword(parsed.data.newPassword);
    const tokenDigest = hashResetToken(parsed.data.token);

    if (isDatabaseConfigured()) {
      const prisma = getPrisma();
      const dbToken = await prisma.passwordResetToken.findUnique({
        where: { token: tokenDigest },
      });
      if (dbToken && !dbToken.usedAt && dbToken.expiresAt.getTime() >= Date.now()) {
        await prisma.$transaction([
          prisma.user.update({
            where: { id: dbToken.userId },
            data: { passwordHash: newHash },
          }),
          prisma.passwordResetToken.update({
            where: { token: dbToken.token },
            data: { usedAt: new Date() },
          }),
        ]);
        recordAuditEvent({
          actorId: dbToken.userId,
          action: "PASSWORD_RESET_COMPLETED",
          resource: "User",
          resourceId: dbToken.userId,
          outcome: "SUCCESS",
          requestId,
        });
        return NextResponse.json({ ok: true, requestId });
      }
      if (dbToken) {
        return NextResponse.json({ error: "Reset token invalid or expired", requestId }, { status: 400 });
      }
    }

    const entry = resetTokens.get(tokenDigest);
    if (!entry || Date.now() > entry.expiresAt) {
      return NextResponse.json({ error: "Reset token invalid or expired", requestId }, { status: 400 });
    }
    await ensureFallbackStateLoaded(true);
    const user = lmsStore.users.find((u) => u.email.toLowerCase() === entry.email.toLowerCase());
    if (user) {
      user.passwordHash = newHash;
      for (const sid of user.activeSessionIds) {
        await revokeSessionAsync(sid);
      }
      user.activeSessionIds = [];
      await saveFallbackState();
      recordAuditEvent({
        actorId: user.id,
        action: "PASSWORD_RESET_COMPLETED",
        resource: "User",
        resourceId: user.id,
        outcome: "SUCCESS",
        requestId,
      });
    }
    resetTokens.delete(tokenDigest);
    return NextResponse.json({ ok: true, requestId });
  }

  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid email address", requestId }, { status: 400 });
  }

  const normalizedEmail = parsed.data.email.toLowerCase();
  const reqIpRl = await checkRateLimitAsync(`reset:req:ip:${ip}`, 10, 60_000);
  const reqEmailRl = await checkRateLimitAsync(`reset:req:acct:${normalizedEmail}`, 5, 60_000);
  if (!reqIpRl.allowed || !reqEmailRl.allowed) {
    return NextResponse.json(
      { error: "Too many password reset requests. Please try again later.", requestId },
      { status: 429 },
    );
  }

  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenDigest = hashResetToken(rawToken);
  const expiresAt = new Date(Date.now() + 15 * 60_000);

  if (isDatabaseConfigured()) {
    try {
      const prisma = getPrisma();
      const dbUser = await prisma.user.findUnique({
        where: { email: normalizedEmail },
      });
      if (dbUser) {
        await prisma.passwordResetToken.create({
          data: { token: tokenDigest, userId: dbUser.id, expiresAt },
        });
      }
    } catch {
      // Fall back safely to memory map
    }
  }

  resetTokens.set(tokenDigest, {
    email: normalizedEmail,
    expiresAt: expiresAt.getTime(),
  });

  recordAuditEvent({
    actorId: null,
    action: "PASSWORD_RESET_REQUESTED",
    resource: "User",
    outcome: "SUCCESS",
    requestId,
  });

  return NextResponse.json({
    ok: true,
    requestId,
    message:
      "If an institutional account matches, a 15-minute reset link has been queued. Contact your College Admin if direct email delivery is disabled.",
    ...(process.env.NODE_ENV === "test" ? { demoResetToken: rawToken } : {}),
  });
}
