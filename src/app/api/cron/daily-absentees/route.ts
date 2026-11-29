import { NextResponse } from "next/server";
import { sendDailyAbsenteeReport } from "@/lib/absence-report";

// Called every school day at 2pm Lagos by Vercel Cron (see vercel.json). Same CRON_SECRET protection as the weekly summary.
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json(await sendDailyAbsenteeReport());
}
