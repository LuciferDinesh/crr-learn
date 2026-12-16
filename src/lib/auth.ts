import { cookies } from "next/headers";
import type { ActorContext, Role } from "./rbac";
import { getUserEnrolledCourseIds, lmsStore } from "./lms-service";
import { isSessionRevokedAsync, verifySessionToken } from "./session";
import { getPrisma, isDatabaseConfigured } from "./db";
import { ensureFallbackStateLoaded } from "./fallback-state";

export const AUTH_SESSION_COOKIE = "crr_session";

const UNAUTHENTICATED_ACTOR: ActorContext = {
  userId: "",
  email: "",
  fullName: "Guest",
  rollOrEmpId: "",
  classSection: "",
  departmentCode: "",
  roles: [],
  assignedCourseIds: [],
  enrolledCourseIds: [],
  scopedDepartmentCodes: [],
};

function mapUserToActor(
  user: {
    id: string;
    email: string;
    fullName: string;
    rollOrEmpId: string;
    classSection?: string;
    role: Role;
    departmentCode: string;
  },
  enrolledCourseIds: string[],
  overrideRole?: Role,
): ActorContext {
  const activeRole = user.role || overrideRole || "STUDENT";
  const assigned = lmsStore.courses
    .filter((c) => c.instructorId === user.id)
    .map((c) => c.id);

  return {
    userId: user.id,
    email: user.email,
    fullName:
      user.rollOrEmpId && activeRole === "STUDENT"
        ? `${user.fullName} (${user.rollOrEmpId})`
        : user.fullName,
    rollOrEmpId: user.rollOrEmpId,
    classSection: user.classSection,
    departmentCode: user.departmentCode,
    roles: [activeRole],
    assignedCourseIds: assigned,
    enrolledCourseIds,
    scopedDepartmentCodes:
      activeRole === "COLLEGE_ADMIN" || activeRole === "SUPER_ADMIN"
        ? lmsStore.departments.map((d) => d.code)
        : activeRole === "COORDINATOR"
          ? [user.departmentCode]
          : [],
  };
}

async function buildActorForUser(userId: string, overrideRole?: Role): Promise<ActorContext | null> {
  if (isDatabaseConfigured()) {
    try {
      const dbUser = await getPrisma().user.findUnique({
        where: { id: userId },
        include: { roles: true, department: true, enrollments: true },
      });
      if (dbUser) {
        if (!dbUser.isActive) return null;
        const primaryRole = (dbUser.roles[0]?.role ?? "STUDENT") as Role;
        const freshUser = {
          id: dbUser.id,
          fullName: dbUser.fullName,
          email: dbUser.email,
          rollOrEmpId: dbUser.rollOrEmpId ?? "CRRE",
          role: primaryRole,
          departmentCode: dbUser.department?.code ?? "CSE",
          mfaEnabled: dbUser.mfaEnabled,
          isActive: dbUser.isActive,
          passwordHash: dbUser.passwordHash ?? "",
          activeSessionIds: [] as string[],
          emailDigestEnabled: true,
        };
        const idx = lmsStore.users.findIndex((u) => u.id === dbUser.id);
        if (idx >= 0) {
          freshUser.activeSessionIds = lmsStore.users[idx]?.activeSessionIds ?? [];
          lmsStore.users[idx] = freshUser;
        } else {
          lmsStore.users.push(freshUser);
        }
        const dbEnrolledIds = dbUser.enrollments.map((e) => e.courseId);
        lmsStore.enrollments.set(dbUser.id, new Set(dbEnrolledIds));
        return mapUserToActor(freshUser, dbEnrolledIds, overrideRole);
      }
    } catch {
      // Fallback to in-memory store below if Postgres is unmigrated/unreachable
    }
  }

  const user = lmsStore.users.find((u) => u.id === userId);
  const enrolled = getUserEnrolledCourseIds(userId);
  if (!user || user.isActive === false) return null;
  return mapUserToActor(user, enrolled, overrideRole);
}

/**
 * Resolves the authenticated actor strictly from the verified HTTP-only HMAC `crr_session` cookie.
 * Unauthenticated callers receive an empty Guest context (fail closed on all protected routes).
 */
export async function getServerActor(): Promise<ActorContext> {
  try {
    await ensureFallbackStateLoaded();
    const store = await cookies();
    const signedToken = store.get(AUTH_SESSION_COOKIE)?.value;
    if (signedToken) {
      const payload = verifySessionToken(signedToken);
      if (payload && !(await isSessionRevokedAsync(payload.sid))) {
        const actor = await buildActorForUser(payload.userId, payload.role);
        if (actor) return actor;
      }
    }
  } catch {
    // Outside request context
  }
  return UNAUTHENTICATED_ACTOR;
}
