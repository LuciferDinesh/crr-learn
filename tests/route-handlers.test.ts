import crypto from "crypto";
import { describe, it, expect, beforeEach, vi } from "vitest";
import type { ActorContext } from "@/lib/rbac";
import { resetRateLimiterForTests } from "@/lib/rate-limit";

let currentActor: ActorContext = {
  userId: "user-student-1",
  email: "22b81a0512@sircrrengg.ac.in",
  fullName: "Dinesh Kumar Gosala",
  departmentCode: "CSE",
  roles: ["STUDENT"],
  assignedCourseIds: [],
  enrolledCourseIds: ["course-cs301"],
  scopedDepartmentCodes: [],
};

vi.mock("@/lib/auth", () => ({
  AUTH_SESSION_COOKIE: "crr_session",
  DEMO_SESSION_COOKIE: "crr_demo_role",
  getServerActor: async () => currentActor,
}));

import { GET as getHealth } from "@/app/api/v1/health/route";
import { POST as postPlaybackAuth } from "@/app/api/v1/video/playback-authorizations/route";
import { POST as postUploadAuth } from "@/app/api/v1/video/upload-authorizations/route";
import { POST as postWebhook } from "@/app/api/v1/video/webhooks/[provider]/route";
import { POST as postQuizAttempt } from "@/app/api/v1/quizzes/[id]/attempts/route";
import { POST as postAdminReview } from "@/app/api/v1/admin/courses/review/route";
import { GET as getAdminUsers, POST as postAdminUser, PATCH as patchAdminUser } from "@/app/api/v1/admin/users/route";
import { POST as postLogin } from "@/app/api/v1/auth/login/route";
import { GET as getCatalog } from "@/app/api/v1/catalog/courses/route";
import { GET as getReports } from "@/app/api/v1/reports/route";

describe("Route Handler Integration & Security Suite", () => {
  beforeEach(() => {
    resetRateLimiterForTests();
    currentActor = {
      userId: "user-student-1",
      email: "22b81a0512@sircrrengg.ac.in",
      fullName: "Dinesh Kumar Gosala",
      departmentCode: "CSE",
      roles: ["STUDENT"],
      assignedCourseIds: [],
      enrolledCourseIds: ["course-cs301"],
      scopedDepartmentCodes: [],
    };
  });

  it("reports health status and excludes DB false-positives", async () => {
    const res = await getHealth();
    expect(res.status).toBe(200);
    const json = (await res.json()) as { ok: boolean; institution: string };
    expect(json.ok).toBe(true);
    expect(json.institution).toContain("CRRE");
  });

  it("issues signed playback token for enrolled student and denies cross-course access", async () => {
    const okRes = await postPlaybackAuth(
      new Request("http://localhost/api/v1/video/playback-authorizations", {
        method: "POST",
        body: JSON.stringify({ courseId: "course-cs301", lessonId: "l-104" }),
      }),
    );
    expect(okRes.status).toBe(200);
    const okBody = (await okRes.json()) as { hlsUrl: string };
    expect(okBody.hlsUrl).toContain("token=");

    // Student is NOT enrolled in course-cs308 (and it's IN_REVIEW) and l-602 is PROCESSING
    const deniedRes = await postPlaybackAuth(
      new Request("http://localhost/api/v1/video/playback-authorizations", {
        method: "POST",
        body: JSON.stringify({ courseId: "course-cs401", lessonId: "l-602" }),
      }),
    );
    expect(deniedRes.status).toBe(403);
  });

  it("blocks students from teacher upload authorization and admin endpoints", async () => {
    const upRes = await postUploadAuth(
      new Request("http://localhost/api/v1/video/upload-authorizations", {
        method: "POST",
        body: JSON.stringify({
          courseId: "course-cs401",
          lessonId: "l-603",
          fileName: "lecture.mp4",
          fileSizeBytes: 1024,
          mimeType: "video/mp4",
        }),
      }),
    );
    expect(upRes.status).toBe(403);

    const admRes = await getAdminUsers();
    expect(admRes.status).toBe(403);
  });

  it("rejects forged webhooks and deduplicates valid replayed webhook events", async () => {
    const forged = await postWebhook(
      new Request("http://localhost/api/v1/video/webhooks/mux", {
        method: "POST",
        headers: { "x-crr-webhook-signature": "bad" },
        body: JSON.stringify({ eventId: "evt_forged" }),
      }),
      { params: Promise.resolve({ provider: "mux" }) },
    );
    expect(forged.status).toBe(401);

    const secret = process.env.VIDEO_WEBHOOK_SECRET || "dev-webhook-secret-placeholder";
    const payload = JSON.stringify({
      eventId: "evt_valid_100",
      eventType: "video.asset.ready",
      assetId: "vid_100",
    });
    const sig = crypto.createHmac("sha256", secret).update(payload).digest("hex");

    const first = await postWebhook(
      new Request("http://localhost/api/v1/video/webhooks/mux", {
        method: "POST",
        headers: { "x-crr-webhook-signature": sig },
        body: payload,
      }),
      { params: Promise.resolve({ provider: "mux" }) },
    );
    expect(first.status).toBe(200);
    expect(((await first.json()) as { received: boolean }).received).toBe(true);

    const replay = await postWebhook(
      new Request("http://localhost/api/v1/video/webhooks/mux", {
        method: "POST",
        headers: { "x-crr-webhook-signature": sig },
        body: payload,
      }),
      { params: Promise.resolve({ provider: "mux" }) },
    );
    expect(replay.status).toBe(200);
    expect(((await replay.json()) as { deduplicated: boolean }).deduplicated).toBe(true);
  });

  it("starts, grades, and idempotently finalizes quiz attempts server-side", async () => {
    const startRes = await postQuizAttempt(
      new Request("http://localhost/api/v1/quizzes/quiz-dp-2/attempts", {
        method: "POST",
        body: JSON.stringify({ action: "START" }),
      }),
      { params: Promise.resolve({ id: "quiz-dp-2" }) },
    );
    expect(startRes.status).toBe(200);
    const { attempt } = (await startRes.json()) as { attempt: { id: string } };

    const submitBody = JSON.stringify({
      attemptId: attempt.id,
      answers: [
        { questionId: "q-dp-1", selectedOptionIds: ["B"] },
        { questionId: "q-dp-2", selectedOptionIds: ["A", "B", "D"] },
        { questionId: "q-dp-3", selectedOptionIds: ["T"] },
        { questionId: "q-dp-4", shortText: "O(N*W)" },
      ],
    });

    const subRes = await postQuizAttempt(
      new Request("http://localhost/api/v1/quizzes/quiz-dp-2/attempts", {
        method: "POST",
        body: submitBody,
      }),
      { params: Promise.resolve({ id: "quiz-dp-2" }) },
    );
    expect(subRes.status).toBe(200);
    const subJson = (await subRes.json()) as { attempt: { score: number; passed: boolean } };
    expect(subJson.attempt.score).toBe(8);
    expect(subJson.attempt.passed).toBe(true);

    // Idempotent retry
    const retryRes = await postQuizAttempt(
      new Request("http://localhost/api/v1/quizzes/quiz-dp-2/attempts", {
        method: "POST",
        body: submitBody,
      }),
      { params: Promise.resolve({ id: "quiz-dp-2" }) },
    );
    expect(((await retryRes.json()) as { idempotent: boolean }).idempotent).toBe(true);
  });

  it("allows College Admin to approve CS308 into live catalog and export CSV reports", async () => {
    currentActor = {
      userId: "user-admin-1",
      email: "principal@sircrrengg.ac.in",
      fullName: "Dr. K. Ramesh",
      departmentCode: "CSE",
      roles: ["COLLEGE_ADMIN"],
      assignedCourseIds: [],
      enrolledCourseIds: [],
      scopedDepartmentCodes: ["CSE"],
    };

    const revRes = await postAdminReview(
      new Request("http://localhost/api/v1/admin/courses/review", {
        method: "POST",
        body: JSON.stringify({
          courseId: "course-cs308",
          decision: "APPROVE",
          reason: "All JNTUK R23 syllabus units and videos verified.",
        }),
      }),
    );
    expect(revRes.status).toBe(200);

    const catRes = await getCatalog(new Request("http://localhost/api/v1/catalog/courses?dept=CSE"));
    const catJson = (await catRes.json()) as { items: Array<{ code: string }> };
    expect(catJson.items.some((c) => c.code === "CS308")).toBe(true);

    const csvRes = await getReports(new Request("http://localhost/api/v1/reports?format=csv"));
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers.get("content-type")).toContain("text/csv");
  });

  it("allows College Admin to update a user's name, email, and password and blocks duplicate emails", async () => {
    currentActor = {
      userId: "user-admin-1",
      email: "principal@sircrrengg.ac.in",
      fullName: "Dr. K. Ramesh",
      departmentCode: "CSE",
      roles: ["COLLEGE_ADMIN"],
      assignedCourseIds: [],
      enrolledCourseIds: [],
      scopedDepartmentCodes: ["CSE"],
    };

    const createRes = await postAdminUser(
      new Request("http://localhost/api/v1/admin/users", {
        method: "POST",
        body: JSON.stringify({
          fullName: "Initial Student Name",
          email: "initial.edit@gmail.com",
          rollOrEmpId: "22B81A9901",
          role: "STUDENT",
          departmentCode: "CSE",
          password: "StartPass@123",
        }),
      }),
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { user: { id: string } };

    const updateRes = await patchAdminUser(
      new Request("http://localhost/api/v1/admin/users", {
        method: "PATCH",
        body: JSON.stringify({
          userId: created.user.id,
          fullName: "Updated Student Name",
          email: "updated.edit@gmail.com",
          newPassword: "UpdatedPass@456",
        }),
      }),
    );
    expect(updateRes.status).toBe(200);
    const updated = (await updateRes.json()) as {
      passwordUpdated: boolean;
      user: { fullName: string; email: string };
    };
    expect(updated.passwordUpdated).toBe(true);
    expect(updated.user.fullName).toBe("Updated Student Name");
    expect(updated.user.email).toBe("updated.edit@gmail.com");

    const loginOk = await postLogin(
      new Request("http://localhost/api/v1/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: "updated.edit@gmail.com", password: "UpdatedPass@456" }),
      }),
    );
    expect(loginOk.status).toBe(200);

    const dupEmailRes = await patchAdminUser(
      new Request("http://localhost/api/v1/admin/users", {
        method: "PATCH",
        body: JSON.stringify({
          userId: created.user.id,
          email: "ksrinivas@sircrrengg.ac.in",
        }),
      }),
    );
    expect(dupEmailRes.status).toBe(409);
  });
});
