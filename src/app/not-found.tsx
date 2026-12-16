import React from "react";
import Link from "next/link";

export default function NotFoundPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--crr-bg-canvas)] p-6">
      <div className="max-w-md space-y-4 rounded-2xl border border-[var(--crr-border)] bg-white p-8 text-center shadow-sm">
        <span className="inline-block rounded-full bg-[var(--crr-primary-soft)] px-3 py-1 text-xs font-semibold text-[var(--crr-primary)]">
          404 · PAGE NOT FOUND
        </span>
        <h1 className="text-xl font-bold text-[var(--crr-secondary)]">
          Resource not found on CRR Learn
        </h1>
        <p className="text-xs text-[var(--crr-text-muted)]">
          The requested course, lesson, or verification page does not exist or has been archived.
        </p>
        <Link
          href="/"
          className="inline-flex min-h-[40px] items-center rounded-lg bg-[var(--crr-primary)] px-5 py-2 text-xs font-semibold text-white"
        >
          Return to CRR Learn Portal
        </Link>
      </div>
    </div>
  );
}
