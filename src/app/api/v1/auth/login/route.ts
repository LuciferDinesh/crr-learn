import crypto from "crypto";
import { NextResponse } from "next/server";
import { AUTH_SESSION_COOKIE } from "@/lib/auth";
import { lmsStore } from "@/lib/lms-service";
import { verifyPassword } from "@/lib/password";
import { getPrisma, isDatabaseConfigured } from "@/lib/db";
import { ensureFallbackStateLoaded, saveFallbackState } from "@/lib/fallback-state";
import { signSessionToken } from "@/lib/session";
import { loginSchema } from "@/lib/validation";
import { checkRateLimitAsync } from "@/lib/rate-limit";
import { recordAuditEvent } from "@/lib/audit";

export async function POST(req: Request) {
  const requestId = crypto.randomUUID();
  const ip = req.headers.get("x-forwarded-for") ?? "local";
  const rl = await checkRateLimitAsync(`login:${ip}`, 20, 60_000);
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

  await ensureFallbackStateLoaded(true);

  let user: (typeof lmsStore.users)[number] | undefined;

  if (isDatabaseConfigured()) {
    try {
      const dbUser = await getPrisma().user.findUnique({
        where: { email: parsed.data.email.toLowerCase() },
        include: { roles: true, department: true },
      });
      if (dbUser?.passwordHash) {
        const primaryRole = dbUser.roles[0]?.role ?? "STUDENT";
        const hydrated = {
          id: dbUser.id,
          fullName: dbUser.fullName,
          email: dbUser.email,
          rollOrEmpId: dbUser.rollOrEmpId ?? "CRRE",
          role: primaryRole,
          departmentCode: dbUser.department?.code ?? "CSE",
          mfaEnabled: dbUser.mfaEnabled,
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
    user = lmsStore.users.find(
      (u) => u.email.toLowerCase() === parsed.data.email.toLowerCase(),
    );
  }

  if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
    recordAuditEvent({
      actorId: user?.id ?? null,
      action: "AUTH_FAILURE",
      resource: "Session",
      outcome: "DENIED",
      requestId,
      safeMeta: { email: parsed.data.email },
    });
    return NextResponse.json({ error: "Invalid credentials", requestId }, { status: 401 });
  }

  const signed = signSessionToken(user.id, user.role);
  user.activeSessionIds.push(signed.sid);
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
    path: "/",
    maxAge: 86400,
  });

  return res;
}
