"use client";

import React from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Bell, Search, LogOut } from "lucide-react";
import { Footer } from "./Footer";

export interface NavItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
}

interface AppShellProps {
  roleLabel: "STUDENT" | "TEACHER STUDIO" | "COORDINATOR" | "COLLEGE ADMIN";
  userName: string;
  userMeta: string;
  navItems: NavItem[];
  activeNav: string;
  onSelectNav: (id: string) => void;
  mobileTabs: NavItem[];
  searchValue?: string;
  onSearchChange?: (val: string) => void;
  children: React.ReactNode;
}

export function AppShell({
  roleLabel,
  userName,
  userMeta,
  navItems,
  activeNav,
  onSelectNav,
  mobileTabs,
  searchValue,
  onSearchChange,
  children,
}: AppShellProps) {
  const router = useRouter();
  const roleBadgeClass =
    roleLabel === "TEACHER STUDIO" || roleLabel === "COORDINATOR"
      ? "bg-[var(--crr-accent)] text-white"
      : "bg-[var(--crr-primary)] text-white";

  async function handleSignOut() {
    await fetch("/api/v1/auth/logout", { method: "POST" });
    router.push("/");
  }

  return (
    <div className="flex min-h-screen flex-col bg-[var(--crr-bg-canvas)]">
      {/* Top Institution Bar */}
      <header className="sticky top-0 z-30 flex h-16 items-center justify-between bg-[var(--crr-secondary)] px-4 text-white shadow-sm lg:px-6">
        <div className="flex items-center gap-3">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white p-0.5">
              <Image
                src="/images/crr-logo.png"
                alt="Sir C. R. Reddy College of Engineering Crest"
                width={32}
                height={32}
                className="h-8 w-8 object-contain"
              />
            </span>
            <span className="font-[family-name:var(--font-montserrat)] text-base font-bold tracking-tight">
              CRR LEARN
            </span>
          </Link>
          <span
            className={`hidden rounded-full px-2.5 py-0.5 text-[10px] font-semibold tracking-wide sm:inline-block ${roleBadgeClass}`}
          >
            {roleLabel}
          </span>
        </div>

        {onSearchChange ? (
          <div className="mx-4 hidden max-w-md flex-1 items-center gap-2 rounded-lg bg-[var(--crr-secondary-dark)] px-3 py-2 lg:flex">
            <Search className="h-4 w-4 text-slate-300" />
            <input
              type="search"
              value={searchValue ?? ""}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search CRR courses, CSE/ECE/IT subjects, faculty..."
              aria-label="Search courses"
              className="w-full bg-transparent text-xs text-white placeholder:text-slate-300 focus:outline-none"
            />
          </div>
        ) : null}

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => void handleSignOut()}
            title="Sign out and clear active session"
            className="inline-flex items-center gap-1 rounded-lg border border-white/20 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 transition hover:bg-white/10 hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" /> Sign Out
          </button>
          <button
            type="button"
            onClick={() => onSelectNav("notifications")}
            aria-label="Notifications"
            className="relative flex h-9 w-9 items-center justify-center rounded-lg hover:bg-white/10"
          >
            <Bell className="h-4 w-4" />
            <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[var(--crr-primary)]" />
          </button>
          <div className="hidden text-right sm:block">
            <p className="text-xs font-semibold leading-tight">{userName}</p>
            <p className="text-[10px] text-slate-300">{userMeta}</p>
          </div>
        </div>
      </header>

      {/* Main Responsive Shell */}
      <div className="flex flex-1 pb-20 lg:pb-0">
        {/* Desktop Sidebar */}
        <aside className="hidden w-60 shrink-0 flex-col border-r border-[var(--crr-border)] bg-white p-3.5 lg:flex">
          <nav aria-label={`${roleLabel} navigation`} className="flex flex-col gap-1">
            {navItems.map((item) => {
              const active = item.id === activeNav;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectNav(item.id)}
                  className={`flex min-h-[40px] items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium transition ${
                    active
                      ? "bg-[var(--crr-primary-soft)] font-semibold text-[var(--crr-primary)]"
                      : "text-[var(--crr-text-secondary)] hover:bg-[var(--crr-bg-canvas)]"
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="mt-auto rounded-xl border border-[var(--crr-border)] bg-[var(--crr-bg-canvas)] p-3 text-[11px] text-[var(--crr-text-muted)]">
            <p className="font-semibold text-[var(--crr-secondary)]">CRRE · Est. 1989</p>
            <p>Autonomous · JNTUK · NAAC &amp; NBA</p>
            <p className="mt-1 text-[10px]">CRR Learn · Production Portal</p>
          </div>
        </aside>

        {/* Content Viewport */}
        <div className="flex flex-1 flex-col">
          <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6 lg:p-8">
            {children}
          </main>
          <Footer />
        </div>
      </div>

      {/* Mobile Bottom Navigation (390px-friendly 44px+ touch targets) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 flex h-16 items-center justify-around border-t border-[var(--crr-border)] bg-white px-2 lg:hidden"
      >
        {mobileTabs.map((tab) => {
          const active = tab.id === activeNav;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectNav(tab.id)}
              className={`flex min-h-[44px] min-w-[56px] flex-col items-center justify-center gap-0.5 rounded-lg px-2 text-[10px] ${
                active
                  ? "font-semibold text-[var(--crr-primary)]"
                  : "text-[var(--crr-text-muted)]"
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
