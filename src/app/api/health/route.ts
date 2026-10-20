import { NextResponse } from "next/server";
import { db } from "@/lib/db";

// Public health check: https://YOUR-APP/api/health
// Tells you in one glance whether the app can reach its database and has the
// settings it must have. It never reveals any secret values - only whether
// they are present.
export const dynamic = "force-dynamic";

const REQUIRED_SETTINGS = ["DATABASE_URL", "AUTH_SECRET"] as const;

export async function GET() {
  const missing = REQUIRED_SETTINGS.filter((name) => !process.env[name]);

  let database: "ok" | "unreachable" | "not-configured" = "not-configured";
  if (process.env.DATABASE_URL) {
    try {
      await db.$queryRaw`SELECT 1`;
      database = "ok";
    } catch (error) {
      console.error("[health] database check failed", error);
      database = "unreachable";
    }
  }

  const healthy = missing.length === 0 && database === "ok";

  return NextResponse.json(
    {
      status: healthy ? "ok" : "degraded",
      database,
      missingSettings: missing,
      environment: process.env.VERCEL_ENV ?? "local",
      checkedAt: new Date().toISOString(),
    },
    { status: healthy ? 200 : 503, headers: { "Cache-Control": "no-store" } }
  );
}
