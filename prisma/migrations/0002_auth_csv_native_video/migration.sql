-- Add scrypt password hash column on User for CSV-provisioned & credential logins
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "passwordHash" TEXT;
