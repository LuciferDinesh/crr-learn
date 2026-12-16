import { describe, it, expect, beforeEach, vi } from "vitest";
import type { ActorContext } from "@/lib/rbac";

let mockActor: ActorContext = {
  userId: "user-admin-1",
  email: "admin@crrengg.ac.in",
  fullName: "Dr. K. Ramesh",
  departmentCode: "CSE",
  roles: ["COLLEGE_ADMIN"],
  assignedCourseIds: [],
  enrolledCourseIds: [],
  scopedDepartmentCodes: ["CSE"],
};

vi.mock("@/lib/auth", () => ({
  AUTH_SESSION_COOKIE: "crr_session",
  DEMO_SESSION_COOKIE: "crr_demo_role",
  getServerActor: async () => mockActor,
}));

import { hashPassword, verifyPassword } from "@/lib/password";
import { signSessionToken, verifySessionToken, revokeSessionById } from "@/lib/session";
import { POST as loginPost } from "@/app/api/v1/auth/login/route";
import { POST as resetPasswordPost } from "@/app/api/v1/auth/reset-password/route";
import { POST as revokeSessionsPost } from "@/app/api/v1/auth/revoke-sessions/route";
import { POST as addQuestionPost } from "@/app/api/v1/teacher/questions/route";
import { POST as addQuizPost } from "@/app/api/v1/teacher/quizzes/route";
import { POST as addAssignmentPost } from "@/app/api/v1/teacher/assignments/route";
import { GET as teacherAnalyticsGet } from "@/app/api/v1/teacher/analytics/route";
import { PATCH as patchSection } from "@/app/api/v1/courses/[id]/sections/route";
import { POST as postAnnouncement, GET as getAnnouncements } from "@/app/api/v1/courses/[id]/announcements/route";
import { PATCH as replyDiscussion } from "@/app/api/v1/courses/[id]/discussions/route";
import { POST as quizAttemptPost } from "@/app/api/v1/quizzes/[id]/attempts/route";
import { POST as adminInvitePost, GET as adminUsersGet } from "@/app/api/v1/admin/users/route";
import { POST as adminCategoryPost, GET as adminDeptsGet } from "@/app/api/v1/admin/departments/route";
import { PATCH as adminSettingsPatch, GET as adminSettingsGet } from "@/app/api/v1/admin/settings/route";
import { PATCH as adminCourseLifecyclePatch } from "@/app/api/v1/admin/courses/route";
import { GET as meGet } from "@/app/api/v1/me/route";
import { lmsStore } from "@/lib/lms-service";

describe("Full CRR Learn LMS Flows", () => {
  beforeEach(() => {
    mockActor = {
      userId: "user-admin-1",
      email: "admin@crrengg.ac.in",
      fullName: "Dr. K. Ramesh",
      departmentCode: "CSE",
      roles: ["COLLEGE_ADMIN"],
      assignedCourseIds: [],
      enrolledCourseIds: [],
      scopedDepartmentCodes: ["CSE"],
    };
  });

  it("hashes and verifies passwords with scrypt and manages signed/revoked session tokens", () => {
    const hash = hashPassword("CrrStrong#2026");
    expect(verifyPassword("CrrStrong#2026", hash)).toBe(true);
    expect(verifyPassword("WrongPass!", hash)).toBe(false);

    const signed = signSessionToken("user-student-1", "STUDENT", 3600);
    const verified = verifySessionToken(signed.token);
    expect(verified?.userId).toBe("user-student-1");
    expect(verified?.role).toBe("STUDENT");

    revokeSessionById(signed.sid);
    expect(verifySessionToken(signed.token)).toBeNull();
  });

  it("authenticates student, faculty, and admin directly by email and password, and supports password reset + session revocation", async () => {
    const studentRes = await loginPost(
      new Request("http://localhost/api/v1/auth/login", {
        method: "POST",
        headers: { "x-forwarded-for": "10.0.0.1" },
        body: JSON.stringify({
          email: "22b81a0512@sircrrengg.ac.in",
          password: "CrrStudent@2026",
        }),
      }),
    );
    expect(studentRes.status).toBe(200);

    const wrongPass = await loginPost(
      new Request("http://localhost/api/v1/auth/login", {
        method: "POST",
        headers: { "x-forwarded-for": "10.0.0.2" },
        body: JSON.stringify({
          email: "ksrinivas@sircrrengg.ac.in",
          password: "WrongPassword",
        }),
      }),
    );
    expect(wrongPass.status).toBe(401);

    const teacherOk = await loginPost(
      new Request("http://localhost/api/v1/auth/login", {
        method: "POST",
        headers: { "x-forwarded-for": "10.0.0.3" },
        body: JSON.stringify({
          email: "ksrinivas@sircrrengg.ac.in",
          password: "CrrTeacher@2026",
        }),
      }),
    );
    expect(teacherOk.status).toBe(200);

    const adminOk = await loginPost(
      new Request("http://localhost/api/v1/auth/login", {
        method: "POST",
        headers: { "x-forwarded-for": "10.0.0.4" },
        body: JSON.stringify({
          email: "principal@sircrrengg.ac.in",
          password: "CrrAdmin@2026",
        }),
      }),
    );
    expect(adminOk.status).toBe(200);

    // Password reset request + confirm
    const resetReq = await resetPasswordPost(
      new Request("http://localhost/api/v1/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({ action: "REQUEST", email: "22b81a0512@sircrrengg.ac.in" }),
      }),
    );
    const resetData = (await resetReq.json()) as { demoResetToken: string };
    expect(resetReq.status).toBe(200);
    expect(resetData.demoResetToken).toBeTruthy();

    const confirmRes = await resetPasswordPost(
      new Request("http://localhost/api/v1/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({
          action: "CONFIRM",
          token: resetData.demoResetToken,
          newPassword: "CrrStudentNew@2026",
        }),
      }),
    );
    expect(confirmRes.status).toBe(200);

    // Revert back so other demos/tests work with seeded default password
    await resetPasswordPost(
      new Request("http://localhost/api/v1/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({ action: "REQUEST", email: "22b81a0512@sircrrengg.ac.in" }),
      }),
    ).then(async (r) => {
      const d = (await r.json()) as { demoResetToken: string };
      await resetPasswordPost(
        new Request("http://localhost/api/v1/auth/reset-password", {
          method: "POST",
          body: JSON.stringify({
            action: "CONFIRM",
            token: d.demoResetToken,
            newPassword: "CrrStudent@2026",
          }),
        }),
      );
    });

    // Revoke student sessions as Admin
    const revokeRes = await revokeSessionsPost(
      new Request("http://localhost/api/v1/auth/revoke-sessions", {
        method: "POST",
        body: JSON.stringify({ userId: "user-student-1" }),
      }),
    );
    expect(revokeRes.status).toBe(200);
  });

  it("supports teacher question bank, quiz/assignment builders, lesson reorder, announcements, Q&A reply, and analytics", async () => {
    mockActor = {
      userId: "user-teacher-1",
      email: "srinivas.cse@crrengg.ac.in",
      fullName: "Prof. K. Srinivas Rao",
      departmentCode: "CSE",
      roles: ["TEACHER"],
      assignedCourseIds: ["course-cs301", "course-cs401"],
      enrolledCourseIds: [],
      scopedDepartmentCodes: ["CSE"],
    };

    const qRes = await addQuestionPost(
      new Request("http://localhost/api/v1/teacher/questions", {
        method: "POST",
        body: JSON.stringify({
          courseId: "course-cs301",
          prompt: "State the worst-case recurrence of Quicksort.",
          type: "SHORT_ANSWER",
          marks: 2,
          correctText: "O(n^2)",
        }),
      }),
    );
    expect(qRes.status).toBe(201);

    const qzRes = await addQuizPost(
      new Request("http://localhost/api/v1/teacher/quizzes", {
        method: "POST",
        body: JSON.stringify({
          courseId: "course-cs301",
          title: "Unit 2 Comprehensive Quiz",
          durationMin: 25,
          maxAttempts: 2,
          passPercent: 60,
        }),
      }),
    );
    expect(qzRes.status).toBe(201);

    const asgRes = await addAssignmentPost(
      new Request("http://localhost/api/v1/teacher/assignments", {
        method: "POST",
        body: JSON.stringify({
          courseId: "course-cs301",
          title: "Lab 4: Red-Black Trees",
          instructions: "Submit rotation traces and C++ source zip.",
          maxMarks: 25,
          dueAt: "30 Dec 2026",
        }),
      }),
    );
    expect(asgRes.status).toBe(201);

    // Reorder lessons & edit videoStatus
    const course = lmsStore.courses.find((c) => c.id === "course-cs301")!;
    const reversedIds = [...course.lessons].map((l) => l.id).reverse();
    const patchRes = await patchSection(
      new Request("http://localhost/api/v1/courses/course-cs301/sections", {
        method: "PATCH",
        body: JSON.stringify({ orderedLessonIds: reversedIds }),
      }),
      { params: Promise.resolve({ id: "course-cs301" }) },
    );
    expect(patchRes.status).toBe(200);
    // Restore original order
    await patchSection(
      new Request("http://localhost/api/v1/courses/course-cs301/sections", {
        method: "PATCH",
        body: JSON.stringify({ orderedLessonIds: [...reversedIds].reverse() }),
      }),
      { params: Promise.resolve({ id: "course-cs301" }) },
    );

    const annRes = await postAnnouncement(
      new Request("http://localhost/api/v1/courses/course-cs301/announcements", {
        method: "POST",
        body: JSON.stringify({
          title: "Lab 3 Deadline Extended",
          body: "Please upload your DP report by Friday 5 PM.",
        }),
      }),
      { params: Promise.resolve({ id: "course-cs301" }) },
    );
    expect(annRes.status).toBe(201);

    const discId = lmsStore.discussions[0]?.id ?? "disc-1";
    const replyRes = await replyDiscussion(
      new Request("http://localhost/api/v1/courses/course-cs301/discussions", {
        method: "PATCH",
        body: JSON.stringify({
          threadId: discId,
          reply: "Bottom-up tabulation removes recursion stack overhead.",
        }),
      }),
      { params: Promise.resolve({ id: "course-cs301" }) },
    );
    expect(replyRes.status).toBe(200);

    const analyticsRes = await teacherAnalyticsGet(
      new Request("http://localhost/api/v1/teacher/analytics?courseId=course-cs301"),
    );
    const analytics = (await analyticsRes.json()) as { learners: unknown[]; sectionStats: unknown[] };
    expect(analyticsRes.status).toBe(200);
    expect(analytics.learners.length).toBeGreaterThan(0);
    expect(analytics.sectionStats.length).toBeGreaterThan(0);

    // Student can read announcements
    mockActor = {
      userId: "user-student-1",
      email: "22b81a0512@crrengg.ac.in",
      fullName: "Dinesh Kumar Gosala",
      departmentCode: "CSE",
      roles: ["STUDENT"],
      assignedCourseIds: [],
      enrolledCourseIds: ["course-cs301"],
      scopedDepartmentCodes: [],
    };
    const studentAnnRes = await getAnnouncements(
      new Request("http://localhost/api/v1/courses/course-cs301/announcements"),
      { params: Promise.resolve({ id: "course-cs301" }) },
    );
    expect(studentAnnRes.status).toBe(200);
  });

  it("auto-grades SINGLE_MCQ, MULTI_SELECT, TRUE_FALSE, and SHORT_ANSWER quiz attempts", async () => {
    mockActor = {
      userId: "user-student-1",
      email: "22b81a0512@crrengg.ac.in",
      fullName: "Dinesh Kumar Gosala",
      departmentCode: "CSE",
      roles: ["STUDENT"],
      assignedCourseIds: [],
      enrolledCourseIds: ["course-cs301"],
      scopedDepartmentCodes: [],
    };

    const startRes = await quizAttemptPost(
      new Request("http://localhost/api/v1/quizzes/quiz-dp-2/attempts", {
        method: "POST",
        body: JSON.stringify({ action: "START" }),
      }),
      { params: Promise.resolve({ id: "quiz-dp-2" }) },
    );
    expect(startRes.status).toBe(200);
    const { attempt } = (await startRes.json()) as { attempt: { id: string } };

    const quiz = lmsStore.quizzes.find((q) => q.id === "quiz-dp-2")!;
    const answers = quiz.questions.map((q) => ({
      questionId: q.id,
      selectedOptionIds: q.correctOptionIds,
      shortText: q.correctText,
    }));

    const submitRes = await quizAttemptPost(
      new Request("http://localhost/api/v1/quizzes/quiz-dp-2/attempts", {
        method: "POST",
        body: JSON.stringify({ attemptId: attempt.id, answers }),
      }),
      { params: Promise.resolve({ id: "quiz-dp-2" }) },
    );
    expect(submitRes.status).toBe(200);
    const graded = (await submitRes.json()) as { attempt: { score: number; maxScore: number; passed: boolean } };
    expect(graded.attempt.score).toBe(graded.attempt.maxScore);
    expect(graded.attempt.passed).toBe(true);
  });

  it("supports admin user invite, categories, settings update, and course archive/restore", async () => {
    const inviteRes = await adminInvitePost(
      new Request("http://localhost/api/v1/admin/users", {
        method: "POST",
        body: JSON.stringify({
          fullName: "N. Harika",
          email: "harika.ece@crrengg.ac.in",
          rollOrEmpId: "22B81A0418",
          role: "STUDENT",
          departmentCode: "ECE",
        }),
      }),
    );
    expect(inviteRes.status).toBe(201);

    const usersRes = await adminUsersGet();
    const usersJson = (await usersRes.json()) as { items: Array<Record<string, unknown>> };
    expect(usersJson.items.every((u) => !("passwordHash" in u))).toBe(true);

    const catRes = await adminCategoryPost(
      new Request("http://localhost/api/v1/admin/departments", {
        method: "POST",
        body: JSON.stringify({ name: "Placement & GATE Prep" }),
      }),
    );
    expect(catRes.status).toBe(201);

    const deptsRes = await adminDeptsGet();
    expect(deptsRes.status).toBe(200);

    const setPatch = await adminSettingsPatch(
      new Request("http://localhost/api/v1/admin/settings", {
        method: "PATCH",
        body: JSON.stringify({ signedPlaybackTtlMinutes: 20 }),
      }),
    );
    expect(setPatch.status).toBe(200);

    const setGet = await adminSettingsGet();
    const setJson = (await setGet.json()) as { settings: { signedPlaybackTtlMinutes: number } };
    expect(setJson.settings.signedPlaybackTtlMinutes).toBe(20);

    const archiveRes = await adminCourseLifecyclePatch(
      new Request("http://localhost/api/v1/admin/courses", {
        method: "PATCH",
        body: JSON.stringify({ courseId: "course-ec402", status: "ARCHIVED" }),
      }),
    );
    expect(archiveRes.status).toBe(200);

    // Restore course-ec402 so seeded catalog remains published
    await adminCourseLifecyclePatch(
      new Request("http://localhost/api/v1/admin/courses", {
        method: "PATCH",
        body: JSON.stringify({ courseId: "course-ec402", status: "PUBLISHED" }),
      }),
    );
  });

  it("fails closed when unauthenticated across /api/v1/me and admin APIs", async () => {
    mockActor = {
      userId: "",
      email: "",
      fullName: "Guest",
      departmentCode: "",
      roles: [],
      assignedCourseIds: [],
      enrolledCourseIds: [],
      scopedDepartmentCodes: [],
    };
    const meRes = await meGet();
    expect(meRes.status).toBe(401);

    const admRes = await adminUsersGet();
    expect(admRes.status).toBe(403);
  });
});
