import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { lmsStore } from "@/lib/lms-service";
import { hashPassword } from "@/lib/password";
import { getPrisma, isDatabaseConfigured } from "@/lib/db";
import { ensureFallbackStateLoaded, saveFallbackState } from "@/lib/fallback-state";
import { recordAuditEvent } from "@/lib/audit";

const resetTokens = new Map<string, { email: string; expiresAt: number }>();

const requestSchema = z.object({
  action: z.literal("REQUEST"),
  email: z.string().trim().email(),
});

const confirmSchema = z.object({
  action: z.literal("CONFIRM"),
  token: z.string().min(6),
  newPassword: z.string().min(8).max(128),
});

export async function POST(req: Request) {
  const requestId = crypto.randomUUID();
  const body = await req.json().catch(() => null);

  if ((body as { action?: string } | null)?.action === "CONFIRM") {
    const parsed = confirmSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid password reset confirmation", requestId }, { status: 400 });
    }

    const newHash = hashPassword(parsed.data.newPassword);

    if (isDatabaseConfigured()) {
      const prisma = getPrisma();
      const dbToken = await prisma.passwordResetToken.findUnique({
        where: { token: parsed.data.token },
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

    const entry = resetTokens.get(parsed.data.token);
    if (!entry || Date.now() > entry.expiresAt) {
      return NextResponse.json({ error: "Reset token invalid or expired", requestId }, { status: 400 });
    }
    await ensureFallbackStateLoaded(true);
    const user = lmsStore.users.find((u) => u.email.toLowerCase() === entry.email.toLowerCase());
    if (user) {
      user.passwordHash = newHash;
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
    resetTokens.delete(parsed.data.token);
    return NextResponse.json({ ok: true, requestId });
  }

  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid email address", requestId }, { status: 400 });
  }

  const token = crypto.randomBytes(12).toString("hex");
  const expiresAt = new Date(Date.now() + 15 * 60_000);

  if (isDatabaseConfigured()) {
    try {
      const prisma = getPrisma();
      const dbUser = await prisma.user.findUnique({
        where: { email: parsed.data.email.toLowerCase() },
      });
      if (dbUser) {
        await prisma.passwordResetToken.create({
          data: { token, userId: dbUser.id, expiresAt },
        });
      }
    } catch {
      // Fall back safely to memory map
    }
  }

  resetTokens.set(token, {
    email: parsed.data.email,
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
    message: "If an institutional account matches, a 15-minute reset link has been queued.",
    demoResetToken: process.env.NODE_ENV !== "production" ? token : undefined,
  });
}
