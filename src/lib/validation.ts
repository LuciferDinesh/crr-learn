import { z } from "zod";
import { lmsStore } from "./lms-service";
import { isStrongPassword } from "./security";

const DEFAULT_DEPT_CODES = [
  "CSE",
  "CSM",
  "CAD",
  "CSC",
  "IT",
  "ECE",
  "EEE",
  "MEC",
  "CIV",
  "FED",
  "MBA",
];

export const deptCodeEnum = z
  .string()
  .trim()
  .transform((v) => v.toUpperCase())
  .refine(
    (code) =>
      DEFAULT_DEPT_CODES.includes(code) ||
      lmsStore.departments.some((d) => d.code.toUpperCase() === code),
    { message: "Unknown CRR department code" },
  );

export const createCourseSchema = z.object({
  code: z
    .string()
    .trim()
    .min(3)
    .max(20)
    .regex(/^[A-Z0-9-]+$/, "Course code must be uppercase alphanumeric"),
  title: z.string().trim().min(5).max(160),
  subtitle: z.string().trim().max(240).optional(),
  description: z.string().trim().min(20).max(4000),
  departmentCode: deptCodeEnum,
  semester: z.string().trim().min(2).max(20).default("Sem V"),
  level: z.enum(["Beginner", "Intermediate", "Advanced"]).default("Intermediate"),
});

export const updateCourseSchema = z.object({
  courseId: z.string().min(1),
  action: z.literal("UPDATE").optional(),
  title: z.string().trim().min(3).max(160).optional(),
  subtitle: z.string().trim().max(240).optional(),
  description: z.string().trim().min(10).max(4000).optional(),
  departmentCode: deptCodeEnum.optional(),
  semester: z.string().trim().min(2).max(20).optional(),
  level: z.enum(["Beginner", "Intermediate", "Advanced"]).optional(),
  outcomes: z.array(z.string().trim().min(2).max(300)).max(20).optional(),
  prerequisites: z.array(z.string().trim().min(2).max(300)).max(20).optional(),
});

export const createLessonSchema = z.object({
  sectionTitle: z.string().trim().min(2).max(120),
  title: z.string().trim().min(2).max(160),
  type: z.enum(["VIDEO", "ARTICLE", "RESOURCE", "QUIZ", "ASSIGNMENT"]),
  duration: z.string().trim().min(1).max(40).default("15:00"),
  isPreview: z.boolean().default(false),
  textContent: z.string().max(200_000).optional(),
  resourceName: z.string().trim().max(200).optional(),
});

export const uploadAuthorizationSchema = z.object({
  courseId: z.string().min(1),
  lessonId: z.string().min(1),
  fileName: z.string().trim().min(3).max(200),
  fileSizeBytes: z.number().int().positive().max(4 * 1024 * 1024 * 1024),
  mimeType: z.enum(["video/mp4", "video/quicktime", "video/webm"]),
});

export const playbackAuthorizationSchema = z.object({
  courseId: z.string().min(1),
  lessonId: z.string().min(1),
});

export const lessonProgressSchema = z.object({
  courseId: z.string().min(1),
  positionSeconds: z.number().int().min(0).max(86400),
  completed: z.boolean().optional(),
});

export const courseReviewSchema = z.object({
  courseId: z.string().min(1),
  decision: z.enum(["APPROVE", "REQUEST_CHANGES", "REJECT"]),
  reason: z.string().trim().min(5).max(1000),
});

export const quizSubmitSchema = z.object({
  attemptId: z.string().min(1),
  answers: z
    .array(
      z.object({
        questionId: z.string().min(1),
        selectedOptionIds: z.array(z.string()).max(10).optional(),
        shortText: z.string().max(4000).optional(),
      }),
    )
    .max(200),
});

export const assignmentSubmitSchema = z.object({
  courseId: z.string().min(1),
  fileName: z.string().trim().min(3).max(200),
  fileSizeBytes: z.number().int().positive().max(25 * 1024 * 1024),
});

export const assignmentGradeSchema = z.object({
  submissionId: z.string().min(1),
  score: z.number().int().min(0).max(100),
  feedback: z.string().trim().min(3).max(2000),
});

export const adminUserRoleSchema = z.object({
  userId: z.string().min(1),
  role: z.enum(["STUDENT", "TEACHER", "COORDINATOR", "COLLEGE_ADMIN"]),
  departmentCode: deptCodeEnum,
});

export const adminUserUpdateSchema = z
  .object({
    userId: z.string().min(1),
    fullName: z.string().trim().min(2).max(120).optional(),
    email: z.string().trim().email().optional(),
    rollOrEmpId: z.string().trim().min(2).max(30).optional(),
    role: z.enum(["STUDENT", "TEACHER", "COORDINATOR", "COLLEGE_ADMIN"]).optional(),
    departmentCode: deptCodeEnum.optional(),
    classSection: z.string().trim().max(60).optional(),
    newPassword: z
      .string()
      .min(8, "Password must be at least 8 characters")
      .max(128)
      .refine(isStrongPassword, "Password must include letters and at least one number or symbol")
      .optional(),
  })
  .refine(
    (val) =>
      val.fullName !== undefined ||
      val.email !== undefined ||
      val.rollOrEmpId !== undefined ||
      val.role !== undefined ||
      val.departmentCode !== undefined ||
      val.classSection !== undefined ||
      val.newPassword !== undefined,
    { message: "Provide at least one field to update" },
  );

export const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(4).max(128),
});

export const createQuestionSchema = z.object({
  courseId: z.string().min(1),
  prompt: z.string().trim().min(5).max(1000),
  type: z.enum(["SINGLE_MCQ", "MULTI_SELECT", "TRUE_FALSE", "SHORT_ANSWER", "DESCRIPTIVE"]),
  marks: z.number().int().min(1).max(50).default(2),
  options: z.array(z.object({ id: z.string().min(1), label: z.string().min(1) })).max(8).default([]),
  correctOptionIds: z.array(z.string()).max(8).default([]),
  correctText: z.string().max(500).optional(),
  explanation: z.string().max(1000).default("Reviewed by course faculty."),
});

export const createQuizSchema = z.object({
  courseId: z.string().min(1),
  title: z.string().trim().min(3).max(160),
  durationMin: z.number().int().min(1).max(180).default(20),
  maxAttempts: z.number().int().min(1).max(10).default(2),
  passPercent: z.number().int().min(1).max(100).default(60),
  shuffle: z.boolean().default(true),
  releaseResults: z.boolean().default(true),
});

export const createAssignmentSchema = z.object({
  courseId: z.string().min(1),
  title: z.string().trim().min(3).max(160),
  instructions: z.string().trim().min(10).max(3000),
  maxMarks: z.number().int().min(1).max(100).default(25),
  maxSizeMb: z.number().int().min(1).max(100).default(25),
  dueAt: z.string().trim().min(3).max(80),
  latePolicy: z.string().trim().max(200).default("10% penalty/day up to 48 hrs"),
});
