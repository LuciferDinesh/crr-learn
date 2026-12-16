import React from "react";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";

export default function ForbiddenPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--crr-bg-canvas)] p-6">
      <div className="max-w-md space-y-4 rounded-2xl border border-[var(--crr-error)] bg-white p-8 text-center shadow-sm">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--crr-error-bg)] text-[var(--crr-error)]">
          <ShieldAlert className="h-6 w-6" />
        </span>
        <span className="inline-block rounded-full bg-[var(--crr-error-bg)] px-3 py-1 text-xs font-semibold text-[var(--crr-error)]">
          403 · ACCESS DENIED
        </span>
        <h1 className="text-xl font-bold text-[var(--crr-secondary)]">
          Unauthorized Resource Access
        </h1>
        <p className="text-xs text-[var(--crr-text-muted)]">
          You are not enrolled in or assigned to this course or administrative scope. Access checks are enforced server-side.
        </p>
        <Link
          href="/"
          className="inline-flex min-h-[40px] items-center rounded-lg bg-[var(--crr-secondary)] px-5 py-2 text-xs font-semibold text-white"
        >
          Switch Account / Return Home
        </Link>
      </div>
    </div>
  );
}
