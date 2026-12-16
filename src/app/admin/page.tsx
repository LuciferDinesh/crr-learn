"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AppShell, type NavItem } from "@/components/AppShell";
import { usePersistedTab } from "@/lib/use-persisted-tab";
import { type CRRCourse } from "@/data/crr-demo-store";
import {
  Shield,
  Users,
  Building2,
  CheckSquare,
  BookOpen,
  FileSpreadsheet,
  Activity,
  Settings,
  CheckCircle2,
  Download,
  UserPlus,
  LogOut,
  Award,
  Archive,
  Pencil,
  Eye,
  EyeOff,
  Save,
  X,
  GraduationCap,
  Folder,
  FolderOpen,
  FolderPlus,
  ChevronDown,
  ChevronRight,
  Trash2,
} from "lucide-react";

const ADMIN_NAV: NavItem[] = [
  { id: "overview", label: "Overview", icon: <Shield className="h-4 w-4" /> },
  { id: "users", label: "Users & Roles", icon: <Users className="h-4 w-4" /> },
  { id: "departments", label: "Depts & Categories", icon: <Building2 className="h-4 w-4" /> },
  { id: "approvals", label: "Course Approvals", icon: <CheckSquare className="h-4 w-4" /> },
  { id: "catalog", label: "Catalog & Lifecycle", icon: <BookOpen className="h-4 w-4" /> },
  { id: "reports", label: "Reports & Certs", icon: <FileSpreadsheet className="h-4 w-4" /> },
  { id: "audit", label: "Audit Logs", icon: <Activity className="h-4 w-4" /> },
  { id: "settings", label: "Platform Settings", icon: <Settings className="h-4 w-4" /> },
];

const MOBILE_TABS: NavItem[] = [
  { id: "overview", label: "Overview", icon: <Shield className="h-4 w-4" /> },
  { id: "users", label: "Users", icon: <Users className="h-4 w-4" /> },
  { id: "approvals", label: "Approve", icon: <CheckSquare className="h-4 w-4" /> },
  { id: "reports", label: "Reports", icon: <FileSpreadsheet className="h-4 w-4" /> },
  { id: "audit", label: "Audit", icon: <Activity className="h-4 w-4" /> },
];

interface ManagedUser {
  id: string;
  fullName: string;
  email: string;
  rollOrEmpId: string;
  role: string;
  departmentCode: string;
  classSection?: string;
  mfaEnabled: boolean;
  activeSessionCount?: number;
}

interface ReportRow {
  departmentCode: string;
  departmentName: string;
  nbaAccredited: boolean;
  publishedCourses: number;
  totalEnrollments: number;
}

interface DepartmentItem {
  code: string;
  name: string;
  nba: boolean;
  coursesCount: number;
  studentsCount: number;
}

interface CategoryItem {
  id: string;
  slug: string;
  name: string;
}

interface CertificateRow {
  verificationCode: string;
  studentName: string;
  rollNo: string;
  courseCode: string;
  courseTitle: string;
  issuedAt: string;
  status: string;
}

interface PlatformSettingsState {
  requireAdminApproval: boolean;
  videoProvider: "CRR Native Stream" | "Mux" | "Cloudflare Stream";
  signedPlaybackTtlMinutes: number;
  retentionAcademicYears: number;
  certificateSignatory: string;
}

interface AuditRow {
  action: string;
  resource: string;
  resourceId?: string;
  outcome: string;
  requestId: string;
  timestamp: string;
}

const VALID_ADMIN_TABS = [
  "overview",
  "users",
  "departments",
  "approvals",
  "catalog",
  "reports",
  "audit",
  "settings",
  "notifications",
] as const;

export default function AdminConsolePage() {
  const [activeNav, setActiveNav] = usePersistedTab("overview", VALID_ADMIN_TABS);
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [userClasses, setUserClasses] = useState<string[]>([]);
  const [courses, setCourses] = useState<CRRCourse[]>([]);
  const [departments, setDepartments] = useState<DepartmentItem[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [certificates, setCertificates] = useState<CertificateRow[]>([]);
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [auditRows, setAuditRows] = useState<AuditRow[]>([]);
  const [settings, setSettings] = useState<PlatformSettingsState>({
    requireAdminApproval: true,
    videoProvider: "CRR Native Stream",
    signedPlaybackTtlMinutes: 15,
    retentionAcademicYears: 5,
    certificateSignatory: "Principal, Sir C. R. Reddy College of Engineering",
  });

  const [adminName, setAdminName] = useState("College Admin");
  const [currentAdminId, setCurrentAdminId] = useState<string | null>(null);
  const adminMeta = "Principal / College Admin";
  const [reviewOutcome, setReviewOutcome] = useState<string | null>(null);
  const [cohortDept, setCohortDept] = useState("CSE");
  const [cohortClassSection, setCohortClassSection] = useState("ALL");
  const [cohortCourseId, setCohortCourseId] = useState("course-cs301");

  // Invite user & Class-wise CSV importer
  const [inviteName, setInviteName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRoll, setInviteRoll] = useState("");
  const [invitePassword, setInvitePassword] = useState("");
  const [inviteRole, setInviteRole] = useState<"STUDENT" | "TEACHER" | "COORDINATOR" | "COLLEGE_ADMIN">("STUDENT");
  const [inviteDept, setInviteDept] = useState("CSE");
  const [inviteClassSection, setInviteClassSection] = useState("III B.Tech CSE - A");

  // User list filters & Folder state
  const [userSearchFilter, setUserSearchFilter] = useState("");
  const [userDeptFilter, setUserDeptFilter] = useState("ALL");
  const [userClassFilter, setUserClassFilter] = useState("ALL");
  const [newSectionYear, setNewSectionYear] = useState("III B.Tech");
  const [newSectionDept, setNewSectionDept] = useState("CSE");
  const [newSectionSuffix, setNewSectionSuffix] = useState("B");
  const [newSectionCustom, setNewSectionCustom] = useState("");
  const [openRoleFolders, setOpenRoleFolders] = useState<Record<string, boolean>>({
    students: true,
    teachers: false,
    coordinators: false,
    admins: false,
  });
  const [openSectionFolders, setOpenSectionFolders] = useState<Record<string, boolean>>({});

  // Edit user drawer
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editFullName, setEditFullName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editRollOrEmpId, setEditRollOrEmpId] = useState("");
  const [editRole, setEditRole] = useState<"STUDENT" | "TEACHER" | "COORDINATOR" | "COLLEGE_ADMIN">("STUDENT");
  const [editDept, setEditDept] = useState("CSE");
  const [editClassSection, setEditClassSection] = useState("");
  const [editPassword, setEditPassword] = useState("");
  const [showEditPassword, setShowEditPassword] = useState(false);
  const [editUserError, setEditUserError] = useState<string | null>(null);
  const [savingUserEdit, setSavingUserEdit] = useState(false);
  const [csvRoster, setCsvRoster] = useState(
    "regd number,name,mail id\n22B81A0545,A. Sai Kiran,saikiran@gmail.com\n22B81A4211,K. Divya Sree,divyasree@outlook.com",
  );
  const [csvDefaultDept, setCsvDefaultDept] = useState("CSE");
  const [csvProgramYear, setCsvProgramYear] = useState("III B.Tech");
  const [csvSectionLetter, setCsvSectionLetter] = useState("A");
  const [csvCustomClass, setCsvCustomClass] = useState("");
  const [csvAutoEnroll, setCsvAutoEnroll] = useState(true);
  const [csvEnrollCourseId, setCsvEnrollCourseId] = useState("");

  // Category & Certificate Revocation
  const [newCategoryName, setNewCategoryName] = useState("");
  const [revokeReasons, setRevokeReasons] = useState<Record<string, string>>({});

  const refreshAdmin = useCallback(async () => {
    const [uRes, cRes, dRes, certRes, aRes, sRes, rRes] = await Promise.all([
      fetch("/api/v1/admin/users"),
      fetch("/api/v1/teacher/courses"),
      fetch("/api/v1/admin/departments"),
      fetch("/api/v1/certificates"),
      fetch("/api/v1/audit"),
      fetch("/api/v1/admin/settings"),
      fetch("/api/v1/reports"),
    ]);
    if (uRes.ok) {
      const u = (await uRes.json()) as { items: ManagedUser[]; classes?: string[] };
      setUsers(u.items);
      setUserClasses(u.classes ?? []);
    }
    if (cRes.ok) {
      const c = (await cRes.json()) as { items: CRRCourse[] };
      setCourses(c.items);
    }
    if (dRes.ok) {
      const d = (await dRes.json()) as {
        departments: DepartmentItem[];
        categories: CategoryItem[];
      };
      setDepartments(d.departments);
      setCategories(d.categories);
    }
    if (certRes.ok) {
      const cert = (await certRes.json()) as { items: CertificateRow[] };
      setCertificates(cert.items);
    }
    if (aRes.ok) {
      const a = (await aRes.json()) as { items: AuditRow[] };
      setAuditRows(a.items);
    }
    if (sRes.ok) {
      const s = (await sRes.json()) as { settings: PlatformSettingsState };
      setSettings(s.settings);
    }
    if (rRes.ok) {
      const r = (await rRes.json()) as { items: ReportRow[] };
      setReports(r.items);
    }
  }, []);

  useEffect(() => {
    async function init() {
      const meRes = await fetch("/api/v1/me");
      if (meRes.ok) {
        const m = (await meRes.json()) as {
          actor?: { userId?: string; fullName?: string };
        };
        if (m.actor?.userId) setCurrentAdminId(m.actor.userId);
        if (m.actor?.fullName) setAdminName(m.actor.fullName);
      }
      await refreshAdmin();
    }
    void init();
  }, [refreshAdmin]);

  const resolvedCsvClass =
    csvCustomClass.trim() || `${csvProgramYear} ${csvDefaultDept} - ${csvSectionLetter}`;

  const resolvedNewSection =
    newSectionCustom.trim() ||
    `${newSectionYear} ${newSectionDept} - ${newSectionSuffix.trim() || "A"}`;

  async function addSectionFolder(explicitName?: string) {
    const name = (explicitName ?? resolvedNewSection).trim();
    if (name.length < 2) return;
    const res = await fetch("/api/v1/admin/sections", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    const data = (await res.json()) as { section?: string; error?: string; existing?: boolean };
    if (res.ok) {
      setNewSectionCustom("");
      setOpenRoleFolders((prev) => ({ ...prev, students: true }));
      setOpenSectionFolders((prev) => ({ ...prev, [data.section ?? name]: true }));
      setInviteClassSection(data.section ?? name);
      setCsvCustomClass(data.section ?? name);
      setReviewOutcome(
        data.existing
          ? `Section folder "${data.section ?? name}" already exists.`
          : `Added section folder "${data.section ?? name}".`,
      );
      await refreshAdmin();
    } else {
      setReviewOutcome(data.error ?? "Unable to create section folder.");
    }
  }

  async function deleteSectionFolder(name: string) {
    const res = await fetch("/api/v1/admin/sections", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    const data = (await res.json()) as { error?: string };
    if (res.ok) {
      setReviewOutcome(`Removed empty section folder "${name}".`);
      await refreshAdmin();
    } else {
      setReviewOutcome(data.error ?? "Unable to remove section folder.");
    }
  }

  function downloadSampleClassCsv() {
    const sample = [
      "regd number,name,mail id,class",
      `22B81A0545,A. Sai Kiran,saikiran@gmail.com,${resolvedCsvClass}`,
      `22B81A4211,K. Divya Sree,divyasree@outlook.com,${resolvedCsvClass}`,
    ].join("\n");
    const blob = new Blob([sample], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `crr-learn-${csvDefaultDept.toLowerCase()}-class-template.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function inviteUser() {
    if (!inviteName.trim() || !inviteEmail.trim() || !inviteRoll.trim()) return;
    const res = await fetch("/api/v1/admin/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: inviteName.trim(),
        email: inviteEmail.trim(),
        rollOrEmpId: inviteRoll.trim(),
        role: inviteRole,
        departmentCode: inviteDept,
        ...(inviteRole === "STUDENT" && inviteClassSection.trim()
          ? { classSection: inviteClassSection.trim() }
          : {}),
        ...(invitePassword.trim() ? { password: invitePassword.trim() } : {}),
      }),
    });
    const data = (await res.json()) as { error?: string };
    if (res.ok) {
      setInviteName("");
      setInviteEmail("");
      setInviteRoll("");
      setInvitePassword("");
      setReviewOutcome(`Provisioned ${inviteRole} account (${inviteEmail}) and audited.`);
      await refreshAdmin();
    } else {
      setReviewOutcome(data.error ?? "Invite failed");
    }
  }

  async function importCsvRoster() {
    const res = await fetch("/api/v1/admin/users/import-csv", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        csvText: csvRoster,
        defaultDepartmentCode: csvDefaultDept,
        defaultClassSection: resolvedCsvClass,
        autoEnrollDeptCourses: csvAutoEnroll,
        enrollCourseIds: csvEnrollCourseId ? [csvEnrollCourseId] : [],
      }),
    });
    const data = (await res.json()) as {
      createdCount?: number;
      updatedCount?: number;
      defaultClassSection?: string;
      enrolledCount?: number;
      errors?: Array<{ line: number; reason: string }>;
      error?: string;
    };
    if (res.ok) {
      setReviewOutcome(
        `Class ${data.defaultClassSection ?? resolvedCsvClass} import: ${data.createdCount ?? 0} created, ${data.updatedCount ?? 0} updated${
          data.enrolledCount ? `, ${data.enrolledCount} course enrollments applied` : ""
        } (password = regd number).${data.errors?.length ? ` ${data.errors.length} row(s) skipped.` : ""}`,
      );
      await refreshAdmin();
    } else {
      setReviewOutcome(data.error ?? "CSV import failed");
    }
  }

  async function revokeUserSessions(userId: string, fullName: string) {
    const res = await fetch("/api/v1/auth/revoke-sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId }),
    });
    if (res.ok) {
      setReviewOutcome(`Revoked all active tokens/sessions for ${fullName} (audited).`);
      await refreshAdmin();
    }
  }

  async function updateUserRole(userId: string, role: string, departmentCode: string) {
    const res = await fetch("/api/v1/admin/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, role, departmentCode }),
    });
    const data = (await res.json()) as { error?: string };
    if (res.ok) {
      setReviewOutcome(`Updated role for ${userId} → ${role} (audited).`);
      await refreshAdmin();
    } else {
      setReviewOutcome(data.error ?? "Role update failed — refreshing list.");
      if (res.status === 404) await refreshAdmin();
    }
  }

  function startEditingUser(user: ManagedUser) {
    setEditingUserId(user.id);
    setEditFullName(user.fullName);
    setEditEmail(user.email);
    setEditRollOrEmpId(user.rollOrEmpId);
    setEditRole(user.role as "STUDENT" | "TEACHER" | "COORDINATOR" | "COLLEGE_ADMIN");
    setEditDept(user.departmentCode);
    setEditClassSection(user.classSection ?? "");
    setEditPassword("");
    setShowEditPassword(false);
    setEditUserError(null);
  }

  function cancelEditingUser() {
    setEditingUserId(null);
    setEditPassword("");
    setEditUserError(null);
  }

  async function saveUserEdits(e: React.FormEvent) {
    e.preventDefault();
    if (!editingUserId) return;
    const trimmedName = editFullName.trim();
    const trimmedEmail = editEmail.trim();
    const trimmedRoll = editRollOrEmpId.trim();
    const trimmedPassword = editPassword.trim();

    if (trimmedName.length < 2) {
      setEditUserError("Full name must be at least 2 characters.");
      return;
    }
    if (!trimmedEmail.includes("@")) {
      setEditUserError("Please enter a valid email address.");
      return;
    }
    if (trimmedRoll.length < 2) {
      setEditUserError("Roll / Emp ID must be at least 2 characters.");
      return;
    }
    if (trimmedPassword.length > 0 && trimmedPassword.length < 6) {
      setEditUserError("New password must be at least 6 characters (or leave blank to keep current password).");
      return;
    }

    setSavingUserEdit(true);
    setEditUserError(null);
    try {
      const res = await fetch("/api/v1/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: editingUserId,
          fullName: trimmedName,
          email: trimmedEmail,
          rollOrEmpId: trimmedRoll,
          role: editRole,
          departmentCode: editDept,
          classSection: editClassSection.trim(),
          ...(trimmedPassword ? { newPassword: trimmedPassword } : {}),
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        passwordUpdated?: boolean;
        user?: { id: string; fullName: string; email: string };
      };
      if (!res.ok) {
        if (res.status === 404) {
          await refreshAdmin();
          setEditUserError(
            "User record was stale from a previous server instance; user list has been refreshed.",
          );
        } else {
          setEditUserError(data.error ?? "Unable to save user changes.");
        }
        return;
      }
      if (currentAdminId && data.user?.id === currentAdminId && data.user.fullName) {
        setAdminName(data.user.fullName);
      }
      setReviewOutcome(
        `Updated ${data.user?.fullName ?? trimmedName} (${data.user?.email ?? trimmedEmail})${
          data.passwordUpdated ? " and password" : ""
        }.`,
      );
      cancelEditingUser();
      await refreshAdmin();
    } catch {
      setEditUserError("Network error while saving user changes.");
    } finally {
      setSavingUserEdit(false);
    }
  }

  async function createCategory() {
    if (!newCategoryName.trim()) return;
    const res = await fetch("/api/v1/admin/departments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: newCategoryName.trim() }),
    });
    if (res.ok) {
      setNewCategoryName("");
      setReviewOutcome("Added new institutional course category.");
      await refreshAdmin();
    }
  }

  async function submitCourseDecision(
    courseId: string,
    decision: "APPROVE" | "REQUEST_CHANGES" | "REJECT",
  ) {
    const res = await fetch("/api/v1/admin/courses/review", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        courseId,
        decision,
        reason: "Reviewed against JNTUK R23 syllabus and video readiness gate.",
      }),
    });
    const data = (await res.json()) as {
      decision?: string;
      status?: string;
      requestId?: string;
      error?: string;
    };
    if (res.ok) {
      setReviewOutcome(`Decision ${data.decision} → Status ${data.status} (req: ${data.requestId}).`);
      await refreshAdmin();
    } else {
      setReviewOutcome(data.error ?? "Review failed");
    }
  }

  async function updateCourseLifecycle(courseId: string, status: "PUBLISHED" | "DRAFT" | "ARCHIVED") {
    const res = await fetch("/api/v1/admin/courses", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ courseId, status }),
    });
    if (res.ok) {
      setReviewOutcome(`Course ${courseId} transitioned to ${status}.`);
      await refreshAdmin();
    }
  }

  async function enrollCohort() {
    const res = await fetch("/api/v1/admin/enrollments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        courseId: cohortCourseId,
        departmentCode: cohortDept,
        ...(cohortClassSection !== "ALL" ? { classSection: cohortClassSection } : {}),
        enrollmentType: "MANDATORY",
      }),
    });
    const data = (await res.json()) as { enrolledStudents?: number; error?: string };
    if (res.ok) {
      const targetLabel =
        cohortClassSection !== "ALL" ? `${cohortClassSection} (${cohortDept})` : `${cohortDept} dept`;
      setReviewOutcome(
        `Bulk enrolled ${data.enrolledStudents ?? 0} student(s) in ${targetLabel} into ${cohortCourseId} (audited).`,
      );
      await refreshAdmin();
    } else {
      setReviewOutcome(data.error ?? "Cohort enrollment failed");
    }
  }

  async function revokeCertificate(verificationCode: string) {
    const reason = revokeReasons[verificationCode] || "Academic misconduct or grade revision";
    const res = await fetch("/api/v1/certificates", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ verificationCode, reason }),
    });
    if (res.ok) {
      setReviewOutcome(`Certificate ${verificationCode} marked REVOKED (audited).`);
      await refreshAdmin();
    }
  }

  async function savePlatformSettings() {
    const res = await fetch("/api/v1/admin/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(settings),
    });
    if (res.ok) {
      setReviewOutcome("Platform governance settings saved and audited.");
      await refreshAdmin();
    }
  }

  const pendingCourses = courses.filter((c) => c.status === "IN_REVIEW");
  const filteredUsers = users.filter((u) => {
    if (userDeptFilter !== "ALL" && u.departmentCode !== userDeptFilter) return false;
    if (userClassFilter === "UNASSIGNED" && u.classSection) return false;
    if (
      userClassFilter !== "ALL" &&
      userClassFilter !== "UNASSIGNED" &&
      (u.classSection ?? "") !== userClassFilter
    ) {
      return false;
    }
    if (userSearchFilter.trim()) {
      const q = userSearchFilter.toLowerCase();
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.rollOrEmpId.toLowerCase().includes(q) ||
        (u.classSection ?? "").toLowerCase().includes(q)
      );
    }
    return true;
  });

  const isSearchingUsers = Boolean(userSearchFilter.trim()) || userDeptFilter !== "ALL" || userClassFilter !== "ALL";
  const studentUsers = filteredUsers.filter((u) => u.role === "STUDENT");
  const teacherUsers = filteredUsers.filter((u) => u.role === "TEACHER");
  const coordinatorUsers = filteredUsers.filter((u) => u.role === "COORDINATOR");
  const adminUsers = filteredUsers.filter(
    (u) => u.role === "COLLEGE_ADMIN" || u.role === "SUPER_ADMIN",
  );

  const sectionFolderNames = [
    ...new Set([
      ...userClasses,
      ...studentUsers.map((u) => u.classSection).filter((s): s is string => Boolean(s)),
    ]),
  ].filter((sec) => {
    if (userClassFilter === "UNASSIGNED") return false;
    if (userClassFilter !== "ALL" && sec !== userClassFilter) return false;
    if (userSearchFilter.trim()) {
      const q = userSearchFilter.toLowerCase();
      const hasMatchingStudent = studentUsers.some((u) => (u.classSection ?? "") === sec);
      return hasMatchingStudent || sec.toLowerCase().includes(q);
    }
    return true;
  });
  const unassignedStudents = studentUsers.filter((u) => !u.classSection);

  function renderUserCard(u: ManagedUser) {
    const isEditing = editingUserId === u.id;
    return (
      <div key={u.id} className="space-y-3 rounded-xl border border-[var(--crr-border)] bg-white p-4">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-bold">{u.fullName}</p>
              {u.classSection ? (
                <span className="rounded-full bg-[var(--crr-primary-soft)] px-2.5 py-0.5 text-[10px] font-semibold text-[var(--crr-primary)]">
                  {u.classSection}
                </span>
              ) : null}
            </div>
            <p className="text-xs text-[var(--crr-text-muted)]">
              {u.email} · {u.rollOrEmpId} · {u.departmentCode}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              aria-label={`Role for ${u.fullName}`}
              value={u.role}
              onChange={(e) => void updateUserRole(u.id, e.target.value, u.departmentCode)}
              className="rounded-lg border border-[var(--crr-border)] bg-[var(--crr-bg-canvas)] px-2.5 py-1.5 font-semibold"
            >
              <option value="STUDENT">STUDENT</option>
              <option value="TEACHER">TEACHER</option>
              <option value="COORDINATOR">COORDINATOR</option>
              <option value="COLLEGE_ADMIN">COLLEGE_ADMIN</option>
            </select>
            <button
              type="button"
              onClick={() => (isEditing ? cancelEditingUser() : startEditingUser(u))}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--crr-primary)] px-2.5 py-1.5 font-semibold text-[var(--crr-primary)] hover:bg-[var(--crr-primary-soft)]"
            >
              <Pencil className="h-3 w-3" /> {isEditing ? "Close" : "Edit"}
            </button>
            <button
              type="button"
              onClick={() => void revokeUserSessions(u.id, u.fullName)}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--crr-error)] px-2.5 py-1.5 font-semibold text-[var(--crr-error)]"
            >
              <LogOut className="h-3 w-3" /> Revoke Sessions ({u.activeSessionCount ?? 0})
            </button>
          </div>
        </div>

        {isEditing ? (
          <form
            onSubmit={(e) => void saveUserEdits(e)}
            className="space-y-3 rounded-lg border border-[var(--crr-border)] bg-[var(--crr-bg-canvas)] p-3.5 text-xs"
          >
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="mb-1 block font-semibold text-[var(--crr-text-secondary)]">
                  Full Name
                </label>
                <input
                  type="text"
                  value={editFullName}
                  onChange={(e) => setEditFullName(e.target.value)}
                  required
                  className="w-full rounded-lg border border-[var(--crr-border)] bg-white px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-[var(--crr-text-secondary)]">
                  Email Address
                </label>
                <input
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  required
                  className="w-full rounded-lg border border-[var(--crr-border)] bg-white px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-[var(--crr-text-secondary)]">
                  Roll / Emp ID
                </label>
                <input
                  type="text"
                  value={editRollOrEmpId}
                  onChange={(e) => setEditRollOrEmpId(e.target.value)}
                  required
                  className="w-full rounded-lg border border-[var(--crr-border)] bg-white px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-[var(--crr-text-secondary)]">
                  Role
                </label>
                <select
                  value={editRole}
                  onChange={(e) => setEditRole(e.target.value as typeof editRole)}
                  className="w-full rounded-lg border border-[var(--crr-border)] bg-white px-2.5 py-1.5"
                >
                  <option value="STUDENT">STUDENT</option>
                  <option value="TEACHER">TEACHER</option>
                  <option value="COORDINATOR">COORDINATOR</option>
                  <option value="COLLEGE_ADMIN">COLLEGE_ADMIN</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-semibold text-[var(--crr-text-secondary)]">
                  Department
                </label>
                <select
                  value={editDept}
                  onChange={(e) => setEditDept(e.target.value)}
                  className="w-full rounded-lg border border-[var(--crr-border)] bg-white px-2.5 py-1.5"
                >
                  {departments.map((d) => (
                    <option key={d.code} value={d.code}>{d.code}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-semibold text-[var(--crr-text-secondary)]">
                  Class / Section
                </label>
                <input
                  type="text"
                  list="crr-section-datalist"
                  value={editClassSection}
                  onChange={(e) => setEditClassSection(e.target.value)}
                  placeholder="e.g. III B.Tech CSE - A"
                  className="w-full rounded-lg border border-[var(--crr-border)] bg-white px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-[var(--crr-text-secondary)]">
                  New Password (optional)
                </label>
                <div className="relative flex items-center">
                  <input
                    type={showEditPassword ? "text" : "password"}
                    value={editPassword}
                    onChange={(e) => setEditPassword(e.target.value)}
                    placeholder="Leave blank to keep current"
                    className="w-full rounded-lg border border-[var(--crr-border)] bg-white px-2.5 py-1.5 pr-8"
                  />
                  <button
                    type="button"
                    onClick={() => setShowEditPassword((prev) => !prev)}
                    aria-label={showEditPassword ? "Hide password" : "Show password"}
                    className="absolute right-2 text-[var(--crr-text-muted)] hover:text-[var(--crr-text-primary)]"
                  >
                    {showEditPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>
            </div>

            {editUserError ? (
              <p className="rounded-lg border border-[var(--crr-error)] bg-[var(--crr-error-bg)] px-3 py-1.5 font-medium text-[var(--crr-error)]">
                {editUserError}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={cancelEditingUser}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--crr-border)] bg-white px-3 py-1.5 font-semibold text-[var(--crr-text-secondary)]"
              >
                <X className="h-3.5 w-3.5" /> Cancel
              </button>
              <button
                type="submit"
                disabled={savingUserEdit}
                className="inline-flex items-center gap-1 rounded-lg bg-[var(--crr-primary)] px-3.5 py-1.5 font-semibold text-white disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" /> {savingUserEdit ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        ) : null}
      </div>
    );
  }

  return (
    <AppShell
      roleLabel="COLLEGE ADMIN"
      userName={adminName}
      userMeta={adminMeta}
      navItems={ADMIN_NAV}
      activeNav={activeNav}
      onSelectNav={(id) => {
        setReviewOutcome(null);
        setActiveNav(id);
      }}
      mobileTabs={MOBILE_TABS}
    >
      {reviewOutcome ? (
        <div className="mb-4 flex items-center gap-1.5 rounded-xl border border-[var(--crr-success)] bg-[var(--crr-success-bg)] px-4 py-2.5 text-xs font-semibold text-[var(--crr-success)]">
          <CheckCircle2 className="h-4 w-4 shrink-0" /> {reviewOutcome}
        </div>
      ) : null}

      {activeNav === "overview" ? (
        <div className="space-y-6">
          <h1 className="text-xl font-bold sm:text-2xl">
            Sir C. R. Reddy College of Engineering — Admin Overview
          </h1>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
            {[
              ["TOTAL ACCOUNTS", `${users.length} Active`, "Institutional Roster"],
              ["PUBLISHED", `${courses.filter((c) => c.status === "PUBLISHED").length}`, "Live in Catalog"],
              ["IN REVIEW", `${pendingCourses.length}`, "Pending Approval"],
              ["CERTIFICATES", `${certificates.filter((c) => c.status === "VALID").length}`, "Valid Issued"],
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

      {activeNav === "users" ? (
        <div className="space-y-5">
          <h1 className="text-xl font-bold">Users, Bulk Import &amp; Session Governance</h1>

          <div className="grid gap-4 text-xs sm:grid-cols-2">
            <div className="space-y-3 rounded-xl border border-[var(--crr-border)] bg-white p-4">
              <p className="flex items-center gap-1.5 text-sm font-bold">
                <UserPlus className="h-4 w-4 text-[var(--crr-primary)]" /> Invite Individual User
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                <input value={inviteName} onChange={(e) => setInviteName(e.target.value)} placeholder="Full Name" className="rounded-lg border border-[var(--crr-border)] p-2" />
                <input value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} placeholder="student@gmail.com (any mail)" className="rounded-lg border border-[var(--crr-border)] p-2" />
                <input value={inviteRoll} onChange={(e) => setInviteRoll(e.target.value)} placeholder="Roll / Emp ID" className="rounded-lg border border-[var(--crr-border)] p-2" />
                <input type="password" value={invitePassword} onChange={(e) => setInvitePassword(e.target.value)} placeholder="Initial Password (optional, min 6 chars)" className="rounded-lg border border-[var(--crr-border)] p-2" />
                <div className="grid grid-cols-2 gap-2 sm:col-span-2">
                  <select value={inviteRole} onChange={(e) => setInviteRole(e.target.value as typeof inviteRole)} className="rounded-lg border border-[var(--crr-border)] p-2">
                    <option value="STUDENT">STUDENT</option>
                    <option value="TEACHER">TEACHER</option>
                    <option value="COORDINATOR">COORDINATOR</option>
                    <option value="COLLEGE_ADMIN">COLLEGE_ADMIN</option>
                  </select>
                  <select value={inviteDept} onChange={(e) => setInviteDept(e.target.value)} className="rounded-lg border border-[var(--crr-border)] p-2">
                    {departments.map((d) => (
                      <option key={d.code} value={d.code}>{d.code}</option>
                    ))}
                  </select>
                </div>
                {inviteRole === "STUDENT" ? (
                  <div className="flex gap-2 sm:col-span-2">
                    <input
                      list="crr-section-datalist"
                      value={inviteClassSection}
                      onChange={(e) => setInviteClassSection(e.target.value)}
                      placeholder="Select or type Class / Section (e.g. III B.Tech CSE - A)"
                      className="flex-1 rounded-lg border border-[var(--crr-border)] p-2"
                    />
                  </div>
                ) : null}
              </div>
              <button type="button" onClick={() => void inviteUser()} className="rounded-lg bg-[var(--crr-primary)] px-4 py-2 font-semibold text-white">
                Provision User Account
              </button>
            </div>

            <div className="space-y-3 rounded-xl border border-[var(--crr-border)] bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-sm font-bold">
                  <GraduationCap className="h-4 w-4 text-[var(--crr-primary)]" /> Class-Wise Student Bulk Import
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={downloadSampleClassCsv}
                    className="rounded-lg border border-[var(--crr-border)] px-2.5 py-1 font-semibold text-[var(--crr-text-secondary)] hover:border-[var(--crr-primary)]"
                  >
                    Sample CSV
                  </button>
                  <label className="cursor-pointer rounded-lg border border-[var(--crr-primary)] px-3 py-1 font-semibold text-[var(--crr-primary)] hover:bg-[var(--crr-primary-soft)]">
                    Upload .csv
                    <input
                      type="file"
                      accept=".csv,.txt"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        void file.text().then((txt) => setCsvRoster(txt));
                        e.target.value = "";
                      }}
                    />
                  </label>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <select value={csvProgramYear} onChange={(e) => setCsvProgramYear(e.target.value)} aria-label="Program Year" className="rounded-lg border border-[var(--crr-border)] p-1.5">
                  <option value="I B.Tech">I B.Tech</option>
                  <option value="II B.Tech">II B.Tech</option>
                  <option value="III B.Tech">III B.Tech</option>
                  <option value="IV B.Tech">IV B.Tech</option>
                  <option value="M.Tech">M.Tech</option>
                  <option value="MCA / MBA">MCA / MBA</option>
                </select>
                <select value={csvDefaultDept} onChange={(e) => setCsvDefaultDept(e.target.value)} aria-label="Class Branch" className="rounded-lg border border-[var(--crr-border)] p-1.5">
                  {departments.map((d) => (
                    <option key={d.code} value={d.code}>{d.code}</option>
                  ))}
                </select>
                <select value={csvSectionLetter} onChange={(e) => setCsvSectionLetter(e.target.value)} aria-label="Class Section" className="rounded-lg border border-[var(--crr-border)] p-1.5">
                  {["A", "B", "C", "D", "E", "F", "Honors", "Minor"].map((sec) => (
                    <option key={sec} value={sec}>Section {sec}</option>
                  ))}
                </select>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  list="crr-section-datalist"
                  value={csvCustomClass}
                  onChange={(e) => setCsvCustomClass(e.target.value)}
                  placeholder={`Target Class / Section: ${resolvedCsvClass}`}
                  className="rounded-lg border border-[var(--crr-border)] p-1.5"
                />
                <select
                  value={csvEnrollCourseId}
                  onChange={(e) => setCsvEnrollCourseId(e.target.value)}
                  aria-label="Enroll uploaded class into course"
                  className="rounded-lg border border-[var(--crr-border)] p-1.5"
                >
                  <option value="">Optional: Direct Course Enroll...</option>
                  {courses.filter((c) => c.status === "PUBLISHED").map((c) => (
                    <option key={c.id} value={c.id}>{c.code}: {c.title}</option>
                  ))}
                </select>
              </div>
              <p className="text-[11px] text-[var(--crr-text-muted)]">
                Columns: <code>regd number,name,mail id</code> (or optional 4th column <code>class</code>). Password = regd number · Default class: <strong>{resolvedCsvClass}</strong>
              </p>
              <textarea value={csvRoster} onChange={(e) => setCsvRoster(e.target.value)} rows={3} className="w-full rounded-lg border border-[var(--crr-border)] p-2 font-mono text-[11px]" />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-1.5 text-[11px]">
                  <input type="checkbox" checked={csvAutoEnroll} onChange={(e) => setCsvAutoEnroll(e.target.checked)} />
                  Auto-enroll all published {csvDefaultDept} courses
                </label>
                <button type="button" onClick={() => void importCsvRoster()} className="rounded-lg bg-[var(--crr-secondary)] px-4 py-2 font-semibold text-white">
                  Import Class CSV
                </button>
              </div>
            </div>
          </div>

          <datalist id="crr-section-datalist">
            {userClasses.map((cls) => (
              <option key={cls} value={cls} />
            ))}
          </datalist>

          <div className="rounded-xl border border-[var(--crr-border)] bg-white p-4 text-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-sm font-bold text-[var(--crr-secondary)]">
                <FolderPlus className="h-4 w-4 text-[var(--crr-primary)]" /> Add Student Section Folder
              </p>
              <span className="text-[11px] text-[var(--crr-text-muted)]">
                Create sections like <strong>III B.Tech CSE - E</strong> or custom class names; sub-folders appear under <strong>Students</strong>.
              </span>
            </div>
            <div className="grid gap-2 sm:grid-cols-5">
              <select value={newSectionYear} onChange={(e) => setNewSectionYear(e.target.value)} aria-label="New section year" className="rounded-lg border border-[var(--crr-border)] p-2">
                <option value="I B.Tech">I B.Tech</option>
                <option value="II B.Tech">II B.Tech</option>
                <option value="III B.Tech">III B.Tech</option>
                <option value="IV B.Tech">IV B.Tech</option>
                <option value="M.Tech">M.Tech</option>
                <option value="MCA / MBA">MCA / MBA</option>
              </select>
              <select value={newSectionDept} onChange={(e) => setNewSectionDept(e.target.value)} aria-label="New section branch" className="rounded-lg border border-[var(--crr-border)] p-2">
                {departments.map((d) => (
                  <option key={d.code} value={d.code}>{d.code}</option>
                ))}
              </select>
              <input
                value={newSectionSuffix}
                onChange={(e) => setNewSectionSuffix(e.target.value)}
                placeholder="Section (e.g. A, B, E, AI-1)"
                className="rounded-lg border border-[var(--crr-border)] p-2"
              />
              <input
                value={newSectionCustom}
                onChange={(e) => setNewSectionCustom(e.target.value)}
                placeholder={`Or custom full name (${resolvedNewSection})`}
                className="rounded-lg border border-[var(--crr-border)] p-2"
              />
              <button
                type="button"
                onClick={() => void addSectionFolder()}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--crr-primary)] px-3 py-2 font-semibold text-white hover:bg-[var(--crr-primary-dark)]"
              >
                <FolderPlus className="h-3.5 w-3.5" /> Add Section
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--crr-border)] bg-white p-3 text-xs">
            <input
              value={userSearchFilter}
              onChange={(e) => setUserSearchFilter(e.target.value)}
              placeholder="Search users by name, regd no, email, or section..."
              className="min-w-[200px] flex-1 rounded-lg border border-[var(--crr-border)] px-3 py-1.5"
            />
            <select value={userDeptFilter} onChange={(e) => setUserDeptFilter(e.target.value)} aria-label="Filter by department" className="rounded-lg border border-[var(--crr-border)] px-2.5 py-1.5">
              <option value="ALL">All Departments</option>
              {departments.map((d) => (
                <option key={d.code} value={d.code}>{d.code}</option>
              ))}
            </select>
            <select value={userClassFilter} onChange={(e) => setUserClassFilter(e.target.value)} aria-label="Filter by class" className="rounded-lg border border-[var(--crr-border)] px-2.5 py-1.5">
              <option value="ALL">All Sections ({userClasses.length})</option>
              <option value="UNASSIGNED">Unassigned Section</option>
              {userClasses.map((cls) => (
                <option key={cls} value={cls}>{cls}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                setOpenRoleFolders({ students: true, teachers: true, coordinators: true, admins: true });
                const allSecOpen: Record<string, boolean> = {};
                for (const sec of sectionFolderNames) allSecOpen[sec] = true;
                allSecOpen.__unassigned = true;
                setOpenSectionFolders(allSecOpen);
              }}
              className="rounded-lg border border-[var(--crr-border)] px-2.5 py-1.5 font-semibold hover:border-[var(--crr-primary)]"
            >
              Expand All
            </button>
            <button
              type="button"
              onClick={() => {
                setOpenRoleFolders({ students: false, teachers: false, coordinators: false, admins: false });
                setOpenSectionFolders({});
              }}
              className="rounded-lg border border-[var(--crr-border)] px-2.5 py-1.5 font-semibold hover:border-[var(--crr-primary)]"
            >
              Collapse All
            </button>
          </div>

          <div className="space-y-4">
            {/* Folder 1: Students -> Section Sub-Folders */}
            <div className="overflow-hidden rounded-xl border border-[var(--crr-border)] bg-white shadow-sm">
              <button
                type="button"
                onClick={() => setOpenRoleFolders((prev) => ({ ...prev, students: !prev.students }))}
                className="flex w-full items-center justify-between bg-[var(--crr-secondary)] px-4 py-3 text-left text-white"
              >
                <span className="flex items-center gap-2 text-sm font-bold">
                  {isSearchingUsers || openRoleFolders.students ? (
                    <FolderOpen className="h-4 w-4 text-[var(--crr-primary)]" />
                  ) : (
                    <Folder className="h-4 w-4 text-[var(--crr-primary)]" />
                  )}
                  Students Folder
                  <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold">
                    {studentUsers.length} student{studentUsers.length === 1 ? "" : "s"} · {sectionFolderNames.length} section{sectionFolderNames.length === 1 ? "" : "s"}
                  </span>
                </span>
                {isSearchingUsers || openRoleFolders.students ? (
                  <ChevronDown className="h-4 w-4" />
                ) : (
                  <ChevronRight className="h-4 w-4" />
                )}
              </button>

              {isSearchingUsers || openRoleFolders.students ? (
                <div className="space-y-3 bg-[var(--crr-bg-canvas)] p-3.5">
                  {sectionFolderNames.map((secName) => {
                    const secStudents = studentUsers.filter((u) => (u.classSection ?? "") === secName);
                    const isSecOpen = isSearchingUsers || (openSectionFolders[secName] ?? false);
                    return (
                      <div key={secName} className="overflow-hidden rounded-xl border border-[var(--crr-border)] bg-white">
                        <div className="flex flex-wrap items-center justify-between gap-2 bg-[var(--crr-bg-canvas)]/70 px-3.5 py-2.5">
                          <button
                            type="button"
                            onClick={() =>
                              setOpenSectionFolders((prev) => ({ ...prev, [secName]: !isSecOpen }))
                            }
                            className="flex flex-1 items-center gap-2 text-left text-xs font-bold text-[var(--crr-secondary)]"
                          >
                            {isSecOpen ? (
                              <ChevronDown className="h-3.5 w-3.5 text-[var(--crr-primary)]" />
                            ) : (
                              <ChevronRight className="h-3.5 w-3.5 text-[var(--crr-text-muted)]" />
                            )}
                            {isSecOpen ? (
                              <FolderOpen className="h-4 w-4 text-[var(--crr-primary)]" />
                            ) : (
                              <Folder className="h-4 w-4 text-[var(--crr-primary)]" />
                            )}
                            <span>{secName}</span>
                            <span className="rounded-full bg-[var(--crr-primary-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--crr-primary)]">
                              {secStudents.length} student{secStudents.length === 1 ? "" : "s"}
                            </span>
                          </button>
                          <div className="flex items-center gap-1.5 text-[11px]">
                            <button
                              type="button"
                              onClick={() => {
                                setCsvCustomClass(secName);
                                setInviteClassSection(secName);
                                setReviewOutcome(`Target class set to "${secName}" for Invite and Bulk CSV Import.`);
                              }}
                              className="rounded-lg border border-[var(--crr-border)] bg-white px-2.5 py-1 font-semibold text-[var(--crr-text-secondary)] hover:border-[var(--crr-primary)] hover:text-[var(--crr-primary)]"
                            >
                              Use in CSV / Invite
                            </button>
                            {secStudents.length === 0 ? (
                              <button
                                type="button"
                                onClick={() => void deleteSectionFolder(secName)}
                                aria-label={`Delete empty section ${secName}`}
                                className="inline-flex items-center gap-1 rounded-lg border border-[var(--crr-error)] px-2 py-1 font-semibold text-[var(--crr-error)]"
                              >
                                <Trash2 className="h-3 w-3" /> Remove
                              </button>
                            ) : null}
                          </div>
                        </div>

                        {isSecOpen ? (
                          <div className="space-y-2.5 p-3">
                            {secStudents.length === 0 ? (
                              <p className="py-2 text-center text-xs text-[var(--crr-text-muted)]">
                                Empty section sub-folder. Click &ldquo;Use in CSV / Invite&rdquo; above and import a student roster into <strong>{secName}</strong>.
                              </p>
                            ) : (
                              secStudents.map((u) => renderUserCard(u))
                            )}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}

                  {unassignedStudents.length > 0 ? (
                    <div className="overflow-hidden rounded-xl border border-[var(--crr-border)] bg-white">
                      <button
                        type="button"
                        onClick={() =>
                          setOpenSectionFolders((prev) => ({
                            ...prev,
                            __unassigned: !(prev.__unassigned ?? false),
                          }))
                        }
                        className="flex w-full items-center justify-between bg-[var(--crr-bg-canvas)]/70 px-3.5 py-2.5 text-left text-xs font-bold text-[var(--crr-secondary)]"
                      >
                        <span className="flex items-center gap-2">
                          {isSearchingUsers || openSectionFolders.__unassigned ? (
                            <ChevronDown className="h-3.5 w-3.5 text-[var(--crr-primary)]" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5 text-[var(--crr-text-muted)]" />
                          )}
                          <Folder className="h-4 w-4 text-slate-400" />
                          Unassigned Section
                          <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                            {unassignedStudents.length} student{unassignedStudents.length === 1 ? "" : "s"}
                          </span>
                        </span>
                      </button>
                      {isSearchingUsers || openSectionFolders.__unassigned ? (
                        <div className="space-y-2.5 p-3">
                          {unassignedStudents.map((u) => renderUserCard(u))}
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  {sectionFolderNames.length === 0 && unassignedStudents.length === 0 ? (
                    <p className="py-3 text-center text-xs text-[var(--crr-text-muted)]">
                      No matching student folders or accounts found.
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>

            {/* Folders 2-4: Teachers, Coordinators, Admins */}
            {[
              { key: "teachers", label: "Teachers Folder", items: teacherUsers, accent: "text-sky-400" },
              { key: "coordinators", label: "Coordinators Folder", items: coordinatorUsers, accent: "text-amber-400" },
              { key: "admins", label: "Admins Folder", items: adminUsers, accent: "text-emerald-400" },
            ].map((folder) => {
              const isOpen = isSearchingUsers || (openRoleFolders[folder.key] ?? false);
              return (
                <div key={folder.key} className="overflow-hidden rounded-xl border border-[var(--crr-border)] bg-white shadow-sm">
                  <button
                    type="button"
                    onClick={() =>
                      setOpenRoleFolders((prev) => ({ ...prev, [folder.key]: !prev[folder.key] }))
                    }
                    className="flex w-full items-center justify-between bg-[var(--crr-bg-canvas)] px-4 py-3 text-left transition hover:bg-[var(--crr-primary-soft)]/50"
                  >
                    <span className="flex items-center gap-2 text-sm font-bold text-[var(--crr-secondary)]">
                      {isOpen ? (
                        <FolderOpen className="h-4 w-4 text-[var(--crr-primary)]" />
                      ) : (
                        <Folder className="h-4 w-4 text-[var(--crr-primary)]" />
                      )}
                      {folder.label}
                      <span className="rounded-full bg-[var(--crr-primary-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--crr-primary)]">
                        {folder.items.length} account{folder.items.length === 1 ? "" : "s"}
                      </span>
                    </span>
                    {isOpen ? (
                      <ChevronDown className="h-4 w-4 text-[var(--crr-text-muted)]" />
                    ) : (
                      <ChevronRight className="h-4 w-4 text-[var(--crr-text-muted)]" />
                    )}
                  </button>
                  {isOpen ? (
                    <div className="space-y-2.5 border-t border-[var(--crr-border)] bg-[var(--crr-bg-canvas)]/40 p-3.5">
                      {folder.items.length === 0 ? (
                        <p className="py-2 text-center text-xs text-[var(--crr-text-muted)]">
                          No accounts in {folder.label}.
                        </p>
                      ) : (
                        folder.items.map((u) => renderUserCard(u))
                      )}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {activeNav === "departments" ? (
        <div className="space-y-5">
          <h1 className="text-xl font-bold">Departments (JNTUK R23) &amp; Categories</h1>
          <div className="grid gap-3 sm:grid-cols-2">
            {departments.map((d) => (
              <div key={d.code} className="rounded-xl border border-[var(--crr-border)] bg-white p-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold">{d.code} — {d.name}</span>
                  {d.nba ? (
                    <span className="rounded-full bg-[var(--crr-success-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--crr-success)]">NBA</span>
                  ) : null}
                </div>
                <p className="mt-1 text-xs text-[var(--crr-text-muted)]">{d.coursesCount} Courses · {d.studentsCount} Students</p>
              </div>
            ))}
          </div>

          <div className="space-y-3 rounded-xl border border-[var(--crr-border)] bg-white p-5 text-xs">
            <p className="text-sm font-bold">Institutional Course Categories</p>
            <div className="flex flex-wrap gap-2">
              <input value={newCategoryName} onChange={(e) => setNewCategoryName(e.target.value)} placeholder="e.g., Campus Placement Prep" className="flex-1 rounded-lg border border-[var(--crr-border)] px-3 py-2" />
              <button type="button" onClick={() => void createCategory()} className="rounded-lg bg-[var(--crr-primary)] px-4 py-2 font-semibold text-white">
                + Add Category
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {categories.map((cat) => (
                <span key={cat.id} className="rounded-full border border-[var(--crr-border)] bg-[var(--crr-bg-canvas)] px-3 py-1 font-semibold">
                  {cat.name}
                </span>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {activeNav === "approvals" ? (
        <div className="space-y-4">
          <h1 className="text-xl font-bold">Course Review &amp; Approval Queue</h1>
          {pendingCourses.length === 0 ? (
            <div className="rounded-xl border border-[var(--crr-border)] bg-white p-6 text-xs text-[var(--crr-text-muted)]">
              No courses currently pending approval.
            </div>
          ) : (
            pendingCourses.map((c) => (
              <div key={c.id} className="space-y-3 rounded-xl border border-[var(--crr-border)] bg-white p-5">
                <span className="rounded-full bg-[var(--crr-warning-bg)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--crr-warning)]">
                  IN REVIEW · {c.departmentCode}
                </span>
                <h2 className="text-lg font-bold">{c.code}: {c.title}</h2>
                <p className="text-xs text-[var(--crr-text-secondary)]">Instructor: {c.instructorName} · {c.lessons.length} Lessons</p>
                <div className="flex flex-wrap gap-2.5 pt-2">
                  <button type="button" onClick={() => void submitCourseDecision(c.id, "APPROVE")} className="min-h-[44px] rounded-lg bg-[var(--crr-primary)] px-4 py-2 text-xs font-semibold text-white">
                    ✓ Approve &amp; Publish
                  </button>
                  <button type="button" onClick={() => void submitCourseDecision(c.id, "REQUEST_CHANGES")} className="min-h-[44px] rounded-lg border border-[var(--crr-border)] bg-white px-4 py-2 text-xs font-semibold">
                    Request Changes
                  </button>
                  <button type="button" onClick={() => void submitCourseDecision(c.id, "REJECT")} className="min-h-[44px] rounded-lg bg-[var(--crr-error)] px-4 py-2 text-xs font-semibold text-white">
                    Reject
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      ) : null}

      {activeNav === "catalog" ? (
        <div className="space-y-4">
          <h1 className="text-xl font-bold">Institution Course Catalog &amp; Cohort Enrollment</h1>
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--crr-border)] bg-white p-4 text-xs">
            <span className="font-bold">Mandatory Cohort Enroll:</span>
            <select value={cohortDept} onChange={(e) => setCohortDept(e.target.value)} className="rounded-lg border border-[var(--crr-border)] px-2.5 py-1.5">
              {departments.map((d) => (
                <option key={d.code} value={d.code}>{d.code}</option>
              ))}
            </select>
            <select value={cohortClassSection} onChange={(e) => setCohortClassSection(e.target.value)} aria-label="Target Class or All" className="rounded-lg border border-[var(--crr-border)] px-2.5 py-1.5">
              <option value="ALL">All Classes in Dept</option>
              {userClasses.map((cls) => (
                <option key={cls} value={cls}>{cls}</option>
              ))}
            </select>
            <select value={cohortCourseId} onChange={(e) => setCohortCourseId(e.target.value)} className="rounded-lg border border-[var(--crr-border)] px-2.5 py-1.5">
              {courses.filter((c) => c.status === "PUBLISHED").map((c) => (
                <option key={c.id} value={c.id}>{c.code}: {c.title}</option>
              ))}
            </select>
            <button type="button" onClick={() => void enrollCohort()} className="rounded-lg bg-[var(--crr-primary)] px-4 py-1.5 font-semibold text-white">
              + Enroll Cohort
            </button>
          </div>
          {courses.map((c) => (
            <div key={c.id} className="flex flex-col justify-between gap-3 rounded-xl border border-[var(--crr-border)] bg-white p-4 sm:flex-row sm:items-center">
              <div>
                <p className="text-sm font-bold">{c.code}: {c.title} ({c.departmentCode})</p>
                <p className="text-xs text-[var(--crr-text-muted)]">{c.instructorName} · {c.enrolledCount} Enrolled</p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-full bg-[var(--crr-bg-canvas)] px-3 py-1 font-semibold">{c.status}</span>
                {c.status === "PUBLISHED" ? (
                  <>
                    <button type="button" onClick={() => void updateCourseLifecycle(c.id, "DRAFT")} className="rounded-lg border border-[var(--crr-border)] px-3 py-1.5 font-semibold">
                      Unpublish
                    </button>
                    <button type="button" onClick={() => void updateCourseLifecycle(c.id, "ARCHIVED")} className="inline-flex items-center gap-1 rounded-lg border border-[var(--crr-error)] px-3 py-1.5 font-semibold text-[var(--crr-error)]">
                      <Archive className="h-3 w-3" /> Archive
                    </button>
                  </>
                ) : c.status === "ARCHIVED" || c.status === "DRAFT" ? (
                  <button type="button" onClick={() => void updateCourseLifecycle(c.id, "PUBLISHED")} className="rounded-lg bg-[var(--crr-primary)] px-3 py-1.5 font-semibold text-white">
                    Restore / Publish
                  </button>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {activeNav === "reports" ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-xl font-bold">Department Reports &amp; Certificate Registry</h1>
            <a href="/api/v1/reports?format=csv" className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[var(--crr-primary)] px-4 py-2 text-xs font-semibold text-white">
              <Download className="h-3.5 w-3.5" /> Export CSV Report
            </a>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {reports.map((r) => (
              <div key={r.departmentCode} className="rounded-xl border border-[var(--crr-border)] bg-white p-4 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-[var(--crr-secondary)]">{r.departmentCode}</span>
                  {r.nbaAccredited ? (
                    <span className="rounded-full bg-[var(--crr-success-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--crr-success)]">
                      NBA Accredited
                    </span>
                  ) : null}
                </div>
                <p className="mt-1 font-medium text-[var(--crr-text-secondary)]">{r.departmentName}</p>
                <p className="mt-2 text-[var(--crr-text-muted)]">
                  <strong>{r.publishedCourses}</strong> Published Course(s) · <strong>{r.totalEnrollments}</strong> Total Enrollments
                </p>
              </div>
            ))}
          </div>

          <div className="space-y-3 rounded-xl border border-[var(--crr-border)] bg-white p-5 text-xs">
            <p className="flex items-center gap-1.5 text-sm font-bold">
              <Award className="h-4 w-4 text-[var(--crr-primary)]" /> Institutional Certificate Registry &amp; Revocation
            </p>
            {certificates.map((cert) => (
              <div key={cert.verificationCode} className="flex flex-col justify-between gap-2 rounded-lg border border-[var(--crr-border)] p-3 sm:flex-row sm:items-center">
                <div>
                  <p className="font-bold">{cert.verificationCode} · {cert.courseCode}</p>
                  <p className="text-[var(--crr-text-muted)]">{cert.studentName} ({cert.rollNo}) · Issued {cert.issuedAt}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-2.5 py-0.5 font-semibold ${cert.status === "VALID" ? "bg-[var(--crr-success-bg)] text-[var(--crr-success)]" : "bg-[var(--crr-warning-bg)] text-[var(--crr-error)]"}`}>
                    {cert.status}
                  </span>
                  {cert.status === "VALID" ? (
                    <>
                      <input
                        value={revokeReasons[cert.verificationCode] ?? ""}
                        onChange={(e) => setRevokeReasons((prev) => ({ ...prev, [cert.verificationCode]: e.target.value }))}
                        placeholder="Revocation reason"
                        className="rounded border border-[var(--crr-border)] px-2 py-1"
                      />
                      <button type="button" onClick={() => void revokeCertificate(cert.verificationCode)} className="rounded bg-[var(--crr-error)] px-3 py-1 font-semibold text-white">
                        Revoke
                      </button>
                    </>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {activeNav === "audit" || activeNav === "notifications" ? (
        <div className="space-y-4">
          <h1 className="text-xl font-bold">Immutable Audit &amp; Security Events</h1>
          <div className="rounded-xl border border-[var(--crr-accent)] bg-[var(--crr-accent-soft)] p-3.5 text-xs text-[var(--crr-secondary)]">
            🔒 Audit logs never record passwords, signed playback URLs, tokens, or quiz answer keys.
          </div>
          {auditRows.length === 0 ? (
            <div className="rounded-xl border border-[var(--crr-border)] bg-white p-5 text-xs text-[var(--crr-text-muted)]">
              No session audit events recorded yet. Approve a course or update a user role to see live entries.
            </div>
          ) : (
            auditRows.map((ev) => (
              <div key={ev.requestId} className="rounded-xl border border-[var(--crr-border)] bg-white p-4 text-xs">
                <p className="font-bold">{ev.action} · {ev.resource} ({ev.outcome})</p>
                <p className="text-[var(--crr-text-muted)]">{ev.timestamp} · req: {ev.requestId}</p>
              </div>
            ))
          )}
        </div>
      ) : null}

      {activeNav === "settings" ? (
        <div className="space-y-4 rounded-xl border border-[var(--crr-border)] bg-white p-5 text-xs">
          <h1 className="text-xl font-bold">Platform Governance Settings</h1>
          <label className="flex items-center gap-2 font-semibold">
            <input
              type="checkbox"
              checked={settings.requireAdminApproval}
              onChange={(e) => setSettings((prev) => ({ ...prev, requireAdminApproval: e.target.checked }))}
            />
            Require Admin Approval before Courses are Published
          </label>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block font-semibold">Video Provider</label>
              <select
                value={settings.videoProvider}
                onChange={(e) => setSettings((prev) => ({ ...prev, videoProvider: e.target.value as PlatformSettingsState["videoProvider"] }))}
                className="w-full rounded-lg border border-[var(--crr-border)] p-2"
              >
                <option value="CRR Native Stream">CRR Native Stream (Self-Hosted · No Account)</option>
                <option value="Mux">Mux (Adaptive HLS)</option>
                <option value="Cloudflare Stream">Cloudflare Stream</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold">Signed Playback TTL (mins)</label>
              <input
                type="number"
                min={1}
                max={120}
                value={settings.signedPlaybackTtlMinutes}
                onChange={(e) => setSettings((prev) => ({ ...prev, signedPlaybackTtlMinutes: Number(e.target.value) }))}
                className="w-full rounded-lg border border-[var(--crr-border)] p-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">Retention Policy (Academic Years)</label>
              <input
                type="number"
                min={1}
                max={15}
                value={settings.retentionAcademicYears}
                onChange={(e) => setSettings((prev) => ({ ...prev, retentionAcademicYears: Number(e.target.value) }))}
                className="w-full rounded-lg border border-[var(--crr-border)] p-2"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block font-semibold">Certificate Signatory</label>
            <input
              value={settings.certificateSignatory}
              onChange={(e) => setSettings((prev) => ({ ...prev, certificateSignatory: e.target.value }))}
              className="w-full rounded-lg border border-[var(--crr-border)] p-2"
            />
          </div>
          <p className="text-[var(--crr-text-muted)]">
            <strong>Excluded Modules:</strong> Attendance &amp; Timetable remain disabled per LMS product boundary.
          </p>
          <button type="button" onClick={() => void savePlatformSettings()} className="rounded-lg bg-[var(--crr-primary)] px-5 py-2.5 font-semibold text-white">
            Save Platform Settings
          </button>
        </div>
      ) : null}

      {activeNav === "notifications" ? (
        <div className="space-y-4">
          <h1 className="text-xl font-bold">Admin Alerts &amp; Pending Actions</h1>
          {pendingCourses.length > 0 ? (
            <div className="rounded-xl border border-[var(--crr-border)] bg-white p-4 text-xs">
              <p className="font-bold text-[var(--crr-primary)]">
                {pendingCourses.length} course(s) awaiting moderation approval
              </p>
              <button
                type="button"
                onClick={() => setActiveNav("approvals")}
                className="mt-2 rounded-lg bg-[var(--crr-primary)] px-3 py-1.5 font-semibold text-white"
              >
                Open Course Approvals →
              </button>
            </div>
          ) : null}
          {auditRows.slice(0, 8).map((row) => (
            <div key={row.requestId} className="rounded-xl border border-[var(--crr-border)] bg-white p-3.5 text-xs">
              <div className="flex justify-between font-bold">
                <span>{row.action}</span>
                <span className="text-[var(--crr-text-muted)]">{row.timestamp}</span>
              </div>
              <p className="mt-1 text-[var(--crr-text-secondary)]">
                {row.resource} {row.resourceId ? `(${row.resourceId})` : ""} · {row.outcome}
              </p>
            </div>
          ))}
        </div>
      ) : null}
    </AppShell>
  );
}
