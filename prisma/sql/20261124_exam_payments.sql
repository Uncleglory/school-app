-- External exam payments (WAEC, NECO, JSS3/BECE, Primary Leaving). Additive only.
DO $$ BEGIN
  CREATE TYPE "ExamBody" AS ENUM ('WAEC', 'NECO', 'BECE', 'PRIMARY');
EXCEPTION WHEN duplicate_object THEN NULL;
END $;

ALTER TYPE "ExamBody" ADD VALUE IF NOT EXISTS 'NAPPS';

CREATE TABLE IF NOT EXISTS "ExamRegistration" (
  "id" TEXT NOT NULL,
  "exam" "ExamBody" NOT NULL,
  "examYear" TEXT NOT NULL,
  "studentId" TEXT,
  "candidateName" TEXT NOT NULL,
  "className" TEXT,
  "examNumber" TEXT,
  "amountDue" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "paid1" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "paid1At" TIMESTAMP(3),
  "paid2" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "paid2At" TIMESTAMP(3),
  "paid3" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "paid3At" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ExamRegistration_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ExamRegistration_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "ExamRegistration_exam_examYear_studentId_key" ON "ExamRegistration"("exam", "examYear", "studentId");
CREATE INDEX IF NOT EXISTS "ExamRegistration_exam_examYear_idx" ON "ExamRegistration"("exam", "examYear");
