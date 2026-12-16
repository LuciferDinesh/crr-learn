import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { ActorContext } from "@/lib/rbac";

let mockActor: ActorContext = {
  userId: "user-admin-1",
  email: "principal@sircrrengg.ac.in",
  fullName: "Dr. K. Ramesh",
  departmentCode: "CSE",
  roles: ["COLLEGE_ADMIN"],
  assignedCourseIds: [],
  enrolledCourseIds: [],
  scopedDepartmentCodes: ["CSE"],
};

vi.mock("@/lib/auth", () => ({
  DEMO_SESSION_COOKIE: "crr_demo_role",
  getServerActor: async () => mockActor,
}));

import { middleware } from "@/middleware";
import {
  escapeCsvCell,
  isSafeUploadFile,
  isStrongPassword,
  isTrustedVercelBlobUrl,
  resolveContainedPath,
  sanitizeAssetId,
  sanitizeDownloadFilename,
} from "@/lib/security";
import { isSessionRevokedAsync, signSessionToken, verifySessionToken } from "@/lib/session";
import { PUT as putBlobUpload } from "@/app/api/v1/video/blob-upload/route";
import { GET as getMediaStream } from "@/app/api/v1/video/media/[assetId]/route";
import { POST as postResource } from "@/app/api/v1/lessons/[id]/resources/route";
import { POST as postLessonNote } from "@/app/api/v1/lessons/[id]/notes/route";
import { POST as postAssignmentSubmit } from "@/app/api/v1/assignments/[id]/submissions/route";
import { GET as getTeacherQuestions } from "@/app/api/v1/teacher/questions/route";
import { GET as getTeacherQuizzes } from "@/app/api/v1/teacher/quizzes/route";
import { GET as getTeacherAssignments } from "@/app/api/v1/teacher/assignments/route";
import { POST as postImportCsv } from "@/app/api/v1/admin/users/import-csv/route";
import { PATCH as patchAdminUser, DELETE as deleteAdminUser } from "@/app/api/v1/admin/users/route";
import { POST as postLogin } from "@/app/api/v1/auth/login/route";
import { POST as postResetPassword } from "@/app/api/v1/auth/reset-password/route";
import { POST as postWebhook } from "@/app/api/v1/video/webhooks/[provider]/route";
import { lmsStore } from "@/lib/lms-service";

const ADMIN_ACTOR: ActorContext = {
  userId: "user-admin-1",
  email: "principal@sircrrengg.ac.in",
  fullName: "Dr. K. Ramesh",
  departmentCode: "CSE",
  roles: ["COLLEGE_ADMIN"],
  assignedCourseIds: [],
  enrolledCourseIds: [],
  scopedDepartmentCodes: ["CSE"],
};

const OTHER_TEACHER_ACTOR: ActorContext = {
  userId: "user-teacher-isolated",
  email: "isolated.faculty@sircrrengg.ac.in",
  fullName: "Prof. Isolated Faculty",
  departmentCode: "ECE",
  roles: ["TEACHER"],
  assignedCourseIds: [],
  enrolledCourseIds: [],
  scopedDepartmentCodes: ["ECE"],
};

const UNENROLLED_STUDENT_ACTOR: ActorContext = {
  userId: "user-student-outsider",
  email: "outsider@gmail.com",
  fullName: "Outsider Student",
  departmentCode: "MEC",
  roles: ["STUDENT"],
  assignedCourseIds: [],
  enrolledCourseIds: [],
  scopedDepartmentCodes: [],
};

describe("Security Hardening & Regression Controls", () => {
  const initialUsersSnapshot = lmsStore.users.map((u) => ({
    ...u,
    activeSessionIds: [...u.activeSessionIds],
  }));

  beforeEach(() => {
    mockActor = { ...ADMIN_ACTOR };
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    lmsStore.users = initialUsersSnapshot.map((u) => ({
      ...u,
      activeSessionIds: [...u.activeSessionIds],
    }));
  });

  it("blocks cross-site state-changing API requests via Fetch Metadata and Origin CSRF middleware", async () => {
    const crossSiteReq = new NextRequest("https://crr-learn.vercel.app/api/v1/admin/users", {
      method: "POST",
      headers: {
        host: "crr-learn.vercel.app",
        "sec-fetch-site": "cross-site",
      },
    });
    const crossSiteRes = middleware(crossSiteReq);
    expect(crossSiteRes.status).toBe(403);

    const originMismatchReq = new NextRequest("https://crr-learn.vercel.app/api/v1/admin/users", {
      method: "PATCH",
      headers: {
        host: "crr-learn.vercel.app",
        origin: "https://attacker.example",
      },
    });
    const originMismatchRes = middleware(originMismatchReq);
    expect(originMismatchRes.status).toBe(403);

    const sameOriginReq = new NextRequest("https://crr-learn.vercel.app/api/v1/admin/users", {
      method: "POST",
      headers: {
        host: "crr-learn.vercel.app",
        "sec-fetch-site": "same-origin",
        origin: "https://crr-learn.vercel.app",
      },
    });
    expect(middleware(sameOriginReq).status).toBe(200);

    const webhookReq = new NextRequest("https://crr-learn.vercel.app/api/v1/video/webhooks/cloudflare", {
      method: "POST",
      headers: {
        host: "crr-learn.vercel.app",
        "sec-fetch-site": "cross-site",
      },
    });
    expect(middleware(webhookReq).status).toBe(200);
  });

  it("enforces strict SSRF allowlist for Vercel Blob URLs and rejects IMDS endpoints", async () => {
    expect(isTrustedVercelBlobUrl("http://169.254.169.254/latest/meta-data/")).toBe(false);
    expect(isTrustedVercelBlobUrl("http://localhost:3099/api/v1/health")).toBe(false);
    expect(isTrustedVercelBlobUrl("https://public.blob.vercel-storage.com.attacker.com/x.mp4")).toBe(false);
    expect(isTrustedVercelBlobUrl("https://user:pass@blob.vercel-storage.com/x.mp4")).toBe(false);
    expect(isTrustedVercelBlobUrl("https://blob.vercel-storage.com/crr-videos/vid_l-104/demo.mp4")).toBe(true);
    expect(isTrustedVercelBlobUrl("https://abc123.private.blob.vercel-storage.com/video.mp4")).toBe(true);

    mockActor = {
      userId: "user-teacher-1",
      email: "ksrinivas@sircrrengg.ac.in",
      fullName: "Prof. K. Srinivas Rao",
      departmentCode: "CSE",
      roles: ["TEACHER"],
      assignedCourseIds: ["course-cs301"],
      enrolledCourseIds: [],
      scopedDepartmentCodes: ["CSE"],
    };

    const ssrfRes = await putBlobUpload(
      new Request("http://localhost/api/v1/video/blob-upload", {
        method: "PUT",
        body: JSON.stringify({
          courseId: "course-cs301",
          lessonId: "l-104",
          assetId: "vid_l-104",
          blobUrl: "http://169.254.169.254/latest/meta-data/",
        }),
      }),
    );
    expect(ssrfRes.status).toBe(400);
  });

  it("blocks path traversal on media asset IDs and resolves contained filesystem paths safely", async () => {
    expect(sanitizeAssetId("../../package.json")).toBeNull();
    expect(sanitizeAssetId("vid_123/evil")).toBeNull();
    expect(sanitizeAssetId("vid_l-104")).toBe("vid_l-104");
    expect(resolveContainedPath("/tmp/media", "../secret.txt")).toBeNull();
    expect(resolveContainedPath("/tmp/media", "lesson.mp4")).not.toBeNull();

    const traversalRes = await getMediaStream(
      new Request("http://localhost/api/v1/video/media/..%2F..%2Fpackage.json"),
      { params: Promise.resolve({ assetId: "../../package.json" }) },
    );
    expect(traversalRes.status).toBe(400);
  });

  it("blocks stored-XSS HTML/SVG uploads, unsafe assignment filenames, and CSV formula injection", async () => {
    expect(isSafeUploadFile("payload.html", "text/html")).toBe(false);
    expect(isSafeUploadFile("diagram.svg", "image/svg+xml")).toBe(false);
    expect(isSafeUploadFile("malware.exe", "application/x-msdownload")).toBe(false);
    expect(isSafeUploadFile("notes.pdf", "application/pdf")).toBe(true);
    expect(sanitizeDownloadFilename("../../evil\r\n.txt")).toBe("evil.txt");
    expect(escapeCsvCell('=CMD("calc")')).toBe(`"'=CMD(""calc"")"`);
    expect(escapeCsvCell("+SUM(A1:A2)")).toBe("'+SUM(A1:A2)");

    mockActor = {
      userId: "user-teacher-1",
      email: "ksrinivas@sircrrengg.ac.in",
      fullName: "Prof. K. Srinivas Rao",
      departmentCode: "CSE",
      roles: ["TEACHER"],
      assignedCourseIds: ["course-cs301"],
      enrolledCourseIds: [],
      scopedDepartmentCodes: ["CSE"],
    };

    const formData = new FormData();
    formData.append("courseId", "course-cs301");
    formData.append("file", new File(["<script>alert(1)</script>"], "xss.html", { type: "text/html" }));
    const resUpload = await postResource(
      new Request("http://localhost/api/v1/lessons/l-101/resources", {
        method: "POST",
        body: formData,
      }),
      { params: Promise.resolve({ id: "l-101" }) },
    );
    expect(resUpload.status).toBe(400);

    const jsonUpload = await postResource(
      new Request("http://localhost/api/v1/lessons/l-101/resources", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          courseId: "course-cs301",
          textContent: "<svg onload=alert(1)>",
          resourceName: "evil.svg",
        }),
      }),
      { params: Promise.resolve({ id: "l-101" }) },
    );
    expect(jsonUpload.status).toBe(400);

    mockActor = {
      userId: "user-student-1",
      email: "22b81a0512@sircrrengg.ac.in",
      fullName: "Dinesh Kumar Gosala",
      departmentCode: "CSE",
      roles: ["STUDENT"],
      assignedCourseIds: [],
      enrolledCourseIds: ["course-cs301"],
      scopedDepartmentCodes: [],
    };

    const fakeAsg = await postAssignmentSubmit(
      new Request("http://localhost/api/v1/assignments/nonexistent-asg-999/submissions", {
        method: "POST",
        body: JSON.stringify({
          courseId: "course-cs301",
          fileName: "solution.pdf",
          fileSizeBytes: 1024,
        }),
      }),
      { params: Promise.resolve({ id: "nonexistent-asg-999" }) },
    );
    expect(fakeAsg.status).toBe(404);

    const unsafeAsg = await postAssignmentSubmit(
      new Request("http://localhost/api/v1/assignments/asg-cs301-2/submissions", {
        method: "POST",
        body: JSON.stringify({
          courseId: "course-cs301",
          fileName: "shell.html",
          fileSizeBytes: 512,
        }),
      }),
      { params: Promise.resolve({ id: "asg-cs301-2" }) },
    );
    expect(unsafeAsg.status).toBe(400);
  });

  it("enforces BOLA protections on lesson notes, private media, and teacher assessment banks", async () => {
    mockActor = { ...UNENROLLED_STUDENT_ACTOR };

    const noteRes = await postLessonNote(
      new Request("http://localhost/api/v1/lessons/l-104/notes", {
        method: "POST",
        body: JSON.stringify({ timestampLabel: "01:00", content: "Unauthorized note attempt" }),
      }),
      { params: Promise.resolve({ id: "l-104" }) },
    );
    expect(noteRes.status).toBe(403);

    const vttRes = await getMediaStream(
      new Request("http://localhost/api/v1/video/media/vid_l-104?track=vtt"),
      { params: Promise.resolve({ assetId: "vid_l-104" }) },
    );
    expect(vttRes.status).toBe(403);

    mockActor = { ...OTHER_TEACHER_ACTOR };
    const qRes = await getTeacherQuestions(new Request("http://localhost/api/v1/teacher/questions"));
    expect(qRes.status).toBe(200);
    const qJson = (await qRes.json()) as { items: Array<{ courseId: string }> };
    expect(qJson.items.some((q) => q.courseId === "course-cs301")).toBe(false);

    const quizRes = await getTeacherQuizzes();
    expect(quizRes.status).toBe(200);
    const quizJson = (await quizRes.json()) as { items: Array<{ courseId: string }> };
    expect(quizJson.items.some((q) => q.courseId === "course-cs301")).toBe(false);

    const asgRes = await getTeacherAssignments();
    expect(asgRes.status).toBe(200);
    const asgJson = (await asgRes.json()) as { items: Array<{ courseId: string }> };
    expect(asgJson.items.some((a) => a.courseId === "course-cs301")).toBe(false);
  });

  it("prevents privilege escalation via CSV overwrite, SUPER_ADMIN tampering, and weak passwords", async () => {
    const csvRes = await postImportCsv(
      new Request("http://localhost/api/v1/admin/users/import-csv", {
        method: "POST",
        body: JSON.stringify({
          csvText:
            "regd number,name,mail id\nEMP-ADM-001,Attacker Admin,principal@sircrrengg.ac.in\nEMP-CSE-014,Attacker Teacher,ksrinivas@sircrrengg.ac.in",
          defaultDepartmentCode: "CSE",
        }),
      }),
    );
    expect(csvRes.status).toBe(400);
    const csvJson = (await csvRes.json()) as {
      createdCount: number;
      updatedCount: number;
      errors: Array<{ line: number; raw: string; reason: string }>;
    };
    expect(csvJson.createdCount).toBe(0);
    expect(csvJson.updatedCount).toBe(0);
    expect(csvJson.errors.length).toBe(2);

    lmsStore.users.push({
      id: "user-super-temp",
      fullName: "System Super Admin",
      email: "super@sircrrengg.ac.in",
      rollOrEmpId: "EMP-SUP-001",
      role: "SUPER_ADMIN",
      departmentCode: "CSE",
      mfaEnabled: true,
      passwordHash: "hash",
      activeSessionIds: [],
      emailDigestEnabled: true,
    });

    const patchSuper = await patchAdminUser(
      new Request("http://localhost/api/v1/admin/users", {
        method: "PATCH",
        body: JSON.stringify({ userId: "user-super-temp", fullName: "Hijacked" }),
      }),
    );
    expect(patchSuper.status).toBe(403);

    const delSuper = await deleteAdminUser(
      new Request("http://localhost/api/v1/admin/users?userId=user-super-temp", {
        method: "DELETE",
      }),
    );
    expect(delSuper.status).toBe(403);

    expect(isStrongPassword("123456")).toBe(false);
    expect(isStrongPassword("password")).toBe(false);
    expect(isStrongPassword("CrrStrong@2026")).toBe(true);

    const student = lmsStore.users.find((u) => u.id === "user-student-1")!;
    student.activeSessionIds.push("sess-to-revoke-1");

    const weakPatch = await patchAdminUser(
      new Request("http://localhost/api/v1/admin/users", {
        method: "PATCH",
        body: JSON.stringify({ userId: student.id, newPassword: "weak" }),
      }),
    );
    expect(weakPatch.status).toBe(400);

    const roleChange = await patchAdminUser(
      new Request("http://localhost/api/v1/admin/users", {
        method: "PATCH",
        body: JSON.stringify({ userId: student.id, newPassword: "NewStrongPass@2026" }),
      }),
    );
    expect(roleChange.status).toBe(200);
    expect(await isSessionRevokedAsync("sess-to-revoke-1")).toBe(true);
  });

  it("enforces login rate limiting across spoofed X-Forwarded-For, inactive checks, and production webhook/reset fail-closed guards", async () => {
    for (let i = 0; i < 8; i += 1) {
      const res = await postLogin(
        new Request("http://localhost/api/v1/auth/login", {
          method: "POST",
          headers: { "x-forwarded-for": `198.51.100.${i + 10}` },
          body: JSON.stringify({
            email: "bruteforce.target@sircrrengg.ac.in",
            password: "WrongPassword1!",
          }),
        }),
      );
      expect(res.status).toBe(401);
    }

    const blockedRes = await postLogin(
      new Request("http://localhost/api/v1/auth/login", {
        method: "POST",
        headers: { "x-forwarded-for": "203.0.113.250" },
        body: JSON.stringify({
          email: "bruteforce.target@sircrrengg.ac.in",
          password: "WrongPassword1!",
        }),
      }),
    );
    expect(blockedRes.status).toBe(429);

    vi.stubEnv("NODE_ENV", "production");
    const prodResetRes = await postResetPassword(
      new Request("http://localhost/api/v1/auth/reset-password", {
        method: "POST",
        headers: { "x-real-ip": "198.51.100.77" },
        body: JSON.stringify({
          action: "REQUEST",
          email: "22b81a0512@sircrrengg.ac.in",
        }),
      }),
    );
    expect(prodResetRes.status).toBe(200);
    const prodResetJson = (await prodResetRes.json()) as { demoResetToken?: string };
    expect(prodResetJson.demoResetToken).toBeUndefined();

    const webhookNoSecret = await postWebhook(
      new Request("http://localhost/api/v1/video/webhooks/cloudflare", {
        method: "POST",
        body: JSON.stringify({ assetId: "vid_l-104", status: "READY" }),
      }),
      { params: Promise.resolve({ provider: "cloudflare" }) },
    );
    expect(webhookNoSecret.status).toBe(503);

    const signed = signSessionToken("user-admin-1", "COLLEGE_ADMIN", 300);
    expect(verifySessionToken(signed.token)?.userId).toBe("user-admin-1");
    expect(verifySessionToken(`${signed.token}tamper`)).toBeNull();
  });
});
