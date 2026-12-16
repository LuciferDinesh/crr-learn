import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerActor } from "@/lib/auth";
import { hasAnyRole } from "@/lib/rbac";
import { adminUserUpdateSchema, deptCodeEnum } from "@/lib/validation";
import { lmsStore, registerClassSection } from "@/lib/lms-service";
import { hashPassword } from "@/lib/password";
import { getPrisma, isDatabaseConfigured } from "@/lib/db";
import { ensureFallbackStateLoaded, saveFallbackState } from "@/lib/fallback-state";
import { recordAuditEvent } from "@/lib/audit";
import { revokeSessionAsync } from "@/lib/session";
import { isStrongPassword } from "@/lib/security";

const createUserSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email(),
  rollOrEmpId: z.string().trim().min(2).max(30),
  role: z.enum(["STUDENT", "TEACHER", "COORDINATOR", "COLLEGE_ADMIN"]),
  departmentCode: deptCodeEnum,
  classSection: z.string().trim().max(60).optional(),
  password: z
    .string()
    .transform((v) => v.trim())
    .refine((v) => v.length === 0 || isStrongPassword(v), {
      message: "Password must be 8-128 chars with letters and numbers/symbols when provided",
    })
    .optional(),
});

export async function GET() {
  const actor = await getServerActor();
  if (!hasAnyRole(actor, ["COLLEGE_ADMIN", "SUPER_ADMIN"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  await ensureFallbackStateLoaded(true);

  if (isDatabaseConfigured()) {
    try {
      const dbUsers = await getPrisma().user.findMany({
        include: { roles: true, department: true },
        orderBy: { createdAt: "desc" },
      });
      if (dbUsers.length > 0) {
        const items = dbUsers.map((u) => ({
          id: u.id,
          fullName: u.fullName,
          email: u.email,
          rollOrEmpId: u.rollOrEmpId ?? "CRRE",
          role: u.roles[0]?.role ?? "STUDENT",
          departmentCode: u.department?.code ?? "CSE",
          mfaEnabled: u.mfaEnabled,
          activeSessionCount: 0,
        }));
        return NextResponse.json({ items });
      }
    } catch {
      // Fallback to in-memory store
    }
  }

  const safeUsers = lmsStore.users.map((u) => ({
    id: u.id,
    fullName: u.fullName,
    email: u.email,
    rollOrEmpId: u.rollOrEmpId,
    role: u.role,
    departmentCode: u.departmentCode,
    classSection: u.classSection ?? "",
    mfaEnabled: u.mfaEnabled,
    activeSessionCount: u.activeSessionIds.length,
  }));
  const classes = [
    ...new Set([
      ...lmsStore.sections,
      ...safeUsers.map((u) => u.classSection).filter(Boolean),
    ]),
  ];
  return NextResponse.json({ items: safeUsers, classes });
}

export async function POST(req: Request) {
  const requestId = crypto.randomUUID();
  const actor = await getServerActor();
  if (!hasAnyRole(actor, ["COLLEGE_ADMIN", "SUPER_ADMIN"])) {
    return NextResponse.json({ error: "Forbidden", requestId }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = createUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid user invite payload", requestId, details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  await ensureFallbackStateLoaded(true);

  const initialPassword =
    parsed.data.password && isStrongPassword(parsed.data.password)
      ? parsed.data.password
      : "CrrTemp@2026";
  const tempHash = hashPassword(initialPassword);
  const normalizedEmail = parsed.data.email.toLowerCase();

  if (isDatabaseConfigured()) {
    const prisma = getPrisma();
    const existingDb = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });
    if (existingDb) {
      return NextResponse.json({ error: "Email already registered", requestId }, { status: 409 });
    }
    const dept = await prisma.department.findUnique({
      where: { code: parsed.data.departmentCode },
    });
    const createdDb = await prisma.user.create({
      data: {
        fullName: parsed.data.fullName,
        email: normalizedEmail,
        rollOrEmpId: parsed.data.rollOrEmpId,
        passwordHash: tempHash,
        mfaEnabled: false,
        ...(dept ? { departmentId: dept.id } : {}),
        roles: { create: [{ role: parsed.data.role }] },
      },
    });
    recordAuditEvent({
      actorId: actor.userId,
      action: "USER_PROVISIONED",
      resource: "User",
      resourceId: createdDb.id,
      outcome: "SUCCESS",
      requestId,
      safeMeta: { role: parsed.data.role, department: parsed.data.departmentCode },
    });
    return NextResponse.json(
      {
        requestId,
        user: {
          id: createdDb.id,
          fullName: createdDb.fullName,
          email: createdDb.email,
          rollOrEmpId: createdDb.rollOrEmpId,
          role: parsed.data.role,
          departmentCode: parsed.data.departmentCode,
          mfaEnabled: false,
        },
      },
      { status: 201 },
    );
  }

  if (lmsStore.users.some((u) => u.email.toLowerCase() === normalizedEmail)) {
    return NextResponse.json({ error: "Email already registered", requestId }, { status: 409 });
  }

  const user = {
    id: `user-${crypto.randomBytes(4).toString("hex")}`,
    fullName: parsed.data.fullName,
    email: normalizedEmail,
    rollOrEmpId: parsed.data.rollOrEmpId,
    role: parsed.data.role,
    departmentCode: parsed.data.departmentCode,
    classSection: parsed.data.classSection || undefined,
    mfaEnabled: false,
    passwordHash: tempHash,
    activeSessionIds: [],
    emailDigestEnabled: true,
  };
  lmsStore.users.push(user);
  if (user.classSection) registerClassSection(user.classSection);
  await saveFallbackState();

  recordAuditEvent({
    actorId: actor.userId,
    action: "USER_PROVISIONED",
    resource: "User",
    resourceId: user.id,
    outcome: "SUCCESS",
    requestId,
    safeMeta: { role: user.role, department: user.departmentCode },
  });

  return NextResponse.json(
    {
      requestId,
        user: {
          id: user.id,
          fullName: user.fullName,
          email: user.email,
          rollOrEmpId: user.rollOrEmpId,
          role: user.role,
          departmentCode: user.departmentCode,
          classSection: user.classSection ?? "",
          mfaEnabled: user.mfaEnabled,
        },
    },
    { status: 201 },
  );
}

export async function PATCH(req: Request) {
  const requestId = crypto.randomUUID();
  const actor = await getServerActor();
  if (!hasAnyRole(actor, ["COLLEGE_ADMIN", "SUPER_ADMIN"])) {
    return NextResponse.json({ error: "Forbidden", requestId }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = adminUserUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid user update payload", requestId, details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const {
    userId,
    fullName,
    email,
    rollOrEmpId,
    role,
    departmentCode,
    classSection,
    newPassword,
  } = parsed.data;
  const normalizedEmail = email?.toLowerCase();
  const nextPasswordHash = newPassword ? hashPassword(newPassword) : undefined;

  await ensureFallbackStateLoaded(true);

  if (isDatabaseConfigured()) {
    const prisma = getPrisma();
    const existingDb = await prisma.user.findUnique({
      where: { id: userId },
      include: { roles: true, department: true },
    });
    if (!existingDb) {
      const userCount = await prisma.user.count().catch(() => -1);
      if (userCount !== 0) {
        return NextResponse.json({ error: "User not found", requestId }, { status: 404 });
      }
    } else {
      if (
        !hasAnyRole(actor, ["SUPER_ADMIN"]) &&
        existingDb.roles.some((r) => r.role === "SUPER_ADMIN")
      ) {
        return NextResponse.json(
          { error: "Only SUPER_ADMIN may modify a SUPER_ADMIN account", requestId },
          { status: 403 },
        );
      }
      if (normalizedEmail && normalizedEmail !== existingDb.email.toLowerCase()) {
        const emailOwner = await prisma.user.findUnique({
          where: { email: normalizedEmail },
        });
        if (emailOwner && emailOwner.id !== existingDb.id) {
          return NextResponse.json({ error: "Email already registered", requestId }, { status: 409 });
        }
      }

      const effectiveDeptCode = departmentCode ?? existingDb.department?.code ?? "CSE";
      const dept = departmentCode
        ? await prisma.department.findUnique({ where: { code: departmentCode } })
        : null;
      const effectiveRole = role ?? (existingDb.roles[0]?.role ?? "STUDENT");

      const updatedDb = await prisma.$transaction(async (tx) => {
        const saved = await tx.user.update({
          where: { id: existingDb.id },
          data: {
            ...(fullName !== undefined ? { fullName } : {}),
            ...(normalizedEmail !== undefined ? { email: normalizedEmail } : {}),
            ...(rollOrEmpId !== undefined ? { rollOrEmpId } : {}),
            ...(nextPasswordHash !== undefined ? { passwordHash: nextPasswordHash } : {}),
            ...(dept ? { departmentId: dept.id } : {}),
          },
        });
        if (role !== undefined || dept) {
          const targetDeptId = dept?.id ?? existingDb.departmentId ?? undefined;
          await tx.userRole.deleteMany({ where: { userId: existingDb.id } });
          await tx.userRole.create({
            data: {
              userId: existingDb.id,
              role: effectiveRole,
              ...(targetDeptId ? { departmentId: targetDeptId } : {}),
            },
          });
        }
        return saved;
      });

      const cached = lmsStore.users.find((u) => u.id === existingDb.id);
      if (cached) {
        if (fullName !== undefined) cached.fullName = updatedDb.fullName;
        if (normalizedEmail !== undefined) cached.email = updatedDb.email;
        if (rollOrEmpId !== undefined) cached.rollOrEmpId = updatedDb.rollOrEmpId ?? cached.rollOrEmpId;
        if (nextPasswordHash !== undefined) cached.passwordHash = nextPasswordHash;
        if (role !== undefined) cached.role = effectiveRole as typeof cached.role;
        if (departmentCode !== undefined) cached.departmentCode = effectiveDeptCode;
        if (
          (role !== undefined || normalizedEmail !== undefined || nextPasswordHash !== undefined) &&
          cached.activeSessionIds.length > 0
        ) {
          const sids = [...cached.activeSessionIds];
          cached.activeSessionIds = [];
          await Promise.all(sids.map((sid) => revokeSessionAsync(sid)));
        }
      }

      recordAuditEvent({
        actorId: actor.userId,
        action: nextPasswordHash ? "USER_CREDENTIAL_UPDATED" : "USER_PROFILE_UPDATED",
        resource: "User",
        resourceId: updatedDb.id,
        outcome: "SUCCESS",
        requestId,
        safeMeta: {
          nameUpdated: fullName !== undefined,
          emailUpdated: normalizedEmail !== undefined,
          passwordUpdated: Boolean(nextPasswordHash),
          role: effectiveRole,
          department: effectiveDeptCode,
        },
      });
      return NextResponse.json({
        requestId,
        passwordUpdated: Boolean(nextPasswordHash),
        user: {
          id: updatedDb.id,
          fullName: updatedDb.fullName,
          email: updatedDb.email,
          rollOrEmpId: updatedDb.rollOrEmpId ?? "CRRE",
          role: effectiveRole,
          departmentCode: effectiveDeptCode,
          mfaEnabled: updatedDb.mfaEnabled,
        },
      });
    }
  }

  const target = lmsStore.users.find((u) => u.id === userId);
  if (!target) {
    return NextResponse.json({ error: "User not found", requestId }, { status: 404 });
  }
  if (target.role === "SUPER_ADMIN" && !hasAnyRole(actor, ["SUPER_ADMIN"])) {
    return NextResponse.json(
      { error: "Only SUPER_ADMIN may modify a SUPER_ADMIN account", requestId },
      { status: 403 },
    );
  }
  if (
    normalizedEmail &&
    lmsStore.users.some((u) => u.id !== target.id && u.email.toLowerCase() === normalizedEmail)
  ) {
    return NextResponse.json({ error: "Email already registered", requestId }, { status: 409 });
  }

  if (fullName !== undefined) target.fullName = fullName;
  if (normalizedEmail !== undefined) target.email = normalizedEmail;
  if (rollOrEmpId !== undefined) target.rollOrEmpId = rollOrEmpId;
  if (role !== undefined) target.role = role;
  if (departmentCode !== undefined) target.departmentCode = departmentCode;
  if (classSection !== undefined) {
    target.classSection = classSection || undefined;
    if (target.classSection) registerClassSection(target.classSection);
  }
  if (nextPasswordHash !== undefined) target.passwordHash = nextPasswordHash;
  if (
    (role !== undefined || normalizedEmail !== undefined || nextPasswordHash !== undefined) &&
    target.activeSessionIds.length > 0
  ) {
    const sids = [...target.activeSessionIds];
    target.activeSessionIds = [];
    await Promise.all(sids.map((sid) => revokeSessionAsync(sid)));
  }
  await saveFallbackState();

  recordAuditEvent({
    actorId: actor.userId,
    action: nextPasswordHash ? "USER_CREDENTIAL_UPDATED" : "USER_PROFILE_UPDATED",
    resource: "User",
    resourceId: target.id,
    outcome: "SUCCESS",
    requestId,
    safeMeta: {
      nameUpdated: fullName !== undefined,
      emailUpdated: normalizedEmail !== undefined,
      passwordUpdated: Boolean(nextPasswordHash),
      role: target.role,
      department: target.departmentCode,
    },
  });

  return NextResponse.json({
    requestId,
    passwordUpdated: Boolean(nextPasswordHash),
    user: {
      id: target.id,
      fullName: target.fullName,
      email: target.email,
      rollOrEmpId: target.rollOrEmpId,
      role: target.role,
      departmentCode: target.departmentCode,
      classSection: target.classSection ?? "",
      mfaEnabled: target.mfaEnabled,
    },
  });
}

export async function DELETE(req: Request) {
  const requestId = crypto.randomUUID();
  const actor = await getServerActor();
  if (!hasAnyRole(actor, ["COLLEGE_ADMIN", "SUPER_ADMIN"])) {
    return NextResponse.json({ error: "Forbidden", requestId }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const body = (await req.json().catch(() => ({}))) as { userId?: string };
  const userId = searchParams.get("userId") ?? body.userId;
  if (!userId) {
    return NextResponse.json({ error: "Missing userId", requestId }, { status: 400 });
  }
  if (userId === actor.userId) {
    return NextResponse.json(
      { error: "You cannot delete the currently signed-in Admin account.", requestId },
      { status: 400 },
    );
  }

  await ensureFallbackStateLoaded(true);

  if (isDatabaseConfigured()) {
    try {
      const existingDb = await getPrisma().user.findUnique({
        where: { id: userId },
        include: { roles: true },
      });
      if (!existingDb) {
        return NextResponse.json({ error: "User not found", requestId }, { status: 404 });
      }
      if (
        !hasAnyRole(actor, ["SUPER_ADMIN"]) &&
        existingDb.roles.some((r) => r.role === "SUPER_ADMIN")
      ) {
        return NextResponse.json(
          { error: "Only SUPER_ADMIN may delete a SUPER_ADMIN account", requestId },
          { status: 403 },
        );
      }
      const deletedDb = await getPrisma().user.delete({ where: { id: userId } });
      const cached = lmsStore.users.find((u) => u.id === deletedDb.id);
      if (cached?.activeSessionIds.length) {
        await Promise.all(cached.activeSessionIds.map((sid) => revokeSessionAsync(sid)));
      }
      lmsStore.users = lmsStore.users.filter((u) => u.id !== deletedDb.id);
      lmsStore.enrollments.delete(deletedDb.id);
      recordAuditEvent({
        actorId: actor.userId,
        action: "USER_DELETED",
        resource: "User",
        resourceId: deletedDb.id,
        outcome: "SUCCESS",
        requestId,
      });
      return NextResponse.json({ ok: true, requestId, deletedUserId: deletedDb.id });
    } catch {
      return NextResponse.json({ error: "User not found", requestId }, { status: 404 });
    }
  }

  const idx = lmsStore.users.findIndex((u) => u.id === userId);
  if (idx < 0) {
    return NextResponse.json({ error: "User not found", requestId }, { status: 404 });
  }
  const targetUser = lmsStore.users[idx];
  if (targetUser?.role === "SUPER_ADMIN" && !hasAnyRole(actor, ["SUPER_ADMIN"])) {
    return NextResponse.json(
      { error: "Only SUPER_ADMIN may delete a SUPER_ADMIN account", requestId },
      { status: 403 },
    );
  }
  const [removed] = lmsStore.users.splice(idx, 1);
  if (removed?.activeSessionIds.length) {
    await Promise.all(removed.activeSessionIds.map((sid) => revokeSessionAsync(sid)));
  }
  lmsStore.enrollments.delete(userId);
  await saveFallbackState();

  recordAuditEvent({
    actorId: actor.userId,
    action: "USER_DELETED",
    resource: "User",
    resourceId: removed?.id ?? userId,
    outcome: "SUCCESS",
    requestId,
  });

  return NextResponse.json({ ok: true, requestId, deletedUserId: userId });
}
