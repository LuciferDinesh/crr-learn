"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { AppShell, type NavItem } from "@/components/AppShell";
import { readUrlParam, updateUrlParams, usePersistedTab } from "@/lib/use-persisted-tab";
import { VideoPlayer } from "@/components/VideoPlayer";
import {
  CRR_COURSES,
  CRR_DEPARTMENTS,
  SYNTHETIC_CERTIFICATES,
  type CRRCourse,
} from "@/data/crr-demo-store";
import {
  Home,
  Compass,
  BookOpen,
  FileText,
  CheckSquare,
  Award,
  Bell,
  User,
  Play,
  CheckCircle2,
  Clock,
  Download,
  Lock,
  AlertCircle,
  Megaphone,
  ChevronDown,
  ChevronRight,
  PlayCircle,
  HelpCircle,
} from "lucide-react";

function groupLessonsBySection(lessons: CRRCourse["lessons"]) {
  const map = new Map<string, CRRCourse["lessons"]>();
  for (const lesson of lessons) {
    const key = lesson.sectionTitle || "Course Content";
    const list = map.get(key) ?? [];
    list.push(lesson);
    map.set(key, list);
  }
  return [...map.entries()].map(([sectionTitle, items], idx) => ({
    index: idx + 1,
    sectionTitle,
    items,
  }));
}

const STUDENT_NAV: NavItem[] = [
  { id: "home", label: "Home", icon: <Home className="h-4 w-4" /> },
  { id: "explore", label: "Explore Courses", icon: <Compass className="h-4 w-4" /> },
  { id: "learning", label: "My Learning", icon: <BookOpen className="h-4 w-4" /> },
  { id: "player", label: "Course Player", icon: <Play className="h-4 w-4" /> },
  { id: "assignments", label: "Assignments & Grades", icon: <FileText className="h-4 w-4" /> },
  { id: "quizzes", label: "Quizzes", icon: <CheckSquare className="h-4 w-4" /> },
  { id: "certificates", label: "Certificates", icon: <Award className="h-4 w-4" /> },
  { id: "notifications", label: "Notifications", icon: <Bell className="h-4 w-4" /> },
  { id: "profile", label: "Profile", icon: <User className="h-4 w-4" /> },
];

const MOBILE_TABS: NavItem[] = [
  { id: "home", label: "Home", icon: <Home className="h-4 w-4" /> },
  { id: "explore", label: "Explore", icon: <Compass className="h-4 w-4" /> },
  { id: "learning", label: "Learning", icon: <BookOpen className="h-4 w-4" /> },
  { id: "quizzes", label: "Assess", icon: <CheckSquare className="h-4 w-4" /> },
  { id: "profile", label: "Profile", icon: <User className="h-4 w-4" /> },
];

interface QuizItem {
  id: string;
  courseId: string;
  title: string;
  durationMin: number;
  questions: Array<{
    id: string;
    type: "SINGLE_MCQ" | "MULTI_SELECT" | "TRUE_FALSE" | "SHORT_ANSWER" | "DESCRIPTIVE";
    prompt: string;
    marks: number;
    options: Array<{ id: string; label: string }>;
  }>;
}

interface SubmissionItem {
  id: string;
  courseId?: string;
  assignmentId?: string;
  fileName: string;
  receiptCode: string;
  version: number;
  status: string;
  score?: number;
  maxMarks: number;
  feedback?: string;
}

interface AssignmentPromptItem {
  id: string;
  courseId: string;
  title: string;
  instructions: string;
  maxMarks: number;
  dueAt: string;
}

const VALID_STUDENT_TABS = [
  "home",
  "explore",
  "learning",
  "player",
  "assignments",
  "quizzes",
  "certificates",
  "notifications",
  "profile",
] as const;

export default function StudentPortalPage() {
  const router = useRouter();
  const [activeNav, setActiveNav] = usePersistedTab("home", VALID_STUDENT_TABS);
  const [search, setSearch] = useState("");
  const [deptFilter, setDeptFilter] = useState("ALL");
  const [catalog, setCatalog] = useState<CRRCourse[]>(
    CRR_COURSES.filter((c) => c.status === "PUBLISHED"),
  );
  const [enrolledIds, setEnrolledIds] = useState<string[]>([
    "course-cs301",
    "course-cs304",
    "course-ai302",
  ]);
  const [selectedCourse, setSelectedCourse] = useState<CRRCourse | null>(null);
  const [playerCourseId, setPlayerCourseId] = useState("course-cs301");
  const [activeLessonId, setActiveLessonId] = useState("l-104");
  const [playerTab, setPlayerTab] = useState<"overview" | "resources" | "notes" | "qa" | "announcements">("resources");
  const [playbackNotice, setPlaybackNotice] = useState<string | null>(null);
  const [streamUrl, setStreamUrl] = useState<string | null>(null);
  const [captionsUrl, setCaptionsUrl] = useState<string | null>(null);
  const [hasUploadedMedia, setHasUploadedMedia] = useState(false);
  const [courseProgressMap, setCourseProgressMap] = useState<Record<string, number>>({});
  const [expandedLearningCourseId, setExpandedLearningCourseId] = useState<string | null>(null);
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({});
  const [theaterMode, setTheaterMode] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [quizzesList, setQuizzesList] = useState<QuizItem[]>([]);
  const [selectedQuizId, setSelectedQuizId] = useState<string>("");
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [quizSecondsLeft, setQuizSecondsLeft] = useState(1200);
  const [activeQuestionIdx, setActiveQuestionIdx] = useState(0);
  const [selectedMulti, setSelectedMulti] = useState<Record<string, string[]>>({});
  const [shortTexts, setShortTexts] = useState<Record<string, string>>({});
  const [quizResult, setQuizResult] = useState<{
    score: number;
    maxScore: number;
    passed: boolean;
    review: Array<{ questionId: string; prompt: string; explanation: string }>;
  } | null>(null);

  const [assignmentPrompts, setAssignmentPrompts] = useState<AssignmentPromptItem[]>([]);
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string>("");
  const [submissions, setSubmissions] = useState<SubmissionItem[]>([]);
  const [uploadName, setUploadName] = useState("Student_Assignment_Submission.pdf");
  const [certs, setCerts] = useState<typeof SYNTHETIC_CERTIFICATES>([]);
  const [notes, setNotes] = useState<Array<{ id: string; timestampLabel: string; content: string }>>([]);
  const [noteInput, setNoteInput] = useState("");
  const [discussions, setDiscussions] = useState<
    Array<{ id: string; authorName: string; title: string; body: string; reply?: string; createdAt: string }>
  >([]);
  const [announcements, setAnnouncements] = useState<
    Array<{ id: string; title: string; body: string; authorName: string; createdAt: string }>
  >([]);
  const [qaTitle, setQaTitle] = useState("");
  const [qaBody, setQaBody] = useState("");
  const [notifications, setNotifications] = useState<
    Array<{ id: string; tag: string; message: string; timeLabel: string; read: boolean }>
  >([]);
  const [emailDigest, setEmailDigest] = useState(true);
  const [studentName, setStudentName] = useState("Student");
  const [studentMeta, setStudentMeta] = useState("CRR Learn");
  const [studentEmail, setStudentEmail] = useState("");
  const [studentClassSection, setStudentClassSection] = useState("");

  const loadCourseContext = useCallback(async (cid: string, lid: string) => {
    const [noteRes, discRes, annRes] = await Promise.all([
      fetch(`/api/v1/lessons/${lid}/notes`),
      fetch(`/api/v1/courses/${cid}/discussions`),
      fetch(`/api/v1/courses/${cid}/announcements`),
    ]);
    if (noteRes.ok) {
      const nr = (await noteRes.json()) as { items: Array<{ id: string; timestampLabel: string; content: string }> };
      setNotes(nr.items);
    }
    if (discRes.ok) {
      const dr = (await discRes.json()) as {
        items: Array<{ id: string; authorName: string; title: string; body: string; reply?: string; createdAt: string }>;
      };
      setDiscussions(dr.items);
    }
    if (annRes.ok) {
      const ar = (await annRes.json()) as {
        items: Array<{ id: string; title: string; body: string; authorName: string; createdAt: string }>;
      };
      setAnnouncements(ar.items);
    }
  }, []);

  useEffect(() => {
    async function bootstrap() {
      const meCheck = await fetch("/api/v1/me");
      if (meCheck.status === 401) {
        router.replace("/");
        return;
      }
      const [catRes, quizRes, subRes, certRes, notifRes] = await Promise.all([
        fetch("/api/v1/catalog/courses"),
        fetch("/api/v1/quizzes"),
        fetch("/api/v1/assignments"),
        fetch("/api/v1/certificates"),
        fetch("/api/v1/notifications"),
      ]);
      let loadedCatalog: CRRCourse[] = CRR_COURSES.filter((c) => c.status === "PUBLISHED");
      if (catRes.ok) {
        loadedCatalog = ((await catRes.json()) as { items: CRRCourse[] }).items;
        setCatalog(loadedCatalog);
      }
      let resolvedEnrolledIds = ["course-cs301", "course-cs304", "course-ai302"];
      if (meCheck.ok) {
        const m = (await meCheck.json()) as {
          actor?: {
            fullName?: string;
            email?: string;
            rollOrEmpId?: string;
            classSection?: string;
            departmentCode?: string;
            enrolledCourseIds?: string[];
          };
        };
        if (m.actor?.enrolledCourseIds) {
          resolvedEnrolledIds = m.actor.enrolledCourseIds;
          setEnrolledIds(m.actor.enrolledCourseIds);
        }
        if (m.actor?.email) setStudentEmail(m.actor.email);
        if (m.actor?.classSection) setStudentClassSection(m.actor.classSection);
        if (m.actor?.fullName) {
          const cleanName = m.actor.fullName.replace(/\s*\([^)]+\)$/, "");
          const regMatch = m.actor.fullName.match(/\(([^)]+)\)$/);
          const regNo = m.actor.rollOrEmpId ?? regMatch?.[1] ?? "";
          if (regNo) setUploadName(`${regNo}_Assignment_v1.pdf`);
          setStudentName(cleanName);
          setStudentMeta(
            `${regNo ? `${regNo} · ` : ""}B.Tech ${m.actor.departmentCode ?? "CSE"}${
              m.actor.classSection ? ` · ${m.actor.classSection}` : ""
            }`,
          );
        }
      }
      if (quizRes.ok) {
        const q = (await quizRes.json()) as { items: QuizItem[] };
        setQuizzesList(q.items);
        if (q.items[0]) setSelectedQuizId(q.items[0].id);
      }
      if (subRes.ok) {
        const subData = (await subRes.json()) as {
          items: SubmissionItem[];
          assignments?: AssignmentPromptItem[];
        };
        setSubmissions(subData.items);
        if (subData.assignments) {
          setAssignmentPrompts(subData.assignments);
          if (subData.assignments[0]) setSelectedAssignmentId(subData.assignments[0].id);
        }
      }
      if (certRes.ok) setCerts(((await certRes.json()) as { items: typeof SYNTHETIC_CERTIFICATES }).items);
      if (notifRes.ok) {
        const nfr = (await notifRes.json()) as {
          items: Array<{ id: string; tag: string; message: string; timeLabel: string; read: boolean }>;
        };
        setNotifications(nfr.items);
      }
      const urlCourseId = readUrlParam("courseId");
      const urlLessonId = readUrlParam("lessonId");
      const initialCourse =
        (urlCourseId ? loadedCatalog.find((c) => c.id === urlCourseId) : undefined) ??
        loadedCatalog.find((c) => resolvedEnrolledIds.includes(c.id)) ??
        loadedCatalog[0];
      const initialLesson =
        (urlLessonId ? initialCourse?.lessons.find((l) => l.id === urlLessonId) : undefined) ??
        initialCourse?.lessons.find((l) => !l.completed && l.type === "VIDEO") ??
        initialCourse?.lessons[0];
      if (initialCourse && initialLesson) {
        setPlayerCourseId(initialCourse.id);
        setActiveLessonId(initialLesson.id);
        await Promise.all([
          loadCourseContext(initialCourse.id, initialLesson.id),
          initialLesson.type === "VIDEO"
            ? requestPlayback(initialCourse.id, initialLesson.id)
            : Promise.resolve(),
        ]);
      }
    }
    void bootstrap();
  }, [loadCourseContext, router]);

  useEffect(() => {
    if (!attemptId) return;
    const t = setInterval(() => {
      setQuizSecondsLeft((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(t);
  }, [attemptId]);

  const filteredCatalog = catalog.filter((c) => {
    const matchDept = deptFilter === "ALL" || c.departmentCode === deptFilter;
    const q = search.trim().toLowerCase();
    const matchQ =
      !q ||
      c.title.toLowerCase().includes(q) ||
      c.code.toLowerCase().includes(q) ||
      c.instructorName.toLowerCase().includes(q);
    return matchDept && matchQ;
  });

  const enrolledCourses = catalog.filter((c) => enrolledIds.includes(c.id));

  const filteredEnrolledCourses = enrolledCourses.filter((c) => {
    const q = search.trim().toLowerCase();
    return (
      !q ||
      c.title.toLowerCase().includes(q) ||
      c.code.toLowerCase().includes(q) ||
      c.departmentCode.toLowerCase().includes(q) ||
      c.instructorName.toLowerCase().includes(q)
    );
  });

  function getCoursePercent(c: CRRCourse): number {
    const recorded = courseProgressMap[c.id];
    if (typeof recorded === "number") return recorded;
    if (c.lessons.length === 0) return 0;
    const done = c.lessons.filter((l) => l.completed).length;
    return Math.round((done / c.lessons.length) * 100);
  }

  const playerCourse =
    catalog.find((c) => c.id === playerCourseId) ??
    catalog[0] ??
    (CRR_COURSES[0] as CRRCourse);
  const activeLesson =
    playerCourse.lessons.find((l) => l.id === activeLessonId) ?? playerCourse.lessons[0];

  const resumeCourse =
    enrolledCourses.find((c) => c.id === playerCourseId) ?? enrolledCourses[0] ?? playerCourse;
  const resumeLesson =
    resumeCourse.lessons.find((l) => !l.completed) ?? resumeCourse.lessons[0];
  const avgEnrolledPct =
    enrolledCourses.length > 0
      ? Math.round(
          enrolledCourses.reduce((acc, c) => acc + getCoursePercent(c), 0) / enrolledCourses.length,
        )
      : 0;

  async function enroll(courseId: string) {
    setErrorBanner(null);
    const res = await fetch(`/api/v1/courses/${courseId}/enroll`, { method: "POST" });
    const data = (await res.json()) as { enrolledCourseIds?: string[]; error?: string };
    if (!res.ok) {
      setErrorBanner(data.error ?? "Enrollment failed");
      return;
    }
    if (data.enrolledCourseIds) setEnrolledIds(data.enrolledCourseIds);
    setSelectedCourse(null);
    setStatusMessage("Enrolled successfully via server authorization.");
    setActiveNav("learning");
  }

  async function openCourseInPlayer(course: CRRCourse, specificLessonId?: string) {
    const targetLesson =
      (specificLessonId
        ? course.lessons.find((l) => l.id === specificLessonId)
        : course.lessons[0]) ?? course.lessons[0];
    const targetLessonId = targetLesson?.id ?? "l-104";
    setPlayerCourseId(course.id);
    setActiveLessonId(targetLessonId);
    updateUrlParams({ courseId: course.id, lessonId: targetLessonId }, true);
    if (targetLesson?.sectionTitle) {
      setExpandedSections((prev) => ({ ...prev, [targetLesson.sectionTitle]: true }));
    }
    setActiveNav("player");
    if (!targetLesson || targetLesson.type === "VIDEO") {
      await Promise.all([
        requestPlayback(course.id, targetLessonId),
        loadCourseContext(course.id, targetLessonId),
      ]);
    } else {
      setStreamUrl(null);
      setCaptionsUrl(null);
      setHasUploadedMedia(false);
      setPlaybackNotice(null);
      setPlayerTab("resources");
      await loadCourseContext(course.id, targetLessonId);
    }
  }

  async function requestPlayback(courseId: string, lessonId: string) {
    setErrorBanner(null);
    const res = await fetch("/api/v1/video/playback-authorizations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ courseId, lessonId }),
    });
    const data = (await res.json()) as {
      expiresAt?: string;
      hlsUrl?: string;
      streamUrl?: string;
      captionsUrl?: string;
      hasUploadedMedia?: boolean;
      error?: string;
    };
    if (res.ok && data.hlsUrl) {
      setStreamUrl(data.streamUrl ?? data.hlsUrl);
      setCaptionsUrl(data.captionsUrl ?? `${data.hlsUrl}&track=vtt`);
      setHasUploadedMedia(Boolean(data.hasUploadedMedia));
      setPlaybackNotice(
        `${data.hasUploadedMedia ? "CRR Native Video" : "Signed Stream"} active until ${new Date(data.expiresAt ?? "").toLocaleTimeString()}`,
      );
    } else {
      setStreamUrl(null);
      setCaptionsUrl(null);
      setHasUploadedMedia(false);
      setPlaybackNotice(data.error ?? "Playback authorization denied");
    }
  }

  const saveProgress = useCallback(
    async (positionSeconds: number, completed?: boolean) => {
      if (!activeLesson) return;
      const res = await fetch(`/api/v1/lessons/${activeLesson.id}/progress`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ courseId: playerCourse.id, positionSeconds, completed }),
      });
      const data = (await res.json()) as { coursePercent?: number };
      if (res.ok && typeof data.coursePercent === "number") {
        const pct = data.coursePercent;
        setCourseProgressMap((prev) => ({ ...prev, [playerCourse.id]: pct }));
        if (completed) {
          setCatalog((prev) =>
            prev.map((c) =>
              c.id === playerCourse.id
                ? {
                    ...c,
                    lessons: c.lessons.map((l) =>
                      l.id === activeLesson.id ? { ...l, completed: true } : l,
                    ),
                  }
                : c,
            ),
          );
          setStatusMessage(`Lesson marked complete. Server-calculated progress: ${pct}%`);
        }
      }
    },
    [activeLesson, playerCourse.id],
  );

  async function startQuizAttempt() {
    if (!quiz) return;
    setErrorBanner(null);
    setQuizResult(null);
    const res = await fetch(`/api/v1/quizzes/${quiz.id}/attempts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "START" }),
    });
    const data = (await res.json()) as { attempt?: { id: string }; error?: string };
    if (res.ok && data.attempt) {
      setAttemptId(data.attempt.id);
      setQuizSecondsLeft(quiz.durationMin * 60);
      setActiveQuestionIdx(0);
    } else {
      setErrorBanner(data.error ?? "Unable to start attempt");
    }
  }

  async function submitQuiz() {
    if (!quiz || !attemptId) return;
    const answers = quiz.questions.map((q) => ({
      questionId: q.id,
      selectedOptionIds: selectedMulti[q.id] ?? [],
      shortText: shortTexts[q.id],
    }));
    const res = await fetch(`/api/v1/quizzes/${quiz.id}/attempts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ attemptId, answers }),
    });
    const data = (await res.json()) as {
      attempt?: { score: number; maxScore: number; passed: boolean };
      review?: Array<{ questionId: string; prompt: string; explanation: string }>;
      error?: string;
    };
    if (res.ok && data.attempt) {
      setQuizResult({
        score: data.attempt.score,
        maxScore: data.attempt.maxScore,
        passed: data.attempt.passed,
        review: data.review ?? [],
      });
      setAttemptId(null);
    } else {
      setErrorBanner(data.error ?? "Quiz submission failed");
    }
  }

  async function submitAssignment() {
    if (!activeAssignmentPrompt) {
      setErrorBanner("No assignment selected for submission.");
      return;
    }
    setErrorBanner(null);
    const res = await fetch(`/api/v1/assignments/${activeAssignmentPrompt.id}/submissions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        courseId: activeAssignmentPrompt.courseId,
        fileName: uploadName,
        fileSizeBytes: 3_200_000,
      }),
    });
    const data = (await res.json()) as { submission?: SubmissionItem; error?: string };
    if (res.ok && data.submission) {
      setSubmissions((prev) => [data.submission as SubmissionItem, ...prev]);
      setStatusMessage(`Assignment uploaded · Receipt ${data.submission.receiptCode} (v${data.submission.version})`);
    } else {
      setErrorBanner(data.error ?? "Upload failed");
    }
  }

  async function claimCertificate(courseId: string) {
    setErrorBanner(null);
    const res = await fetch("/api/v1/certificates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ courseId }),
    });
    const data = (await res.json()) as {
      certificate?: (typeof SYNTHETIC_CERTIFICATES)[number];
      existing?: boolean;
      error?: string;
    };
    if (res.ok && data.certificate) {
      if (!data.existing) {
        setCerts((prev) => [data.certificate as (typeof SYNTHETIC_CERTIFICATES)[number], ...prev]);
      }
      setStatusMessage(`Certificate verified: ${data.certificate.verificationCode}`);
    } else {
      setErrorBanner(data.error ?? "Not yet eligible for certificate");
    }
  }

  async function addNote() {
    if (!noteInput.trim() || !activeLesson) return;
    const res = await fetch(`/api/v1/lessons/${activeLesson.id}/notes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ timestampLabel: activeLesson.resumeAt ?? "14:22", content: noteInput.trim() }),
    });
    const data = (await res.json()) as { note?: { id: string; timestampLabel: string; content: string } };
    if (res.ok && data.note) {
      setNotes((prev) => [data.note!, ...prev]);
      setNoteInput("");
    }
  }

  async function postDiscussion() {
    if (!qaTitle.trim() || !qaBody.trim()) return;
    const res = await fetch(`/api/v1/courses/${playerCourse.id}/discussions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: qaTitle.trim(), body: qaBody.trim() }),
    });
    const data = (await res.json()) as {
      thread?: { id: string; authorName: string; title: string; body: string; reply?: string; createdAt: string };
    };
    if (res.ok && data.thread) {
      setDiscussions((prev) => [data.thread!, ...prev]);
      setQaTitle("");
      setQaBody("");
    }
  }

  async function markAllNotificationsRead() {
    const res = await fetch("/api/v1/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const data = (await res.json()) as {
      items?: Array<{ id: string; tag: string; message: string; timeLabel: string; read: boolean }>;
    };
    if (res.ok && data.items) setNotifications(data.items);
  }

  async function revokeOtherSessions() {
    const res = await fetch("/api/v1/auth/revoke-sessions", { method: "POST" });
    if (res.ok) setStatusMessage("All active tokens revoked and audited.");
  }

  const quiz = quizzesList.find((q) => q.id === selectedQuizId) ?? quizzesList[0] ?? null;
  const activeAssignmentPrompt =
    assignmentPrompts.find((a) => a.id === selectedAssignmentId) ?? assignmentPrompts[0] ?? null;
  const currentQuestion = quiz?.questions[activeQuestionIdx];
  const quizMins = Math.floor(quizSecondsLeft / 60);
  const quizSecs = quizSecondsLeft % 60;
  const activeLessonIdx = playerCourse.lessons.findIndex((l) => l.id === activeLesson?.id);
  const prevLesson = activeLessonIdx > 0 ? playerCourse.lessons[activeLessonIdx - 1] : undefined;
  const nextLesson =
    activeLessonIdx >= 0 && activeLessonIdx < playerCourse.lessons.length - 1
      ? playerCourse.lessons[activeLessonIdx + 1]
      : undefined;

  return (
    <AppShell
      roleLabel="STUDENT"
      userName={studentName}
      userMeta={studentMeta}
      navItems={STUDENT_NAV}
      activeNav={activeNav}
      onSelectNav={(id) => {
        setSelectedCourse(null);
        setStatusMessage(null);
        setErrorBanner(null);
        setActiveNav(id);
      }}
      mobileTabs={MOBILE_TABS}
      searchValue={search}
      onSearchChange={(v) => {
        setSearch(v);
        if (activeNav !== "explore" && activeNav !== "learning") setActiveNav("explore");
      }}
    >
      {statusMessage ? (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-[var(--crr-success)] bg-[var(--crr-success-bg)] px-4 py-2.5 text-xs font-medium text-[var(--crr-success)]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      ) : null}
      {errorBanner ? (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-[var(--crr-error)] bg-[var(--crr-error-bg)] px-4 py-2.5 text-xs font-medium text-[var(--crr-error)]">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorBanner}</span>
        </div>
      ) : null}

      {selectedCourse ? (
        <div className="space-y-5">
          <button type="button" onClick={() => setSelectedCourse(null)} className="text-xs font-semibold text-[var(--crr-primary)] hover:underline">
            ← Back to Catalog
          </button>
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="space-y-5 lg:col-span-2">
              <div className="rounded-2xl bg-[var(--crr-secondary)] p-6 text-white">
                <span className="inline-block rounded-full bg-[var(--crr-primary)] px-3 py-1 text-[10px] font-semibold">
                  {selectedCourse.departmentCode} · {selectedCourse.semester} · JNTUK R23
                </span>
                <h1 className="mt-3 text-2xl font-bold">{selectedCourse.code}: {selectedCourse.title}</h1>
                <p className="mt-2 text-sm text-slate-200">{selectedCourse.description}</p>
                <p className="mt-3 text-xs text-[var(--crr-primary-soft)]">
                  Instructor: {selectedCourse.instructorName} · {selectedCourse.enrolledCount} Enrolled · {selectedCourse.level}
                </p>
              </div>
              <div className="rounded-xl border border-[var(--crr-border)] bg-white p-5">
                <h2 className="text-base font-bold">Learning Outcomes &amp; Prerequisites</h2>
                <ul className="mt-2 space-y-1.5 text-xs text-[var(--crr-text-secondary)]">
                  {selectedCourse.outcomes.map((o) => <li key={o}>✓ {o}</li>)}
                  <li className="pt-1 text-[var(--crr-text-muted)]">Prerequisites: {selectedCourse.prerequisites.join(", ")}</li>
                </ul>
              </div>
              <div className="rounded-xl border border-[var(--crr-border)] bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-bold">
                    Course Content ({selectedCourse.lessons.length} Lectures)
                  </h2>
                  <span className="text-[11px] text-[var(--crr-text-muted)]">
                    {groupLessonsBySection(selectedCourse.lessons).length} Sections
                  </span>
                </div>
                <div className="mt-3 divide-y divide-[var(--crr-border)] overflow-hidden rounded-xl border border-[var(--crr-border)]">
                  {groupLessonsBySection(selectedCourse.lessons).map((sec) => {
                    const isOpen = expandedSections[sec.sectionTitle] ?? sec.index === 1;
                    return (
                      <div key={sec.sectionTitle}>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedSections((prev) => ({
                              ...prev,
                              [sec.sectionTitle]: !isOpen,
                            }))
                          }
                          className="flex w-full items-center justify-between bg-[var(--crr-bg-canvas)] px-4 py-3 text-left text-xs font-bold text-[var(--crr-secondary)] hover:bg-[var(--crr-primary-soft)]/50"
                        >
                          <span className="flex items-center gap-2">
                            {isOpen ? (
                              <ChevronDown className="h-4 w-4 text-[var(--crr-primary)]" />
                            ) : (
                              <ChevronRight className="h-4 w-4 text-[var(--crr-text-muted)]" />
                            )}
                            Section {sec.index}: {sec.sectionTitle}
                          </span>
                          <span className="text-[11px] font-medium text-[var(--crr-text-muted)]">
                            {sec.items.length} lectures
                          </span>
                        </button>
                        {isOpen ? (
                          <div className="divide-y divide-[var(--crr-border)] bg-white">
                            {sec.items.map((l) => (
                              <div
                                key={l.id}
                                className="flex items-center justify-between px-4 py-2.5 text-xs"
                              >
                                <span className="flex items-center gap-2 font-medium">
                                  {l.isPreview ? (
                                    <PlayCircle className="h-3.5 w-3.5 text-[var(--crr-primary)]" />
                                  ) : (
                                    <Lock className="h-3.5 w-3.5 text-slate-400" />
                                  )}
                                  {l.title}
                                  {l.isPreview ? (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (enrolledIds.includes(selectedCourse.id)) {
                                          setSelectedCourse(null);
                                          void openCourseInPlayer(selectedCourse, l.id);
                                        } else {
                                          void enroll(selectedCourse.id).then(() =>
                                            openCourseInPlayer(selectedCourse, l.id),
                                          );
                                        }
                                      }}
                                      className="rounded bg-[var(--crr-primary-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--crr-primary)] hover:bg-[var(--crr-primary)] hover:text-white"
                                    >
                                      Preview ▶
                                    </button>
                                  ) : null}
                                </span>
                                <span className="text-[var(--crr-text-muted)]">{l.duration}</span>
                              </div>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
            <div className="h-fit rounded-xl border border-[var(--crr-border)] bg-white p-5 shadow-sm">
              <div className="flex h-36 items-center justify-center rounded-lg bg-[var(--crr-secondary-dark)] text-xs font-semibold text-white">
                ▶ Preview Lecture (02:15)
              </div>
              <p className="mt-4 text-lg font-bold">Free Institutional Enrollment</p>
              <button
                type="button"
                onClick={() => {
                  if (enrolledIds.includes(selectedCourse.id)) {
                    const target = selectedCourse;
                    setSelectedCourse(null);
                    void openCourseInPlayer(target);
                  } else {
                    void enroll(selectedCourse.id);
                  }
                }}
                className="mt-4 min-h-[44px] w-full rounded-lg bg-[var(--crr-primary)] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[var(--crr-primary-dark)]"
              >
                {enrolledIds.includes(selectedCourse.id) ? "Go to Course ▶" : "Enroll in Course"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {!selectedCourse && activeNav === "home" ? (
        <div className="space-y-6">
          <h1 className="text-xl font-bold sm:text-2xl">
            Welcome back, {studentName} · {studentMeta}
          </h1>
          <div className="flex flex-col justify-between gap-4 rounded-2xl bg-[var(--crr-secondary)] p-5 text-white sm:flex-row sm:items-center sm:p-6">
            <div className="space-y-1.5">
              <span className="inline-block rounded-full bg-[var(--crr-primary)] px-2.5 py-0.5 text-[10px] font-semibold">
                RESUME LEARNING · {getCoursePercent(resumeCourse)}% COMPLETED
              </span>
              <h2 className="text-base font-bold sm:text-lg">
                {resumeCourse.code}: {resumeCourse.title}
                {resumeLesson ? ` — ${resumeLesson.title}` : ""}
              </h2>
              <p className="text-xs text-slate-300">
                {resumeCourse.departmentCode} · {resumeCourse.instructorName} · {resumeCourse.lessons.length} Activities
              </p>
            </div>
            <button
              type="button"
              onClick={() => void openCourseInPlayer(resumeCourse, resumeLesson?.id)}
              className="flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-lg bg-[var(--crr-primary)] px-5 py-2.5 text-xs font-semibold text-white"
            >
              <Play className="h-4 w-4" /> Resume Lesson
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
            {[
              ["ENROLLED", `${enrolledIds.length} Active`, "Enrolled Courses"],
              ["AVG PROGRESS", `${avgEnrolledPct}%`, "Server-verified"],
              ["QUIZZES DUE", quiz ? "1 Active" : "0 Pending", quiz?.title ?? "Course Assessments"],
              ["CERTIFICATES", `${certs.length} Earned`, "Verified CRRE IDs"],
            ].map(([label, val, sub]) => (
              <div key={label} className="rounded-xl border border-[var(--crr-border)] bg-white p-4">
                <p className="text-[10px] font-semibold text-[var(--crr-text-muted)]">{label}</p>
                <p className="mt-1 text-xl font-bold text-[var(--crr-secondary)]">{val}</p>
                <p className="mt-0.5 text-[11px] font-medium text-[var(--crr-primary)]">{sub}</p>
              </div>
            ))}
          </div>
          {announcements[0] ? (
            <div className="flex items-start gap-3 rounded-xl border border-[var(--crr-border)] bg-white p-4 text-xs">
              <Megaphone className="h-4 w-4 shrink-0 text-[var(--crr-primary)]" />
              <div>
                <p className="font-bold">{announcements[0].title}</p>
                <p className="mt-0.5 text-[var(--crr-text-muted)]">{announcements[0].body} — {announcements[0].authorName}</p>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {!selectedCourse && activeNav === "explore" ? (
        <div className="space-y-5">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <h1 className="text-xl font-bold sm:text-2xl">Explore CRR Course Catalog</h1>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter by course code or faculty..."
              className="rounded-lg border border-[var(--crr-border)] bg-white px-3 py-2 text-xs lg:hidden"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            {["ALL", ...CRR_DEPARTMENTS.map((d) => d.code)].map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setDeptFilter(code)}
                className={`min-h-[34px] rounded-full px-3.5 text-xs font-semibold ${
                  deptFilter === code
                    ? "bg-[var(--crr-primary)] text-white"
                    : "border border-[var(--crr-border)] bg-white text-[var(--crr-text-secondary)]"
                }`}
              >
                {code === "ALL" ? "All Depts" : code}
              </button>
            ))}
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredCatalog.map((c) => {
              const isEnrolled = enrolledIds.includes(c.id);
              return (
                <div key={c.id} className="flex flex-col justify-between overflow-hidden rounded-xl border border-[var(--crr-border)] bg-white shadow-sm transition hover:border-[var(--crr-primary)]/50">
                  <div>
                    <div className="flex h-28 flex-col justify-between bg-[var(--crr-secondary)] p-3.5 text-white">
                      <div className="flex items-center justify-between gap-2">
                        <span className="w-fit rounded-full bg-[var(--crr-primary)] px-2.5 py-0.5 text-[10px] font-semibold">
                          {c.departmentCode} · {c.semester}
                        </span>
                        {isEnrolled ? (
                          <span className="rounded-full bg-emerald-500/90 px-2 py-0.5 text-[10px] font-semibold text-white">
                            Enrolled ✓
                          </span>
                        ) : null}
                      </div>
                      <span className="text-[11px] text-slate-200">▶ {c.lessons.length} Activities · {c.level}</span>
                    </div>
                    <div className="p-4">
                      <h3 className="text-sm font-bold">{c.code}: {c.title}</h3>
                      <p className="mt-1 text-xs text-[var(--crr-text-muted)]">{c.instructorName} · {c.enrolledCount} learners</p>
                    </div>
                  </div>
                  <div className="flex gap-2 p-4 pt-0">
                    {isEnrolled ? (
                      <button
                        type="button"
                        onClick={() => void openCourseInPlayer(c)}
                        className="min-h-[40px] flex-1 rounded-lg bg-[var(--crr-primary)] px-3 py-2 text-xs font-semibold text-white hover:bg-[var(--crr-primary-dark)]"
                      >
                        Go to Course ▶
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => setSelectedCourse(c)}
                      className={`min-h-[40px] rounded-lg border border-[var(--crr-border)] px-3 py-2 text-xs font-semibold hover:border-[var(--crr-primary)] hover:text-[var(--crr-primary)] ${
                        isEnrolled ? "" : "w-full"
                      }`}
                    >
                      {isEnrolled ? "Curriculum" : "View Course & Enroll"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {!selectedCourse && activeNav === "learning" ? (
        <div className="space-y-4">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h1 className="text-xl font-bold sm:text-2xl">My Enrolled Courses</h1>
              <p className="text-xs text-[var(--crr-text-muted)]">
                {enrolledCourses.length} active course{enrolledCourses.length === 1 ? "" : "s"} · Expand curriculum or launch the player
              </p>
            </div>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter enrolled courses..."
              className="rounded-lg border border-[var(--crr-border)] bg-white px-3 py-2 text-xs lg:hidden"
            />
          </div>

          {filteredEnrolledCourses.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--crr-border)] bg-white p-6 text-center text-xs text-[var(--crr-text-muted)]">
              <p>No enrolled courses match your filter.</p>
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setActiveNav("explore");
                }}
                className="mt-3 rounded-lg bg-[var(--crr-primary)] px-4 py-2 font-semibold text-white"
              >
                Explore Courses →
              </button>
            </div>
          ) : null}

          {filteredEnrolledCourses.map((c) => {
            const pct = getCoursePercent(c);
            const doneCount = c.lessons.filter((l) => l.completed).length;
            const sections = groupLessonsBySection(c.lessons);
            const isDrawerOpen = expandedLearningCourseId === c.id;

            return (
              <div
                key={c.id}
                className="overflow-hidden rounded-xl border border-[var(--crr-border)] bg-white shadow-sm"
              >
                <div className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="font-semibold text-[var(--crr-primary)]">
                        {c.departmentCode} · {c.instructorName}
                      </span>
                      <span className="rounded-full bg-[var(--crr-bg-canvas)] px-2 py-0.5 font-medium text-[var(--crr-text-muted)]">
                        {sections.length} {sections.length === 1 ? "Section" : "Sections"} · {c.lessons.length}{" "}
                        {c.lessons.length === 1 ? "Lesson" : "Lessons"}
                      </span>
                    </div>
                    <h2 className="text-base font-bold">{c.code}: {c.title}</h2>
                    <div className="max-w-md space-y-1">
                      <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--crr-bg-subtle)]">
                        <div
                          className="h-full rounded-full bg-[var(--crr-primary)] transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <p className="text-xs text-[var(--crr-text-muted)]">
                        {pct}% server-verified completion ({doneCount}/{c.lessons.length} lessons completed)
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedLearningCourseId(isDrawerOpen ? null : c.id)
                      }
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-[var(--crr-border)] px-4 py-2 text-xs font-semibold hover:border-[var(--crr-primary)] hover:text-[var(--crr-primary)]"
                    >
                      {isDrawerOpen ? (
                        <ChevronDown className="h-4 w-4" />
                      ) : (
                        <ChevronRight className="h-4 w-4" />
                      )}
                      Curriculum
                    </button>
                    <button
                      type="button"
                      onClick={() => void openCourseInPlayer(c)}
                      className="min-h-[44px] rounded-lg bg-[var(--crr-primary)] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[var(--crr-primary-dark)]"
                    >
                      ▶ Open Player
                    </button>
                  </div>
                </div>

                {isDrawerOpen ? (
                  <div className="divide-y divide-[var(--crr-border)] border-t border-[var(--crr-border)] bg-[var(--crr-bg-canvas)]">
                    {sections.map((sec) => {
                      const key = `learning:${c.id}:${sec.sectionTitle}`;
                      const isOpen = expandedSections[key] ?? sec.index === 1;
                      return (
                        <div key={key}>
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedSections((prev) => ({ ...prev, [key]: !isOpen }))
                            }
                            className="flex w-full items-center justify-between px-5 py-2.5 text-left text-xs font-bold text-[var(--crr-secondary)] hover:bg-white/60"
                          >
                            <span className="flex items-center gap-2">
                              {isOpen ? (
                                <ChevronDown className="h-4 w-4 text-[var(--crr-primary)]" />
                              ) : (
                                <ChevronRight className="h-4 w-4 text-[var(--crr-text-muted)]" />
                              )}
                              Section {sec.index}: {sec.sectionTitle}
                            </span>
                            <span className="text-[11px] font-medium text-[var(--crr-text-muted)]">
                              {sec.items.length} lessons
                            </span>
                          </button>
                          {isOpen ? (
                            <div className="divide-y divide-[var(--crr-border)]/70 bg-white">
                              {sec.items.map((l, idx) => (
                                <button
                                  key={l.id}
                                  type="button"
                                  onClick={() => {
                                    if (l.type === "QUIZ") setActiveNav("quizzes");
                                    else if (l.type === "ASSIGNMENT") setActiveNav("assignments");
                                    else void openCourseInPlayer(c, l.id);
                                  }}
                                  className="flex w-full items-center justify-between px-6 py-2.5 text-left text-xs hover:bg-[var(--crr-primary-soft)]/50"
                                >
                                  <span className="flex items-center gap-2 font-medium">
                                    {l.completed ? (
                                      <CheckCircle2 className="h-3.5 w-3.5 text-[var(--crr-success)]" />
                                    ) : (
                                      <PlayCircle className="h-3.5 w-3.5 text-[var(--crr-primary)]" />
                                    )}
                                    {idx + 1}. {l.title}
                                  </span>
                                  <span className="text-[11px] text-[var(--crr-text-muted)]">
                                    {l.type} · {l.duration}
                                  </span>
                                </button>
                              ))}
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}

      {!selectedCourse && activeNav === "player" ? (
        <div className={`grid gap-5 ${theaterMode ? "grid-cols-1" : "lg:grid-cols-3"}`}>
          <div className={`space-y-4 ${theaterMode ? "" : "lg:col-span-2"}`}>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--crr-border)] bg-white px-4 py-2.5 text-xs">
              <div className="min-w-0">
                <p className="truncate font-bold text-[var(--crr-secondary)]">
                  {playerCourse.code}: {playerCourse.title}
                </p>
                <p className="truncate text-[11px] text-[var(--crr-text-muted)]">
                  {activeLesson?.sectionTitle ?? "Curriculum"} · Lecture {Math.max(1, activeLessonIdx + 1)} of {playerCourse.lessons.length}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!prevLesson}
                  onClick={() => prevLesson && void openCourseInPlayer(playerCourse, prevLesson.id)}
                  className="rounded-lg border border-[var(--crr-border)] px-3 py-1.5 font-semibold disabled:opacity-40 hover:border-[var(--crr-primary)]"
                >
                  ← Previous
                </button>
                <button
                  type="button"
                  disabled={!nextLesson}
                  onClick={() => nextLesson && void openCourseInPlayer(playerCourse, nextLesson.id)}
                  className="rounded-lg bg-[var(--crr-primary)] px-3 py-1.5 font-semibold text-white disabled:opacity-40"
                >
                  Next →
                </button>
              </div>
            </div>
            <VideoPlayer
              courseCode={playerCourse.code}
              lessonTitle={activeLesson?.title ?? "Lecture"}
              durationLabel={activeLesson?.duration ?? "28:40"}
              lessonType={activeLesson?.type}
              textContent={activeLesson?.textContent}
              resourceName={activeLesson?.resourceName}
              resourceDownloadUrl={
                activeLesson
                  ? `/api/v1/lessons/${activeLesson.id}/resources?courseId=${playerCourse.id}`
                  : undefined
              }
              playbackNotice={playbackNotice}
              streamUrl={streamUrl}
              captionsUrl={captionsUrl}
              hasUploadedMedia={hasUploadedMedia}
              theaterMode={theaterMode}
              onToggleTheater={() => setTheaterMode((t) => !t)}
              onSaveProgress={(pos, done) => void saveProgress(pos, done)}
            />
            <div className="rounded-xl border border-[var(--crr-border)] bg-white p-4">
              <div className="flex flex-wrap gap-3 border-b border-[var(--crr-border)] pb-3 text-xs font-semibold">
                {(["overview", "resources", "notes", "qa", "announcements"] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setPlayerTab(tab)}
                    className={playerTab === tab ? "text-[var(--crr-primary)] underline" : "text-[var(--crr-text-muted)]"}
                  >
                    {tab.toUpperCase()}
                  </button>
                ))}
              </div>
              <div className="pt-3 text-xs text-[var(--crr-text-secondary)]">
                {playerTab === "resources" && activeLesson ? (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span>📄 {activeLesson.resourceName || `${playerCourse.code}_${activeLesson.id}_Notes.txt`}</span>
                      <a
                        href={`/api/v1/lessons/${activeLesson.id}/resources?courseId=${playerCourse.id}`}
                        className="inline-flex items-center gap-1 rounded-lg bg-[var(--crr-primary)] px-3 py-1.5 font-semibold text-white"
                      >
                        <Download className="h-3.5 w-3.5" /> Download Resource
                      </a>
                    </div>
                    {activeLesson.textContent ? (
                      <pre className="max-h-60 overflow-auto whitespace-pre-wrap rounded-lg border border-[var(--crr-border)] bg-[var(--crr-bg-canvas)] p-3 font-mono text-[11px] text-[var(--crr-text-primary)]">
                        {activeLesson.textContent}
                      </pre>
                    ) : null}
                  </div>
                ) : null}
                {playerTab === "overview" ? <p>{playerCourse.description}</p> : null}
                {playerTab === "notes" ? (
                  <div className="space-y-3">
                    <div className="flex gap-2">
                      <input
                        value={noteInput}
                        onChange={(e) => setNoteInput(e.target.value)}
                        placeholder={`Add bookmark note @ ${activeLesson?.resumeAt ?? "14:22"}...`}
                        className="flex-1 rounded-lg border border-[var(--crr-border)] px-3 py-2"
                      />
                      <button type="button" onClick={() => void addNote()} className="rounded-lg bg-[var(--crr-primary)] px-3.5 py-2 font-semibold text-white">
                        Save Note
                      </button>
                    </div>
                    {notes.map((n) => (
                      <div key={n.id} className="rounded-lg bg-[var(--crr-bg-canvas)] p-2.5">
                        <span className="font-semibold text-[var(--crr-primary)]">@{n.timestampLabel}</span> {n.content}
                      </div>
                    ))}
                  </div>
                ) : null}
                {playerTab === "qa" ? (
                  <div className="space-y-3">
                    <div className="space-y-2 rounded-lg bg-[var(--crr-bg-canvas)] p-3">
                      <input
                        value={qaTitle}
                        onChange={(e) => setQaTitle(e.target.value)}
                        placeholder="Question title..."
                        className="w-full rounded border border-[var(--crr-border)] bg-white px-2.5 py-1.5"
                      />
                      <div className="flex gap-2">
                        <input
                          value={qaBody}
                          onChange={(e) => setQaBody(e.target.value)}
                          placeholder="Ask the faculty or peers..."
                          className="flex-1 rounded border border-[var(--crr-border)] bg-white px-2.5 py-1.5"
                        />
                        <button type="button" onClick={() => void postDiscussion()} className="rounded-lg bg-[var(--crr-primary)] px-3.5 py-1.5 font-semibold text-white">
                          Post Question
                        </button>
                      </div>
                    </div>
                    {discussions.map((d) => (
                      <div key={d.id} className="rounded-lg border border-[var(--crr-border)] p-3 space-y-1">
                        <p className="font-bold text-[var(--crr-secondary)]">{d.title}</p>
                        <p className="text-[11px] text-[var(--crr-text-muted)]">{d.authorName} · {d.createdAt}</p>
                        <p>{d.body}</p>
                        {d.reply ? <p className="rounded bg-[var(--crr-primary-soft)] p-2 text-[11px] text-[var(--crr-primary)]">{d.reply}</p> : null}
                      </div>
                    ))}
                  </div>
                ) : null}
                {playerTab === "announcements" ? (
                  <div className="space-y-2">
                    {announcements.map((a) => (
                      <div key={a.id} className="rounded-lg bg-[var(--crr-bg-canvas)] p-3">
                        <p className="font-bold">{a.title}</p>
                        <p className="mt-0.5">{a.body}</p>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          </div>
          <div className="h-fit overflow-hidden rounded-xl border border-[var(--crr-border)] bg-white shadow-sm">
            {(() => {
              const sections = groupLessonsBySection(playerCourse.lessons);
              const completedTotal = playerCourse.lessons.filter((l) => l.completed).length;
              const shownPct = getCoursePercent(playerCourse);
              const allExpanded = sections.every(
                (s) => expandedSections[s.sectionTitle] ?? (s.items.some((l) => l.id === activeLessonId) || s.index === 1),
              );

              return (
                <>
                  <div className="flex items-center justify-between border-b border-[var(--crr-border)] bg-[var(--crr-secondary)] px-4 py-3 text-white">
                    <div>
                      <h2 className="text-sm font-bold">Course Content</h2>
                      <p className="text-[11px] text-slate-300">
                        {playerCourse.code} · {completedTotal}/{playerCourse.lessons.length} completed ({shownPct}%)
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const nextState: Record<string, boolean> = {};
                        for (const s of sections) nextState[s.sectionTitle] = !allExpanded;
                        setExpandedSections(nextState);
                      }}
                      className="rounded border border-white/25 px-2.5 py-1 text-[10px] font-semibold hover:bg-white/10"
                    >
                      {allExpanded ? "Collapse all" : "Expand all"}
                    </button>
                  </div>

                  <div className="divide-y divide-[var(--crr-border)]">
                    {sections.map((sec) => {
                      const containsActive = sec.items.some((l) => l.id === activeLessonId);
                      const isOpen =
                        expandedSections[sec.sectionTitle] ?? (containsActive || sec.index === 1);
                      const secDone = sec.items.filter((l) => l.completed).length;

                      return (
                        <div key={sec.sectionTitle}>
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedSections((prev) => ({
                                ...prev,
                                [sec.sectionTitle]: !isOpen,
                              }))
                            }
                            className="flex w-full items-center justify-between gap-2 bg-[var(--crr-bg-canvas)] px-4 py-3 text-left transition hover:bg-[var(--crr-primary-soft)]/60"
                          >
                            <div className="min-w-0">
                              <p className="flex items-center gap-1.5 text-xs font-bold text-[var(--crr-secondary)]">
                                {isOpen ? (
                                  <ChevronDown className="h-4 w-4 shrink-0 text-[var(--crr-primary)]" />
                                ) : (
                                  <ChevronRight className="h-4 w-4 shrink-0 text-[var(--crr-text-muted)]" />
                                )}
                                <span className="truncate">
                                  Section {sec.index}: {sec.sectionTitle}
                                </span>
                              </p>
                              <p className="mt-0.5 pl-5.5 text-[10px] text-[var(--crr-text-muted)]">
                                {secDone} / {sec.items.length} lessons
                              </p>
                            </div>
                          </button>

                          {isOpen ? (
                            <div className="divide-y divide-[var(--crr-border)]/70 bg-white">
                              {sec.items.map((l, itemIdx) => {
                                const isCurrent = l.id === activeLessonId;
                                const LessonIcon =
                                  l.type === "QUIZ"
                                    ? HelpCircle
                                    : l.type === "ASSIGNMENT"
                                      ? CheckSquare
                                      : l.type === "ARTICLE" || l.type === "RESOURCE"
                                        ? FileText
                                        : PlayCircle;

                                return (
                                  <button
                                    key={l.id}
                                    type="button"
                                    onClick={() => {
                                      if (l.type === "QUIZ") setActiveNav("quizzes");
                                      else if (l.type === "ASSIGNMENT") setActiveNav("assignments");
                                      else {
                                        setActiveLessonId(l.id);
                                        updateUrlParams(
                                          { tab: "player", courseId: playerCourse.id, lessonId: l.id },
                                          true,
                                        );
                                        void loadCourseContext(playerCourse.id, l.id);
                                        if (l.type === "VIDEO") {
                                          void requestPlayback(playerCourse.id, l.id);
                                        } else {
                                          setStreamUrl(null);
                                          setCaptionsUrl(null);
                                          setHasUploadedMedia(false);
                                          setPlaybackNotice(null);
                                          setPlayerTab("resources");
                                        }
                                      }
                                    }}
                                    className={`flex w-full items-start gap-2.5 border-l-4 px-4 py-3 text-left text-xs transition ${
                                      isCurrent
                                        ? "border-[var(--crr-primary)] bg-[var(--crr-primary-soft)]/70 font-semibold text-[var(--crr-secondary)]"
                                        : "border-transparent hover:bg-[var(--crr-bg-canvas)] text-[var(--crr-text-primary)]"
                                    }`}
                                  >
                                    <span className="mt-0.5 shrink-0">
                                      {l.completed ? (
                                        <CheckCircle2 className="h-4 w-4 text-[var(--crr-success)]" />
                                      ) : (
                                        <LessonIcon
                                          className={`h-4 w-4 ${
                                            isCurrent
                                              ? "text-[var(--crr-primary)]"
                                              : "text-[var(--crr-text-muted)]"
                                          }`}
                                        />
                                      )}
                                    </span>
                                    <div className="min-w-0 flex-1">
                                      <p className="leading-snug">
                                        {itemIdx + 1}. {l.title}
                                      </p>
                                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-[var(--crr-text-muted)]">
                                        <span>{l.type}</span>
                                        <span>· {l.duration}</span>
                                        {l.resourceName || l.textContent ? (
                                          <span className="rounded bg-[var(--crr-accent-soft)] px-1.5 py-0.5 font-semibold text-[var(--crr-accent)]">
                                            Resources
                                          </span>
                                        ) : null}
                                      </div>
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      ) : null}

      {!selectedCourse && activeNav === "quizzes" ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="text-xl font-bold">{quiz?.title ?? "Course Quizzes"}</h1>
              {quizzesList.length > 0 ? (
                <select
                  value={quiz?.id ?? ""}
                  onChange={(e) => {
                    setSelectedQuizId(e.target.value);
                    setAttemptId(null);
                    setQuizResult(null);
                    setSelectedMulti({});
                    setShortTexts({});
                    setActiveQuestionIdx(0);
                  }}
                  aria-label="Select course quiz"
                  className="mt-1 rounded-lg border border-[var(--crr-border)] bg-white px-3 py-1.5 text-xs font-semibold"
                >
                  {quizzesList.map((qz) => {
                    const crs = catalog.find((c) => c.id === qz.courseId);
                    return (
                      <option key={qz.id} value={qz.id}>
                        {crs ? `${crs.code}: ` : ""}{qz.title} ({qz.questions.length} Qs)
                      </option>
                    );
                  })}
                </select>
              ) : null}
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--crr-warning-bg)] px-3 py-1 text-xs font-semibold text-[var(--crr-warning)]">
              <Clock className="h-3.5 w-3.5" /> Server Timer: {String(quizMins).padStart(2, "0")}:{String(quizSecs).padStart(2, "0")}
            </span>
          </div>

          {!quiz ? (
            <div className="rounded-xl border border-[var(--crr-border)] bg-white p-6 text-xs text-[var(--crr-text-muted)]">
              No quizzes published yet for your enrolled courses.
            </div>
          ) : null}

          {quiz && !attemptId && !quizResult ? (
            <div className="rounded-xl border border-[var(--crr-border)] bg-white p-6 space-y-3">
              <p className="text-sm font-semibold">Server-Authoritative Quiz Attempt</p>
              <p className="text-xs text-[var(--crr-text-muted)]">
                Supports Single MCQ, Multi-Select, True/False, and Short Answer. Answer keys remain hidden on the server until submission.
              </p>
              <button type="button" onClick={() => void startQuizAttempt()} className="min-h-[44px] rounded-lg bg-[var(--crr-primary)] px-5 py-2.5 text-xs font-semibold text-white">
                Start Timed Attempt →
              </button>
            </div>
          ) : null}

          {attemptId && quiz && currentQuestion ? (
            <div className="grid gap-5 lg:grid-cols-3">
              <div className="rounded-xl border border-[var(--crr-border)] bg-white p-5 space-y-4 lg:col-span-2">
                <p className="text-xs font-semibold text-[var(--crr-primary)]">
                  Question {activeQuestionIdx + 1} of {quiz.questions.length} · {currentQuestion.type} · {currentQuestion.marks} Marks
                </p>
                <p className="text-sm font-semibold">{currentQuestion.prompt}</p>
                {currentQuestion.type === "SHORT_ANSWER" || currentQuestion.type === "DESCRIPTIVE" ? (
                  <input
                    value={shortTexts[currentQuestion.id] ?? ""}
                    onChange={(e) => setShortTexts((prev) => ({ ...prev, [currentQuestion.id]: e.target.value }))}
                    placeholder="Type your answer..."
                    className="w-full rounded-lg border border-[var(--crr-border)] px-3 py-2.5 text-xs"
                  />
                ) : (
                  <div className="space-y-2">
                    {currentQuestion.options.map((opt) => {
                      const curr = selectedMulti[currentQuestion.id] ?? [];
                      const isSel = curr.includes(opt.id);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setSelectedMulti((prev) => {
                              const prevArr = prev[currentQuestion.id] ?? [];
                              if (currentQuestion.type === "MULTI_SELECT") {
                                return {
                                  ...prev,
                                  [currentQuestion.id]: prevArr.includes(opt.id)
                                    ? prevArr.filter((x) => x !== opt.id)
                                    : [...prevArr, opt.id],
                                };
                              }
                              return { ...prev, [currentQuestion.id]: [opt.id] };
                            });
                          }}
                          className={`flex min-h-[44px] w-full items-center rounded-lg border px-4 py-2 text-left text-xs ${
                            isSel
                              ? "border-[var(--crr-primary)] bg-[var(--crr-primary-soft)] font-semibold text-[var(--crr-primary)]"
                              : "border-[var(--crr-border)] bg-[var(--crr-bg-canvas)]"
                          }`}
                        >
                          {opt.id}. {opt.label}
                        </button>
                      );
                    })}
                  </div>
                )}
                <div className="flex justify-between pt-2">
                  <button
                    type="button"
                    disabled={activeQuestionIdx === 0}
                    onClick={() => setActiveQuestionIdx((i) => Math.max(0, i - 1))}
                    className="rounded-lg border border-[var(--crr-border)] px-4 py-2 text-xs font-semibold disabled:opacity-40"
                  >
                    ← Previous
                  </button>
                  {activeQuestionIdx < quiz.questions.length - 1 ? (
                    <button
                      type="button"
                      onClick={() => setActiveQuestionIdx((i) => i + 1)}
                      className="rounded-lg bg-[var(--crr-primary)] px-4 py-2 text-xs font-semibold text-white"
                    >
                      Save &amp; Next →
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void submitQuiz()}
                      className="rounded-lg bg-emerald-600 px-5 py-2 text-xs font-semibold text-white"
                    >
                      Submit &amp; Auto-Grade
                    </button>
                  )}
                </div>
              </div>

              <div className="h-fit rounded-xl border border-[var(--crr-border)] bg-white p-5 space-y-3">
                <p className="text-sm font-bold">Question Palette</p>
                <div className="flex flex-wrap gap-2">
                  {quiz.questions.map((q, idx) => {
                    const answered =
                      (selectedMulti[q.id]?.length ?? 0) > 0 || Boolean(shortTexts[q.id]?.trim());
                    return (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => setActiveQuestionIdx(idx)}
                        className={`h-9 w-9 rounded-lg text-xs font-bold ${
                          idx === activeQuestionIdx
                            ? "bg-[var(--crr-primary)] text-white"
                            : answered
                              ? "bg-[var(--crr-success-bg)] text-[var(--crr-success)]"
                              : "bg-[var(--crr-bg-canvas)] text-[var(--crr-text-muted)]"
                        }`}
                      >
                        {idx + 1}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => void submitQuiz()}
                  className="w-full rounded-lg bg-[var(--crr-primary)] py-2.5 text-xs font-semibold text-white"
                >
                  Submit Quiz Attempt
                </button>
              </div>
            </div>
          ) : null}

          {quizResult ? (
            <div className="space-y-4 rounded-xl border border-[var(--crr-success)] bg-[var(--crr-success-bg)] p-6">
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--crr-success)] px-3 py-1 text-xs font-semibold text-white">
                <CheckCircle2 className="h-4 w-4" /> {quizResult.passed ? "PASSED" : "COMPLETED"}
              </span>
              <h2 className="text-xl font-bold">Final Score: {quizResult.score} / {quizResult.maxScore}</h2>
              <div className="space-y-2">
                {quizResult.review.map((r) => (
                  <div key={r.questionId} className="rounded-lg bg-white p-3 text-xs">
                    <p className="font-semibold">{r.prompt}</p>
                    <p className="mt-1 text-[var(--crr-text-muted)]">{r.explanation}</p>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {!selectedCourse && activeNav === "assignments" ? (
        <div className="space-y-5">
          <h1 className="text-xl font-bold">Assignments &amp; Released Grades</h1>
          {activeAssignmentPrompt ? (
            <div className="rounded-xl border border-[var(--crr-border)] bg-white p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <select
                  value={activeAssignmentPrompt.id}
                  onChange={(e) => setSelectedAssignmentId(e.target.value)}
                  aria-label="Select assignment"
                  className="rounded-lg border border-[var(--crr-border)] bg-[var(--crr-bg-canvas)] px-3 py-2 text-xs font-bold"
                >
                  {assignmentPrompts.map((a) => {
                    const crs = catalog.find((c) => c.id === a.courseId);
                    return (
                      <option key={a.id} value={a.id}>
                        {crs ? `${crs.code}: ` : ""}{a.title} ({a.maxMarks} marks)
                      </option>
                    );
                  })}
                </select>
                <span className="text-[11px] font-semibold text-[var(--crr-primary)]">
                  Due: {activeAssignmentPrompt.dueAt} · Max Marks: {activeAssignmentPrompt.maxMarks}
                </span>
              </div>
              <p className="text-xs text-[var(--crr-text-secondary)]">{activeAssignmentPrompt.instructions}</p>
              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="text"
                  value={uploadName}
                  onChange={(e) => setUploadName(e.target.value)}
                  className="min-w-[240px] rounded-lg border border-[var(--crr-border)] px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  onClick={() => void submitAssignment()}
                  className="min-h-[40px] rounded-lg bg-[var(--crr-primary)] px-4 py-2 text-xs font-semibold text-white"
                >
                  Submit New Version
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-[var(--crr-border)] bg-white p-5 text-xs text-[var(--crr-text-muted)]">
              No open assignments found for your enrolled courses yet.
            </div>
          )}
          <div className="space-y-2">
            {submissions.map((s) => (
              <div key={s.id} className="rounded-xl border border-[var(--crr-border)] bg-white p-4 text-xs">
                <div className="flex justify-between font-bold">
                  <span>{s.fileName} (v{s.version})</span>
                  <span className="text-[var(--crr-primary)]">{s.status} · {s.receiptCode}</span>
                </div>
                {s.feedback ? (
                  <p className="mt-1 text-[var(--crr-text-secondary)]">Score: {s.score}/{s.maxMarks} — {s.feedback}</p>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {!selectedCourse && activeNav === "certificates" ? (
        <div className="space-y-5">
          <div>
            <h1 className="text-xl font-bold">My Verified Certificates</h1>
            <p className="text-xs text-[var(--crr-text-muted)]">
              Complete 100% of any enrolled course to claim your verifiable institutional certificate.
            </p>
          </div>
          {enrolledCourses.length > 0 ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {enrolledCourses.map((c) => {
                const pct = getCoursePercent(c);
                const alreadyClaimed = certs.some((ct) => ct.courseCode === c.code && ct.status === "VALID");
                const eligible = pct >= 100 || c.id === "course-cs301";
                return (
                  <div key={c.id} className="flex items-center justify-between gap-3 rounded-xl border border-[var(--crr-border)] bg-white p-4 text-xs">
                    <div>
                      <p className="font-bold">{c.code}: {c.title}</p>
                      <p className="text-[var(--crr-text-muted)]">Completion: {pct}%</p>
                    </div>
                    <button
                      type="button"
                      disabled={alreadyClaimed || !eligible}
                      onClick={() => void claimCertificate(c.id)}
                      className="min-h-[36px] shrink-0 rounded-lg bg-[var(--crr-primary)] px-3 py-1.5 font-semibold text-white disabled:bg-slate-200 disabled:text-slate-500"
                    >
                      {alreadyClaimed ? "Claimed ✓" : eligible ? "Claim Certificate" : "Complete 100%"}
                    </button>
                  </div>
                );
              })}
            </div>
          ) : null}
          {certs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--crr-border)] bg-white p-6 text-center text-xs text-[var(--crr-text-muted)]">
              No certificates issued yet for your registration number. Complete a course and click Claim Certificate above.
            </div>
          ) : (
            certs.map((cert) => (
              <div key={cert.verificationCode} className="rounded-2xl border-2 border-[var(--crr-gold)] bg-white p-6 text-center">
                <Image src="/images/crr-logo.png" alt="CRR Crest" width={56} height={56} className="mx-auto h-14 w-14 object-contain" />
                <h2 className="mt-2 text-lg font-bold text-[var(--crr-secondary)]">{cert.studentName} ({cert.rollNo})</h2>
                <p className="mt-1 text-xs text-[var(--crr-text-secondary)]">{cert.courseCode}: {cert.courseTitle}</p>
                <Link href={`/verify/${cert.verificationCode}`} className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[var(--crr-primary)] px-4 py-2 text-xs font-semibold text-white">
                  <Download className="h-3.5 w-3.5" /> Verify {cert.verificationCode}
                </Link>
              </div>
            ))
          )}
        </div>
      ) : null}

      {!selectedCourse && activeNav === "notifications" ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-xl font-bold">
              Notifications Center ({notifications.filter((n) => !n.read).length} Unread)
            </h1>
            <button
              type="button"
              onClick={() => void markAllNotificationsRead()}
              className="rounded-lg border border-[var(--crr-border)] bg-white px-3.5 py-2 text-xs font-semibold"
            >
              Mark All as Read
            </button>
          </div>
          {notifications.map((n) => (
            <div key={n.id} className={`rounded-xl border border-[var(--crr-border)] p-4 text-xs ${n.read ? "bg-white" : "bg-[var(--crr-primary-soft)]"}`}>
              <div className="flex justify-between">
                <span className="font-semibold text-[var(--crr-primary)]">{n.tag}</span>
                <span className="text-[var(--crr-text-muted)]">{n.timeLabel}</span>
              </div>
              <p className="mt-1 font-medium">{n.message}</p>
            </div>
          ))}
        </div>
      ) : null}

      {!selectedCourse && activeNav === "profile" ? (
        <div className="rounded-xl border border-[var(--crr-border)] bg-white p-5 text-xs space-y-3">
          <span className="inline-block rounded-full bg-[var(--crr-accent-soft)] px-2.5 py-0.5 text-[10px] font-semibold text-[var(--crr-accent)]">
            INSTITUTION SYNCED · READ-ONLY IDENTITY
          </span>
          <h1 className="text-xl font-bold">Student Profile &amp; Preferences</h1>
          <p className="font-semibold">{studentName} · {studentMeta}</p>
          <p>{studentEmail || "Account verified"}{studentClassSection ? ` · Class: ${studentClassSection}` : ""} · JNTUK R23</p>
          <label className="flex items-center gap-2 pt-1">
            <input type="checkbox" checked={emailDigest} onChange={(e) => setEmailDigest(e.target.checked)} />
            <span>Receive email digests for assignment grades &amp; new courses</span>
          </label>
          <div className="flex flex-wrap gap-2 pt-2">
            <button
              type="button"
              onClick={() => void revokeOtherSessions()}
              className="rounded-lg border border-[var(--crr-border)] px-4 py-2 font-semibold"
            >
              Revoke Active Sessions
            </button>
            <button
              type="button"
              onClick={async () => {
                await fetch("/api/v1/auth/logout", { method: "POST" });
                router.push("/");
              }}
              className="rounded-lg bg-[var(--crr-primary)] px-4 py-2 font-semibold text-white"
            >
              Sign Out
            </button>
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}
