import { describe, it, expect } from "vitest";
import {
  createCourseSchema,
  uploadAuthorizationSchema,
  courseReviewSchema,
} from "@/lib/validation";

describe("Runtime Zod Validation", () => {
  it("validates course creation with official CRR department codes", () => {
    const ok = createCourseSchema.safeParse({
      code: "CS301",
      title: "Design & Analysis of Algorithms",
      description: "Core JNTUK R23 course on algorithms and complexity analysis.",
      departmentCode: "CSE",
    });
    expect(ok.success).toBe(true);

    const badDept = createCourseSchema.safeParse({
      code: "XX101",
      title: "Invalid Dept Course",
      description: "Core JNTUK R23 course on algorithms and complexity analysis.",
      departmentCode: "ASTROLOGY",
    });
    expect(badDept.success).toBe(false);
  });

  it("rejects non-video MIME types for direct video upload authorization", () => {
    const badMime = uploadAuthorizationSchema.safeParse({
      courseId: "course-cs301",
      lessonId: "l-101",
      fileName: "malware.exe",
      fileSizeBytes: 1024,
      mimeType: "application/x-msdownload",
    });
    expect(badMime.success).toBe(false);
  });

  it("requires an audited reason when rejecting or approving courses", () => {
    const bad = courseReviewSchema.safeParse({
      courseId: "course-cs308",
      decision: "REJECT",
      reason: "no",
    });
    expect(bad.success).toBe(false);
  });
});
