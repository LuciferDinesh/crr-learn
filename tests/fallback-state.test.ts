import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { ActorContext } from "@/lib/rbac";

const blobMemory = new Map<string, string>();

vi.mock("@vercel/blob", () => ({
  put: async (pathname: string, body: string) => {
    blobMemory.set(pathname, body);
    return { url: `https://blob.vercel-storage.com/${pathname}`, pathname };
  },
  get: async (pathname: string) => {
    const data = blobMemory.get(pathname);
    if (!data) return null;
    return {
      statusCode: 200,
      stream: new Blob([data]).stream(),
      blob: { contentType: "application/json" },
    };
  },
}));

const adminActor: ActorContext = {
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
  AUTH_SESSION_COOKIE: "crr_session",
  getServerActor: async () => adminActor,
}));

import { lmsStore } from "@/lib/lms-service";
import { GET as getAdminUsers, POST as postAdminUser, PATCH as patchAdminUser } from "@/app/api/v1/admin/users/route";
import { POST as postLogin } from "@/app/api/v1/auth/login/route";
import { POST as postRevokeSessions } from "@/app/api/v1/auth/revoke-sessions/route";

describe("Cross-Lambda Blob Fallback Persistence for All Users", () => {
  const originalUsers = lmsStore.users.map((u) => ({ ...u, activeSessionIds: [...u.activeSessionIds] }));
  const prevToken = process.env.BLOB_READ_WRITE_TOKEN;
  const prevFlag = process.env.CRR_ENABLE_BLOB_FALLBACK_IN_TEST;

  beforeEach(() => {
    blobMemory.clear();
    lmsStore.users = originalUsers.map((u) => ({ ...u, activeSessionIds: [] }));
    process.env.BLOB_READ_WRITE_TOKEN = "vercel_blob_rw_test";
    process.env.CRR_ENABLE_BLOB_FALLBACK_IN_TEST = "1";
  });

  afterEach(() => {
    lmsStore.users = originalUsers.map((u) => ({ ...u, activeSessionIds: [...u.activeSessionIds] }));
    if (prevToken === undefined) delete process.env.BLOB_READ_WRITE_TOKEN;
    else process.env.BLOB_READ_WRITE_TOKEN = prevToken;
    if (prevFlag === undefined) delete process.env.CRR_ENABLE_BLOB_FALLBACK_IN_TEST;
    else process.env.CRR_ENABLE_BLOB_FALLBACK_IN_TEST = prevFlag;
  });

  it("persists newly created user across simulated serverless cold starts and supports edit, login, and session revocation", async () => {
    // Lambda A creates Teacher
    const createRes = await postAdminUser(
      new Request("http://localhost/api/v1/admin/users", {
        method: "POST",
        body: JSON.stringify({
          fullName: "Teacher",
          email: "trivikramdinesh@gmail.com",
          rollOrEmpId: "002",
          role: "TEACHER",
          departmentCode: "CSC",
          password: "InitialPass@123",
        }),
      }),
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { user: { id: string } };

    // Simulate Lambda B cold start: wipe in-memory store back to startup 5 users
    lmsStore.users = originalUsers.map((u) => ({ ...u, activeSessionIds: [] }));

    // Lambda B lists users and sees Teacher
    const listRes = await getAdminUsers();
    expect(listRes.status).toBe(200);
    const listed = (await listRes.json()) as { items: Array<{ id: string; email: string }> };
    expect(listed.items.some((u) => u.id === created.user.id)).toBe(true);

    // Simulate Lambda C cold start: wipe memory again and PATCH Teacher's name, email & password
    lmsStore.users = originalUsers.map((u) => ({ ...u, activeSessionIds: [] }));
    const patchRes = await patchAdminUser(
      new Request("http://localhost/api/v1/admin/users", {
        method: "PATCH",
        body: JSON.stringify({
          userId: created.user.id,
          fullName: "Prof. Trivikram Dinesh",
          email: "trivikram.updated@gmail.com",
          newPassword: "Dinesh@7902",
        }),
      }),
    );
    expect(patchRes.status).toBe(200);

    // Simulate Lambda D cold start: log in with updated email + password
    lmsStore.users = originalUsers.map((u) => ({ ...u, activeSessionIds: [] }));
    const loginRes = await postLogin(
      new Request("http://localhost/api/v1/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email: "trivikram.updated@gmail.com",
          password: "Dinesh@7902",
        }),
      }),
    );
    expect(loginRes.status).toBe(200);

    // Simulate Lambda E cold start: revoke sessions for the created user
    lmsStore.users = originalUsers.map((u) => ({ ...u, activeSessionIds: [] }));
    const revokeRes = await postRevokeSessions(
      new Request("http://localhost/api/v1/auth/revoke-sessions", {
        method: "POST",
        body: JSON.stringify({ userId: created.user.id }),
      }),
    );
    expect(revokeRes.status).toBe(200);
    const revoked = (await revokeRes.json()) as { revokedCount: number };
    expect(revoked.revokedCount).toBe(1);
  });
});
