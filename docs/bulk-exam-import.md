# Bulk examination import

The administrator-only importer is available at `/dashboard/exams/bulk-import`. It accepts one JSON package (maximum 5 MB and 3,000 questions) containing multiple class/subject papers. Use the downloadable template at `/templates/bulk-exam-import-template.json`.

## Package format

- `version` must be `1`.
- `papers` is an array. Each paper has `class`, `subject`, `objective`, and `theory`.
- Every objective item has `question`, options `A` through `D`, and `answer` (`A`, `B`, `C`, or `D`). `marks` is optional and defaults to 1.
- Every theory item has `question`; `markingGuide` and `marks` are optional. Theory marks default to 15.
- Class and subject names must match records in the app.

## Safeguards

- Only ADMIN and MANAGER can preview, import, and view import history.
- Published exams are blocked.
- Validation and preview happen before any write.
- Existing class/subject papers are skipped; they are never replaced or deleted.
- The exact same package cannot be imported twice into the same exam.
- All new papers and the import audit record are saved in one transaction.
- A failed transaction leaves the database unchanged.
- Primary 1-6, JSS 1-3, and SS 1-3 count conventions (20/25/30 objectives and 5 theory) are warnings, not hard limits.
- Theory marking guides are stored separately from question text and are shown only in the staff question-management view.

## Database migration

The SQL is also stored at `prisma/sql/20261031_bulk_exam_import.sql` in the repository convention. It adds a nullable `ExamQuestion.markingGuide` column and an `ExamImportBatch` audit table. It is additive and does not alter or delete existing exam records. Apply it to both Neon `production` and `preview-testing` branches before merging/deploying the application version that uses the new Prisma fields.

## Replacing existing papers

Replacement is handled by the separate administrator-only `replaceBulkExamImport` action. It is intentionally separate from `saveBulkExamImport`, which remains append-only. The replacement action operates only on the selected unpublished examination and the exact class/subject pairs included in the validated package. It checks that the targeted row counts have not changed since preview, deletes and recreates those question rows in one serializable transaction, and records the import batch. It does not delete the parent examination or touch results, students, staff, fees, classes, subjects, or papers not listed in the package.

A dedicated UI preview and explicit confirmation step, plus automated tests for replacement scope, concurrency, published-exam rejection, duplicate batches and transaction rollback, are required before enabling this action in production.
