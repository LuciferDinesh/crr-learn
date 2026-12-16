"use client";

import React from "react";

interface FooterProps {
  compact?: boolean;
}

export function Footer({ compact = false }: FooterProps) {
  return (
    <footer
      className={`border-t border-[var(--crr-border)] bg-white text-xs text-[var(--crr-text-muted)] ${
        compact ? "mt-6 rounded-xl border px-4 py-3" : "px-4 py-4 sm:px-6 lg:px-8"
      }`}
    >
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 text-center sm:flex-row sm:text-left">
        <div>
          <span className="font-semibold text-[var(--crr-secondary)]">
            Sir C. R. Reddy College of Engineering
          </span>{" "}
          <span className="text-[11px]">· Autonomous · Eluru, Andhra Pradesh</span>
        </div>
        <p className="text-[11px] font-medium text-[var(--crr-text-secondary)]">
          Made by{" "}
          <span className="font-bold text-[var(--crr-primary)]">Team Koutilya</span>{" "}
          for{" "}
          <span className="font-semibold text-[var(--crr-secondary)]">
            Sir C. R. Reddy College of Engineering
          </span>
        </p>
      </div>
    </footer>
  );
}
