import { describe, it, expect, beforeEach, vi } from "vitest";
import type { ActorContext } from "@/lib/rbac";

let mockActor: ActorContext = {
  userId: "user-coord-1",
  email: "plakshmi@sircrrengg.ac.in",
  fullName: "Dr. P. Lakshmi Devi",
  departmentCode: "CSM",
  roles: ["COORDINATOR"],
  assignedCourseIds: [],
  enrolledCourseIds: [],
  scopedDepartmentCodes: ["CSM"],
};

vi.mock("@/lib/auth", () => ({
  AUTH_SESSION_COOKIE: "crr_session",
  DEMO_SESSION_COOKIE: "crr_demo_role",
  getServerActor: async () => mockActor,
}));

import { checkRateLimitAsync, resetRateLimiterForTests } from "@/lib/rate-limit";
import { revokeSessionAsync, isSessionRevokedAsync } from "@/lib/session";
import { isDatabaseConfigured } from "@/lib/db";
import { GET as healthGet } from "@/app/api/v1/health/route";
import { GET as teacherCoursesGet } from "@/app/api/v1/teacher/courses/route";

describe("Vercel Deployment & Serverless Readiness", () => {
  beforeEach(() => {
    resetRateLimiterForTests();
    mockActor = {
      userId: "user-coord-1",
      email: "plakshmi@sircrrengg.ac.in",
      fullName: "Dr. P. Lakshmi Devi",
      departmentCode: "CSM",
      roles: ["COORDINATOR"],
      assignedCourseIds: [],
      enrolledCourseIds: [],
      scopedDepartmentCodes: ["CSM"],
    };
  });

  it("reports build-safe Vercel runtime telemetry from /api/v1/health", async () => {
    const res = await healthGet();
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      ok: boolean;
      databaseConfigured: boolean;
      databaseConnected: boolean;
      redisConfigured: boolean;
      blobConfigured: boolean;
      deploymentRegion: string;
    };
    expect(json.ok).toBe(true);
    expect(typeof json.databaseConfigured).toBe("boolean");
    expect(typeof json.databaseConnected).toBe("boolean");
    expect(typeof json.redisConfigured).toBe("boolean");
    expect(typeof json.blobConfigured).toBe("boolean");
    expect(json.deploymentRegion).toBeTruthy();
    expect(isDatabaseConfigured()).toBe(false);
  });

  it("supports async rate limiting and session revocation with Redis fallback", async () => {
    const first = await checkRateLimitAsync("vercel-test", 2, 60_000);
    const second = await checkRateLimitAsync("vercel-test", 2, 60_000);
    const blocked = await checkRateLimitAsync("vercel-test", 2, 60_000);
    expect(first.allowed).toBe(true);
    expect(second.allowed).toBe(true);
    expect(blocked.allowed).toBe(false);

    await revokeSessionAsync("sess_vercel_1", 60);
    expect(await isSessionRevokedAsync("sess_vercel_1")).toBe(true);
  });

  it("scopes courses visible to Department Coordinator", async () => {
    const res = await teacherCoursesGet();
    expect(res.status).toBe(200);
    const json = (await res.json()) as { items: Array<{ departmentCode: string }> };
    expect(json.items.every((c) => c.departmentCode === "CSM")).toBe(true);
  });
});
