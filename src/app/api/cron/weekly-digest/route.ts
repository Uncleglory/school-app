import { NextResponse } from "next/server";
import { sendWeeklyDigest } from "@/lib/digest";

// Called every Friday by Vercel Cron (see vercel.json). Vercel sends "Authorization: Bearer <CRON_SECRET>".
// Without CRON_SECRET set, or with the wrong secret, nothing is sent.
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const result = await sendWeeklyDigest();
  return NextResponse.json(result);
}
