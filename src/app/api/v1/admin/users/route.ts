import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerActor } from "@/lib/auth";
import { hasAnyRole } from "@/lib/rbac";
import { adminUserRoleSchema, deptCodeEnum } from "@/lib/validation";
import { lmsStore } from "@/lib/lms-service";
import { hashPassword } from "@/lib/password";
import { getPrisma, isDatabaseConfigured } from "@/lib/db";
import { recordAuditEvent } from "@/lib/audit";

const createUserSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email(),
  rollOrEmpId: z.string().trim().min(3).max(30),
  role: z.enum(["STUDENT", "TEACHER", "COORDINATOR", "COLLEGE_ADMIN"]),
  departmentCode: deptCodeEnum,
});

export async function GET() {
  const actor = await getServerActor();
  if (!hasAnyRole(actor, ["COLLEGE_ADMIN", "SUPER_ADMIN"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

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
    mfaEnabled: u.mfaEnabled,
    activeSessionCount: u.activeSessionIds.length,
  }));
  return NextResponse.json({ items: safeUsers });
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

  const tempHash = hashPassword("CrrTemp@2026");

  if (isDatabaseConfigured()) {
    const prisma = getPrisma();
    const existingDb = await prisma.user.findUnique({
      where: { email: parsed.data.email.toLowerCase() },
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
        email: parsed.data.email.toLowerCase(),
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

  if (lmsStore.users.some((u) => u.email.toLowerCase() === parsed.data.email.toLowerCase())) {
    return NextResponse.json({ error: "Email already registered", requestId }, { status: 409 });
  }

  const user = {
    id: `user-${crypto.randomBytes(4).toString("hex")}`,
    fullName: parsed.data.fullName,
    email: parsed.data.email,
    rollOrEmpId: parsed.data.rollOrEmpId,
    role: parsed.data.role,
    departmentCode: parsed.data.departmentCode,
    mfaEnabled: false,
    passwordHash: tempHash,
    activeSessionIds: [],
    emailDigestEnabled: true,
  };
  lmsStore.users.push(user);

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
  const parsed = adminUserRoleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid user role update", requestId, details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  if (isDatabaseConfigured()) {
    const prisma = getPrisma();
    const existingDb = await prisma.user.findUnique({ where: { id: parsed.data.userId } });
    if (!existingDb) {
      return NextResponse.json({ error: "User not found", requestId }, { status: 404 });
    }
    const dept = await prisma.department.findUnique({
      where: { code: parsed.data.departmentCode },
    });
    await prisma.$transaction([
      prisma.user.update({
        where: { id: existingDb.id },
        data: { ...(dept ? { departmentId: dept.id } : {}) },
      }),
      prisma.userRole.deleteMany({ where: { userId: existingDb.id } }),
      prisma.userRole.create({
        data: {
          userId: existingDb.id,
          role: parsed.data.role,
          ...(dept ? { departmentId: dept.id } : {}),
        },
      }),
    ]);
    recordAuditEvent({
      actorId: actor.userId,
      action: "USER_ROLE_UPDATED",
      resource: "User",
      resourceId: existingDb.id,
      outcome: "SUCCESS",
      requestId,
      safeMeta: { newRole: parsed.data.role, department: parsed.data.departmentCode },
    });
    return NextResponse.json({
      requestId,
      user: {
        id: existingDb.id,
        fullName: existingDb.fullName,
        email: existingDb.email,
        role: parsed.data.role,
        departmentCode: parsed.data.departmentCode,
        mfaEnabled: existingDb.mfaEnabled,
      },
    });
  }

  const target = lmsStore.users.find((u) => u.id === parsed.data.userId);
  if (!target) {
    return NextResponse.json({ error: "User not found", requestId }, { status: 404 });
  }

  target.role = parsed.data.role;
  target.departmentCode = parsed.data.departmentCode;

  recordAuditEvent({
    actorId: actor.userId,
    action: "USER_ROLE_UPDATED",
    resource: "User",
    resourceId: target.id,
    outcome: "SUCCESS",
    requestId,
    safeMeta: { newRole: target.role, department: target.departmentCode },
  });

  return NextResponse.json({
    requestId,
    user: {
      id: target.id,
      fullName: target.fullName,
      email: target.email,
      role: target.role,
      departmentCode: target.departmentCode,
      mfaEnabled: target.mfaEnabled,
    },
  });
}
