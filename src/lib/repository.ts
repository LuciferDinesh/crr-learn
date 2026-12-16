import crypto from "crypto";
import { getPrisma, isDatabaseConfigured } from "./db";
import { ensureFallbackStateLoaded, saveFallbackState } from "./fallback-state";
import {
  addLessonToCourse,
  calculateCourseCompletion,
  enrollUserInCourse,
  lmsStore,
  reorderCourseLessons,
} from "./lms-service";
import type { CRRCourse, CRRLesson } from "@/data/crr-demo-store";
import { hasAnyRole, type ActorContext } from "./rbac";

function parseDurationSeconds(label: string): number {
  const parts = label.split(":").map((n) => Number(n));
  if (parts.length === 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
    return Math.max(60, (parts[0] ?? 15) * 60 + (parts[1] ?? 0));
  }
  return 900;
}

type DbCourseRow = {
  id: string;
  code: string;
  title: string;
  subtitle: string | null;
  description: string;
  level: string;
  status: CRRCourse["status"];
  outcomes: string[];
  prerequisites: string[];
  department: { code: string };
  instructors: Array<{ userId: string; user: { fullName: string } }>;
  sections: Array<{
    title: string;
    lessons: Array<{
      id: string;
      title: string;
      type: CRRLesson["type"];
      isPreview: boolean;
      durationS: number;
      articleMd: string | null;
      videoAsset: { status: string } | null;
      resources: Array<{ fileName: string; objectKey: string; mimeType: string }>;
    }>;
  }>;
  _count: { enrollments: number };
};

export function mapDbCourseToCrrCourse(r: DbCourseRow): CRRCourse {
  return {
    id: r.id,
    code: r.code,
    title: r.title,
    subtitle: r.subtitle ?? "",
    description: r.description,
    departmentCode: r.department.code,
    semester: "Sem V",
    instructorId: r.instructors[0]?.userId ?? "",
    instructorName: r.instructors[0]?.user.fullName ?? "CRR Faculty",
    level: (r.level as CRRCourse["level"]) || "Intermediate",
    status: r.status,
    enrolledCount: r._count.enrollments,
    avgCompletion: 0,
    outcomes: r.outcomes,
    prerequisites: r.prerequisites,
    lessons: r.sections.flatMap((sec) =>
      sec.lessons.map((l) => ({
        id: l.id,
        sectionTitle: sec.title,
        title: l.title,
        type: l.type,
        duration: `${Math.max(1, Math.round(l.durationS / 60))}:00`,
        videoStatus:
          l.videoAsset?.status === "DELETED"
            ? "NA"
            : ((l.videoAsset?.status as CRRLesson["videoStatus"]) ?? "NA"),
        isPreview: l.isPreview,
        ...(l.articleMd ? { textContent: l.articleMd } : {}),
        ...(l.resources[0]
          ? {
              resourceName: l.resources[0].fileName,
              resourceBlobUrl: l.resources[0].objectKey,
              resourceMimeType: l.resources[0].mimeType,
            }
          : {}),
      })),
    ),
  };
}

const COURSE_INCLUDE = {
  department: true,
  instructors: { include: { user: true } },
  sections: {
    orderBy: { position: "asc" as const },
    include: {
      lessons: { orderBy: { position: "asc" as const }, include: { videoAsset: true, resources: true } },
    },
  },
  _count: { select: { enrollments: true } },
};

export async function listPublishedCatalog(
  dept?: string | null,
  q?: string | null,
): Promise<CRRCourse[]> {
  if (isDatabaseConfigured()) {
    const prisma = getPrisma();
    const rows = await prisma.course.findMany({
      where: {
        status: "PUBLISHED",
        ...(dept && dept !== "ALL" ? { department: { code: dept } } : {}),
      },
      include: COURSE_INCLUDE,
    });

    const mapped = rows.map(mapDbCourseToCrrCourse);
    await ensureFallbackStateLoaded();

  const search = q?.trim().toLowerCase();
    return search
      ? mapped.filter(
          (c) =>
            c.title.toLowerCase().includes(search) ||
            c.code.toLowerCase().includes(search) ||
            c.instructorName.toLowerCase().includes(search),
        )
      : mapped;
  }

  await ensureFallbackStateLoaded();

  const search = q?.trim().toLowerCase();
  return lmsStore.courses.filter((c) => {
    if (c.status !== "PUBLISHED") return false;
    if (dept && dept !== "ALL" && c.departmentCode !== dept) return false;
    if (
      search &&
      !c.title.toLowerCase().includes(search) &&
      !c.code.toLowerCase().includes(search) &&
      !c.instructorName.toLowerCase().includes(search)
    ) {
      return false;
    }
    return true;
  });
}

export async function getCourseRecord(courseId: string): Promise<CRRCourse | null> {
  if (isDatabaseConfigured()) {
    const row = await getPrisma().course.findUnique({
      where: { id: courseId },
      include: COURSE_INCLUDE,
    });
    return row ? mapDbCourseToCrrCourse(row) : null;
  }
  await ensureFallbackStateLoaded();
  return lmsStore.courses.find((c) => c.id === courseId) ?? null;
}

export async function listManagedCoursesRecord(actor: ActorContext): Promise<CRRCourse[]> {
  if (isDatabaseConfigured()) {
    const prisma = getPrisma();
    const rows = await prisma.course.findMany({
      where: hasAnyRole(actor, ["COLLEGE_ADMIN", "SUPER_ADMIN"])
        ? undefined
        : hasAnyRole(actor, ["COORDINATOR"])
          ? {
              OR: [
                { instructors: { some: { userId: actor.userId } } },
                { department: { code: { in: actor.scopedDepartmentCodes } } },
              ],
            }
          : { instructors: { some: { userId: actor.userId } } },
      include: COURSE_INCLUDE,
      orderBy: { createdAt: "desc" },
    });
    return rows.map(mapDbCourseToCrrCourse);
  }

  await ensureFallbackStateLoaded();

  return hasAnyRole(actor, ["COLLEGE_ADMIN", "SUPER_ADMIN"])
    ? lmsStore.courses
    : hasAnyRole(actor, ["COORDINATOR"])
      ? lmsStore.courses.filter(
          (c) =>
            c.instructorId === actor.userId ||
            actor.scopedDepartmentCodes.includes(c.departmentCode),
        )
      : lmsStore.courses.filter((c) => c.instructorId === actor.userId);
}

export async function createCourseRecord(
  actor: ActorContext,
  input: {
    code: string;
    title: string;
    subtitle?: string;
    description: string;
    departmentCode: string;
    semester: string;
    level: "Beginner" | "Intermediate" | "Advanced";
  },
): Promise<{ course?: CRRCourse; conflict?: boolean }> {
  if (isDatabaseConfigured()) {
    const prisma = getPrisma();
    const existing = await prisma.course.findUnique({
      where: { code: input.code.toUpperCase() },
    });
    if (existing) return { conflict: true };
    const dept = await prisma.department.findUnique({
      where: { code: input.departmentCode },
    });
    if (!dept) return {};
    const row = await prisma.course.create({
      data: {
        code: input.code.toUpperCase(),
        title: input.title,
        subtitle: input.subtitle ?? "",
        description: input.description,
        departmentId: dept.id,
        level: input.level,
        status: "DRAFT",
        outcomes: ["Aligned to JNTUK R23 outcomes"],
        prerequisites: ["Department foundation prerequisites"],
        instructors: { create: [{ userId: actor.userId, isPrimary: true }] },
      },
      include: COURSE_INCLUDE,
    });
    return { course: mapDbCourseToCrrCourse(row) };
  }

  await ensureFallbackStateLoaded(true);

  const duplicate = lmsStore.courses.some(
    (c) => c.code.toUpperCase() === input.code.toUpperCase(),
  );
  if (duplicate) return { conflict: true };

  const created: CRRCourse = {
    id: `course-${input.code.toLowerCase()}`,
    code: input.code,
    title: input.title,
    subtitle: input.subtitle ?? "",
    description: input.description,
    departmentCode: input.departmentCode,
    semester: input.semester,
    instructorId: actor.userId,
    instructorName: actor.fullName,
    level: input.level,
    status: "DRAFT",
    enrolledCount: 0,
    avgCompletion: 0,
    outcomes: ["Aligned to JNTUK R23 outcomes"],
    prerequisites: ["Department foundation prerequisites"],
    lessons: [],
  };
  lmsStore.courses.unshift(created);
  await saveFallbackState();
  return { course: created };
}

export async function updateCourseStatusRecord(
  courseId: string,
  status: CRRCourse["status"],
  reviewNote?: string,
): Promise<CRRCourse | null> {
  if (isDatabaseConfigured()) {
    const prisma = getPrisma();
    const updated = await prisma.course.update({
      where: { id: courseId },
      data: {
        status,
        ...(reviewNote ? { reviewNote } : {}),
        ...(status === "PUBLISHED" ? { publishedAt: new Date(), archivedAt: null } : {}),
        ...(status === "ARCHIVED" ? { archivedAt: new Date() } : {}),
      },
      include: COURSE_INCLUDE,
    });
    return mapDbCourseToCrrCourse(updated);
  }

  await ensureFallbackStateLoaded(true);
  const course = lmsStore.courses.find((c) => c.id === courseId);
  if (!course) return null;
  course.status = status;
  await saveFallbackState();
  return course;
}

export async function updateCourseDetailsRecord(
  courseId: string,
  input: {
    title?: string;
    subtitle?: string;
    description?: string;
    departmentCode?: string;
    semester?: string;
    level?: "Beginner" | "Intermediate" | "Advanced";
    outcomes?: string[];
    prerequisites?: string[];
  },
): Promise<CRRCourse | null> {
  if (isDatabaseConfigured()) {
    const prisma = getPrisma();
    const dept = input.departmentCode
      ? await prisma.department.findUnique({ where: { code: input.departmentCode } })
      : null;
    const updated = await prisma.course.update({
      where: { id: courseId },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.subtitle !== undefined ? { subtitle: input.subtitle } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(dept ? { departmentId: dept.id } : {}),
        ...(input.level !== undefined ? { level: input.level } : {}),
        ...(input.outcomes !== undefined ? { outcomes: input.outcomes } : {}),
        ...(input.prerequisites !== undefined ? { prerequisites: input.prerequisites } : {}),
      },
      include: COURSE_INCLUDE,
    });
    return mapDbCourseToCrrCourse(updated);
  }

  await ensureFallbackStateLoaded(true);
  const course = lmsStore.courses.find((c) => c.id === courseId);
  if (!course) return null;
  if (input.title !== undefined) course.title = input.title;
  if (input.subtitle !== undefined) course.subtitle = input.subtitle;
  if (input.description !== undefined) course.description = input.description;
  if (input.departmentCode !== undefined) course.departmentCode = input.departmentCode;
  if (input.semester !== undefined) course.semester = input.semester;
  if (input.level !== undefined) course.level = input.level;
  if (input.outcomes !== undefined) course.outcomes = input.outcomes;
  if (input.prerequisites !== undefined) course.prerequisites = input.prerequisites;
  await saveFallbackState();
  return course;
}

export async function deleteCourseRecord(courseId: string): Promise<boolean> {
  if (isDatabaseConfigured()) {
    const prisma = getPrisma();
    const existing = await prisma.course.findUnique({ where: { id: courseId } });
    if (!existing) return false;
    await prisma.course.delete({ where: { id: courseId } });
    return true;
  }

  await ensureFallbackStateLoaded(true);
  const idx = lmsStore.courses.findIndex((c) => c.id === courseId);
  if (idx < 0) return false;
  lmsStore.courses.splice(idx, 1);
  for (const enrolledSet of lmsStore.enrollments.values()) {
    enrolledSet.delete(courseId);
  }
  await saveFallbackState();
  return true;
}

export async function addLessonRecord(
  courseId: string,
  input: {
    sectionTitle: string;
    title: string;
    type: CRRLesson["type"];
    duration: string;
    isPreview: boolean;
    textContent?: string;
    resourceName?: string;
  },
): Promise<CRRLesson | null> {
  if (isDatabaseConfigured()) {
    const prisma = getPrisma();
    let section = await prisma.courseSection.findFirst({
      where: { courseId, title: input.sectionTitle },
    });
    if (!section) {
      const maxPos = await prisma.courseSection.count({ where: { courseId } });
      section = await prisma.courseSection.create({
        data: { courseId, title: input.sectionTitle, position: maxPos + 1 },
      });
    }
    const lessonCount = await prisma.lesson.count({ where: { sectionId: section.id } });
    const durationS = parseDurationSeconds(input.duration);
    const created = await prisma.lesson.create({
      data: {
        sectionId: section.id,
        title: input.title,
        type: input.type,
        position: lessonCount + 1,
        isPreview: input.isPreview,
        articleMd: input.textContent ?? null,
        durationS,
        ...(input.type === "VIDEO"
          ? {
              videoAsset: {
                create: {
                  provider: "crr-native",
                  status: "UPLOAD_PENDING",
                  durationS,
                },
              },
            }
          : {}),
      },
      include: { videoAsset: true },
    });
    return {
      id: created.id,
      sectionTitle: section.title,
      title: created.title,
      type: created.type,
      duration: input.duration,
      videoStatus:
        created.videoAsset?.status === "DELETED"
          ? "NA"
          : ((created.videoAsset?.status as CRRLesson["videoStatus"]) ?? "NA"),
      isPreview: created.isPreview,
      ...(created.articleMd ? { textContent: created.articleMd } : {}),
    };
  }

  await ensureFallbackStateLoaded(true);
  const added = addLessonToCourse(courseId, input);
  if (added) await saveFallbackState();
  return added;
}

export async function updateCurriculumRecord(
  courseId: string,
  payload: {
    orderedLessonIds?: string[];
    deleteLessonId?: string;
    deleteSectionTitle?: string;
    editLesson?: {
      lessonId: string;
      sectionTitle?: string;
      title?: string;
      type?: CRRLesson["type"];
      duration?: string;
      isPreview?: boolean;
      videoStatus?: CRRLesson["videoStatus"];
      textContent?: string;
      resourceName?: string;
    };
  },
): Promise<CRRCourse | null> {
  if (isDatabaseConfigured()) {
    const prisma = getPrisma();
    if (payload.deleteLessonId) {
      await prisma.lesson.delete({ where: { id: payload.deleteLessonId } }).catch(() => null);
    }
    if (payload.deleteSectionTitle) {
      await prisma.courseSection
        .deleteMany({ where: { courseId, title: payload.deleteSectionTitle } })
        .catch(() => null);
    }
    if (payload.orderedLessonIds) {
      for (let i = 0; i < payload.orderedLessonIds.length; i += 1) {
        const lid = payload.orderedLessonIds[i]!;
        await prisma.lesson
          .update({
            where: { id: lid },
            data: { position: 1000 + i },
          })
          .catch(() => null);
      }
      for (let i = 0; i < payload.orderedLessonIds.length; i += 1) {
        const lid = payload.orderedLessonIds[i]!;
        await prisma.lesson
          .update({
            where: { id: lid },
            data: { position: i + 1 },
          })
          .catch(() => null);
      }
    }
    if (payload.editLesson) {
      const { lessonId, sectionTitle, title, type, duration, isPreview, videoStatus, textContent } =
        payload.editLesson;
      let targetSectionId: string | undefined;
      if (sectionTitle) {
        let section = await prisma.courseSection.findFirst({
          where: { courseId, title: sectionTitle },
        });
        if (!section) {
          const maxPos = await prisma.courseSection.count({ where: { courseId } });
          section = await prisma.courseSection.create({
            data: { courseId, title: sectionTitle, position: maxPos + 1 },
          });
        }
        targetSectionId = section.id;
      }
      await prisma.lesson
        .update({
          where: { id: lessonId },
          data: {
            ...(targetSectionId ? { sectionId: targetSectionId } : {}),
            ...(title !== undefined ? { title } : {}),
            ...(type !== undefined ? { type } : {}),
            ...(duration !== undefined ? { durationS: parseDurationSeconds(duration) } : {}),
            ...(typeof isPreview === "boolean" ? { isPreview } : {}),
            ...(textContent !== undefined ? { articleMd: textContent } : {}),
          },
        })
        .catch(() => null);
      if (videoStatus && videoStatus !== "NA") {
        await prisma.videoAsset.upsert({
          where: { lessonId },
          update: { status: videoStatus },
          create: { lessonId, provider: "crr-native", status: videoStatus },
        });
      }
    }
    return getCourseRecord(courseId);
  }

  await ensureFallbackStateLoaded(true);
  const course = lmsStore.courses.find((c) => c.id === courseId);
  if (!course) return null;

  if (payload.deleteLessonId) {
    course.lessons = course.lessons.filter((l) => l.id !== payload.deleteLessonId);
  }
  if (payload.deleteSectionTitle) {
    course.lessons = course.lessons.filter((l) => l.sectionTitle !== payload.deleteSectionTitle);
  }
  if (payload.orderedLessonIds) {
    reorderCourseLessons(courseId, payload.orderedLessonIds);
  }
  if (payload.editLesson) {
    const lesson = course.lessons.find((l) => l.id === payload.editLesson?.lessonId);
    if (lesson) {
      if (payload.editLesson.sectionTitle !== undefined) {
        lesson.sectionTitle = payload.editLesson.sectionTitle;
      }
      if (payload.editLesson.title !== undefined) lesson.title = payload.editLesson.title;
      if (payload.editLesson.type !== undefined) {
        lesson.type = payload.editLesson.type;
        if (lesson.type === "VIDEO" && lesson.videoStatus === "NA") {
          lesson.videoStatus = "UPLOAD_PENDING";
        } else if (lesson.type !== "VIDEO" && lesson.videoStatus === "UPLOAD_PENDING") {
          lesson.videoStatus = "NA";
        }
      }
      if (payload.editLesson.duration !== undefined) {
        lesson.duration = payload.editLesson.duration;
      }
      if (typeof payload.editLesson.isPreview === "boolean") {
        lesson.isPreview = payload.editLesson.isPreview;
      }
      if (payload.editLesson.videoStatus !== undefined) {
        lesson.videoStatus = payload.editLesson.videoStatus;
      }
      if (payload.editLesson.textContent !== undefined) {
        lesson.textContent = payload.editLesson.textContent;
      }
      if (payload.editLesson.resourceName !== undefined) {
        lesson.resourceName = payload.editLesson.resourceName;
      }
    }
  }
  await saveFallbackState();
  return course;
}

export async function saveLessonResourceRecord(
  courseId: string,
  lessonId: string,
  input: {
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    textContent?: string;
    blobUrl?: string;
  },
): Promise<CRRLesson | null> {
  if (isDatabaseConfigured()) {
    const prisma = getPrisma();
    const existing = await prisma.lesson.findUnique({ where: { id: lessonId } });
    if (!existing) return null;
    await prisma.$transaction(async (tx) => {
      if (input.textContent !== undefined) {
        await tx.lesson.update({
          where: { id: lessonId },
          data: { articleMd: input.textContent },
        });
      }
      await tx.lessonResource.deleteMany({ where: { lessonId } });
      await tx.lessonResource.create({
        data: {
          lessonId,
          fileName: input.fileName,
          objectKey: input.blobUrl ?? `inline:${lessonId}:${input.fileName}`,
          sizeBytes: input.sizeBytes,
          mimeType: input.mimeType,
        },
      });
    });
    const updatedCourse = await getCourseRecord(courseId);
    return updatedCourse?.lessons.find((l) => l.id === lessonId) ?? null;
  }

  await ensureFallbackStateLoaded(true);
  const course = lmsStore.courses.find((c) => c.id === courseId);
  const lesson = course?.lessons.find((l) => l.id === lessonId);
  if (!lesson) return null;
  if (input.textContent !== undefined) lesson.textContent = input.textContent;
  lesson.resourceName = input.fileName;
  lesson.resourceMimeType = input.mimeType;
  if (input.blobUrl) lesson.resourceBlobUrl = input.blobUrl;
  await saveFallbackState();
  return lesson;
}

export async function enrollUserRecord(
  userId: string,
  courseId: string,
  courseCode: string,
  courseTitle: string,
): Promise<string[]> {
  if (isDatabaseConfigured()) {
    const prisma = getPrisma();
    await prisma.courseEnrollment.upsert({
      where: { courseId_userId: { courseId, userId } },
      update: { revokedAt: null },
      create: { courseId, userId, type: "SELF" },
    });
    await prisma.notificationRecipient.create({
      data: {
        userId,
        tag: "ENROLLED",
        message: `You are now enrolled in ${courseCode}: ${courseTitle}.`,
      },
    });
    const rows = await prisma.courseEnrollment.findMany({
      where: { userId, revokedAt: null },
      select: { courseId: true },
    });
    return rows.map((r) => r.courseId);
  }

  await ensureFallbackStateLoaded(true);
  enrollUserInCourse(userId, courseId);
  await saveFallbackState();
  return [...(lmsStore.enrollments.get(userId) ?? new Set<string>())];
}

export async function cohortEnrollRecord(
  courseId: string,
  departmentCode: string,
  enrollmentType: "MANDATORY" | "SELF",
  classSection?: string,
): Promise<number> {
  const normalizedClass = classSection?.trim().toLowerCase();
  if (isDatabaseConfigured()) {
    const prisma = getPrisma();
    const students = await prisma.user.findMany({
      where: {
        ...(departmentCode !== "ALL" ? { department: { code: departmentCode } } : {}),
        roles: { some: { role: "STUDENT" } },
      },
      select: { id: true },
    });
    const fallbackClassIds = normalizedClass
      ? new Set(
          lmsStore.users
            .filter(
              (u) =>
                u.role === "STUDENT" &&
                (departmentCode === "ALL" || u.departmentCode === departmentCode) &&
                u.classSection?.trim().toLowerCase() === normalizedClass,
            )
            .map((u) => u.id),
        )
      : null;
    const filtered = fallbackClassIds
      ? students.filter((s) => fallbackClassIds.has(s.id))
      : students;
    let count = 0;
    for (const s of filtered) {
      const exists = await prisma.courseEnrollment.findUnique({
        where: { courseId_userId: { courseId, userId: s.id } },
      });
      if (!exists) {
        await prisma.courseEnrollment.create({
          data: { courseId, userId: s.id, type: enrollmentType },
        });
        count += 1;
      }
    }
    return count;
  }

  await ensureFallbackStateLoaded(true);
  const targetStudents = lmsStore.users.filter(
    (u) =>
      u.role === "STUDENT" &&
      (departmentCode === "ALL" || u.departmentCode === departmentCode) &&
      (!normalizedClass || u.classSection?.trim().toLowerCase() === normalizedClass),
  );
  let enrolledCount = 0;
  for (const stu of targetStudents) {
    if (enrollUserInCourse(stu.id, courseId)) enrolledCount += 1;
  }
  if (enrolledCount > 0) await saveFallbackState();
  return enrolledCount;
}

export async function saveLessonProgressRecord(
  userId: string,
  courseId: string,
  lessonId: string,
  positionSeconds: number,
  completedInput?: boolean,
): Promise<{ completed: boolean; coursePercent: number }> {
  if (isDatabaseConfigured()) {
    const prisma = getPrisma();
    const existing = await prisma.lessonProgress.findUnique({
      where: { userId_lessonId: { userId, lessonId } },
    });
    const completed = completedInput ?? existing?.completed ?? false;
    await prisma.lessonProgress.upsert({
      where: { userId_lessonId: { userId, lessonId } },
      update: {
        lastPositionS: positionSeconds,
        completed,
        ...(completed && !existing?.completedAt ? { completedAt: new Date() } : {}),
      },
      create: {
        userId,
        lessonId,
        lastPositionS: positionSeconds,
        completed,
        ...(completed ? { completedAt: new Date() } : {}),
      },
    });
    const courseLessons = await prisma.lesson.findMany({
      where: { section: { courseId } },
      select: { id: true },
    });
    const completedCount = await prisma.lessonProgress.count({
      where: { userId, lessonId: { in: courseLessons.map((l) => l.id) }, completed: true },
    });
    const coursePercent =
      courseLessons.length > 0 ? Math.round((completedCount / courseLessons.length) * 100) : 0;

    await prisma.courseProgress.upsert({
      where: { userId_courseId: { userId, courseId } },
      update: {
        percent: coursePercent,
        lastLessonId: lessonId,
        ...(coursePercent >= 100 ? { completedAt: new Date() } : {}),
      },
      create: {
        userId,
        courseId,
        percent: coursePercent,
        lastLessonId: lessonId,
        ...(coursePercent >= 100 ? { completedAt: new Date() } : {}),
      },
    });
    return { completed, coursePercent };
  }

  await ensureFallbackStateLoaded(true);
  const key = `${userId}:${lessonId}`;
  const prev = lmsStore.lessonProgress.get(key);
  const completed = completedInput ?? prev?.completed ?? false;
  lmsStore.lessonProgress.set(key, { positionSeconds, completed });
  const course = lmsStore.courses.find((c) => c.id === courseId);
  const lesson = course?.lessons.find((l) => l.id === lessonId);
  if (completed && lesson) lesson.completed = true;
  await saveFallbackState();
  return { completed, coursePercent: calculateCourseCompletion(userId, courseId) };
}

export async function persistNativeVideoReady(params: {
  assetId: string;
  lessonId: string;
  courseId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  bytes?: Uint8Array;
  blobUrl?: string;
  pathname?: string;
  diskPath?: string;
}): Promise<void> {
  lmsStore.nativeMedia.set(params.assetId, {
    assetId: params.assetId,
    lessonId: params.lessonId,
    courseId: params.courseId,
    fileName: params.fileName,
    mimeType: params.mimeType,
    sizeBytes: params.sizeBytes,
    bytes: params.bytes,
    blobUrl: params.blobUrl,
    diskPath: params.diskPath,
    uploadedAt: new Date().toISOString(),
  });
  lmsStore.lessonAssetMap.set(params.lessonId, params.assetId);

  const course = lmsStore.courses.find((c) => c.id === params.courseId);
  const lesson = course?.lessons.find((l) => l.id === params.lessonId);
  if (lesson) lesson.videoStatus = "READY";
  await saveFallbackState();

  if (isDatabaseConfigured()) {
    try {
      await getPrisma().videoAsset.upsert({
        where: { lessonId: params.lessonId },
        update: {
          provider: "crr-native",
          providerAssetId: params.assetId,
          playbackId: params.pathname ?? params.assetId,
          blobUrl: params.blobUrl ?? null,
          status: "READY",
        },
        create: {
          id: `va_${crypto.randomBytes(4).toString("hex")}`,
          lessonId: params.lessonId,
          provider: "crr-native",
          providerAssetId: params.assetId,
          playbackId: params.pathname ?? params.assetId,
          blobUrl: params.blobUrl ?? null,
          status: "READY",
        },
      });
    } catch {
      // Non-blocking if synthetic lesson ID doesn't exist in DB yet
    }
  }
}
