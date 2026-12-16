import React from "react";

export default function GlobalLoading() {
  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6 sm:p-10" aria-busy="true" aria-label="Loading CRR Learn">
      <div className="h-8 w-64 animate-pulse rounded-lg bg-[var(--crr-bg-subtle)]" />
      <div className="h-32 w-full animate-pulse rounded-2xl bg-[var(--crr-bg-subtle)]" />
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="h-44 animate-pulse rounded-xl bg-[var(--crr-bg-subtle)]" />
        <div className="h-44 animate-pulse rounded-xl bg-[var(--crr-bg-subtle)]" />
        <div className="h-44 animate-pulse rounded-xl bg-[var(--crr-bg-subtle)]" />
      </div>
    </div>
  );
}
