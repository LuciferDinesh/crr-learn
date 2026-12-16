"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { CRR_INSTITUTION } from "@/data/crr-demo-store";
import { Footer } from "@/components/Footer";
import { ArrowRight, CheckCircle2, AlertCircle } from "lucide-react";

export default function SignInPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [resetMode, setResetMode] = useState(false);
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [resetStatus, setResetStatus] = useState<string | null>(null);

  async function handleCredentialSignIn(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = (await res.json()) as {
        user?: { role: string };
        error?: string;
      };
      if (!res.ok) {
        setErrorMsg(data.error ?? "Invalid email or password");
        return;
      }
      const role = data.user?.role;
      if (role === "TEACHER") router.push("/teacher");
      else if (role === "COORDINATOR") router.push("/coordinator");
      else if (role === "COLLEGE_ADMIN" || role === "SUPER_ADMIN") router.push("/admin");
      else router.push("/student");
    } finally {
      setSubmitting(false);
    }
  }

  async function requestPasswordReset() {
    setResetStatus(null);
    const res = await fetch("/api/v1/auth/reset-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "REQUEST", email }),
    });
    const data = (await res.json()) as { message?: string; demoResetToken?: string; error?: string };
    if (res.ok) {
      if (data.demoResetToken) setResetToken(data.demoResetToken);
      setResetStatus(data.message ?? "Reset token generated.");
    } else {
      setResetStatus(data.error ?? "Failed to request reset.");
    }
  }

  async function confirmPasswordReset() {
    const res = await fetch("/api/v1/auth/reset-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "CONFIRM", token: resetToken, newPassword }),
    });
    const data = (await res.json()) as { ok?: boolean; error?: string };
    if (res.ok) {
      setResetStatus("Password updated cleanly. You may sign in with your new password.");
      setPassword(newPassword);
      setResetMode(false);
    } else {
      setResetStatus(data.error ?? "Reset confirmation failed.");
    }
  }

  return (
    <div className="flex min-h-screen flex-col lg:flex-row">
      <section className="flex flex-col justify-between bg-[var(--crr-secondary)] p-6 text-white sm:p-10 lg:w-[46%] lg:p-14">
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-4">
            <div className="rounded-2xl bg-white p-3 shadow-sm">
              <Image
                src="/images/crr-logo.png"
                alt="Sir C. R. Reddy College of Engineering Official Crest"
                width={96}
                height={96}
                className="h-20 w-20 object-contain sm:h-24 sm:w-24"
              />
            </div>
            <div className="rounded-2xl bg-white px-4 py-3 shadow-sm">
              <Image
                src="/images/crr-code.png"
                alt="College Code CRRE"
                width={140}
                height={56}
                className="h-14 w-auto object-contain"
              />
            </div>
          </div>

          <div className="inline-block rounded-full bg-[var(--crr-primary)] px-3 py-1 text-xs font-semibold tracking-wide">
            EST. {CRR_INSTITUTION.established} · EAPCET CODE: {CRR_INSTITUTION.eapcetCode}
          </div>

          <div className="space-y-3">
            <h1 className="font-[family-name:var(--font-montserrat)] text-2xl font-bold leading-tight sm:text-3xl lg:text-4xl">
              {CRR_INSTITUTION.name}
            </h1>
            <p className="text-base font-medium text-[var(--crr-primary-soft)]">
              CRR Learn — Institution-Wide Learning Portal
            </p>
            <p className="text-sm leading-relaxed text-slate-200">
              {CRR_INSTITUTION.status}. {CRR_INSTITUTION.accreditation}.
            </p>
          </div>

          <div className="rounded-xl border border-white/15 bg-[var(--crr-secondary-dark)] p-4 text-xs text-slate-200">
            <p className="font-semibold text-[var(--crr-gold)]">
              Motto: &ldquo;{CRR_INSTITUTION.mottoEnglish}&rdquo;
            </p>
            <p className="mt-1 text-slate-300">{CRR_INSTITUTION.location}</p>
          </div>
        </div>

        <p className="mt-8 text-xs text-slate-300">
          Scope: Video Lectures, Resources, Quizzes, Assignments &amp; Verified Certificates · Attendance &amp; Timetable excluded.
        </p>
      </section>

      <main className="flex flex-1 flex-col items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md space-y-6 rounded-2xl border border-[var(--crr-border)] bg-white p-6 shadow-sm sm:p-8">
          <div>
            <h2 className="text-xl font-bold text-[var(--crr-text-primary)]">
              {resetMode ? "Reset Password" : "Sign in to CRR Learn"}
            </h2>
            <p className="mt-1 text-xs text-[var(--crr-text-muted)]">
              Enter your account email and password to access your portal.
            </p>
          </div>

          {errorMsg ? (
            <div className="flex items-center gap-2 rounded-lg bg-[var(--crr-error-bg)] px-3 py-2 text-xs text-[var(--crr-error)]">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          ) : null}

          {resetStatus ? (
            <div className="flex items-center gap-2 rounded-lg bg-[var(--crr-success-bg)] px-3 py-2 text-xs text-[var(--crr-success)]">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{resetStatus}</span>
            </div>
          ) : null}

          {!resetMode ? (
            <form className="space-y-4" onSubmit={(e) => void handleCredentialSignIn(e)}>
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--crr-text-secondary)]">
                  Email Address
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter your email address"
                  required
                  autoComplete="email"
                  className="w-full rounded-lg border border-[var(--crr-border)] bg-[var(--crr-bg-canvas)] px-3 py-2.5 text-sm focus:border-[var(--crr-primary)] focus:outline-none"
                />
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-medium text-[var(--crr-text-secondary)]">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => setResetMode(true)}
                    className="text-xs font-medium text-[var(--crr-accent)] hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  required
                  autoComplete="current-password"
                  className="w-full rounded-lg border border-[var(--crr-border)] bg-[var(--crr-bg-canvas)] px-3 py-2.5 text-sm focus:border-[var(--crr-primary)] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[var(--crr-primary)] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[var(--crr-primary-dark)] disabled:opacity-60"
              >
                {submitting ? "Signing In..." : "Sign In"} <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          ) : (
            <div className="space-y-3 text-xs">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Account email address"
                className="w-full rounded-lg border border-[var(--crr-border)] p-2.5"
              />
              <button
                type="button"
                onClick={() => void requestPasswordReset()}
                className="w-full rounded-lg bg-[var(--crr-secondary)] py-2 font-semibold text-white"
              >
                1. Generate Reset Link / Token
              </button>
              <input
                type="text"
                value={resetToken}
                onChange={(e) => setResetToken(e.target.value)}
                placeholder="Reset token"
                className="w-full rounded-lg border border-[var(--crr-border)] p-2.5"
              />
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New password (min 8 chars)"
                className="w-full rounded-lg border border-[var(--crr-border)] p-2.5"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void confirmPasswordReset()}
                  className="flex-1 rounded-lg bg-[var(--crr-primary)] py-2 font-semibold text-white"
                >
                  2. Confirm Reset
                </button>
                <button
                  type="button"
                  onClick={() => setResetMode(false)}
                  className="rounded-lg border border-[var(--crr-border)] px-3 py-2 font-semibold"
                >
                  Back
                </button>
              </div>
            </div>
          )}
        </div>
        <div className="w-full max-w-md">
          <Footer compact />
        </div>
      </main>
    </div>
  );
}
