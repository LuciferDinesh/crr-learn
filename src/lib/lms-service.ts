import crypto from "crypto";
import {
  CRR_COURSES,
  CRR_DEPARTMENTS,
  SYNTHETIC_CERTIFICATES,
  type CRRCourse,
  type CRRDepartment,
  type CRRLesson,
} from "@/data/crr-demo-store";
import type { Role } from "./rbac";
import { hashPassword } from "./password";

export interface QuizQuestionRecord {
  id: string;
  courseId: string;
  prompt: string;
  type: "SINGLE_MCQ" | "MULTI_SELECT" | "TRUE_FALSE" | "SHORT_ANSWER" | "DESCRIPTIVE";
  marks: number;
  options: Array<{ id: string; label: string }>;
  correctOptionIds: string[];
  correctText?: string;
  explanation: string;
}

export interface QuizRecord {
  id: string;
  courseId: string;
  title: string;
  durationMin: number;
  maxAttempts: number;
  passPercent: number;
  shuffle: boolean;
  releaseResults: boolean;
  questions: QuizQuestionRecord[];
}

export interface QuizAttemptRecord {
  id: string;
  quizId: string;
  userId: string;
  attemptNum: number;
  startedAt: number;
  expiresAt: number;
  submittedAt?: number;
  score?: number;
  maxScore: number;
  passed?: boolean;
  answers?: Array<{
    questionId: string;
    selectedOptionIds?: string[];
    shortText?: string;
    awarded: number;
  }>;
}

export interface AssignmentRecord {
  id: string;
  courseId: string;
  title: string;
  instructions: string;
  allowedExts: string[];
  maxSizeMb: number;
  maxMarks: number;
  dueAt: string;
  latePolicy: string;
}

export interface AssignmentSubmissionRecord {
  id: string;
  assignmentId: string;
  courseId: string;
  userId: string;
  studentName: string;
  rollNo: string;
  fileName: string;
  receiptCode: string;
  version: number;
  status: "SUBMITTED" | "UNDER_REVIEW" | "GRADED" | "RETURNED_FOR_REVISION";
  score?: number;
  maxMarks: number;
  feedback?: string;
  submittedAt: string;
}

export interface ManagedUserRecord {
  id: string;
  fullName: string;
  email: string;
  rollOrEmpId: string;
  role: Role;
  departmentCode: string;
  classSection?: string;
  mfaEnabled: boolean;
  isActive?: boolean;
  passwordHash: string;
  activeSessionIds: string[];
  emailDigestEnabled: boolean;
}

export interface LearnerNoteRecord {
  id: string;
  userId: string;
  lessonId: string;
  timestampLabel: string;
  content: string;
  createdAt: string;
}

export interface DiscussionRecord {
  id: string;
  courseId: string;
  authorName: string;
  authorRole: string;
  title: string;
  body: string;
  reply?: string;
  createdAt: string;
}

export interface AnnouncementRecord {
  id: string;
  courseId: string;
  authorName: string;
  title: string;
  body: string;
  createdAt: string;
}

export interface NotificationRecord {
  id: string;
  userId: string;
  tag: string;
  message: string;
  timeLabel: string;
  read: boolean;
}

export interface PlatformSettingsRecord {
  requireAdminApproval: boolean;
  videoProvider: "CRR Native Stream" | "Mux" | "Cloudflare Stream";
  signedPlaybackTtlMinutes: number;
  retentionAcademicYears: number;
  certificateSignatory: string;
}

export interface NativeMediaRecord {
  assetId: string;
  lessonId: string;
  courseId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  bytes?: Uint8Array;
  blobUrl?: string;
  diskPath?: string;
  uploadedAt: string;
}

class InMemoryLmsStore {
  departments: CRRDepartment[] = CRR_DEPARTMENTS.map((d) => ({ ...d }));

  categories: Array<{ id: string; slug: string; name: string }> = [
    { id: "cat-core", slug: "core-engineering", name: "Core Engineering (JNTUK R23)" },
    { id: "cat-ai", slug: "ai-data-science", name: "AI, ML & Data Science" },
    { id: "cat-systems", slug: "systems-cloud", name: "Systems & Cloud Architecture" },
    { id: "cat-mgmt", slug: "management", name: "Management & Professional Skills" },
  ];

  courses: CRRCourse[] = CRR_COURSES.map((c) => ({
    ...c,
    outcomes: [...c.outcomes],
    prerequisites: [...c.prerequisites],
    lessons: c.lessons.map((l) => ({ ...l })),
  }));

  enrollments = new Map<string, Set<string>>([
    ["user-student-1", new Set(["course-cs301", "course-cs304", "course-ai302", "course-ec402"])],
    ["user-student-2", new Set(["course-cs301", "course-cs304"])],
  ]);

  lessonProgress = new Map<string, { positionSeconds: number; completed: boolean }>();

  questionBank: QuizQuestionRecord[] = [
    {
      id: "q-dp-1",
      courseId: "course-cs301",
      prompt: "Which two properties must a problem satisfy to be solved using Dynamic Programming?",
      type: "SINGLE_MCQ",
      marks: 2,
      options: [
        { id: "A", label: "Greedy choice property only" },
        { id: "B", label: "Optimal substructure and overlapping subproblems" },
        { id: "C", label: "Disjoint subproblems with no recursion" },
        { id: "D", label: "Exponential branching without memoization" },
      ],
      correctOptionIds: ["B"],
      explanation: "DP reuses overlapping subproblem solutions built from optimal substructures.",
    },
    {
      id: "q-dp-2",
      courseId: "course-cs301",
      prompt: "Select ALL classic algorithms that rely on Dynamic Programming or Optimal Substructure:",
      type: "MULTI_SELECT",
      marks: 3,
      options: [
        { id: "A", label: "0/1 Knapsack" },
        { id: "B", label: "Matrix Chain Multiplication" },
        { id: "C", label: "Bubble Sort" },
        { id: "D", label: "Floyd-Warshall Shortest Paths" },
      ],
      correctOptionIds: ["A", "B", "D"],
      explanation: "0/1 Knapsack, Matrix Chain, and Floyd-Warshall are standard DP formulations.",
    },
    {
      id: "q-dp-3",
      courseId: "course-cs301",
      prompt: "True or False: In Floyd-Warshall, dist[i][i] is initialized to 0.",
      type: "TRUE_FALSE",
      marks: 1,
      options: [
        { id: "T", label: "True" },
        { id: "F", label: "False" },
      ],
      correctOptionIds: ["T"],
      explanation: "Distance from any vertex to itself without negative cycles is 0.",
    },
    {
      id: "q-dp-4",
      courseId: "course-cs301",
      prompt: "State the asymptotic time complexity of 0/1 Knapsack with N items and capacity W (e.g., O(N*W)).",
      type: "SHORT_ANSWER",
      marks: 2,
      options: [],
      correctOptionIds: [],
      correctText: "O(N*W)",
      explanation: "The bottom-up DP table has N rows and W+1 columns.",
    },
  ];

  quizzes: QuizRecord[] = [
    {
      id: "quiz-dp-2",
      courseId: "course-cs301",
      title: "Quiz 2: Dynamic Programming",
      durationMin: 20,
      maxAttempts: 2,
      passPercent: 60,
      shuffle: true,
      releaseResults: true,
      questions: [],
    },
  ];

  quizAttempts: QuizAttemptRecord[] = [];

  assignments: AssignmentRecord[] = [
    {
      id: "asg-cs301-2",
      courseId: "course-cs301",
      title: "Assignment 2: DP Lab Implementation",
      instructions:
        "Implement Matrix Chain Multiplication and Longest Common Subsequence in C++ or Python with time-complexity analysis PDF.",
      allowedExts: [".pdf", ".zip"],
      maxSizeMb: 25,
      maxMarks: 25,
      dueAt: "18 Dec 2026, 11:59 PM IST",
      latePolicy: "10% penalty per day up to 48 hours",
    },
  ];

  submissions: AssignmentSubmissionRecord[] = [
    {
      id: "sub-1",
      assignmentId: "asg-cs301-2",
      courseId: "course-cs301",
      userId: "user-student-1",
      studentName: "Dinesh Kumar Gosala",
      rollNo: "22B81A0512",
      fileName: "22B81A0512_DP_Lab_Report.pdf",
      receiptCode: "ASG-2026-9941",
      version: 2,
      status: "UNDER_REVIEW",
      maxMarks: 25,
      submittedAt: "15 Dec 2026, 18:10 IST",
    },
    {
      id: "sub-2",
      assignmentId: "asg-cs301-2",
      courseId: "course-cs301",
      userId: "user-student-2",
      studentName: "Swathi Reddy K.",
      rollNo: "22B81A0528",
      fileName: "22B81A0528_DP_Lab.pdf",
      receiptCode: "ASG-2026-9942",
      version: 1,
      status: "GRADED",
      score: 24,
      maxMarks: 25,
      feedback: "Clean recurrence proof and optimal DP space optimization.",
      submittedAt: "15 Dec 2026, 17:45 IST",
    },
  ];

  certificates = [...SYNTHETIC_CERTIFICATES];

  users: ManagedUserRecord[] = [
    {
      id: "user-teacher-1",
      fullName: "Prof. K. Srinivas Rao",
      email: "ksrinivas@sircrrengg.ac.in",
      rollOrEmpId: "EMP-CSE-014",
      role: "TEACHER",
      departmentCode: "CSE",
      mfaEnabled: true,
      passwordHash: hashPassword("CrrTeacher@2026"),
      activeSessionIds: [],
      emailDigestEnabled: true,
    },
    {
      id: "user-coord-1",
      fullName: "Dr. P. Lakshmi Devi",
      email: "plakshmi@sircrrengg.ac.in",
      rollOrEmpId: "EMP-CSM-003",
      role: "COORDINATOR",
      departmentCode: "CSM",
      mfaEnabled: true,
      passwordHash: hashPassword("CrrCoord@2026"),
      activeSessionIds: [],
      emailDigestEnabled: true,
    },
    {
      id: "user-student-1",
      fullName: "Dinesh Kumar Gosala",
      email: "22b81a0512@sircrrengg.ac.in",
      rollOrEmpId: "22B81A0512",
      role: "STUDENT",
      departmentCode: "CSE",
      classSection: "III B.Tech CSE - A",
      mfaEnabled: false,
      passwordHash: hashPassword("CrrStudent@2026"),
      activeSessionIds: [],
      emailDigestEnabled: true,
    },
    {
      id: "user-student-2",
      fullName: "Swathi Reddy K.",
      email: "22b81a0528@sircrrengg.ac.in",
      rollOrEmpId: "22B81A0528",
      role: "STUDENT",
      departmentCode: "CSE",
      classSection: "III B.Tech CSE - A",
      mfaEnabled: false,
      passwordHash: hashPassword("CrrStudent@2026"),
      activeSessionIds: [],
      emailDigestEnabled: true,
    },
    {
      id: "user-admin-1",
      fullName: "Dr. K. Ramesh",
      email: "principal@sircrrengg.ac.in",
      rollOrEmpId: "EMP-ADM-001",
      role: "COLLEGE_ADMIN",
      departmentCode: "CSE",
      mfaEnabled: true,
      passwordHash: hashPassword("CrrAdmin@2026"),
      activeSessionIds: [],
      emailDigestEnabled: true,
    },
  ];

  sections: string[] = ["III B.Tech CSE - A"];

  notes: LearnerNoteRecord[] = [
    {
      id: "note-1",
      userId: "user-student-1",
      lessonId: "l-104",
      timestampLabel: "14:22",
      content: "Optimal substructure proof for Matrix Chain Multiplication (dp[i][j]).",
      createdAt: "15 Dec 2026",
    },
  ];

  discussions: DiscussionRecord[] = [
    {
      id: "disc-1",
      courseId: "course-cs301",
      authorName: "Swathi Reddy K. (22B81A0528)",
      authorRole: "STUDENT",
      title: "Base case in Matrix Chain DP table",
      body: "Should dp[i][i] always be initialized to 0 before iterating chain length L=2..n?",
      reply:
        "Prof. K. Srinivas Rao: Yes — a single matrix requires zero scalar multiplications, so dp[i][i] = 0.",
      createdAt: "15 Dec 2026",
    },
  ];

  announcements: AnnouncementRecord[] = [
    {
      id: "ann-1",
      courseId: "course-cs301",
      authorName: "Prof. K. Srinivas Rao",
      title: "Unit 3 Lab Worksheet & Quiz 2 Open",
      body: "Please complete Lesson 3.1 & 3.2 before attempting Quiz 2 (20 mins, 2 attempts).",
      createdAt: "15 Dec 2026",
    },
  ];

  notifications: NotificationRecord[] = [
    {
      id: "notif-1",
      userId: "user-student-1",
      tag: "QUIZ RESULT",
      message: "CS301 Dynamic Programming Quiz 2 is live for server-timed attempt.",
      timeLabel: "10 mins ago",
      read: false,
    },
    {
      id: "notif-2",
      userId: "user-student-1",
      tag: "DEADLINE",
      message: "Assignment 2: DP Lab Implementation due 18 Dec 2026, 11:59 PM IST.",
      timeLabel: "2 hours ago",
      read: false,
    },
    {
      id: "notif-3",
      userId: "user-student-1",
      tag: "CERTIFICATE",
      message: "Certificate CRRE-2026-CS301-0842 is verified and ready.",
      timeLabel: "Yesterday",
      read: true,
    },
  ];

  settings: PlatformSettingsRecord = {
    requireAdminApproval: true,
    videoProvider: "CRR Native Stream",
    signedPlaybackTtlMinutes: 15,
    retentionAcademicYears: 5,
    certificateSignatory: "Principal & HOD, Sir C. R. Reddy College of Engineering",
  };

  nativeMedia = new Map<string, NativeMediaRecord>();
  lessonAssetMap = new Map<string, string>();

  constructor() {
    if (this.quizzes[0]) {
      this.quizzes[0].questions = this.questionBank.filter((q) => q.courseId === "course-cs301");
    }
  }
}

export const lmsStore = new InMemoryLmsStore();

export function getUserEnrolledCourseIds(userId: string): string[] {
  return [...(lmsStore.enrollments.get(userId) ?? new Set<string>())];
}

export function enrollUserInCourse(userId: string, courseId: string): boolean {
  const course = lmsStore.courses.find((c) => c.id === courseId);
  if (!course || course.status !== "PUBLISHED") return false;
  let set = lmsStore.enrollments.get(userId);
  if (!set) {
    set = new Set<string>();
    lmsStore.enrollments.set(userId, set);
  }
  if (!set.has(courseId)) {
    set.add(courseId);
    course.enrolledCount += 1;
    lmsStore.notifications.unshift({
      id: `notif_${crypto.randomBytes(3).toString("hex")}`,
      userId,
      tag: "ENROLLED",
      message: `You are now enrolled in ${course.code}: ${course.title}.`,
      timeLabel: "Just now",
      read: false,
    });
  }
  return true;
}

export function calculateCourseCompletion(userId: string, courseId: string): number {
  const course = lmsStore.courses.find((c) => c.id === courseId);
  if (!course || course.lessons.length === 0) return 0;
  let done = 0;
  for (const lesson of course.lessons) {
    const key = `${userId}:${lesson.id}`;
    const state = lmsStore.lessonProgress.get(key);
    if (state?.completed || lesson.completed) {
      done += 1;
    }
  }
  return Math.round((done / course.lessons.length) * 100);
}

export function addLessonToCourse(
  courseId: string,
  input: {
    sectionTitle: string;
    title: string;
    type: CRRLesson["type"];
    duration: string;
    isPreview: boolean;
    textContent?: string;
    resourceName?: string;
  },
): CRRLesson | null {
  const course = lmsStore.courses.find((c) => c.id === courseId);
  if (!course) return null;
  const lesson: CRRLesson = {
    id: `l-${crypto.randomBytes(3).toString("hex")}`,
    sectionTitle: input.sectionTitle,
    title: input.title,
    type: input.type,
    duration: input.duration,
    videoStatus: input.type === "VIDEO" ? "UPLOAD_PENDING" : "NA",
    isPreview: input.isPreview,
    completed: false,
    ...(input.textContent ? { textContent: input.textContent } : {}),
    ...(input.resourceName ? { resourceName: input.resourceName } : {}),
  };
  course.lessons.push(lesson);
  return lesson;
}

export function inferDepartmentFromRegdNo(
  regdNo: string,
  fallbackDept = "CSE",
): string {
  const upper = regdNo.toUpperCase();
  const branchMatch = upper.match(/^[0-9]{2}[A-Z0-9]{2}[0-9][A-Z]([0-9]{2})/);
  const code = branchMatch?.[1];
  const map: Record<string, string> = {
    "01": "CIV",
    "02": "EEE",
    "03": "MEC",
    "04": "ECE",
    "05": "CSE",
    "12": "IT",
    "42": "CSM",
    "44": "CAD",
    "46": "CSC",
  };
  return (code && map[code]) || fallbackDept;
}

export function reorderCourseLessons(courseId: string, orderedLessonIds: string[]): boolean {
  const course = lmsStore.courses.find((c) => c.id === courseId);
  if (!course) return false;
  const map = new Map(course.lessons.map((l) => [l.id, l]));
  const reordered: CRRLesson[] = [];
  for (const id of orderedLessonIds) {
    const item = map.get(id);
    if (item) {
      reordered.push(item);
      map.delete(id);
    }
  }
  for (const leftover of map.values()) reordered.push(leftover);
  course.lessons = reordered;
  return true;
}

export function registerClassSection(name?: string): void {
  const clean = name?.trim();
  if (!clean) return;
  if (!lmsStore.sections.some((s) => s.toLowerCase() === clean.toLowerCase())) {
    lmsStore.sections.push(clean);
  }
}
