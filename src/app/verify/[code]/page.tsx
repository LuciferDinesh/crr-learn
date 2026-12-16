import React from "react";
import Link from "next/link";
import Image from "next/image";
import { CRR_INSTITUTION } from "@/data/crr-demo-store";
import { lmsStore } from "@/lib/lms-service";
import { getPrisma, isDatabaseConfigured } from "@/lib/db";
import { CheckCircle2, XCircle, ArrowLeft } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function VerifyCertificatePage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;

  let cert = lmsStore.certificates.find(
    (c) => c.verificationCode.toLowerCase() === code.toLowerCase(),
  );

  if (!cert && isDatabaseConfigured()) {
    const prisma = getPrisma();
    const dbRow = await prisma.certificate.findUnique({
      where: { verificationCode: code },
      include: {
        user: { include: { department: true } },
        course: { include: { instructors: { include: { user: true } } } },
      },
    });
    if (dbRow) {
      cert = {
        verificationCode: dbRow.verificationCode,
        studentName: dbRow.user.fullName,
        rollNo: dbRow.user.rollOrEmpId ?? "CRRE",
        department: dbRow.user.department?.name ?? "Engineering",
        courseCode: dbRow.course.code,
        courseTitle: dbRow.course.title,
        instructorName: dbRow.course.instructors[0]?.user.fullName ?? "CRR Faculty",
        issuedAt: dbRow.issuedAt.toLocaleDateString("en-GB", {
          day: "2-digit",
          month: "short",
          year: "numeric",
        }),
        status: dbRow.revokedAt ? "REVOKED" : "VALID",
      };
    }
  }

  return (
    <div className="min-h-screen bg-[var(--crr-bg-canvas)] p-4 sm:p-10">
      <div className="mx-auto max-w-2xl space-y-6">
        <Link
          href="/student"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--crr-primary)] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" /> Back to CRR Learn
        </Link>

        <div className="rounded-2xl border-2 border-[var(--crr-gold)] bg-white p-6 text-center shadow-sm sm:p-10">
          <div className="mx-auto mb-4 flex w-fit items-center gap-3">
            <Image
              src="/images/crr-logo.png"
              alt="Sir C. R. Reddy College Crest"
              width={64}
              height={64}
              className="h-16 w-16 object-contain"
            />
            <div className="text-left">
              <p className="font-[family-name:var(--font-montserrat)] text-sm font-bold text-[var(--crr-secondary)]">
                {CRR_INSTITUTION.name.toUpperCase()}
              </p>
              <p className="text-[11px] text-[var(--crr-text-muted)]">
                {CRR_INSTITUTION.status}
              </p>
            </div>
          </div>

          {cert && cert.status === "VALID" ? (
            <div className="space-y-4">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--crr-success-bg)] px-3 py-1 text-xs font-semibold text-[var(--crr-success)]">
                <CheckCircle2 className="h-4 w-4" /> VERIFIED INSTITUTIONAL CERTIFICATE
              </span>
              <h1 className="text-2xl font-bold text-[var(--crr-secondary)]">
                {cert.studentName} ({cert.rollNo})
              </h1>
              <p className="text-sm text-[var(--crr-text-secondary)]">
                Successfully completed{" "}
                <strong>
                  {cert.courseCode}: {cert.courseTitle}
                </strong>{" "}
                ({cert.department}) under {cert.instructorName}.
              </p>
              <div className="rounded-xl bg-[var(--crr-bg-canvas)] p-4 text-xs text-[var(--crr-text-muted)]">
                <p>
                  Verification Code:{" "}
                  <strong className="text-[var(--crr-primary)]">
                    {cert.verificationCode}
                  </strong>
                </p>
                <p className="mt-1">Issued: {cert.issuedAt} · Status: {cert.status}</p>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--crr-error-bg)] px-3 py-1 text-xs font-semibold text-[var(--crr-error)]">
                <XCircle className="h-4 w-4" />{" "}
                {cert?.status === "REVOKED" ? "CERTIFICATE REVOKED" : "CERTIFICATE NOT FOUND"}
              </span>
              <p className="text-sm text-[var(--crr-text-muted)]">
                {cert?.status === "REVOKED"
                  ? `Certificate ${cert.verificationCode} has been revoked by College Administration.`
                  : `No valid certificate matches verification code ${code}.`}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
