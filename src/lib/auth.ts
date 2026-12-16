import { cookies } from "next/headers";
import type { ActorContext, Role } from "./rbac";
import { getUserEnrolledCourseIds, lmsStore } from "./lms-service";
import { isSessionRevokedAsync, verifySessionToken } from "./session";
import { getPrisma, isDatabaseConfigured } from "./db";

export const AUTH_SESSION_COOKIE = "crr_session";

const UNAUTHENTICATED_ACTOR: ActorContext = {
  userId: "",
  email: "",
  fullName: "Guest",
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
    role: Role;
    departmentCode: string;
  },
  enrolledCourseIds: string[],
  overrideRole?: Role,
): ActorContext {
  const activeRole = overrideRole ?? user.role;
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
  let user = lmsStore.users.find((u) => u.id === userId);
  let enrolled = getUserEnrolledCourseIds(userId);

  if (!user && isDatabaseConfigured()) {
    try {
      const dbUser = await getPrisma().user.findUnique({
        where: { id: userId },
        include: { roles: true, department: true, enrollments: true },
      });
      if (dbUser) {
        const primaryRole = (dbUser.roles[0]?.role ?? "STUDENT") as Role;
        user = {
          id: dbUser.id,
          fullName: dbUser.fullName,
          email: dbUser.email,
          rollOrEmpId: dbUser.rollOrEmpId ?? "CRRE",
          role: primaryRole,
          departmentCode: dbUser.department?.code ?? "CSE",
          mfaEnabled: dbUser.mfaEnabled,
          passwordHash: dbUser.passwordHash ?? "",
          activeSessionIds: [],
          emailDigestEnabled: true,
        };
        lmsStore.users.push(user);
        const dbEnrolledIds = dbUser.enrollments.map((e) => e.courseId);
        if (dbEnrolledIds.length > 0) {
          lmsStore.enrollments.set(dbUser.id, new Set(dbEnrolledIds));
          enrolled = dbEnrolledIds;
        }
      }
    } catch {
      return null;
    }
  }

  if (!user) return null;
  return mapUserToActor(user, enrolled, overrideRole);
}

/**
 * Resolves the authenticated actor strictly from the verified HTTP-only HMAC `crr_session` cookie.
 * Unauthenticated callers receive an empty Guest context (fail closed on all protected routes).
 */
export async function getServerActor(): Promise<ActorContext> {
  try {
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
