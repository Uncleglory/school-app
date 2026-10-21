-- Apply this once to the production PostgreSQL database before deploying
-- the student ID card / first-login password-change feature.
ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "mustChangePassword" BOOLEAN NOT NULL DEFAULT false;
