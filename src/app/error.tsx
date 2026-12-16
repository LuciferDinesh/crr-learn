"use client";

import React from "react";
import Link from "next/link";
import { AlertTriangle, RefreshCw } from "lucide-react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--crr-bg-canvas)] p-6">
      <div className="max-w-md space-y-4 rounded-2xl border border-[var(--crr-error)] bg-white p-8 text-center shadow-sm">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--crr-error-bg)] text-[var(--crr-error)]">
          <AlertTriangle className="h-6 w-6" />
        </span>
        <h1 className="text-xl font-bold text-[var(--crr-secondary)]">Something went wrong</h1>
        <p className="text-xs text-[var(--crr-text-muted)]">
          An unexpected error occurred while loading CRR Learn.
          {error.digest ? ` Reference: ${error.digest}` : ""}
        </p>
        <div className="flex justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={reset}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[var(--crr-primary)] px-4 py-2 text-xs font-semibold text-white"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Try Again
          </button>
          <Link
            href="/"
            className="inline-flex min-h-[40px] items-center rounded-lg border border-[var(--crr-border)] px-4 py-2 text-xs font-semibold"
          >
            Back Home
          </Link>
        </div>
      </div>
    </div>
  );
}
