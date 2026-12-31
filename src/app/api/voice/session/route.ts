import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { signVoiceSession, VOICE_SESSION_ROLES } from "@/lib/voice-agent-token";

export const dynamic = "force-dynamic";

// Called by the dashboard when a logged-in person taps the voice button.
// It returns a signed link to the selected ElevenLabs agent and a 30-minute
// per-user pass that the agent sends back on every tool call.
export async function POST() {
  const requestId = randomUUID();
  const log = (stage: string, details: Record<string, unknown> = {}) =>
    console.info("[voice-diagnostic]", { requestId, stage, ...details });
  log("request_received", { vercelEnv: process.env.VERCEL_ENV ?? "unknown" });
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    log("auth_missing");
    return NextResponse.json({ error: "Please log in first.", requestId }, { status: 401 });
  }

  const elevenLabsKey = process.env.ELEVENLABS_API_KEY;
  const agentId = process.env.ELEVENLABS_AGENT_ID;
  if (!elevenLabsKey || !agentId) {
    log("environment_missing", { hasApiKey: Boolean(elevenLabsKey), hasAgentId: Boolean(agentId) });
    return NextResponse.json(
      { error: "The voice assistant is not set up yet.", requestId },
      { status: 503 }
    );
  }

  // Use the role stored now, not the one saved in the login cookie.
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, isActive: true },
  });
  if (!user || !user.isActive) {
    log("user_inactive_or_missing");
    return NextResponse.json({ error: "This account is not active.", requestId }, { status: 403 });
  }
  if (!(VOICE_SESSION_ROLES as readonly string[]).includes(user.role)) {
    log("role_denied", { role: user.role });
    return NextResponse.json(
      { error: "Your role cannot use the voice assistant.", requestId },
      { status: 403 }
    );
  }

  let signedUrl: string | undefined;
  try {
    const signedUrlParams = new URLSearchParams({ agent_id: agentId });
    // Preview deployments use the isolated staging agent branch. Production
    // deliberately omits branch_id and continues to use the live agent branch.
    const isPreview = process.env.VERCEL_ENV === "preview";
    const stagingBranchId = isPreview
      ? process.env.ELEVENLABS_AGENT_BRANCH_ID
      : undefined;
    if (isPreview && !stagingBranchId) {
      log("preview_branch_missing");
      return NextResponse.json(
        { error: "The staging voice assistant is not configured for this preview.", requestId },
        { status: 503 }
      );
    }
    if (stagingBranchId) signedUrlParams.set("branch_id", stagingBranchId);
    // The branch_id selects the isolated preview agent configuration. Do not
    // request an ElevenLabs environment named "staging" unless one has been
    // provisioned separately in the ElevenLabs workspace.

    log("signed_url_request_started", { hasBranchId: Boolean(stagingBranchId) });
    const response = await fetch(
      `https://api.elevenlabs.io/v1/convai/conversation/get-signed-url?${signedUrlParams.toString()}`,
      { headers: { "xi-api-key": elevenLabsKey }, cache: "no-store" }
    );
    if (!response.ok) {
      log("signed_url_request_rejected", { httpStatus: response.status });
      return NextResponse.json(
        { error: "Could not reach the voice service. Try again shortly.", requestId },
        { status: 502 }
      );
    }
    const body = (await response.json()) as { signed_url?: string };
    signedUrl = body.signed_url;
    log("signed_url_response_received", { hasSignedUrl: Boolean(signedUrl), httpStatus: response.status });
  } catch (error) {
    log("signed_url_request_exception", { errorName: error instanceof Error ? error.name : "unknown" });
    return NextResponse.json(
      { error: "Could not reach the voice service. Try again shortly." },
      { status: 502 }
    );
  }

  if (!signedUrl) {
    return NextResponse.json(
      { error: "The voice service gave an unexpected answer.", requestId },
      { status: 502 }
    );
  }

  try {
    const sessionToken = signVoiceSession({ id: user.id, role: user.role });
    log("session_ready", { tokenCreated: Boolean(sessionToken) });
    return NextResponse.json({ signedUrl, sessionToken, requestId, expiresInSeconds: 30 * 60 });
  } catch (error) {
    log("session_token_signing_failed", { errorName: error instanceof Error ? error.name : "unknown" });
    return NextResponse.json(
      { error: "The voice session could not be secured. Please contact the administrator.", requestId },
      { status: 503 }
    );
  }
}
