import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerActor } from "@/lib/auth";
import { hasAnyRole } from "@/lib/rbac";
import { deptCodeEnum } from "@/lib/validation";
import {
  enrollUserInCourse,
  inferDepartmentFromRegdNo,
  lmsStore,
  registerClassSection,
} from "@/lib/lms-service";
import { hashPassword } from "@/lib/password";
import { getPrisma, isDatabaseConfigured } from "@/lib/db";
import { ensureFallbackStateLoaded, saveFallbackState } from "@/lib/fallback-state";
import { recordAuditEvent } from "@/lib/audit";

const importCsvSchema = z.object({
  csvText: z.string().trim().min(3).max(500_000),
  defaultDepartmentCode: deptCodeEnum.default("CSE"),
  defaultClassSection: z.string().trim().max(60).optional(),
  autoEnrollDeptCourses: z.boolean().default(true),
  enrollCourseIds: z.array(z.string().min(1)).max(25).optional(),
});

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req: Request) {
  const requestId = crypto.randomUUID();
  const actor = await getServerActor();
  if (!hasAnyRole(actor, ["COLLEGE_ADMIN", "SUPER_ADMIN"])) {
    return NextResponse.json({ error: "Forbidden", requestId }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = importCsvSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid CSV payload", requestId, details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  await ensureFallbackStateLoaded(true);

  const lines = parsed.data.csvText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  let createdCount = 0;
  let updatedCount = 0;
  const errors: Array<{ line: number; raw: string; reason: string }> = [];
  const provisioned: Array<{
    regdNumber: string;
    name: string;
    email: string;
    departmentCode: string;
    classSection: string;
  }> = [];

  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i] ?? "";
    const parts = raw.split(",").map((cell) => cell.replace(/^"|"$/g, "").trim());
    const regdNumber = parts[0] ?? "";
    const name = parts[1] ?? "";
    const email = (parts[2] ?? "").toLowerCase();
    const rowClass = (parts[3] ?? "").trim();

    // Skip optional header row (`regd number,name,mail id[,class]`)
    if (
      i === 0 &&
      (/regd|roll/i.test(regdNumber) || /mail/i.test(email))
    ) {
      continue;
    }

    if (regdNumber.length < 4 || name.length < 2 || !EMAIL_RE.test(email)) {
      errors.push({
        line: i + 1,
        raw,
        reason: "Expected format: regd number,name,mail id[,class] (valid email required)",
      });
      continue;
    }

    const departmentCode = inferDepartmentFromRegdNo(
      regdNumber,
      parsed.data.defaultDepartmentCode,
    );
    const classSection = rowClass || parsed.data.defaultClassSection?.trim() || `${departmentCode} Cohort`;
    // Initial password is the student's registration number
    const passwordHash = hashPassword(regdNumber);

    const existing = lmsStore.users.find(
      (u) =>
        u.email.toLowerCase() === email ||
        u.rollOrEmpId.toUpperCase() === regdNumber.toUpperCase(),
    );

    if (existing && existing.role !== "STUDENT") {
      errors.push({
        line: i + 1,
        raw,
        reason: `Cannot overwrite privileged ${existing.role} account (${email}) via student CSV import`,
      });
      continue;
    }

    let dbProtectedAccount = false;
    if (isDatabaseConfigured()) {
      try {
        const existingDb = await getPrisma().user.findUnique({
          where: { email },
          include: { roles: true },
        });
        if (existingDb && existingDb.roles.some((r) => r.role !== "STUDENT")) {
          dbProtectedAccount = true;
        }
      } catch {
        // Fallback when DB tables are unavailable
      }
    }
    if (dbProtectedAccount) {
      errors.push({
        line: i + 1,
        raw,
        reason: `Cannot overwrite privileged account (${email}) via student CSV import`,
      });
      continue;
    }

    let userId: string;
    if (existing) {
      existing.fullName = name;
      existing.email = email;
      existing.rollOrEmpId = regdNumber.toUpperCase();
      existing.departmentCode = departmentCode;
      existing.classSection = classSection;
      existing.passwordHash = passwordHash;
      userId = existing.id;
      updatedCount += 1;
    } else {
      userId = `user-${crypto.randomBytes(4).toString("hex")}`;
      lmsStore.users.push({
        id: userId,
        fullName: name,
        email,
        rollOrEmpId: regdNumber.toUpperCase(),
        role: "STUDENT",
        departmentCode,
        classSection,
        mfaEnabled: false,
        passwordHash,
        activeSessionIds: [],
        emailDigestEnabled: true,
      });
      createdCount += 1;
    }

    const courseIdsToEnroll = new Set<string>(parsed.data.enrollCourseIds ?? []);
    if (parsed.data.autoEnrollDeptCourses) {
      for (const c of lmsStore.courses) {
        if (c.status === "PUBLISHED" && c.departmentCode === departmentCode) {
          courseIdsToEnroll.add(c.id);
        }
      }
    }
    for (const cid of courseIdsToEnroll) {
      enrollUserInCourse(userId, cid);
    }

    if (isDatabaseConfigured()) {
      try {
        const prisma = getPrisma();
        const deptRow = await prisma.department.findUnique({
          where: { code: departmentCode },
        });
        const savedDb = await prisma.user.upsert({
          where: { email },
          update: {
            fullName: name,
            rollOrEmpId: regdNumber.toUpperCase(),
            passwordHash,
            ...(deptRow ? { departmentId: deptRow.id } : {}),
          },
          create: {
            email,
            fullName: name,
            rollOrEmpId: regdNumber.toUpperCase(),
            passwordHash,
            mfaEnabled: false,
            ...(deptRow ? { departmentId: deptRow.id } : {}),
            roles: { create: [{ role: "STUDENT" }] },
          },
        });
        const memUser = lmsStore.users.find((u) => u.id === userId);
        if (memUser && memUser.id !== savedDb.id) {
          const prevEnrolled = lmsStore.enrollments.get(memUser.id);
          if (prevEnrolled) {
            lmsStore.enrollments.delete(memUser.id);
            lmsStore.enrollments.set(savedDb.id, prevEnrolled);
          }
          memUser.id = savedDb.id;
        }
        for (const cid of courseIdsToEnroll) {
          await prisma.courseEnrollment
            .upsert({
              where: { courseId_userId: { courseId: cid, userId: savedDb.id } },
              update: { revokedAt: null },
              create: { courseId: cid, userId: savedDb.id, type: "MANDATORY" },
            })
            .catch(() => null);
        }
      } catch {
        // Non-blocking fallback when Postgres tables are not yet migrated
      }
    }

    provisioned.push({
      regdNumber: regdNumber.toUpperCase(),
      name,
      email,
      departmentCode,
      classSection,
    });
  }

  if (createdCount + updatedCount > 0) {
    for (const row of provisioned) {
      if (row.classSection) registerClassSection(row.classSection);
    }
    await saveFallbackState();
  }

  recordAuditEvent({
    actorId: actor.userId,
    action: "ADMIN_BULK_CSV_IMPORT",
    resource: "User",
    outcome: "SUCCESS",
    requestId,
    safeMeta: {
      createdCount,
      updatedCount,
      errorCount: errors.length,
      classSection: parsed.data.defaultClassSection ?? "mixed",
    },
  });

  return NextResponse.json(
    {
      requestId,
      createdCount,
      updatedCount,
      errors,
      provisioned,
    },
    { status: createdCount + updatedCount > 0 ? 201 : 400 },
  );
}
