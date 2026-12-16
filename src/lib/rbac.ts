export type Role =
  | "STUDENT"
  | "TEACHER"
  | "COORDINATOR"
  | "COLLEGE_ADMIN"
  | "SUPER_ADMIN";

export interface ActorContext {
  userId: string;
  email: string;
  fullName: string;
  rollOrEmpId?: string;
  classSection?: string;
  departmentCode: string;
  roles: Role[];
  assignedCourseIds: string[];
  enrolledCourseIds: string[];
  scopedDepartmentCodes: string[];
}

export interface CourseAccessTarget {
  courseId: string;
  departmentCode: string;
  status: "DRAFT" | "IN_REVIEW" | "CHANGES_REQUESTED" | "PUBLISHED" | "ARCHIVED";
  instructorIds: string[];
}

export function hasAnyRole(actor: ActorContext, allowed: Role[]): boolean {
  return actor.roles.some((r) => allowed.includes(r));
}

export function canViewCourseContent(
  actor: ActorContext | null,
  course: CourseAccessTarget,
): boolean {
  if (!actor) return false;
  if (hasAnyRole(actor, ["COLLEGE_ADMIN", "SUPER_ADMIN"])) return true;
  if (
    actor.roles.includes("COORDINATOR") &&
    actor.scopedDepartmentCodes.includes(course.departmentCode)
  ) {
    return true;
  }
  if (
    actor.roles.includes("TEACHER") &&
    course.instructorIds.includes(actor.userId)
  ) {
    return true;
  }
  return (
    course.status === "PUBLISHED" &&
    actor.enrolledCourseIds.includes(course.courseId)
  );
}

export function canEditCourse(
  actor: ActorContext | null,
  course: CourseAccessTarget,
): boolean {
  if (!actor) return false;
  if (hasAnyRole(actor, ["COLLEGE_ADMIN", "SUPER_ADMIN"])) return true;
  if (
    actor.roles.includes("COORDINATOR") &&
    actor.scopedDepartmentCodes.includes(course.departmentCode)
  ) {
    return true;
  }
  return (
    actor.roles.includes("TEACHER") &&
    course.instructorIds.includes(actor.userId)
  );
}

export function canReviewCourse(
  actor: ActorContext | null,
  departmentCode: string,
): boolean {
  if (!actor) return false;
  if (hasAnyRole(actor, ["COLLEGE_ADMIN", "SUPER_ADMIN"])) return true;
  return (
    actor.roles.includes("COORDINATOR") &&
    actor.scopedDepartmentCodes.includes(departmentCode)
  );
}

export function canPublishCourse(
  videoStatuses: Array<"UPLOAD_PENDING" | "PROCESSING" | "READY" | "FAILED">,
): { ok: boolean; reason?: string } {
  if (videoStatuses.length === 0) {
    return { ok: false, reason: "Course must include at least one ready lesson." };
  }
  const notReady = videoStatuses.filter((s) => s !== "READY").length;
  if (notReady > 0) {
    return {
      ok: false,
      reason: `${notReady} video lesson(s) are not yet READY for streaming.`,
    };
  }
  return { ok: true };
}
