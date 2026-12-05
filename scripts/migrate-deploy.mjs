// Runs "prisma migrate deploy" before the Vercel build.
// Neon's pooled DATABASE_URL can stall migrations, so use the direct
// DATABASE_URL_UNPOOLED connection when Vercel provides it.
import { spawnSync } from "node:child_process";

// Only run on Vercel builds. Laptops and CI skip this step.
if (!process.env.VERCEL) {
  console.log("migrate-deploy: not a Vercel build, skipping.");
  process.exit(0);
}

const env = { ...process.env };
if (env.DATABASE_URL_UNPOOLED) env.DATABASE_URL = env.DATABASE_URL_UNPOOLED;

if (!env.DATABASE_URL) {
  console.error("migrate-deploy: no DATABASE_URL set, refusing to continue.");
  process.exit(1);
}

const result = spawnSync("npx", ["prisma", "migrate", "deploy"], { stdio: "inherit", env });
process.exit(result.status ?? 1);
