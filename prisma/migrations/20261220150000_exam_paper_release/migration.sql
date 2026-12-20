-- Exam paper release: teachers may open a paper's questions only after the administrator publishes it.
-- A row in "ExamPaperRelease" means the paper (exam + class + subject) is published to its teachers.
-- Additive only. Papers of exams that are already published are released here so nothing changes for them today.
CREATE TABLE "ExamPaperRelease" (
  "id" TEXT NOT NULL,
  "examId" TEXT NOT NULL,
  "classId" TEXT NOT NULL,
  "subjectId" TEXT NOT NULL,
  "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "publishedById" TEXT,
  CONSTRAINT "ExamPaperRelease_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ExamPaperRelease_examId_fkey" FOREIGN KEY ("examId") REFERENCES "Exam"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ExamPaperRelease_classId_fkey" FOREIGN KEY ("classId") REFERENCES "Class"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ExamPaperRelease_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "ExamPaperRelease_examId_classId_subjectId_key" ON "ExamPaperRelease"("examId", "classId", "subjectId");
CREATE INDEX "ExamPaperRelease_subjectId_idx" ON "ExamPaperRelease"("subjectId");

INSERT INTO "ExamPaperRelease" ("id", "examId", "classId", "subjectId")
SELECT 'rel_' || md5(q."examId" || ':' || q."classId" || ':' || q."subjectId"), q."examId", q."classId", q."subjectId"
FROM (
  SELECT DISTINCT eq."examId", eq."classId", eq."subjectId"
  FROM "ExamQuestion" eq
  JOIN "Exam" e ON e."id" = eq."examId"
  WHERE e."isPublished" = true
) q;
