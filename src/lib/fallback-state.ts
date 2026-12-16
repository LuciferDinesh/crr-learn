import { get as getBlob, put as putBlob } from "@vercel/blob";
import type { CRRCourse, CRRDepartment } from "@/data/crr-demo-store";
import { isDatabaseConfigured } from "./db";
import {
  lmsStore,
  registerClassSection,
  type AnnouncementRecord,
  type AssignmentRecord,
  type AssignmentSubmissionRecord,
  type DiscussionRecord,
  type LearnerNoteRecord,
  type ManagedUserRecord,
  type NativeMediaRecord,
  type NotificationRecord,
  type PlatformSettingsRecord,
  type QuizAttemptRecord,
  type QuizQuestionRecord,
  type QuizRecord,
} from "./lms-service";
import { exportRevokedSessionIds, mergeRevokedSessionIds } from "./session";

const FALLBACK_STATE_BLOB_KEY = "_system/crr-learn-state.json";
const HYDRATE_TTL_MS = 1500;

interface FallbackStateSnapshot {
  version: 1;
  updatedAt: number;
  users: ManagedUserRecord[];
  enrollments: Array<[string, string[]]>;
  lessonProgress: Array<[string, { positionSeconds: number; completed: boolean }]>;
  departments: CRRDepartment[];
  categories: Array<{ id: string; slug: string; name: string }>;
  courses: CRRCourse[];
  questionBank: QuizQuestionRecord[];
  quizzes: QuizRecord[];
  quizAttempts: QuizAttemptRecord[];
  assignments: AssignmentRecord[];
  submissions: AssignmentSubmissionRecord[];
  certificates: typeof lmsStore.certificates;
  notes: LearnerNoteRecord[];
  discussions: DiscussionRecord[];
  announcements: AnnouncementRecord[];
  notifications: NotificationRecord[];
  settings: PlatformSettingsRecord;
  lessonAssetMap: Array<[string, string]>;
  nativeMedia: Array<[string, Omit<NativeMediaRecord, "bytes" | "diskPath">]>;
  revokedSessionIds: string[];
  sections?: string[];
}

const syncRuntime = globalThis as unknown as {
  __crrFallbackLastLoadedAt?: number;
  __crrFallbackLoadPromise?: Promise<void> | null;
};

/**
 * Returns true when Postgres is unconfigured and private Vercel Blob storage is available
 * for cross-instance fallback persistence in production.
 */
export function isBlobFallbackEnabled(): boolean {
  if (process.env.NODE_ENV === "test" && process.env.CRR_ENABLE_BLOB_FALLBACK_IN_TEST !== "1") {
    return false;
  }
  return !isDatabaseConfigured() && Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

function buildSnapshot(): FallbackStateSnapshot {
  return {
    version: 1,
    updatedAt: Date.now(),
    users: lmsStore.users,
    enrollments: [...lmsStore.enrollments.entries()].map(([uid, set]) => [uid, [...set]]),
    lessonProgress: [...lmsStore.lessonProgress.entries()],
    departments: lmsStore.departments,
    categories: lmsStore.categories,
    courses: lmsStore.courses,
    questionBank: lmsStore.questionBank,
    quizzes: lmsStore.quizzes,
    quizAttempts: lmsStore.quizAttempts,
    assignments: lmsStore.assignments,
    submissions: lmsStore.submissions,
    certificates: lmsStore.certificates,
    notes: lmsStore.notes,
    discussions: lmsStore.discussions,
    announcements: lmsStore.announcements,
    notifications: lmsStore.notifications,
    settings: lmsStore.settings,
    lessonAssetMap: [...lmsStore.lessonAssetMap.entries()],
    nativeMedia: [...lmsStore.nativeMedia.entries()].map(([assetId, media]) => [
      assetId,
      {
        assetId: media.assetId,
        lessonId: media.lessonId,
        courseId: media.courseId,
        fileName: media.fileName,
        mimeType: media.mimeType,
        sizeBytes: media.sizeBytes,
        blobUrl: media.blobUrl,
        uploadedAt: media.uploadedAt,
      },
    ]),
    revokedSessionIds: exportRevokedSessionIds(),
    sections: lmsStore.sections,
  };
}

function applySnapshot(snapshot: FallbackStateSnapshot): void {
  if (Array.isArray(snapshot.users) && snapshot.users.length > 0) {
    lmsStore.users = snapshot.users.map((u) => {
      if ((u.id === "user-student-1" || u.id === "user-student-2") && !u.classSection) {
        return { ...u, classSection: "III B.Tech CSE - A" };
      }
      return u;
    });
  }
  if (Array.isArray(snapshot.sections)) {
    for (const s of snapshot.sections) registerClassSection(s);
  }
  for (const u of lmsStore.users) {
    if (u.classSection) registerClassSection(u.classSection);
  }
  if (Array.isArray(snapshot.enrollments)) {
    lmsStore.enrollments = new Map(
      snapshot.enrollments.map(([uid, ids]) => [uid, new Set(ids)]),
    );
  }
  if (Array.isArray(snapshot.lessonProgress)) {
    lmsStore.lessonProgress = new Map(snapshot.lessonProgress);
  }
  if (Array.isArray(snapshot.departments) && snapshot.departments.length > 0) {
    lmsStore.departments = snapshot.departments;
  }
  if (Array.isArray(snapshot.categories) && snapshot.categories.length > 0) {
    lmsStore.categories = snapshot.categories;
  }
  if (Array.isArray(snapshot.courses) && snapshot.courses.length > 0) {
    lmsStore.courses = snapshot.courses;
  }
  if (Array.isArray(snapshot.questionBank)) lmsStore.questionBank = snapshot.questionBank;
  if (Array.isArray(snapshot.quizzes)) lmsStore.quizzes = snapshot.quizzes;
  if (Array.isArray(snapshot.quizAttempts)) lmsStore.quizAttempts = snapshot.quizAttempts;
  if (Array.isArray(snapshot.assignments)) lmsStore.assignments = snapshot.assignments;
  if (Array.isArray(snapshot.submissions)) lmsStore.submissions = snapshot.submissions;
  if (Array.isArray(snapshot.certificates)) lmsStore.certificates = snapshot.certificates;
  if (Array.isArray(snapshot.notes)) lmsStore.notes = snapshot.notes;
  if (Array.isArray(snapshot.discussions)) lmsStore.discussions = snapshot.discussions;
  if (Array.isArray(snapshot.announcements)) lmsStore.announcements = snapshot.announcements;
  if (Array.isArray(snapshot.notifications)) lmsStore.notifications = snapshot.notifications;
  if (snapshot.settings) lmsStore.settings = snapshot.settings;
  if (Array.isArray(snapshot.lessonAssetMap)) {
    lmsStore.lessonAssetMap = new Map(snapshot.lessonAssetMap);
  }
  if (Array.isArray(snapshot.nativeMedia)) {
    for (const [assetId, meta] of snapshot.nativeMedia) {
      const existing = lmsStore.nativeMedia.get(assetId);
      lmsStore.nativeMedia.set(assetId, {
        ...meta,
        bytes: existing?.bytes,
        diskPath: existing?.diskPath,
      });
    }
  }
  if (Array.isArray(snapshot.revokedSessionIds)) {
    mergeRevokedSessionIds(snapshot.revokedSessionIds);
  }
}

/**
 * Hydrates `lmsStore` from private Vercel Blob state so separate serverless instances
 * share created/updated users, credentials, enrollments, and LMS records.
 */
export async function ensureFallbackStateLoaded(force = false): Promise<void> {
  if (!isBlobFallbackEnabled()) return;

  const now = Date.now();
  if (!force && syncRuntime.__crrFallbackLastLoadedAt && now - syncRuntime.__crrFallbackLastLoadedAt < HYDRATE_TTL_MS) {
    return;
  }

  if (syncRuntime.__crrFallbackLoadPromise) {
    await syncRuntime.__crrFallbackLoadPromise;
    return;
  }

  syncRuntime.__crrFallbackLoadPromise = (async () => {
    try {
      const result = await getBlob(FALLBACK_STATE_BLOB_KEY, {
        access: "private",
        useCache: false,
      });
      if (!result || result.statusCode !== 200 || !result.stream) return;
      const raw = await new Response(result.stream).text();
      if (!raw) return;
      const parsed = JSON.parse(raw) as FallbackStateSnapshot;
      if (parsed?.version === 1) {
        applySnapshot(parsed);
      }
      syncRuntime.__crrFallbackLastLoadedAt = Date.now();
    } catch {
      // First boot before any snapshot exists or transient Blob read failure
    } finally {
      syncRuntime.__crrFallbackLoadPromise = null;
    }
  })();

  await syncRuntime.__crrFallbackLoadPromise;
}

/**
 * Persists the current `lmsStore` snapshot to private Vercel Blob when Postgres is unconfigured.
 */
export async function saveFallbackState(): Promise<void> {
  if (!isBlobFallbackEnabled()) return;
  try {
    const payload = JSON.stringify(buildSnapshot());
    await putBlob(FALLBACK_STATE_BLOB_KEY, payload, {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: "application/json",
    });
    syncRuntime.__crrFallbackLastLoadedAt = Date.now();
  } catch {
    // Non-blocking safeguard so transient Blob errors do not crash user flows
  }
}
