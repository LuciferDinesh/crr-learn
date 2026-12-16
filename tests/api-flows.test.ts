import { describe, it, expect } from "vitest";
import {
  addLessonToCourse,
  calculateCourseCompletion,
  enrollUserInCourse,
  getUserEnrolledCourseIds,
  lmsStore,
} from "@/lib/lms-service";
import { canPublishCourse } from "@/lib/rbac";

describe("Stateful LMS Service Flows", () => {
  it("enrolls student only in PUBLISHED courses and updates completion percentage", () => {
    const draftEnroll = enrollUserInCourse("user-student-test", "course-cs401");
    expect(draftEnroll).toBe(false);

    const ok = enrollUserInCourse("user-student-test", "course-cs304");
    expect(ok).toBe(true);
    expect(getUserEnrolledCourseIds("user-student-test")).toContain("course-cs304");

    const pct = calculateCourseCompletion("user-student-test", "course-cs304");
    expect(pct).toBeGreaterThanOrEqual(0);
    expect(pct).toBeLessThanOrEqual(100);
  });

  it("blocks course submission when newly added video lesson is UPLOAD_PENDING", () => {
    const added = addLessonToCourse("course-cs401", {
      sectionTitle: "Unit 2: Consensus",
      title: "2.3 Snapshot Isolation",
      type: "VIDEO",
      duration: "19:00",
      isPreview: false,
    });
    expect(added).not.toBeNull();
    expect(added?.videoStatus).toBe("UPLOAD_PENDING");

    const course = lmsStore.courses.find((c) => c.id === "course-cs401");
    const videoStatuses = (course?.lessons ?? [])
      .filter((l) => l.type === "VIDEO")
      .map((l) => l.videoStatus)
      .filter((s): s is "UPLOAD_PENDING" | "PROCESSING" | "READY" | "FAILED" => s !== "NA");

    expect(canPublishCourse(videoStatuses).ok).toBe(false);
  });
});
