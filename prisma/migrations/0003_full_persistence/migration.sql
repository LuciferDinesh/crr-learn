-- Full persistence tables & columns for CRR Learn production
ALTER TABLE "VideoAsset" ADD COLUMN IF NOT EXISTS "blobUrl" TEXT;
ALTER TABLE "Question" ADD COLUMN IF NOT EXISTS "correctText" TEXT;
ALTER TABLE "DiscussionThread" ADD COLUMN IF NOT EXISTS "authorName" TEXT NOT NULL DEFAULT 'CRR Learner';
ALTER TABLE "DiscussionThread" ADD COLUMN IF NOT EXISTS "reply" TEXT;

CREATE TABLE IF NOT EXISTS "LearnerNote" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "lessonId" TEXT NOT NULL,
  "timestampLabel" TEXT NOT NULL,
  "content" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LearnerNote_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "LearnerNote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "LearnerNote_userId_lessonId_idx" ON "LearnerNote"("userId", "lessonId");

CREATE TABLE IF NOT EXISTS "PlatformSetting" (
  "id" TEXT NOT NULL DEFAULT 'singleton',
  "requireAdminApproval" BOOLEAN NOT NULL DEFAULT true,
  "videoProvider" TEXT NOT NULL DEFAULT 'CRR Native Stream',
  "signedPlaybackTtlMinutes" INTEGER NOT NULL DEFAULT 15,
  "retentionAcademicYears" INTEGER NOT NULL DEFAULT 5,
  "certificateSignatory" TEXT NOT NULL DEFAULT 'Principal & HOD, Sir C. R. Reddy College of Engineering',
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PlatformSetting_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "PasswordResetToken" (
  "token" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "usedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PasswordResetToken_pkey" PRIMARY KEY ("token"),
  CONSTRAINT "PasswordResetToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "PasswordResetToken_userId_idx" ON "PasswordResetToken"("userId");
