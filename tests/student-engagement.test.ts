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

import { GET as getNotes, POST as postNote } from "@/app/api/v1/lessons/[id]/notes/route";
import { GET as getDisc, POST as postDisc } from "@/app/api/v1/courses/[id]/discussions/route";
import { GET as getNotif, PATCH as patchNotif } from "@/app/api/v1/notifications/route";
import { GET as getResource } from "@/app/api/v1/lessons/[id]/resources/route";

describe("Student Player Notes, Q&A, Resources & Notifications", () => {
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

  it("saves and fetches timestamped video notes for the learner", async () => {
    const postRes = await postNote(
      new Request("http://localhost/api/v1/lessons/l-104/notes", {
        method: "POST",
        body: JSON.stringify({ timestampLabel: "15:10", content: "Check DP table base case" }),
      }),
      { params: Promise.resolve({ id: "l-104" }) },
    );
    expect(postRes.status).toBe(201);

    const getRes = await getNotes(new Request("http://localhost/api/v1/lessons/l-104/notes"), {
      params: Promise.resolve({ id: "l-104" }),
    });
    const json = (await getRes.json()) as { items: Array<{ content: string }> };
    expect(json.items.some((n) => n.content === "Check DP table base case")).toBe(true);
  });

  it("blocks unenrolled Q&A and resource download; allows enrolled student", async () => {
    const deniedDisc = await getDisc(
      new Request("http://localhost/api/v1/courses/course-ec402/discussions"),
      { params: Promise.resolve({ id: "course-ec402" }) },
    );
    expect(deniedDisc.status).toBe(403);

    const postRes = await postDisc(
      new Request("http://localhost/api/v1/courses/course-cs301/discussions", {
        method: "POST",
        body: JSON.stringify({
          title: "Memoization vs Tabulation",
          body: "When should we prefer bottom-up tabulation over top-down memoization?",
        }),
      }),
      { params: Promise.resolve({ id: "course-cs301" }) },
    );
    expect(postRes.status).toBe(201);

    const deniedRes = await getResource(
      new Request("http://localhost/api/v1/lessons/l-401/resources?courseId=course-ec402"),
      { params: Promise.resolve({ id: "l-401" }) },
    );
    expect(deniedRes.status).toBe(403);

    const okRes = await getResource(
      new Request("http://localhost/api/v1/lessons/l-104/resources?courseId=course-cs301"),
      { params: Promise.resolve({ id: "l-104" }) },
    );
    expect(okRes.status).toBe(200);
    expect(await okRes.text()).toContain("Sir C. R. Reddy College of Engineering");
  });

  it("marks student notifications as read", async () => {
    const before = (await (await getNotif()).json()) as { unreadCount: number };
    expect(before.unreadCount).toBeGreaterThan(0);

    const afterRes = await patchNotif(
      new Request("http://localhost/api/v1/notifications", {
        method: "PATCH",
        body: JSON.stringify({}),
      }),
    );
    const after = (await afterRes.json()) as { unreadCount: number };
    expect(after.unreadCount).toBe(0);
  });
});
