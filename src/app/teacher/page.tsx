"use client";

import { upload as uploadToVercelBlob } from "@vercel/blob/client";
import React, { useCallback, useEffect, useState } from "react";
import { AppShell, type NavItem } from "@/components/AppShell";
import { CRR_DEPARTMENTS, type CRRCourse } from "@/data/crr-demo-store";
import {
  LayoutDashboard,
  BookOpen,
  PlusCircle,
  ListOrdered,
  Video,
  ClipboardCheck,
  Users,
  BarChart3,
  UploadCloud,
  CheckCircle2,
  AlertTriangle,
  HelpCircle,
  ArrowUp,
  ArrowDown,
  MessageSquare,
  Megaphone,
  Eye,
} from "lucide-react";

const TEACHER_NAV: NavItem[] = [
  { id: "dashboard", label: "Dashboard", icon: <LayoutDashboard className="h-4 w-4" /> },
  { id: "courses", label: "My Courses", icon: <BookOpen className="h-4 w-4" /> },
  { id: "wizard", label: "Create Course", icon: <PlusCircle className="h-4 w-4" /> },
  { id: "curriculum", label: "Curriculum & Lessons", icon: <ListOrdered className="h-4 w-4" /> },
  { id: "videos", label: "Video Library", icon: <Video className="h-4 w-4" /> },
  { id: "assessments", label: "Assessments & Bank", icon: <HelpCircle className="h-4 w-4" /> },
  { id: "grading", label: "Grading Queue", icon: <ClipboardCheck className="h-4 w-4" /> },
  { id: "learners", label: "Analytics, Q&A & News", icon: <Users className="h-4 w-4" /> },
];

const MOBILE_TABS: NavItem[] = [
  { id: "dashboard", label: "Studio", icon: <LayoutDashboard className="h-4 w-4" /> },
  { id: "courses", label: "Courses", icon: <BookOpen className="h-4 w-4" /> },
  { id: "videos", label: "Videos", icon: <Video className="h-4 w-4" /> },
  { id: "grading", label: "Grade", icon: <ClipboardCheck className="h-4 w-4" /> },
  { id: "learners", label: "Stats", icon: <BarChart3 className="h-4 w-4" /> },
];

interface SubmissionRow {
  id: string;
  studentName: string;
  rollNo: string;
  fileName: string;
  status: string;
  score?: number;
  maxMarks: number;
  feedback?: string;
}

interface QuestionRow {
  id: string;
  courseId: string;
  prompt: string;
  type: "SINGLE_MCQ" | "MULTI_SELECT" | "TRUE_FALSE" | "SHORT_ANSWER" | "DESCRIPTIVE";
  marks: number;
  explanation: string;
}

interface QuizRow {
  id: string;
  courseId: string;
  title: string;
  durationMin: number;
  maxAttempts: number;
  passPercent: number;
  questions: QuestionRow[];
}

interface AssignmentRow {
  id: string;
  courseId: string;
  title: string;
  instructions: string;
  maxMarks: number;
  dueAt: string;
  latePolicy: string;
}

interface AnalyticsPayload {
  courseId: string;
  courseCode: string;
  enrolledCount: number;
  learners: Array<{
    userId: string;
    fullName: string;
    rollNo: string;
    departmentCode: string;
    completionPercent: number;
  }>;
  sectionStats: Array<{
    sectionTitle: string;
    lessonCount: number;
    completionRate: number;
  }>;
}

interface DiscussionThread {
  id: string;
  authorName: string;
  authorRole: string;
  title: string;
  body: string;
  createdAt: string;
  reply?: string;
}

interface AnnouncementItem {
  id: string;
  authorName: string;
  title: string;
  body: string;
  createdAt: string;
}

export default function TeacherStudioPage() {
  const [activeNav, setActiveNav] = useState("dashboard");
  const [courses, setCourses] = useState<CRRCourse[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState("course-cs301");
  const [submissions, setSubmissions] = useState<SubmissionRow[]>([]);
  const [questions, setQuestions] = useState<QuestionRow[]>([]);
  const [quizzes, setQuizzes] = useState<QuizRow[]>([]);
  const [assignments, setAssignments] = useState<AssignmentRow[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsPayload | null>(null);
  const [discussions, setDiscussions] = useState<DiscussionThread[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Course Wizard fields
  const [facultyName, setFacultyName] = useState("Faculty");
  const [facultyMeta, setFacultyMeta] = useState("CRR Learn · Faculty");

  const [newCode, setNewCode] = useState("CS412");
  const [newTitle, setNewTitle] = useState("Cloud Native Microservices");
  const [newDept, setNewDept] = useState("CSE");
  const [newSem, setNewSem] = useState("Sem VII");
  const [newLevel, setNewLevel] = useState<"Beginner" | "Intermediate" | "Advanced">("Intermediate");
  const [newDesc, setNewDesc] = useState(
    "Hands-on B.Tech CSE elective covering Docker, Kubernetes, and distributed observability.",
  );

  // Curriculum Lesson fields
  const [lessonSection, setLessonSection] = useState("Unit 2: Core Modules");
  const [lessonTitle, setLessonTitle] = useState("2.2 Consensus Log Replication");
  const [lessonType, setLessonType] = useState<"VIDEO" | "ARTICLE" | "RESOURCE" | "QUIZ" | "ASSIGNMENT">("VIDEO");
  const [lessonDuration, setLessonDuration] = useState("22:00");
  const [lessonPreview, setLessonPreview] = useState(false);

  // Question / Quiz / Assignment builder fields
  const [qType, setQType] = useState<QuestionRow["type"]>("SINGLE_MCQ");
  const [qPrompt, setQPrompt] = useState("");
  const [qMarks, setQMarks] = useState(2);
  const [qOptA, setQOptA] = useState("Option A");
  const [qOptB, setQOptB] = useState("Option B");
  const [qCorrectId, setQCorrectId] = useState("a");
  const [qCorrectText, setQCorrectText] = useState("");

  const [quizTitle, setQuizTitle] = useState("Mid-Unit Mastery Assessment");
  const [quizDuration, setQuizDuration] = useState(20);
  const [quizAttempts, setQuizAttempts] = useState(2);
  const [quizPassPercent, setQuizPassPercent] = useState(60);

  const [asgTitle, setAsgTitle] = useState("Lab 3: Complexity & Trade-off Report");
  const [asgInstructions, setAsgInstructions] = useState(
    "Submit a PDF report analyzing time and space complexity with benchmark plots.",
  );
  const [asgMaxMarks, setAsgMaxMarks] = useState(25);
  const [asgDueAt, setAsgDueAt] = useState("25 Dec 2026, 11:59 PM");

  // Grading & Q&A / Announcements
  const [gradeScore, setGradeScore] = useState(24);
  const [gradeFeedback, setGradeFeedback] = useState(
    "Well-structured DP recurrence and clean complexity proof.",
  );
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [annTitle, setAnnTitle] = useState("");
  const [annBody, setAnnBody] = useState("");
  const [previewCourse, setPreviewCourse] = useState<CRRCourse | null>(null);

  const loadCourseExtras = useCallback(async (courseId: string) => {
    const [qRes, aRes, dRes, nRes] = await Promise.all([
      fetch(`/api/v1/teacher/questions?courseId=${encodeURIComponent(courseId)}`),
      fetch(`/api/v1/teacher/analytics?courseId=${encodeURIComponent(courseId)}`),
      fetch(`/api/v1/courses/${encodeURIComponent(courseId)}/discussions`),
      fetch(`/api/v1/courses/${encodeURIComponent(courseId)}/announcements`),
    ]);
    if (qRes.ok) {
      const qData = (await qRes.json()) as { items: QuestionRow[] };
      setQuestions(qData.items);
    }
    if (aRes.ok) {
      const aData = (await aRes.json()) as AnalyticsPayload;
      setAnalytics(aData);
    }
    if (dRes.ok) {
      const dData = (await dRes.json()) as { items: DiscussionThread[] };
      setDiscussions(dData.items);
    }
    if (nRes.ok) {
      const nData = (await nRes.json()) as { items: AnnouncementItem[] };
      setAnnouncements(nData.items);
    }
  }, []);

  const refreshTeacherData = useCallback(async (courseIdToLoad?: string) => {
    const [cRes, sRes, qzRes, asgRes] = await Promise.all([
      fetch("/api/v1/teacher/courses"),
      fetch("/api/v1/assignments"),
      fetch("/api/v1/teacher/quizzes"),
      fetch("/api/v1/teacher/assignments"),
    ]);
    let targetCourseId = courseIdToLoad ?? selectedCourseId;
    if (cRes.ok) {
      const c = (await cRes.json()) as { items: CRRCourse[] };
      setCourses(c.items);
      const firstCourse = c.items[0];
      if (firstCourse && !c.items.some((item) => item.id === targetCourseId)) {
        targetCourseId = firstCourse.id;
        setSelectedCourseId(targetCourseId);
      }
    }
    if (sRes.ok) {
      const s = (await sRes.json()) as { items: SubmissionRow[] };
      setSubmissions(s.items);
    }
    if (qzRes.ok) {
      const qz = (await qzRes.json()) as { items: QuizRow[] };
      setQuizzes(qz.items);
    }
    if (asgRes.ok) {
      const asg = (await asgRes.json()) as { items: AssignmentRow[] };
      setAssignments(asg.items);
    }
    if (targetCourseId) {
      await loadCourseExtras(targetCourseId);
    }
  }, [loadCourseExtras, selectedCourseId]);

  useEffect(() => {
    async function init() {
      const meRes = await fetch("/api/v1/me");
      if (meRes.ok) {
        const m = (await meRes.json()) as {
          actor?: { fullName?: string; departmentCode?: string };
        };
        if (m.actor?.fullName) setFacultyName(m.actor.fullName);
        if (m.actor?.departmentCode) setFacultyMeta(`Faculty · Dept. of ${m.actor.departmentCode}`);
      }
      await refreshTeacherData("course-cs301");
    }
    void init();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeCourse = courses.find((c) => c.id === selectedCourseId) ?? courses[0] ?? null;

  async function selectCourse(courseId: string) {
    setSelectedCourseId(courseId);
    await loadCourseExtras(courseId);
  }

  async function createCourse() {
    setErrorMsg(null);
    const res = await fetch("/api/v1/teacher/courses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code: newCode.toUpperCase(),
        title: newTitle,
        description: newDesc,
        departmentCode: newDept,
        semester: newSem,
        level: newLevel,
      }),
    });
    const data = (await res.json()) as { course?: CRRCourse; error?: string };
    if (res.ok && data.course) {
      setNotice(`Course ${data.course.code} created in DRAFT status.`);
      setSelectedCourseId(data.course.id);
      await refreshTeacherData(data.course.id);
      setActiveNav("courses");
    } else {
      setErrorMsg(data.error ?? "Failed to create course");
    }
  }

  async function addLesson() {
    if (!activeCourse) return;
    setErrorMsg(null);
    const res = await fetch(`/api/v1/courses/${activeCourse.id}/sections`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sectionTitle: lessonSection,
        title: lessonTitle,
        type: lessonType,
        duration: lessonDuration,
        isPreview: lessonPreview,
      }),
    });
    const data = (await res.json()) as { lesson?: { title: string }; error?: string };
    if (res.ok && data.lesson) {
      setNotice(`Added lesson "${data.lesson.title}" to ${activeCourse.code}.`);
      await refreshTeacherData(activeCourse.id);
    } else {
      setErrorMsg(data.error ?? "Failed to add lesson");
    }
  }

  async function moveLesson(index: number, delta: -1 | 1) {
    if (!activeCourse) return;
    const ids = activeCourse.lessons.map((l) => l.id);
    const target = index + delta;
    const currentId = ids[index];
    const targetId = ids[target];
    if (!currentId || !targetId) return;
    ids[index] = targetId;
    ids[target] = currentId;
    const res = await fetch(`/api/v1/courses/${activeCourse.id}/sections`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderedLessonIds: ids }),
    });
    if (res.ok) {
      setNotice("Lesson order updated.");
      await refreshTeacherData(activeCourse.id);
    }
  }

  async function toggleLessonPreview(lessonId: string, isPreview: boolean) {
    if (!activeCourse) return;
    const res = await fetch(`/api/v1/courses/${activeCourse.id}/sections`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ editLesson: { lessonId, isPreview } }),
    });
    if (res.ok) {
      setNotice(`Preview flag updated (${isPreview ? "Free Preview" : "Enrolled Only"}).`);
      await refreshTeacherData(activeCourse.id);
    }
  }

  async function updateLessonVideoStatus(
    courseId: string,
    lessonId: string,
    videoStatus: "UPLOAD_PENDING" | "PROCESSING" | "READY" | "FAILED",
  ) {
    setErrorMsg(null);
    const res = await fetch(`/api/v1/courses/${courseId}/sections`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ editLesson: { lessonId, videoStatus } }),
    });
    if (res.ok) {
      setNotice(`Video lesson ${lessonId} transitioned to ${videoStatus}.`);
      await refreshTeacherData(courseId);
    } else {
      setErrorMsg("Failed to transition video status");
    }
  }

  async function requestDirectUpload(courseId: string, lessonId: string, lessonName: string) {
    setErrorMsg(null);
    const safeName = `${lessonName.replace(/[^a-zA-Z0-9]+/g, "_")}.mp4`;
    const res = await fetch("/api/v1/video/upload-authorizations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        courseId,
        lessonId,
        fileName: safeName,
        fileSizeBytes: 680 * 1024 * 1024,
        mimeType: "video/mp4",
      }),
    });
    const data = (await res.json()) as {
      assetId?: string;
      uploadMode?: string;
      provider?: string;
      error?: string;
    };
    if (res.ok) {
      setNotice(`Direct upload authorized (${data.assetId}) · ${data.provider ?? "crr-native"} · ${data.uploadMode}`);
    } else {
      setErrorMsg(data.error ?? "Upload authorization failed");
    }
  }

  async function uploadNativeVideoFile(courseId: string, lessonId: string, file: File) {
    setErrorMsg(null);
    const mimeType =
      file.type === "video/webm" || file.type === "video/quicktime" ? file.type : "video/mp4";
    const authRes = await fetch("/api/v1/video/upload-authorizations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        courseId,
        lessonId,
        fileName: file.name,
        fileSizeBytes: Math.max(1, file.size),
        mimeType,
      }),
    });
    const authData = (await authRes.json()) as {
      providerUploadUrl?: string;
      blobUploadEnabled?: boolean;
      blobHandleUploadUrl?: string;
      assetId?: string;
      error?: string;
    };
    if (!authRes.ok || !authData.providerUploadUrl) {
      setErrorMsg(authData.error ?? "Could not authorize self-hosted upload");
      return;
    }

    if (authData.blobUploadEnabled && authData.blobHandleUploadUrl) {
      try {
        const assetId = authData.assetId ?? `vid_${lessonId}`;
        setNotice(`Uploading "${file.name}" directly to Vercel Blob...`);
        await uploadToVercelBlob(`crr-videos/${assetId}/${file.name}`, file, {
          access: "private",
          handleUploadUrl: authData.blobHandleUploadUrl,
          multipart: true,
          clientPayload: JSON.stringify({ courseId, lessonId, assetId }),
          onUploadProgress: (evt) => {
            setNotice(`Uploading "${file.name}" (${Math.round(evt.percentage)}%)...`);
          },
        });
        setNotice(`Uploaded "${file.name}" directly to Vercel Blob · Lesson marked READY.`);
        await refreshTeacherData(courseId);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Blob upload failed");
      }
      return;
    }

    const form = new FormData();
    form.append("file", file);
    const putRes = await fetch(authData.providerUploadUrl, {
      method: "PUT",
      body: form,
    });
    const putData = (await putRes.json()) as { status?: string; storage?: string; error?: string };
    if (putRes.ok) {
      setNotice(
        `Uploaded "${file.name}" to CRR Native Stream (${putData.storage ?? "crr-native"}) · Lesson marked READY.`,
      );
      await refreshTeacherData(courseId);
    } else {
      setErrorMsg(putData.error ?? "Video upload failed");
    }
  }

  async function submitForReview(courseId: string) {
    setErrorMsg(null);
    const res = await fetch("/api/v1/teacher/courses", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ courseId, action: "SUBMIT_FOR_REVIEW" }),
    });
    const data = (await res.json()) as { error?: string };
    if (res.ok) {
      setNotice("Course submitted for Admin Review.");
      await refreshTeacherData(courseId);
    } else {
      setErrorMsg(data.error ?? "Publish gate blocked submission");
    }
  }

  async function createQuestion() {
    if (!activeCourse || !qPrompt.trim()) return;
    setErrorMsg(null);
    const options =
      qType === "TRUE_FALSE"
        ? [
            { id: "true", label: "True" },
            { id: "false", label: "False" },
          ]
        : qType === "SINGLE_MCQ" || qType === "MULTI_SELECT"
          ? [
              { id: "a", label: qOptA || "Option A" },
              { id: "b", label: qOptB || "Option B" },
            ]
          : [];
    const correctOptionIds =
      qType === "TRUE_FALSE"
        ? [qCorrectId === "false" ? "false" : "true"]
        : qType === "SINGLE_MCQ" || qType === "MULTI_SELECT"
          ? [qCorrectId || "a"]
          : [];

    const res = await fetch("/api/v1/teacher/questions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        courseId: activeCourse.id,
        prompt: qPrompt.trim(),
        type: qType,
        marks: qMarks,
        options,
        correctOptionIds,
        correctText: qCorrectText.trim() || undefined,
      }),
    });
    if (res.ok) {
      setQPrompt("");
      setQCorrectText("");
      setNotice("Question saved to course Question Bank.");
      await refreshTeacherData(activeCourse.id);
    } else {
      const data = (await res.json()) as { error?: string };
      setErrorMsg(data.error ?? "Failed to add question");
    }
  }

  async function createQuiz() {
    if (!activeCourse) return;
    setErrorMsg(null);
    const res = await fetch("/api/v1/teacher/quizzes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        courseId: activeCourse.id,
        title: quizTitle,
        durationMin: quizDuration,
        maxAttempts: quizAttempts,
        passPercent: quizPassPercent,
        shuffle: true,
        releaseResults: true,
      }),
    });
    if (res.ok) {
      setNotice(`Quiz "${quizTitle}" published with ${questions.length} bank questions.`);
      await refreshTeacherData(activeCourse.id);
    } else {
      setErrorMsg("Failed to save quiz");
    }
  }

  async function createAssignment() {
    if (!activeCourse) return;
    setErrorMsg(null);
    const res = await fetch("/api/v1/teacher/assignments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        courseId: activeCourse.id,
        title: asgTitle,
        instructions: asgInstructions,
        maxMarks: asgMaxMarks,
        dueAt: asgDueAt,
      }),
    });
    if (res.ok) {
      setNotice(`Assignment "${asgTitle}" created for ${activeCourse.code}.`);
      await refreshTeacherData(activeCourse.id);
    } else {
      setErrorMsg("Failed to create assignment");
    }
  }

  async function gradeSubmission(submissionId: string) {
    setErrorMsg(null);
    const res = await fetch("/api/v1/assignments/asg-cs301-2/submissions", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ submissionId, score: gradeScore, feedback: gradeFeedback }),
    });
    const data = (await res.json()) as { error?: string };
    if (res.ok) {
      setNotice("Grade saved, released to learner, and audited.");
      await refreshTeacherData();
    } else {
      setErrorMsg(data.error ?? "Grading failed");
    }
  }

  async function postAnnouncement() {
    if (!activeCourse || !annTitle.trim() || !annBody.trim()) return;
    const res = await fetch(`/api/v1/courses/${activeCourse.id}/announcements`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: annTitle.trim(), body: annBody.trim() }),
    });
    if (res.ok) {
      setAnnTitle("");
      setAnnBody("");
      setNotice(`Announcement broadcast to all ${activeCourse.code} learners.`);
      await loadCourseExtras(activeCourse.id);
    } else {
      setErrorMsg("Failed to post announcement");
    }
  }

  async function replyDiscussion(threadId: string) {
    if (!activeCourse) return;
    const reply = (replyDrafts[threadId] ?? "").trim();
    if (!reply) return;
    const res = await fetch(`/api/v1/courses/${activeCourse.id}/discussions`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ threadId, reply }),
    });
    if (res.ok) {
      setReplyDrafts((prev) => ({ ...prev, [threadId]: "" }));
      setNotice("Faculty Q&A reply published.");
      await loadCourseExtras(activeCourse.id);
    }
  }

  const allVideoLessons = courses.flatMap((c) =>
    c.lessons
      .filter((l) => l.type === "VIDEO")
      .map((l) => ({ courseId: c.id, courseCode: c.code, ...l })),
  );

  return (
    <AppShell
      roleLabel="TEACHER STUDIO"
      userName={facultyName}
      userMeta={facultyMeta}
      navItems={TEACHER_NAV}
      activeNav={activeNav}
      onSelectNav={(id) => {
        setNotice(null);
        setErrorMsg(null);
        setActiveNav(id);
      }}
      mobileTabs={MOBILE_TABS}
    >
      {notice ? (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-[var(--crr-success)] bg-[var(--crr-success-bg)] px-4 py-2.5 text-xs font-medium text-[var(--crr-success)]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      ) : null}
      {errorMsg ? (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-[var(--crr-warning)] bg-[var(--crr-warning-bg)] px-4 py-2.5 text-xs font-medium text-[var(--crr-warning)]">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      ) : null}

      {/* Shared Course Selector Bar */}
      {["curriculum", "assessments", "learners"].includes(activeNav) && courses.length > 0 ? (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-[var(--crr-border)] bg-white px-4 py-2.5 text-xs">
          <span className="font-bold text-[var(--crr-secondary)]">Active Course:</span>
          <select
            aria-label="Select Active Course"
            value={selectedCourseId}
            onChange={(e) => void selectCourse(e.target.value)}
            className="rounded-lg border border-[var(--crr-border)] bg-[var(--crr-bg-canvas)] px-3 py-1.5 font-semibold"
          >
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code}: {c.title} ({c.status})
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {activeNav === "dashboard" ? (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-xl font-bold sm:text-2xl">Teacher Studio · {facultyName}</h1>
            <button
              type="button"
              onClick={() => setActiveNav("wizard")}
              className="min-h-[44px] rounded-lg bg-[var(--crr-primary)] px-4 py-2 text-xs font-semibold text-white"
            >
              + Create New Course
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
            {[
              ["MY COURSES", `${courses.length}`, "Assigned & Authored"],
              ["SUBMISSIONS", `${submissions.length}`, "Grading Queue"],
              ["QUIZZES / ASGS", `${quizzes.length} / ${assignments.length}`, "Active Assessments"],
              ["VIDEO GATE", `${allVideoLessons.filter((v) => v.videoStatus === "READY").length}/${allVideoLessons.length}`, "Videos Ready"],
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
          <h1 className="text-xl font-bold">My Authored Courses</h1>
          {courses.map((c) => (
            <div key={c.id} className="flex flex-col justify-between gap-3 rounded-xl border border-[var(--crr-border)] bg-white p-5 sm:flex-row sm:items-center">
              <div>
                <h2 className="text-base font-bold">{c.code}: {c.title}</h2>
                <p className="text-xs text-[var(--crr-text-muted)]">
                  {c.departmentCode} · {c.semester} · {c.lessons.length} Lessons
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[var(--crr-accent-soft)] px-3 py-1 text-xs font-semibold text-[var(--crr-accent)]">{c.status}</span>
                <button
                  type="button"
                  onClick={() => {
                    void selectCourse(c.id);
                    setActiveNav("curriculum");
                  }}
                  className="rounded-lg border border-[var(--crr-border)] px-3 py-2 text-xs font-semibold"
                >
                  Edit Curriculum
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewCourse(previewCourse?.id === c.id ? null : c)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--crr-border)] px-3 py-2 text-xs font-semibold"
                >
                  <Eye className="h-3.5 w-3.5" />
                  {previewCourse?.id === c.id ? "Close Preview" : "Student Preview"}
                </button>
                {c.status === "DRAFT" || c.status === "CHANGES_REQUESTED" ? (
                  <button
                    type="button"
                    onClick={() => void submitForReview(c.id)}
                    className="rounded-lg bg-[var(--crr-primary)] px-3 py-2 text-xs font-semibold text-white"
                  >
                    Submit for Review
                  </button>
                ) : null}
              </div>
            </div>
          ))}
          {previewCourse ? (
            <div className="space-y-2 rounded-xl border border-[var(--crr-secondary)] bg-[var(--crr-secondary)] p-5 text-white">
              <span className="inline-block rounded-full bg-[var(--crr-primary)] px-2.5 py-0.5 text-[10px] font-semibold">
                STUDENT PREVIEW MODE (T-07)
              </span>
              <h3 className="text-lg font-bold">{previewCourse.code}: {previewCourse.title}</h3>
              <p className="text-xs text-slate-200">{previewCourse.description}</p>
              <div className="space-y-1 pt-2 text-[11px] text-slate-200">
                {previewCourse.lessons.map((l) => (
                  <div key={l.id} className="flex justify-between rounded bg-white/10 px-3 py-1.5">
                    <span>{l.title} ({l.type})</span>
                    <span>{l.isPreview ? "Free Preview" : l.duration}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {activeNav === "wizard" ? (
        <div className="space-y-4 rounded-xl border border-[var(--crr-border)] bg-white p-5 text-xs">
          <h1 className="text-xl font-bold">Create Course Wizard</h1>
          <div className="grid gap-3 sm:grid-cols-2">
            <input value={newCode} onChange={(e) => setNewCode(e.target.value)} className="rounded-lg border border-[var(--crr-border)] p-2.5" placeholder="Course Code (e.g., CS412)" />
            <input value={newTitle} onChange={(e) => setNewTitle(e.target.value)} className="rounded-lg border border-[var(--crr-border)] p-2.5" placeholder="Course Title" />
            <select value={newDept} onChange={(e) => setNewDept(e.target.value)} className="rounded-lg border border-[var(--crr-border)] p-2.5">
              {CRR_DEPARTMENTS.map((d) => (
                <option key={d.code} value={d.code}>{d.code} — {d.name}</option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input value={newSem} onChange={(e) => setNewSem(e.target.value)} className="rounded-lg border border-[var(--crr-border)] p-2.5" placeholder="Sem V" />
              <select value={newLevel} onChange={(e) => setNewLevel(e.target.value as "Beginner" | "Intermediate" | "Advanced")} className="rounded-lg border border-[var(--crr-border)] p-2.5">
                <option value="Beginner">Beginner</option>
                <option value="Intermediate">Intermediate</option>
                <option value="Advanced">Advanced</option>
              </select>
            </div>
          </div>
          <textarea value={newDesc} onChange={(e) => setNewDesc(e.target.value)} className="w-full rounded-lg border border-[var(--crr-border)] p-2.5" rows={3} />
          <button type="button" onClick={() => void createCourse()} className="min-h-[44px] rounded-lg bg-[var(--crr-primary)] px-5 py-2 font-semibold text-white">
            Create Course Draft →
          </button>
        </div>
      ) : null}

      {activeNav === "curriculum" && activeCourse ? (
        <div className="space-y-4">
          <h1 className="text-xl font-bold">Curriculum Builder · {activeCourse.code}</h1>
          <div className="grid gap-2 rounded-xl border border-[var(--crr-border)] bg-white p-4 text-xs sm:grid-cols-6">
            <input value={lessonSection} onChange={(e) => setLessonSection(e.target.value)} placeholder="Section title" className="rounded-lg border border-[var(--crr-border)] px-3 py-2 sm:col-span-2" />
            <input value={lessonTitle} onChange={(e) => setLessonTitle(e.target.value)} placeholder="Lesson title" className="rounded-lg border border-[var(--crr-border)] px-3 py-2 sm:col-span-2" />
            <select value={lessonType} onChange={(e) => setLessonType(e.target.value as typeof lessonType)} className="rounded-lg border border-[var(--crr-border)] px-2.5 py-2">
              <option value="VIDEO">VIDEO</option>
              <option value="ARTICLE">ARTICLE</option>
              <option value="RESOURCE">RESOURCE</option>
              <option value="QUIZ">QUIZ</option>
              <option value="ASSIGNMENT">ASSIGNMENT</option>
            </select>
            <input value={lessonDuration} onChange={(e) => setLessonDuration(e.target.value)} placeholder="Duration" className="rounded-lg border border-[var(--crr-border)] px-2.5 py-2" />
            <label className="flex items-center gap-2 sm:col-span-4">
              <input type="checkbox" checked={lessonPreview} onChange={(e) => setLessonPreview(e.target.checked)} />
              <span>Mark as Free Preview Lesson</span>
            </label>
            <button type="button" onClick={() => void addLesson()} className="rounded-lg bg-[var(--crr-primary)] px-4 py-2 font-semibold text-white sm:col-span-2">
              + Add Lesson
            </button>
          </div>
          {activeCourse.lessons.map((l, idx) => (
            <div key={l.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--crr-border)] bg-white p-4 text-xs">
              <div>
                <p className="text-[10px] font-semibold uppercase text-[var(--crr-text-muted)]">{l.sectionTitle} · {l.type} · {l.duration}</p>
                <p className="font-bold text-sm">{l.title}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void toggleLessonPreview(l.id, !l.isPreview)}
                  className={`rounded-full px-2.5 py-1 font-semibold ${l.isPreview ? "bg-[var(--crr-success-bg)] text-[var(--crr-success)]" : "border border-[var(--crr-border)] text-[var(--crr-text-muted)]"}`}
                >
                  {l.isPreview ? "Preview ✓" : "Enrolled Only"}
                </button>
                <span className="rounded-full bg-[var(--crr-accent-soft)] px-2.5 py-1 font-semibold text-[var(--crr-accent)]">{l.videoStatus}</span>
                <button type="button" disabled={idx === 0} onClick={() => void moveLesson(idx, -1)} aria-label="Move lesson up" className="rounded border border-[var(--crr-border)] p-1.5 disabled:opacity-40">
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button type="button" disabled={idx === activeCourse.lessons.length - 1} onClick={() => void moveLesson(idx, 1)} aria-label="Move lesson down" className="rounded border border-[var(--crr-border)] p-1.5 disabled:opacity-40">
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {activeNav === "videos" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-xl font-bold">Video Library &amp; Direct CDN Uploads (T-06)</h1>
            {(() => {
              const firstVideo = allVideoLessons[0];
              return firstVideo ? (
                <button
                  type="button"
                  onClick={() =>
                    void requestDirectUpload(
                      firstVideo.courseId,
                      firstVideo.id,
                      firstVideo.title,
                    )
                  }
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[var(--crr-primary)] px-4 py-2 text-xs font-semibold text-white"
                >
                  <UploadCloud className="h-4 w-4" /> Authorize Direct Upload
                </button>
              ) : null;
            })()}
          </div>
          <div className="space-y-2.5">
            {allVideoLessons.map((v) => (
              <div key={v.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--crr-border)] bg-white p-4 text-xs">
                <div>
                  <p className="font-bold text-sm">{v.courseCode} · {v.title}</p>
                  <p className="text-[var(--crr-text-muted)]">{v.sectionTitle} · {v.duration} · Asset `{v.id}`</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-1 font-semibold ${
                      v.videoStatus === "READY"
                        ? "bg-[var(--crr-success-bg)] text-[var(--crr-success)]"
                        : "bg-[var(--crr-warning-bg)] text-[var(--crr-warning)]"
                    }`}
                  >
                    {v.videoStatus}
                  </span>
                  <label className="cursor-pointer rounded-lg border border-[var(--crr-primary)] px-3 py-1.5 font-semibold text-[var(--crr-primary)] hover:bg-[var(--crr-primary-soft)]">
                    Upload Video (.mp4/.webm)
                    <input
                      type="file"
                      accept="video/mp4,video/webm,video/quicktime"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          void uploadNativeVideoFile(v.courseId, v.id, file);
                          e.target.value = "";
                        }
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => void requestDirectUpload(v.courseId, v.id, v.title)}
                    className="rounded-lg border border-[var(--crr-border)] px-3 py-1.5 font-semibold"
                  >
                    Authorize Upload
                  </button>
                  {v.videoStatus !== "READY" ? (
                    <button
                      type="button"
                      onClick={() => void updateLessonVideoStatus(v.courseId, v.id, "READY")}
                      className="rounded-lg bg-[var(--crr-primary)] px-3 py-1.5 font-semibold text-white"
                    >
                      Mark Transcode READY
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {activeNav === "assessments" ? (
        <div className="space-y-5">
          <h1 className="text-xl font-bold">Question Bank, Quiz &amp; Assignment Builders</h1>

          <div className="space-y-3 rounded-xl border border-[var(--crr-border)] bg-white p-5 text-xs">
            <p className="text-sm font-bold">Course Question Bank ({questions.length} Questions)</p>
            <div className="grid gap-2 sm:grid-cols-4">
              <select value={qType} onChange={(e) => setQType(e.target.value as QuestionRow["type"])} className="rounded-lg border border-[var(--crr-border)] px-2.5 py-2">
                <option value="SINGLE_MCQ">SINGLE_MCQ</option>
                <option value="MULTI_SELECT">MULTI_SELECT</option>
                <option value="TRUE_FALSE">TRUE_FALSE</option>
                <option value="SHORT_ANSWER">SHORT_ANSWER</option>
                <option value="DESCRIPTIVE">DESCRIPTIVE</option>
              </select>
              <input value={qPrompt} onChange={(e) => setQPrompt(e.target.value)} placeholder="Question prompt..." className="rounded-lg border border-[var(--crr-border)] px-3 py-2 sm:col-span-2" />
              <input type="number" min={1} max={50} value={qMarks} onChange={(e) => setQMarks(Number(e.target.value))} placeholder="Marks" className="rounded-lg border border-[var(--crr-border)] px-3 py-2" />
            </div>
            {(qType === "SINGLE_MCQ" || qType === "MULTI_SELECT") ? (
              <div className="grid gap-2 sm:grid-cols-3">
                <input value={qOptA} onChange={(e) => setQOptA(e.target.value)} placeholder="Option A" className="rounded-lg border border-[var(--crr-border)] px-3 py-2" />
                <input value={qOptB} onChange={(e) => setQOptB(e.target.value)} placeholder="Option B" className="rounded-lg border border-[var(--crr-border)] px-3 py-2" />
                <select value={qCorrectId} onChange={(e) => setQCorrectId(e.target.value)} className="rounded-lg border border-[var(--crr-border)] px-2.5 py-2">
                  <option value="a">Correct: Option A</option>
                  <option value="b">Correct: Option B</option>
                </select>
              </div>
            ) : qType === "TRUE_FALSE" ? (
              <select value={qCorrectId} onChange={(e) => setQCorrectId(e.target.value)} className="rounded-lg border border-[var(--crr-border)] px-3 py-2">
                <option value="true">Correct Answer: True</option>
                <option value="false">Correct Answer: False</option>
              </select>
            ) : (
              <input value={qCorrectText} onChange={(e) => setQCorrectText(e.target.value)} placeholder="Expected keyword / reference answer" className="w-full rounded-lg border border-[var(--crr-border)] px-3 py-2" />
            )}
            <button type="button" onClick={() => void createQuestion()} className="rounded-lg bg-[var(--crr-primary)] px-4 py-2 font-semibold text-white">
              + Save to Question Bank
            </button>
            <div className="space-y-2 pt-2">
              {questions.map((q) => (
                <div key={q.id} className="flex justify-between rounded-lg bg-[var(--crr-bg-canvas)] p-3">
                  <span className="font-medium">{q.prompt}</span>
                  <span className="font-semibold text-[var(--crr-primary)]">{q.type} · {q.marks}m</span>
                </div>
              ))}
            </div>
          </div>

          <div className="grid gap-4 text-xs sm:grid-cols-2">
            <div className="space-y-3 rounded-xl border border-[var(--crr-border)] bg-white p-5">
              <p className="text-sm font-bold">Quiz Builder (T-09)</p>
              <input value={quizTitle} onChange={(e) => setQuizTitle(e.target.value)} className="w-full rounded-lg border border-[var(--crr-border)] p-2.5" placeholder="Quiz Title" />
              <div className="grid grid-cols-3 gap-2">
                <input type="number" min={5} value={quizDuration} onChange={(e) => setQuizDuration(Number(e.target.value))} className="rounded-lg border border-[var(--crr-border)] p-2" placeholder="Mins" />
                <input type="number" min={1} value={quizAttempts} onChange={(e) => setQuizAttempts(Number(e.target.value))} className="rounded-lg border border-[var(--crr-border)] p-2" placeholder="Attempts" />
                <input type="number" min={1} max={100} value={quizPassPercent} onChange={(e) => setQuizPassPercent(Number(e.target.value))} className="rounded-lg border border-[var(--crr-border)] p-2" placeholder="Pass %" />
              </div>
              <button type="button" onClick={() => void createQuiz()} className="rounded-lg bg-[var(--crr-secondary)] px-4 py-2 font-semibold text-white">
                Publish Timed Quiz ({quizzes.length})
              </button>
            </div>

            <div className="space-y-3 rounded-xl border border-[var(--crr-border)] bg-white p-5">
              <p className="text-sm font-bold">Assignment Builder (T-10)</p>
              <input value={asgTitle} onChange={(e) => setAsgTitle(e.target.value)} className="w-full rounded-lg border border-[var(--crr-border)] p-2.5" placeholder="Assignment Title" />
              <textarea value={asgInstructions} onChange={(e) => setAsgInstructions(e.target.value)} rows={2} className="w-full rounded-lg border border-[var(--crr-border)] p-2.5" />
              <div className="grid grid-cols-2 gap-2">
                <input type="number" min={5} max={100} value={asgMaxMarks} onChange={(e) => setAsgMaxMarks(Number(e.target.value))} className="rounded-lg border border-[var(--crr-border)] p-2" placeholder="Max Marks" />
                <input value={asgDueAt} onChange={(e) => setAsgDueAt(e.target.value)} className="rounded-lg border border-[var(--crr-border)] p-2" placeholder="Due Date" />
              </div>
              <button type="button" onClick={() => void createAssignment()} className="rounded-lg bg-[var(--crr-secondary)] px-4 py-2 font-semibold text-white">
                Publish Assignment ({assignments.length})
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {activeNav === "grading" ? (
        <div className="space-y-4">
          <h1 className="text-xl font-bold">Submissions Grading Queue</h1>
          {submissions.map((s) => (
            <div key={s.id} className="space-y-3 rounded-xl border border-[var(--crr-border)] bg-white p-5 text-xs">
              <div className="flex justify-between font-bold">
                <span>{s.rollNo} · {s.studentName} — {s.fileName}</span>
                <span className="text-[var(--crr-primary)]">{s.status}</span>
              </div>
              {s.status === "SUBMITTED" ? (
                <div className="grid gap-2 sm:grid-cols-4">
                  <input type="number" min={0} max={s.maxMarks} value={gradeScore} onChange={(e) => setGradeScore(Number(e.target.value))} className="rounded-lg border border-[var(--crr-border)] p-2" />
                  <input value={gradeFeedback} onChange={(e) => setGradeFeedback(e.target.value)} className="rounded-lg border border-[var(--crr-border)] p-2 sm:col-span-2" />
                  <button type="button" onClick={() => void gradeSubmission(s.id)} className="rounded-lg bg-[var(--crr-primary)] px-3 py-2 font-semibold text-white">
                    Release Grade
                  </button>
                </div>
              ) : (
                <p>Score: {s.score}/{s.maxMarks} · {s.feedback}</p>
              )}
            </div>
          ))}
        </div>
      ) : null}

      {activeNav === "learners" ? (
        <div className="space-y-5">
          <h1 className="text-xl font-bold">Course Analytics, Announcements &amp; Q&amp;A</h1>

          {analytics ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-3 rounded-xl border border-[var(--crr-border)] bg-white p-5 text-xs">
                <p className="text-sm font-bold">Unit Completion Funnel ({analytics.courseCode})</p>
                {analytics.sectionStats.map((sec) => (
                  <div key={sec.sectionTitle} className="space-y-1">
                    <div className="flex justify-between font-semibold">
                      <span>{sec.sectionTitle}</span>
                      <span>{sec.completionRate}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-[var(--crr-border)]">
                      <div className="h-2 rounded-full bg-[var(--crr-primary)]" style={{ width: `${sec.completionRate}%` }} />
                    </div>
                  </div>
                ))}
              </div>
              <div className="space-y-2.5 rounded-xl border border-[var(--crr-border)] bg-white p-5 text-xs">
                <p className="text-sm font-bold">Enrolled Learners ({analytics.learners.length})</p>
                {analytics.learners.map((l) => (
                  <div key={l.userId} className="flex items-center justify-between rounded-lg bg-[var(--crr-bg-canvas)] p-2.5">
                    <span><strong>{l.rollNo}</strong> · {l.fullName}</span>
                    <span className="font-bold text-[var(--crr-primary)]">{l.completionPercent}%</span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-3 rounded-xl border border-[var(--crr-border)] bg-white p-5 text-xs">
              <p className="flex items-center gap-1.5 text-sm font-bold">
                <Megaphone className="h-4 w-4 text-[var(--crr-primary)]" /> Course Announcements
              </p>
              <input value={annTitle} onChange={(e) => setAnnTitle(e.target.value)} placeholder="Announcement title..." className="w-full rounded-lg border border-[var(--crr-border)] p-2.5" />
              <textarea value={annBody} onChange={(e) => setAnnBody(e.target.value)} placeholder="Message for enrolled students..." rows={2} className="w-full rounded-lg border border-[var(--crr-border)] p-2.5" />
              <button type="button" onClick={() => void postAnnouncement()} className="rounded-lg bg-[var(--crr-primary)] px-4 py-2 font-semibold text-white">
                Broadcast Announcement
              </button>
              <div className="space-y-2 pt-2">
                {announcements.map((a) => (
                  <div key={a.id} className="rounded-lg bg-[var(--crr-bg-canvas)] p-3">
                    <p className="font-bold">{a.title}</p>
                    <p className="text-[var(--crr-text-secondary)]">{a.body}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-3 rounded-xl border border-[var(--crr-border)] bg-white p-5 text-xs">
              <p className="flex items-center gap-1.5 text-sm font-bold">
                <MessageSquare className="h-4 w-4 text-[var(--crr-primary)]" /> Student Q&amp;A Threads
              </p>
              {discussions.map((d) => (
                <div key={d.id} className="space-y-2 rounded-lg border border-[var(--crr-border)] p-3">
                  <p className="font-bold">{d.title}</p>
                  <p className="text-[var(--crr-text-secondary)]">{d.body}</p>
                  {d.reply ? (
                    <p className="rounded bg-[var(--crr-success-bg)] p-2 font-medium text-[var(--crr-success)]">
                      {d.reply}
                    </p>
                  ) : (
                    <div className="flex gap-2">
                      <input
                        value={replyDrafts[d.id] ?? ""}
                        onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [d.id]: e.target.value }))}
                        placeholder="Write faculty reply..."
                        className="flex-1 rounded-lg border border-[var(--crr-border)] px-2.5 py-1.5"
                      />
                      <button type="button" onClick={() => void replyDiscussion(d.id)} className="rounded-lg bg-[var(--crr-secondary)] px-3 py-1.5 font-semibold text-white">
                        Reply
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}
