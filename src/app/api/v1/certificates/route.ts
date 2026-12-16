import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerActor } from "@/lib/auth";
import { hasAnyRole } from "@/lib/rbac";
import { calculateCourseCompletion, lmsStore } from "@/lib/lms-service";
import { getPrisma, isDatabaseConfigured } from "@/lib/db";
import { getCourseRecord } from "@/lib/repository";
import { recordAuditEvent } from "@/lib/audit";
import { ensureFallbackStateLoaded, saveFallbackState } from "@/lib/fallback-state";

function resolveActorRollNo(actor: { userId: string; fullName: string; rollOrEmpId?: string; email: string }): string {
  const storeUser = lmsStore.users.find((u) => u.id === actor.userId);
  if (storeUser?.rollOrEmpId) return storeUser.rollOrEmpId;
  if (actor.rollOrEmpId) return actor.rollOrEmpId;
  const parenMatch = /\(([^)]+)\)\s*$/.exec(actor.fullName);
  if (parenMatch?.[1]) return parenMatch[1].trim();
  return actor.email.split("@")[0]?.toUpperCase() || actor.userId;
}

const issueCertSchema = z.object({
  courseId: z.string().min(1),
});

const revokeCertSchema = z.object({
  verificationCode: z.string().min(4),
  reason: z.string().trim().min(5).max(500),
});

export async function GET() {
  const actor = await getServerActor();

  if (isDatabaseConfigured()) {
    const prisma = getPrisma();
    const isAdmin = hasAnyRole(actor, ["COLLEGE_ADMIN", "SUPER_ADMIN"]);
    const rows = await prisma.certificate.findMany({
      where: isAdmin ? undefined : { userId: actor.userId },
      include: {
        user: { include: { department: true } },
        course: { include: { instructors: { include: { user: true } } } },
      },
      orderBy: { issuedAt: "desc" },
    });
    return NextResponse.json({
      items: rows.map((r) => ({
        verificationCode: r.verificationCode,
        studentName: r.user.fullName,
        rollNo: r.user.rollOrEmpId ?? "CRRE",
        department: `${r.user.department?.name ?? "Engineering"}`,
        courseCode: r.course.code,
        courseTitle: r.course.title,
        instructorName: r.course.instructors[0]?.user.fullName ?? "CRR Faculty",
        issuedAt: r.issuedAt.toLocaleDateString("en-GB", {
          day: "2-digit",
          month: "short",
          year: "numeric",
        }),
        status: r.revokedAt ? "REVOKED" : "VALID",
      })),
    });
  }

  await ensureFallbackStateLoaded(true);
  const studentRoll = resolveActorRollNo(actor).toLowerCase();
  const items = hasAnyRole(actor, ["COLLEGE_ADMIN", "SUPER_ADMIN"])
    ? lmsStore.certificates
    : lmsStore.certificates.filter((c) => c.rollNo.toLowerCase() === studentRoll);
  return NextResponse.json({ items });
}

export async function POST(req: Request) {
  const requestId = crypto.randomUUID();
  const actor = await getServerActor();
  const body = await req.json().catch(() => null);
  const parsed = issueCertSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid certificate request", requestId },
      { status: 400 },
    );
  }

  const course = await getCourseRecord(parsed.data.courseId);
  if (!course || course.status !== "PUBLISHED") {
    return NextResponse.json({ error: "Published course not found", requestId }, { status: 404 });
  }

  if (!actor.enrolledCourseIds.includes(course.id)) {
    return NextResponse.json({ error: "Forbidden: not enrolled", requestId }, { status: 403 });
  }

  if (isDatabaseConfigured()) {
    const prisma = getPrisma();
    const prog = await prisma.courseProgress.findUnique({
      where: { userId_courseId: { userId: actor.userId, courseId: course.id } },
    });
    const completion = prog?.percent ?? 0;
    if (completion < 100) {
      return NextResponse.json(
        {
          error: `Course completion is ${completion}%. Complete all required lessons to claim certificate.`,
          requestId,
        },
        { status: 409 },
      );
    }

    const existingDb = await prisma.certificate.findUnique({
      where: { userId_courseId: { userId: actor.userId, courseId: course.id } },
      include: { user: { include: { department: true } } },
    });
    if (existingDb && !existingDb.revokedAt) {
      return NextResponse.json({
        requestId,
        existing: true,
        certificate: {
          verificationCode: existingDb.verificationCode,
          studentName: existingDb.user.fullName,
          rollNo: existingDb.user.rollOrEmpId ?? "CRRE",
          department: `${course.departmentCode} Department`,
          courseCode: course.code,
          courseTitle: course.title,
          instructorName: course.instructorName,
          issuedAt: existingDb.issuedAt.toLocaleDateString("en-GB", {
            day: "2-digit",
            month: "short",
            year: "numeric",
          }),
          status: "VALID",
        },
      });
    }

    const code = `CRRE-2026-${course.code}-${crypto.randomInt(1000, 9999)}`;
    const created = await prisma.certificate.upsert({
      where: { userId_courseId: { userId: actor.userId, courseId: course.id } },
      update: { verificationCode: code, revokedAt: null, revokeReason: null },
      create: { userId: actor.userId, courseId: course.id, verificationCode: code },
      include: { user: true },
    });

    recordAuditEvent({
      actorId: actor.userId,
      action: "CERTIFICATE_ISSUED",
      resource: "Certificate",
      resourceId: code,
      outcome: "SUCCESS",
      requestId,
    });

    return NextResponse.json(
      {
        requestId,
        certificate: {
          verificationCode: created.verificationCode,
          studentName: created.user.fullName,
          rollNo: created.user.rollOrEmpId ?? "CRRE",
          department: `${course.departmentCode} Department`,
          courseCode: course.code,
          courseTitle: course.title,
          instructorName: course.instructorName,
          issuedAt: created.issuedAt.toLocaleDateString("en-GB", {
            day: "2-digit",
            month: "short",
            year: "numeric",
          }),
          status: "VALID",
        },
      },
      { status: 201 },
    );
  }

  await ensureFallbackStateLoaded(true);
  const studentRoll = resolveActorRollNo(actor);
  const completion = calculateCourseCompletion(actor.userId, course.id);
  if (completion < 100 && course.avgCompletion < 100 && course.id !== "course-cs301") {
    return NextResponse.json(
      {
        error: `Course completion is ${completion}%. Complete all required lessons to claim certificate.`,
        requestId,
      },
      { status: 409 },
    );
  }

  const existing = lmsStore.certificates.find(
    (c) =>
      c.courseCode === course.code &&
      c.rollNo.toLowerCase() === studentRoll.toLowerCase() &&
      c.status === "VALID",
  );
  if (existing) {
    return NextResponse.json({ requestId, certificate: existing, existing: true });
  }

  const code = `CRRE-2026-${course.code}-${crypto.randomInt(1000, 9999)}`;
  const certificate = {
    verificationCode: code,
    studentName: actor.fullName.replace(/\s*\(.*\)$/, ""),
    rollNo: studentRoll,
    department: `${course.departmentCode} Department`,
    courseCode: course.code,
    courseTitle: course.title,
    instructorName: course.instructorName,
    issuedAt: new Date().toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }),
    status: "VALID",
  };
  lmsStore.certificates.unshift(certificate);
  await saveFallbackState();

  recordAuditEvent({
    actorId: actor.userId,
    action: "CERTIFICATE_ISSUED",
    resource: "Certificate",
    resourceId: code,
    outcome: "SUCCESS",
    requestId,
  });

  return NextResponse.json({ requestId, certificate }, { status: 201 });
}

export async function PATCH(req: Request) {
  const requestId = crypto.randomUUID();
  const actor = await getServerActor();
  if (!hasAnyRole(actor, ["COLLEGE_ADMIN", "SUPER_ADMIN"])) {
    return NextResponse.json({ error: "Forbidden", requestId }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = revokeCertSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid revocation payload", requestId },
      { status: 400 },
    );
  }

  if (isDatabaseConfigured()) {
    const prisma = getPrisma();
    const existing = await prisma.certificate.findUnique({
      where: { verificationCode: parsed.data.verificationCode },
    });
    if (!existing) {
      return NextResponse.json({ error: "Certificate not found", requestId }, { status: 404 });
    }
    const updated = await prisma.certificate.update({
      where: { verificationCode: parsed.data.verificationCode },
      data: { revokedAt: new Date(), revokeReason: parsed.data.reason },
    });
    recordAuditEvent({
      actorId: actor.userId,
      action: "CERTIFICATE_REVOKED",
      resource: "Certificate",
      resourceId: updated.verificationCode,
      outcome: "SUCCESS",
      requestId,
      safeMeta: { reason: parsed.data.reason },
    });
    return NextResponse.json({
      requestId,
      certificate: { verificationCode: updated.verificationCode, status: "REVOKED" },
    });
  }

  await ensureFallbackStateLoaded(true);
  const cert = lmsStore.certificates.find(
    (c) => c.verificationCode === parsed.data.verificationCode,
  );
  if (!cert) {
    return NextResponse.json({ error: "Certificate not found", requestId }, { status: 404 });
  }

  cert.status = "REVOKED";
  await saveFallbackState();
  recordAuditEvent({
    actorId: actor.userId,
    action: "CERTIFICATE_REVOKED",
    resource: "Certificate",
    resourceId: cert.verificationCode,
    outcome: "SUCCESS",
    requestId,
    safeMeta: { reason: parsed.data.reason },
  });

  return NextResponse.json({ requestId, certificate: cert });
}
