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
import {
  GET as getDepts,
  POST as postDepts,
  PATCH as patchDepts,
  DELETE as deleteDepts,
} from "@/app/api/v1/admin/departments/route";

describe("Department/Category CRUD, Cohort Enrollment & Certification Removal", () => {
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

  it("returns 410 Gone for disabled certification endpoints", async () => {
    const g = await getCert();
    const p = await postCert();
    const pt = await patchCert();
    expect(g.status).toBe(410);
    expect(p.status).toBe(410);
    expect(pt.status).toBe(410);
  });

  it("denies student from bulk cohort enrollment and department mutations; allows Admin full CRUD", async () => {
    const stuEnroll = await postCohortEnroll(
      new Request("http://localhost/api/v1/admin/enrollments", {
        method: "POST",
        body: JSON.stringify({ courseId: "course-cs304", departmentCode: "CSE" }),
      }),
    );
    expect(stuEnroll.status).toBe(403);

    const stuDept = await postDepts(
      new Request("http://localhost/api/v1/admin/departments", {
        method: "POST",
        body: JSON.stringify({ entity: "department", code: "AIML", name: "AI & ML" }),
      }),
    );
    expect(stuDept.status).toBe(403);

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

    // Department CRUD
    const createDept = await postDepts(
      new Request("http://localhost/api/v1/admin/departments", {
        method: "POST",
        body: JSON.stringify({
          entity: "department",
          code: "CSBS",
          name: "Computer Science & Business Systems",
          nba: true,
        }),
      }),
    );
    expect(createDept.status).toBe(201);

    const updateDept = await patchDepts(
      new Request("http://localhost/api/v1/admin/departments", {
        method: "PATCH",
        body: JSON.stringify({
          entity: "department",
          originalCode: "CSBS",
          name: "CSE (Business Systems)",
          nba: false,
        }),
      }),
    );
    expect(updateDept.status).toBe(200);

    const listDepts = await (await getDepts()).json();
    expect(
      (listDepts.departments as Array<{ code: string; name: string }>).some(
        (d) => d.code === "CSBS" && d.name === "CSE (Business Systems)",
      ),
    ).toBe(true);

    const delDept = await deleteDepts(
      new Request("http://localhost/api/v1/admin/departments", {
        method: "DELETE",
        body: JSON.stringify({ entity: "department", code: "CSBS" }),
      }),
    );
    expect(delDept.status).toBe(200);

    // Category CRUD
    const createCat = await postDepts(
      new Request("http://localhost/api/v1/admin/departments", {
        method: "POST",
        body: JSON.stringify({ entity: "category", name: "Aptitude Lab" }),
      }),
    );
    expect(createCat.status).toBe(201);
    const catJson = (await createCat.json()) as { category: { id: string } };

    const updateCat = await patchDepts(
      new Request("http://localhost/api/v1/admin/departments", {
        method: "PATCH",
        body: JSON.stringify({ entity: "category", id: catJson.category.id, name: "Placement Lab" }),
      }),
    );
    expect(updateCat.status).toBe(200);

    const delCat = await deleteDepts(
      new Request("http://localhost/api/v1/admin/departments", {
        method: "DELETE",
        body: JSON.stringify({ entity: "category", id: catJson.category.id }),
      }),
    );
    expect(delCat.status).toBe(200);
  });
});
