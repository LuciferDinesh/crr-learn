-- CRR Learn Initial PostgreSQL Migration (Documented Baseline)
-- Aligns with prisma/schema.prisma; explicitly excludes attendance and timetable tables.

CREATE TYPE "RoleType" AS ENUM ('STUDENT', 'TEACHER', 'COORDINATOR', 'COLLEGE_ADMIN', 'SUPER_ADMIN');
CREATE TYPE "CourseStatus" AS ENUM ('DRAFT', 'IN_REVIEW', 'CHANGES_REQUESTED', 'PUBLISHED', 'ARCHIVED');
CREATE TYPE "LessonType" AS ENUM ('VIDEO', 'ARTICLE', 'RESOURCE', 'QUIZ', 'ASSIGNMENT');
CREATE TYPE "VideoAssetStatus" AS ENUM ('UPLOAD_PENDING', 'PROCESSING', 'READY', 'FAILED', 'DELETED');
CREATE TYPE "EnrollmentType" AS ENUM ('SELF', 'MANDATORY');

CREATE TABLE "Department" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "code" TEXT NOT NULL UNIQUE,
  "name" TEXT NOT NULL,
  "nbaStatus" BOOLEAN NOT NULL DEFAULT false,
  "regulation" TEXT NOT NULL DEFAULT 'JNTUK R23',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "User" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "email" TEXT NOT NULL UNIQUE,
  "fullName" TEXT NOT NULL,
  "rollOrEmpId" TEXT UNIQUE,
  "departmentId" TEXT REFERENCES "Department"("id") ON DELETE SET NULL,
  "mfaEnabled" BOOLEAN NOT NULL DEFAULT false,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "User_departmentId_idx" ON "User"("departmentId");

CREATE TABLE "UserRole" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "role" "RoleType" NOT NULL,
  "departmentId" TEXT,
  "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("userId", "role", "departmentId")
);

CREATE TABLE "Course" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "code" TEXT NOT NULL UNIQUE,
  "title" TEXT NOT NULL,
  "subtitle" TEXT,
  "description" TEXT NOT NULL,
  "outcomes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "prerequisites" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "level" TEXT NOT NULL DEFAULT 'Intermediate',
  "language" TEXT NOT NULL DEFAULT 'English',
  "status" "CourseStatus" NOT NULL DEFAULT 'DRAFT',
  "reviewNote" TEXT,
  "departmentId" TEXT NOT NULL REFERENCES "Department"("id") ON DELETE RESTRICT,
  "publishedAt" TIMESTAMP(3),
  "archivedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "Course_status_departmentId_idx" ON "Course"("status", "departmentId");

CREATE TABLE "VideoWebhookEvent" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "provider" TEXT NOT NULL,
  "eventId" TEXT NOT NULL UNIQUE,
  "eventType" TEXT NOT NULL,
  "processedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "AuditEvent" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "actorId" TEXT REFERENCES "User"("id") ON DELETE SET NULL,
  "action" TEXT NOT NULL,
  "resource" TEXT NOT NULL,
  "resourceId" TEXT,
  "outcome" TEXT NOT NULL,
  "requestId" TEXT NOT NULL,
  "metaJson" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "AuditEvent_action_createdAt_idx" ON "AuditEvent"("action", "createdAt");
