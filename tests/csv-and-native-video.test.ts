import { describe, it, expect, beforeEach, vi } from "vitest";
import type { ActorContext } from "@/lib/rbac";

let mockActor: ActorContext = {
  userId: "user-admin-1",
  email: "principal@sircrrengg.ac.in",
  fullName: "Dr. K. Ramesh",
  departmentCode: "CSE",
  roles: ["COLLEGE_ADMIN"],
  assignedCourseIds: [],
  enrolledCourseIds: [],
  scopedDepartmentCodes: ["CSE", "CSM", "ECE"],
};

vi.mock("@/lib/auth", () => ({
  AUTH_SESSION_COOKIE: "crr_session",
  DEMO_SESSION_COOKIE: "crr_demo_role",
  getServerActor: async () => mockActor,
}));

import { POST as importCsvPost } from "@/app/api/v1/admin/users/import-csv/route";
import { POST as cohortEnrollPost } from "@/app/api/v1/admin/enrollments/route";
import { POST as sectionsPost, DELETE as sectionsDelete } from "@/app/api/v1/admin/sections/route";
import { POST as loginPost } from "@/app/api/v1/auth/login/route";
import { POST as uploadAuthPost } from "@/app/api/v1/video/upload-authorizations/route";
import { POST as playbackAuthPost } from "@/app/api/v1/video/playback-authorizations/route";
import { PUT as mediaPut, GET as mediaGet } from "@/app/api/v1/video/media/[assetId]/route";
import { lmsStore } from "@/lib/lms-service";

describe("Open-Email CSV Student Provisioning & CRR Native Video Engine", () => {
  beforeEach(() => {
    mockActor = {
      userId: "user-admin-1",
      email: "principal@sircrrengg.ac.in",
      fullName: "Dr. K. Ramesh",
      departmentCode: "CSE",
      roles: ["COLLEGE_ADMIN"],
      assignedCourseIds: [],
      enrolledCourseIds: [],
      scopedDepartmentCodes: ["CSE", "CSM", "ECE"],
    };
  });

  it("imports students from CSV (regd number,name,mail id) with any email and regd number as password", async () => {
    const csvText = [
      "regd number,name,mail id",
      "22B81A0577,K. Tarun Kumar,tarun.kumar@gmail.com",
      "22B81A4219,P. Meghana,meghana.ai@outlook.com",
      "bad,x,not-an-email",
    ].join("\n");

    const importRes = await importCsvPost(
      new Request("http://localhost/api/v1/admin/users/import-csv", {
        method: "POST",
        body: JSON.stringify({ csvText, defaultDepartmentCode: "CSE", autoEnrollDeptCourses: true }),
      }),
    );
    expect(importRes.status).toBe(201);
    const json = (await importRes.json()) as {
      createdCount: number;
      errors: Array<{ line: number }>;
      provisioned: Array<{ regdNumber: string; departmentCode: string; email: string }>;
    };
    expect(json.createdCount).toBe(2);
    expect(json.errors.length).toBe(1);
    expect(json.provisioned[0]?.departmentCode).toBe("CSE");
    expect(json.provisioned[1]?.departmentCode).toBe("CSM");

    // Sign in with Gmail using registration number as password
    const loginRes = await loginPost(
      new Request("http://localhost/api/v1/auth/login", {
        method: "POST",
        headers: { "x-forwarded-for": "10.0.1.77" },
        body: JSON.stringify({
          email: "tarun.kumar@gmail.com",
          password: "22B81A0577",
        }),
      }),
    );
    expect(loginRes.status).toBe(200);
    const loginJson = (await loginRes.json()) as { user: { role: string; email: string } };
    expect(loginJson.user.role).toBe("STUDENT");
    expect(loginJson.user.email).toBe("tarun.kumar@gmail.com");
  });

  it("uploads native video without Mux/Cloudflare and streams with HTTP 206 byte ranges + WebVTT captions", async () => {
    mockActor = {
      userId: "user-teacher-1",
      email: "ksrinivas@sircrrengg.ac.in",
      fullName: "Prof. K. Srinivas Rao",
      departmentCode: "CSE",
      roles: ["TEACHER"],
      assignedCourseIds: ["course-cs301", "course-cs401"],
      enrolledCourseIds: [],
      scopedDepartmentCodes: ["CSE"],
    };

    const authRes = await uploadAuthPost(
      new Request("http://localhost/api/v1/video/upload-authorizations", {
        method: "POST",
        body: JSON.stringify({
          courseId: "course-cs401",
          lessonId: "l-602",
          fileName: "raft_consensus.mp4",
          fileSizeBytes: 32,
          mimeType: "video/mp4",
        }),
      }),
    );
    expect(authRes.status).toBe(200);
    const authJson = (await authRes.json()) as {
      assetId: string;
      provider: string;
      providerUploadUrl: string;
    };
    expect(authJson.provider).toBe("crr-native");

    // Forged upload token must be blocked
    const forgedPut = await mediaPut(
      new Request(`http://localhost/api/v1/video/media/${authJson.assetId}?uploadToken=forged`, {
        method: "PUT",
        body: new Uint8Array([0, 1, 2, 3]),
      }),
      { params: Promise.resolve({ assetId: authJson.assetId }) },
    );
    expect(forgedPut.status).toBe(403);

    // Valid native upload transitions lesson l-602 to READY
    const sampleBytes = new TextEncoder().encode("0123456789MP4MOCKSTREAMDATA98765");
    const uploadPut = await mediaPut(
      new Request(`http://localhost${authJson.providerUploadUrl}`, {
        method: "PUT",
        headers: { "content-type": "video/mp4" },
        body: sampleBytes,
      }),
      { params: Promise.resolve({ assetId: authJson.assetId }) },
    );
    expect(uploadPut.status).toBe(200);
    const lesson = lmsStore.courses
      .find((c) => c.id === "course-cs401")
      ?.lessons.find((l) => l.id === "l-602");
    expect(lesson?.videoStatus).toBe("READY");

    // Enrolled student gets signed playback URL & can range-stream + read WebVTT captions
    mockActor = {
      userId: "user-student-1",
      email: "22b81a0512@sircrrengg.ac.in",
      fullName: "Dinesh Kumar Gosala",
      departmentCode: "CSE",
      roles: ["STUDENT"],
      assignedCourseIds: [],
      enrolledCourseIds: ["course-cs301", "course-cs401"],
      scopedDepartmentCodes: [],
    };
    // Publish course-cs401 temporarily for playback test then restore
    const cs401 = lmsStore.courses.find((c) => c.id === "course-cs401")!;
    const prevStatus = cs401.status;
    cs401.status = "PUBLISHED";

    const pbRes = await playbackAuthPost(
      new Request("http://localhost/api/v1/video/playback-authorizations", {
        method: "POST",
        body: JSON.stringify({ courseId: "course-cs401", lessonId: "l-602" }),
      }),
    );
    expect(pbRes.status).toBe(200);
    const pbJson = (await pbRes.json()) as {
      hasUploadedMedia: boolean;
      streamUrl: string;
      captionsUrl: string;
    };
    expect(pbJson.hasUploadedMedia).toBe(true);

    const rangeRes = await mediaGet(
      new Request(`http://localhost${pbJson.streamUrl}`, {
        headers: { range: "bytes=0-9" },
      }),
      { params: Promise.resolve({ assetId: authJson.assetId }) },
    );
    expect(rangeRes.status).toBe(206);
    expect(rangeRes.headers.get("content-range")).toContain("bytes 0-9/");
    expect(await rangeRes.text()).toBe("0123456789");

    const vttRes = await mediaGet(
      new Request(`http://localhost${pbJson.captionsUrl}`),
      { params: Promise.resolve({ assetId: authJson.assetId }) },
    );
    expect(vttRes.status).toBe(200);
    expect(await vttRes.text()).toContain("WEBVTT");

    // Restore course-cs401 status & reset l-602 back to seeded state for other tests
    cs401.status = prevStatus;
    if (lesson) lesson.videoStatus = "PROCESSING";
  });

  it("imports students with class/section metadata and supports class-wise cohort enrollment", async () => {
    const csvText = [
      "regd number,name,mail id,class",
      "23B81A4691,R. Harsha Vardhan,harsha.csc@gmail.com,",
      "23B81A4692,S. Divya,divya.csc@outlook.com,II B.Tech CSC - B",
    ].join("\n");

    const res = await importCsvPost(
      new Request("http://localhost/api/v1/admin/users/import-csv", {
        method: "POST",
        body: JSON.stringify({
          csvText,
          defaultDepartmentCode: "CSC",
          defaultClassSection: "II B.Tech CSC - A",
          autoEnrollDeptCourses: false,
          enrollCourseIds: ["course-cs301"],
        }),
      }),
    );
    expect(res.status).toBe(201);
    const data = (await res.json()) as {
      createdCount: number;
      provisioned: Array<{ regdNumber: string; classSection?: string }>;
    };
    expect(data.createdCount).toBe(2);
    expect(data.provisioned[0]?.classSection).toBe("II B.Tech CSC - A");
    expect(data.provisioned[1]?.classSection).toBe("II B.Tech CSC - B");

    const harsha = lmsStore.users.find((u) => u.rollOrEmpId === "23B81A4691");
    expect(harsha?.classSection).toBe("II B.Tech CSC - A");
    expect(lmsStore.enrollments.get(harsha?.id ?? "")?.has("course-cs301")).toBe(true);

    const enrollRes = await cohortEnrollPost(
      new Request("http://localhost/api/v1/admin/enrollments", {
        method: "POST",
        body: JSON.stringify({
          courseId: "course-cs304",
          departmentCode: "ALL",
          classSection: "II B.Tech CSC - A",
        }),
      }),
    );
    expect(enrollRes.status).toBe(200);
    const enrollJson = (await enrollRes.json()) as { enrolledStudents: number };
    expect(enrollJson.enrolledStudents).toBeGreaterThanOrEqual(1);
    expect(lmsStore.enrollments.get(harsha?.id ?? "")?.has("course-cs304")).toBe(true);
    const divya = lmsStore.users.find((u) => u.rollOrEmpId === "23B81A4692");
    expect(lmsStore.enrollments.get(divya?.id ?? "")?.has("course-cs304")).toBe(false);

    // Custom section creation + non-empty deletion guard + empty deletion
    const secCreate = await sectionsPost(
      new Request("http://localhost/api/v1/admin/sections", {
        method: "POST",
        body: JSON.stringify({ name: "III B.Tech CSC - Honors" }),
      }),
    );
    expect(secCreate.status).toBe(201);

    const blockedDelete = await sectionsDelete(
      new Request("http://localhost/api/v1/admin/sections", {
        method: "DELETE",
        body: JSON.stringify({ name: "II B.Tech CSC - A" }),
      }),
    );
    expect(blockedDelete.status).toBe(409);

    const emptyDelete = await sectionsDelete(
      new Request("http://localhost/api/v1/admin/sections", {
        method: "DELETE",
        body: JSON.stringify({ name: "III B.Tech CSC - Honors" }),
      }),
    );
    expect(emptyDelete.status).toBe(200);
  });
});
