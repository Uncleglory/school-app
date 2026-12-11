CREATE TABLE "ReportCardEdit" (
  "id" TEXT NOT NULL,
  "termId" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "overallRemark" TEXT,
  "formTeacherComment" TEXT,
  "headTeacherRemark" TEXT,
  "nextTerm" TEXT,
  "present" INTEGER,
  "absent" INTEGER,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ReportCardEdit_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ReportCardEdit_termId_studentId_key" ON "ReportCardEdit"("termId", "studentId");
CREATE INDEX "ReportCardEdit_studentId_idx" ON "ReportCardEdit"("studentId");

ALTER TABLE "ReportCardEdit" ADD CONSTRAINT "ReportCardEdit_termId_fkey"
  FOREIGN KEY ("termId") REFERENCES "Term"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReportCardEdit" ADD CONSTRAINT "ReportCardEdit_studentId_fkey"
  FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
