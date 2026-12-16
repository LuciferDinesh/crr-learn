"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AppShell, type NavItem } from "@/components/AppShell";
import { usePersistedTab } from "@/lib/use-persisted-tab";
import type { CRRCourse } from "@/data/crr-demo-store";
import {
  Compass,
  BookOpen,
  CheckSquare,
  BarChart3,
  CheckCircle2,
  Download,
  Bell,
} from "lucide-react";

const COORD_NAV: NavItem[] = [
  { id: "overview", label: "Dept. Overview", icon: <Compass className="h-4 w-4" /> },
  { id: "courses", label: "Scoped Courses", icon: <BookOpen className="h-4 w-4" /> },
  { id: "approvals", label: "Dept. Moderation", icon: <CheckSquare className="h-4 w-4" /> },
  { id: "reports", label: "Dept. Analytics", icon: <BarChart3 className="h-4 w-4" /> },
  { id: "notifications", label: "Notifications", icon: <Bell className="h-4 w-4" /> },
];

const MOBILE_TABS: NavItem[] = [
  { id: "overview", label: "Overview", icon: <Compass className="h-4 w-4" /> },
  { id: "courses", label: "Courses", icon: <BookOpen className="h-4 w-4" /> },
  { id: "approvals", label: "Review", icon: <CheckSquare className="h-4 w-4" /> },
  { id: "reports", label: "Reports", icon: <BarChart3 className="h-4 w-4" /> },
];

interface ReportRow {
  departmentCode: string;
  departmentName: string;
  nbaAccredited: boolean;
  publishedCourses: number;
  totalEnrollments: number;
}

const VALID_COORD_TABS = ["overview", "courses", "approvals", "reports", "notifications"] as const;

export default function CoordinatorPortalPage() {
  const [activeNav, setActiveNav] = usePersistedTab("overview", VALID_COORD_TABS);
  const [courses, setCourses] = useState<CRRCourse[]>([]);
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [coordName, setCoordName] = useState("Coordinator");
  const [coordMeta, setCoordMeta] = useState("Department Coordinator");
  const [coordDept, setCoordDept] = useState("Department");
  const [notifications, setNotifications] = useState<
    Array<{ id: string; tag: string; message: string; timeLabel: string; read: boolean }>
  >([]);
  const [notice, setNotice] = useState<string | null>(null);

  const refreshData = useCallback(async () => {
    const [cRes, rRes, nRes] = await Promise.all([
      fetch("/api/v1/teacher/courses"),
      fetch("/api/v1/reports"),
      fetch("/api/v1/notifications"),
    ]);
    if (cRes.ok) {
      const c = (await cRes.json()) as { items: CRRCourse[] };
      setCourses(c.items);
    }
    if (rRes.ok) {
      const r = (await rRes.json()) as { items: ReportRow[] };
      setReports(r.items);
    }
    if (nRes.ok) {
      const n = (await nRes.json()) as {
        items: Array<{ id: string; tag: string; message: string; timeLabel: string; read: boolean }>;
      };
      setNotifications(n.items);
    }
  }, []);

  useEffect(() => {
    async function init() {
      const meRes = await fetch("/api/v1/me");
      if (meRes.ok) {
        const m = (await meRes.json()) as {
          actor?: { fullName?: string; departmentCode?: string };
        };
        if (m.actor?.fullName) setCoordName(m.actor.fullName);
        if (m.actor?.departmentCode) {
          setCoordDept(m.actor.departmentCode);
          setCoordMeta(`Coordinator · Dept. of ${m.actor.departmentCode}`);
        }
      }
      await refreshData();
    }
    void init();
  }, [refreshData]);

  async function moderateCourse(courseId: string, decision: "APPROVE" | "REQUEST_CHANGES") {
    const res = await fetch("/api/v1/admin/courses/review", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        courseId,
        decision,
        reason: `Reviewed by ${coordDept} Department Coordinator against JNTUK R23 syllabus.`,
      }),
    });
    const data = (await res.json()) as { status?: string; error?: string };
    if (res.ok) {
      setNotice(`Course updated to ${data.status} (audited).`);
      await refreshData();
    } else {
      setNotice(data.error ?? "Moderation restricted to assigned department.");
    }
  }

  const pendingCourses = courses.filter((c) => c.status === "IN_REVIEW");

  return (
    <AppShell
      roleLabel="COORDINATOR"
      userName={coordName}
      userMeta={coordMeta}
      navItems={COORD_NAV}
      activeNav={activeNav}
      onSelectNav={(id) => {
        setNotice(null);
        setActiveNav(id);
      }}
      mobileTabs={MOBILE_TABS}
    >
      {notice ? (
        <div className="mb-4 flex items-center gap-1.5 rounded-xl border border-[var(--crr-success)] bg-[var(--crr-success-bg)] px-4 py-2.5 text-xs font-semibold text-[var(--crr-success)]">
          <CheckCircle2 className="h-4 w-4 shrink-0" /> {notice}
        </div>
      ) : null}

      {activeNav === "overview" ? (
        <div className="space-y-6">
          <h1 className="text-xl font-bold sm:text-2xl">
            Department Coordinator Portal · {coordDept}
          </h1>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
            {[
              ["SCOPED COURSES", `${courses.length}`, `${coordDept} Department`],
              ["PUBLISHED", `${courses.filter((c) => c.status === "PUBLISHED").length}`, "Active Subjects"],
              ["IN REVIEW", `${pendingCourses.length}`, "Awaiting HOD Sign-off"],
              ["LEARNERS", `${courses.reduce((s, c) => s + c.enrolledCount, 0)}`, "Dept. Enrollments"],
            ].map(([l, v, s]) => (
              <div key={l} className="rounded-xl border border-[var(--crr-border)] bg-white p-4">
                <p className="text-[10px] font-semibold text-[var(--crr-text-muted)]">{l}</p>
                <p className="mt-1 text-xl font-bold text-[var(--crr-secondary)]">{v}</p>
                <p className="text-[11px] font-medium text-[var(--crr-primary)]">{s}</p>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {activeNav === "courses" ? (
        <div className="space-y-4">
          <h1 className="text-xl font-bold">{coordDept} Department Course Portfolio</h1>
          {courses.map((c) => (
            <div key={c.id} className="flex flex-col justify-between gap-2 rounded-xl border border-[var(--crr-border)] bg-white p-4 sm:flex-row sm:items-center">
              <div>
                <p className="text-sm font-bold">{c.code}: {c.title}</p>
                <p className="text-xs text-[var(--crr-text-muted)]">
                  {c.instructorName} · {c.semester} · {c.lessons.length} Lessons · {c.enrolledCount} Enrolled
                </p>
              </div>
              <span className="w-fit rounded-full bg-[var(--crr-accent-soft)] px-3 py-1 text-xs font-semibold text-[var(--crr-accent)]">
                {c.status}
              </span>
            </div>
          ))}
        </div>
      ) : null}

      {activeNav === "approvals" ? (
        <div className="space-y-4">
          <h1 className="text-xl font-bold">Department Course Moderation Queue</h1>
          {pendingCourses.length === 0 ? (
            <div className="rounded-xl border border-[var(--crr-border)] bg-white p-5 text-xs text-[var(--crr-text-muted)]">
              No {coordDept} courses pending coordinator review.
            </div>
          ) : (
            pendingCourses.map((c) => (
              <div key={c.id} className="space-y-3 rounded-xl border border-[var(--crr-border)] bg-white p-5 text-xs">
                <p className="text-sm font-bold">{c.code}: {c.title}</p>
                <p className="text-[var(--crr-text-secondary)]">{c.instructorName} · {c.lessons.length} Lessons</p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => void moderateCourse(c.id, "APPROVE")} className="rounded-lg bg-[var(--crr-primary)] px-4 py-2 font-semibold text-white">
                    Approve for Catalog
                  </button>
                  <button type="button" onClick={() => void moderateCourse(c.id, "REQUEST_CHANGES")} className="rounded-lg border border-[var(--crr-border)] px-4 py-2 font-semibold">
                    Request Changes
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      ) : null}

      {activeNav === "reports" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-xl font-bold">Institutional &amp; Department Metrics</h1>
            <a href="/api/v1/reports?format=csv" className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[var(--crr-primary)] px-4 py-2 text-xs font-semibold text-white">
              <Download className="h-3.5 w-3.5" /> Export CSV Report
            </a>
          </div>
          <div className="space-y-2">
            {reports.map((r) => (
              <div key={r.departmentCode} className="flex flex-wrap items-center justify-between rounded-xl border border-[var(--crr-border)] bg-white p-4 text-xs">
                <div>
                  <p className="font-bold">{r.departmentCode} — {r.departmentName}</p>
                  <p className="text-[var(--crr-text-muted)]">{r.nbaAccredited ? "NBA Accredited" : "JNTUK R23 Track"}</p>
                </div>
                <span className="font-semibold text-[var(--crr-primary)]">
                  {r.publishedCourses} Published · {r.totalEnrollments} Enrollments
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {activeNav === "notifications" ? (
        <div className="space-y-3">
          <h1 className="text-xl font-bold">Coordinator Notifications</h1>
          {notifications.length === 0 ? (
            <div className="rounded-xl border border-[var(--crr-border)] bg-white p-5 text-xs text-[var(--crr-text-muted)]">
              No pending coordinator notifications.
            </div>
          ) : (
            notifications.map((n) => (
              <div key={n.id} className="rounded-xl border border-[var(--crr-border)] bg-white p-4 text-xs">
                <div className="flex justify-between">
                  <span className="font-semibold text-[var(--crr-primary)]">{n.tag}</span>
                  <span className="text-[var(--crr-text-muted)]">{n.timeLabel}</span>
                </div>
                <p className="mt-1 font-medium">{n.message}</p>
              </div>
            ))
          )}
        </div>
      ) : null}
    </AppShell>
  );
}
