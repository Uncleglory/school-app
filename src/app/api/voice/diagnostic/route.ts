import { NextResponse } from "next/server";
import { auth } from "@/auth";

export const dynamic = "force-dynamic";

const ALLOWED_STAGES = new Set([
  "session_api_rejected",
  "browser_sdk_start_requested",
  "browser_mode_changed",
  "browser_sdk_error",
  "browser_sdk_disconnected",
  "browser_sdk_session_started",
  "browser_sdk_start_failed",
]);

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const requestId = typeof body.requestId === "string" ? body.requestId.slice(0, 80) : "missing";
    const stage = typeof body.stage === "string" ? body.stage : "unknown";
    const detail = typeof body.detail === "string" ? body.detail.slice(0, 240) : "";

    if (!ALLOWED_STAGES.has(stage)) {
      return NextResponse.json({ error: "Invalid diagnostic stage" }, { status: 400 });
    }

    // Never accept or log signed URLs, session tokens, microphone data, or transcripts.
    console.info("[voice-browser-diagnostic]", {
      requestId,
      stage,
      detail,
      userId: session.user.id,
      vercelEnv: process.env.VERCEL_ENV ?? "unknown",
    });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Invalid diagnostic event" }, { status: 400 });
  }
}
