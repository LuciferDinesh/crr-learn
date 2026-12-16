import { describe, it, expect, beforeEach, vi } from "vitest";
import type { ActorContext } from "@/lib/rbac";

let mockActor: ActorContext = {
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
  DEMO_SESSION_COOKIE: "crr_demo_role",
  getServerActor: async () => mockActor,
}));

import { GET as getCert, POST as postCert, PATCH as patchCert } from "@/app/api/v1/certificates/route";
import { POST as postCohortEnroll } from "@/app/api/v1/admin/enrollments/route";

describe("Certificate Lifecycle & Cohort Enrollment", () => {
  beforeEach(() => {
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
  });

  it("denies certificate claim for unenrolled course and allows eligible CS301 claim", async () => {
    const denied = await postCert(
      new Request("http://localhost/api/v1/certificates", {
        method: "POST",
        body: JSON.stringify({ courseId: "course-ec402" }),
      }),
    );
    expect(denied.status).toBe(403);

    const ok = await postCert(
      new Request("http://localhost/api/v1/certificates", {
        method: "POST",
        body: JSON.stringify({ courseId: "course-cs301" }),
      }),
    );
    expect(ok.status).toBe(200);
  });

  it("denies student from bulk cohort enrollment and revoking certificates; allows Admin", async () => {
    const stuEnroll = await postCohortEnroll(
      new Request("http://localhost/api/v1/admin/enrollments", {
        method: "POST",
        body: JSON.stringify({ courseId: "course-cs304", departmentCode: "CSE" }),
      }),
    );
    expect(stuEnroll.status).toBe(403);

    const stuRevoke = await patchCert(
      new Request("http://localhost/api/v1/certificates", {
        method: "PATCH",
        body: JSON.stringify({
          verificationCode: "CRRE-2026-CS201-0411",
          reason: "Unauthorized test",
        }),
      }),
    );
    expect(stuRevoke.status).toBe(403);

    mockActor = {
      userId: "user-admin-1",
      email: "principal@sircrrengg.ac.in",
      fullName: "Dr. K. Ramesh",
      departmentCode: "CSE",
      roles: ["COLLEGE_ADMIN"],
      assignedCourseIds: [],
      enrolledCourseIds: [],
      scopedDepartmentCodes: ["CSE"],
    };

    const admEnroll = await postCohortEnroll(
      new Request("http://localhost/api/v1/admin/enrollments", {
        method: "POST",
        body: JSON.stringify({ courseId: "course-cs304", departmentCode: "CSE" }),
      }),
    );
    expect(admEnroll.status).toBe(200);

    const admRevoke = await patchCert(
      new Request("http://localhost/api/v1/certificates", {
        method: "PATCH",
        body: JSON.stringify({
          verificationCode: "CRRE-2026-CS201-0411",
          reason: "Reissued with updated course code",
        }),
      }),
    );
    expect(admRevoke.status).toBe(200);
    const revJson = (await admRevoke.json()) as { certificate: { status: string } };
    expect(revJson.certificate.status).toBe("REVOKED");
  });

  it("issues and lists certificates using each student's actual roll number", async () => {
    mockActor = {
      userId: "user-student-csc-1",
      email: "23b81a4623@gmail.com",
      fullName: "Dinesh (23B81A4623)",
      rollOrEmpId: "23B81A4623",
      departmentCode: "CSC",
      roles: ["STUDENT"],
      assignedCourseIds: [],
      enrolledCourseIds: ["course-cs301"],
      scopedDepartmentCodes: [],
    };

    const issueRes = await postCert(
      new Request("http://localhost/api/v1/certificates", {
        method: "POST",
        body: JSON.stringify({ courseId: "course-cs301" }),
      }),
    );
    expect([200, 201]).toContain(issueRes.status);
    const issueJson = (await issueRes.json()) as { certificate: { rollNo: string } };
    expect(issueJson.certificate.rollNo).toBe("23B81A4623");

    const listRes = await getCert();
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as { items: Array<{ rollNo: string }> };
    expect(listJson.items.some((c) => c.rollNo === "23B81A4623")).toBe(true);
    expect(listJson.items.some((c) => c.rollNo === "22B81A0512")).toBe(false);
  });
});
