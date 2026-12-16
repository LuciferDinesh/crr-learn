import { describe, it, expect, beforeEach, vi } from "vitest";
import type { ActorContext } from "@/lib/rbac";

let dbConfigured = false;
let mockActor: ActorContext = {
  userId: "user-teacher-1",
  email: "ksrinivas@sircrrengg.ac.in",
  fullName: "Prof. K. Srinivas Rao",
  departmentCode: "CSE",
  roles: ["TEACHER"],
  assignedCourseIds: ["course-cs301"],
  enrolledCourseIds: ["course-cs301"],
  scopedDepartmentCodes: ["CSE"],
};

const mockPrisma = {
  course: {
    findUnique: vi.fn(),
    findMany: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  department: {
    findUnique: vi.fn(),
  },
  courseEnrollment: {
    upsert: vi.fn(),
    findMany: vi.fn(),
  },
  notificationRecipient: {
    create: vi.fn(),
  },
  lessonProgress: {
    findUnique: vi.fn(),
    upsert: vi.fn(),
    count: vi.fn(),
  },
  lesson: {
    findMany: vi.fn(),
  },
  courseProgress: {
    upsert: vi.fn(),
  },
  learnerNote: {
    findMany: vi.fn(),
    create: vi.fn(),
  },
  platformSetting: {
    findUnique: vi.fn(),
    upsert: vi.fn(),
  },
  videoAsset: {
    upsert: vi.fn(),
  },
  auditEvent: {
    create: vi.fn().mockResolvedValue({}),
  },
};

vi.mock("@/lib/db", () => ({
  isDatabaseConfigured: () => dbConfigured,
  getPrisma: () => mockPrisma,
}));

vi.mock("@/lib/auth", () => ({
  AUTH_SESSION_COOKIE: "crr_session",
  DEMO_SESSION_COOKIE: "crr_demo_role",
  getServerActor: async () => mockActor,
}));

import {
  createCourseRecord,
  enrollUserRecord,
  saveLessonProgressRecord,
  persistNativeVideoReady,
} from "@/lib/repository";
import { POST as postNote } from "@/app/api/v1/lessons/[id]/notes/route";
import { PATCH as patchSettings } from "@/app/api/v1/admin/settings/route";
import { POST as postUploadAuth } from "@/app/api/v1/video/upload-authorizations/route";

describe("Production PostgreSQL Persistence & Direct Blob Upload Paths", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dbConfigured = true;
    mockActor = {
      userId: "user-teacher-1",
      email: "ksrinivas@sircrrengg.ac.in",
      fullName: "Prof. K. Srinivas Rao",
      departmentCode: "CSE",
      roles: ["TEACHER"],
      assignedCourseIds: ["course-cs301"],
      enrolledCourseIds: ["course-cs301"],
      scopedDepartmentCodes: ["CSE"],
    };
  });

  it("writes new courses directly to Prisma when DATABASE_URL is configured", async () => {
    mockPrisma.course.findUnique.mockResolvedValueOnce(null);
    mockPrisma.department.findUnique.mockResolvedValueOnce({ id: "dept-cse", code: "CSE" });
    mockPrisma.course.create.mockResolvedValueOnce({
      id: "db-course-cs505",
      code: "CS505",
      title: "Distributed Systems & Cloud",
      subtitle: "",
      description: "Production distributed systems course with Raft and Paxos labs.",
      level: "Advanced",
      status: "DRAFT",
      outcomes: ["Design fault-tolerant state machines"],
      prerequisites: ["OS (CS304)"],
      department: { code: "CSE" },
      instructors: [{ userId: "user-teacher-1", user: { fullName: "Prof. K. Srinivas Rao" } }],
      sections: [],
      _count: { enrollments: 0 },
    });

    const result = await createCourseRecord(mockActor, {
      code: "CS505",
      title: "Distributed Systems & Cloud",
      description: "Production distributed systems course with Raft and Paxos labs.",
      departmentCode: "CSE",
      semester: "Sem VII",
      level: "Advanced",
    });

    expect(mockPrisma.course.create).toHaveBeenCalledTimes(1);
    expect(result.course?.id).toBe("db-course-cs505");
    expect(result.course?.status).toBe("DRAFT");
  });

  it("persists enrollments, lesson progress, learner notes, and admin settings to PostgreSQL", async () => {
    mockPrisma.courseEnrollment.upsert.mockResolvedValueOnce({});
    mockPrisma.notificationRecipient.create.mockResolvedValueOnce({});
    mockPrisma.courseEnrollment.findMany.mockResolvedValueOnce([{ courseId: "course-cs301" }]);

    const enrolled = await enrollUserRecord(
      "user-student-1",
      "course-cs301",
      "CS301",
      "Design & Analysis of Algorithms",
    );
    expect(mockPrisma.courseEnrollment.upsert).toHaveBeenCalledTimes(1);
    expect(enrolled).toEqual(["course-cs301"]);

    mockPrisma.lessonProgress.findUnique.mockResolvedValueOnce(null);
    mockPrisma.lessonProgress.upsert.mockResolvedValueOnce({});
    mockPrisma.lesson.findMany.mockResolvedValueOnce([{ id: "l-1" }, { id: "l-2" }]);
    mockPrisma.lessonProgress.count.mockResolvedValueOnce(1);
    mockPrisma.courseProgress.upsert.mockResolvedValueOnce({});

    const prog = await saveLessonProgressRecord("user-student-1", "course-cs301", "l-1", 420, true);
    expect(mockPrisma.courseProgress.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({ percent: 50 }),
      }),
    );
    expect(prog.coursePercent).toBe(50);

    mockPrisma.learnerNote.create.mockResolvedValueOnce({
      id: "note-db-1",
      userId: "user-teacher-1",
      lessonId: "l-1",
      timestampLabel: "07:00",
      content: "Check Raft leader lease edge case",
      createdAt: new Date("2026-12-16T00:00:00Z"),
    });
    const noteRes = await postNote(
      new Request("http://localhost/api/v1/lessons/l-1/notes", {
        method: "POST",
        body: JSON.stringify({ timestampLabel: "07:00", content: "Check Raft leader lease edge case" }),
      }),
      { params: Promise.resolve({ id: "l-1" }) },
    );
    expect(noteRes.status).toBe(201);
    expect(mockPrisma.learnerNote.create).toHaveBeenCalledTimes(1);

    mockActor = { ...mockActor, roles: ["COLLEGE_ADMIN"] };
    mockPrisma.platformSetting.upsert.mockResolvedValueOnce({
      requireAdminApproval: true,
      videoProvider: "CRR Native Stream",
      signedPlaybackTtlMinutes: 30,
      retentionAcademicYears: 5,
      certificateSignatory: "Principal, CRRE",
    });
    const setRes = await patchSettings(
      new Request("http://localhost/api/v1/admin/settings", {
        method: "PATCH",
        body: JSON.stringify({ signedPlaybackTtlMinutes: 30 }),
      }),
    );
    expect(setRes.status).toBe(200);
    expect(mockPrisma.platformSetting.upsert).toHaveBeenCalledTimes(1);
  });

  it("persists large direct Blob video assets to Prisma and exposes client upload URL when Blob is enabled", async () => {
    mockPrisma.videoAsset.upsert.mockResolvedValueOnce({});
    await persistNativeVideoReady({
      assetId: "vid_blob_99",
      lessonId: "l-104",
      courseId: "course-cs301",
      fileName: "DP_Full_Lecture.mp4",
      mimeType: "video/mp4",
      sizeBytes: 150 * 1024 * 1024,
      blobUrl: "https://example.blob.vercel-storage.com/crr-videos/vid_blob_99.mp4",
      pathname: "crr-videos/vid_blob_99/DP_Full_Lecture.mp4",
    });
    expect(mockPrisma.videoAsset.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { lessonId: "l-104" },
        update: expect.objectContaining({
          status: "READY",
          blobUrl: "https://example.blob.vercel-storage.com/crr-videos/vid_blob_99.mp4",
        }),
      }),
    );

    mockPrisma.course.findUnique.mockResolvedValueOnce({
      id: "course-cs301",
      code: "CS301",
      title: "Algorithms",
      subtitle: "",
      description: "Algorithms course description",
      level: "Intermediate",
      status: "PUBLISHED",
      outcomes: [],
      prerequisites: [],
      department: { code: "CSE" },
      instructors: [{ userId: "user-teacher-1", user: { fullName: "Prof. K. Srinivas Rao" } }],
      sections: [],
      _count: { enrollments: 10 },
    });
    const authRes = await postUploadAuth(
      new Request("http://localhost/api/v1/video/upload-authorizations", {
        method: "POST",
        body: JSON.stringify({
          courseId: "course-cs301",
          lessonId: "l-104",
          fileName: "BigLecture.mp4",
          fileSizeBytes: 500 * 1024 * 1024,
          mimeType: "video/mp4",
        }),
      }),
    );
    expect(authRes.status).toBe(200);
    const json = (await authRes.json()) as {
      blobHandleUploadUrl: string;
      blobUploadEnabled: boolean;
    };
    expect(json.blobHandleUploadUrl).toBe("/api/v1/video/blob-upload");
    expect(typeof json.blobUploadEnabled).toBe("boolean");
  });
});
