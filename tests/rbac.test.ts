import { describe, it, expect } from "vitest";
import {
  canViewCourseContent,
  canEditCourse,
  canReviewCourse,
  canPublishCourse,
  type ActorContext,
} from "@/lib/rbac";

const studentA: ActorContext = {
  userId: "stu-a",
  email: "a@sircrrengg.ac.in",
  fullName: "Student A",
  departmentCode: "CSE",
  roles: ["STUDENT"],
  assignedCourseIds: [],
  enrolledCourseIds: ["course-1"],
  scopedDepartmentCodes: [],
};

const teacherA: ActorContext = {
  userId: "tch-a",
  email: "ta@sircrrengg.ac.in",
  fullName: "Teacher A",
  departmentCode: "CSE",
  roles: ["TEACHER"],
  assignedCourseIds: ["course-1"],
  enrolledCourseIds: [],
  scopedDepartmentCodes: [],
};

const coordinatorCSE: ActorContext = {
  userId: "crd-cse",
  email: "hodcse@sircrrengg.ac.in",
  fullName: "CSE Coordinator",
  departmentCode: "CSE",
  roles: ["COORDINATOR"],
  assignedCourseIds: [],
  enrolledCourseIds: [],
  scopedDepartmentCodes: ["CSE"],
};

const admin: ActorContext = {
  userId: "adm-1",
  email: "principal@sircrrengg.ac.in",
  fullName: "College Admin",
  departmentCode: "CSE",
  roles: ["COLLEGE_ADMIN"],
  assignedCourseIds: [],
  enrolledCourseIds: [],
  scopedDepartmentCodes: ["CSE", "ECE"],
};

describe("RBAC & Resource Authorization", () => {
  it("allows enrolled student to view published course, denies unenrolled course", () => {
    expect(
      canViewCourseContent(studentA, {
        courseId: "course-1",
        departmentCode: "CSE",
        status: "PUBLISHED",
        instructorIds: ["tch-a"],
      }),
    ).toBe(true);

    expect(
      canViewCourseContent(studentA, {
        courseId: "course-99",
        departmentCode: "CSE",
        status: "PUBLISHED",
        instructorIds: ["tch-a"],
      }),
    ).toBe(false);
  });

  it("denies student access to unpublished draft even if enrolled id matches", () => {
    expect(
      canViewCourseContent(studentA, {
        courseId: "course-1",
        departmentCode: "CSE",
        status: "DRAFT",
        instructorIds: ["tch-a"],
      }),
    ).toBe(false);
  });

  it("prevents unassigned teacher from editing another faculty course", () => {
    expect(
      canEditCourse(teacherA, {
        courseId: "course-2",
        departmentCode: "CSE",
        status: "DRAFT",
        instructorIds: ["tch-other"],
      }),
    ).toBe(false);
  });

  it("scopes coordinator review to assigned department only", () => {
    expect(canReviewCourse(coordinatorCSE, "CSE")).toBe(true);
    expect(canReviewCourse(coordinatorCSE, "ECE")).toBe(false);
    expect(canReviewCourse(admin, "ECE")).toBe(true);
  });

  it("blocks course publish until all video lessons are READY", () => {
    expect(canPublishCourse(["READY", "PROCESSING"]).ok).toBe(false);
    expect(canPublishCourse(["READY", "FAILED"]).ok).toBe(false);
    expect(canPublishCourse([]).ok).toBe(false);
    expect(canPublishCourse(["READY", "READY"]).ok).toBe(true);
  });
});
