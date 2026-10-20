-- Login lockout (applied to production and preview-testing on 2026-10-20)
-- Additive and safe: old code simply ignores these columns.
ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "failedLoginCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "lockedUntil" TIMESTAMP(3);
