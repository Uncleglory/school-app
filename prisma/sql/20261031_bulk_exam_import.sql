ALTER TABLE "ExamQuestion" ADD COLUMN IF NOT EXISTS "markingGuide" TEXT;

CREATE TABLE IF NOT EXISTS "ExamImportBatch" (
  "id" TEXT NOT NULL,
  "examId" TEXT NOT NULL,
  "createdById" TEXT NOT NULL,
  "fileName" TEXT NOT NULL,
  "contentHash" TEXT NOT NULL,
  "totalPapers" INTEGER NOT NULL,
  "totalQuestions" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ExamImportBatch_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ExamImportBatch_examId_fkey" FOREIGN KEY ("examId") REFERENCES "Exam"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ExamImportBatch_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "ExamImportBatch_examId_contentHash_key" ON "ExamImportBatch"("examId", "contentHash");
CREATE INDEX IF NOT EXISTS "ExamImportBatch_examId_createdAt_idx" ON "ExamImportBatch"("examId", "createdAt");
