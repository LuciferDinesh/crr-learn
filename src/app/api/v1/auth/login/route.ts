import crypto from "crypto";
import { NextResponse } from "next/server";
import { AUTH_SESSION_COOKIE } from "@/lib/auth";
import { lmsStore } from "@/lib/lms-service";
import { verifyPassword } from "@/lib/password";
import { getPrisma, isDatabaseConfigured } from "@/lib/db";
import { ensureFallbackStateLoaded, saveFallbackState } from "@/lib/fallback-state";
import { revokeSessionAsync, signSessionToken } from "@/lib/session";
import { loginSchema } from "@/lib/validation";
import { checkRateLimitAsync } from "@/lib/rate-limit";
import { getClientIp } from "@/lib/security";
import { recordAuditEvent } from "@/lib/audit";

export async function POST(req: Request) {
  const requestId = crypto.randomUUID();
  const ip = getClientIp(req);
  const rl = await checkRateLimitAsync(`login:ip:${ip}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many login attempts", requestId },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } },
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid email or password format", requestId },
      { status: 400 },
    );
  }

  const normalizedEmail = parsed.data.email.toLowerCase();
  const acctRl = await checkRateLimitAsync(`login:acct:${normalizedEmail}`, 8, 60_000);
  if (!acctRl.allowed) {
    recordAuditEvent({
      actorId: null,
      action: "AUTH_LOCKOUT",
      resource: "Session",
      outcome: "DENIED",
      requestId,
      safeMeta: { email: normalizedEmail },
    });
    return NextResponse.json(
      { error: "Too many login attempts for this account. Please wait and try again.", requestId },
      { status: 429, headers: { "Retry-After": String(acctRl.retryAfterSeconds) } },
    );
  }

  await ensureFallbackStateLoaded(true);

  let user: (typeof lmsStore.users)[number] | undefined;

  if (isDatabaseConfigured()) {
    try {
      const dbUser = await getPrisma().user.findUnique({
        where: { email: normalizedEmail },
        include: { roles: true, department: true },
      });
      if (dbUser?.passwordHash) {
        if (!dbUser.isActive) {
          return NextResponse.json({ error: "Account is deactivated", requestId }, { status: 403 });
        }
        const primaryRole = dbUser.roles[0]?.role ?? "STUDENT";
        const hydrated = {
          id: dbUser.id,
          fullName: dbUser.fullName,
          email: dbUser.email,
          rollOrEmpId: dbUser.rollOrEmpId ?? "CRRE",
          role: primaryRole,
          departmentCode: dbUser.department?.code ?? "CSE",
          mfaEnabled: dbUser.mfaEnabled,
          isActive: dbUser.isActive,
          passwordHash: dbUser.passwordHash,
          activeSessionIds: [] as string[],
          emailDigestEnabled: true,
        };
        const existingIdx = lmsStore.users.findIndex((u) => u.id === dbUser.id);
        if (existingIdx >= 0) {
          hydrated.activeSessionIds = lmsStore.users[existingIdx]?.activeSessionIds ?? [];
          lmsStore.users[existingIdx] = hydrated;
        } else {
          lmsStore.users.push(hydrated);
        }
        user = hydrated;
      }
    } catch {
      // Fallback safely to in-memory store when DB is not migrated yet
    }
  }

  if (!user) {
    user = lmsStore.users.find((u) => u.email.toLowerCase() === normalizedEmail);
  }

  if (user && user.isActive === false) {
    return NextResponse.json({ error: "Account is deactivated", requestId }, { status: 403 });
  }

  if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
    recordAuditEvent({
      actorId: user?.id ?? null,
      action: "AUTH_FAILURE",
      resource: "Session",
      outcome: "DENIED",
      requestId,
      safeMeta: { email: normalizedEmail },
    });
    return NextResponse.json({ error: "Invalid credentials", requestId }, { status: 401 });
  }

  const signed = signSessionToken(user.id, user.role);
  user.activeSessionIds.push(signed.sid);
  while (user.activeSessionIds.length > 20) {
    const oldest = user.activeSessionIds.shift();
    if (oldest) await revokeSessionAsync(oldest);
  }
  await saveFallbackState();

  recordAuditEvent({
    actorId: user.id,
    action: "AUTH_LOGIN_SUCCESS",
    resource: "Session",
    resourceId: signed.sid,
    outcome: "SUCCESS",
    requestId,
    safeMeta: { role: user.role },
  });

  const res = NextResponse.json({
    requestId,
    user: {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      departmentCode: user.departmentCode,
    },
  });

  res.cookies.set(AUTH_SESSION_COOKIE, signed.token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 86400,
  });

  return res;
}
