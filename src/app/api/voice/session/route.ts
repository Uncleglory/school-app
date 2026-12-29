import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { signVoiceSession, VOICE_SESSION_ROLES } from "@/lib/voice-agent-token";

export const dynamic = "force-dynamic";

// Called by the dashboard when a logged-in person taps the voice button.
// It returns a signed link to the selected ElevenLabs agent and a 30-minute
// per-user pass that the agent sends back on every tool call.
export async function POST() {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json({ error: "Please log in first." }, { status: 401 });
  }

  const elevenLabsKey = process.env.ELEVENLABS_API_KEY;
  const agentId = process.env.ELEVENLABS_AGENT_ID;
  if (!elevenLabsKey || !agentId) {
    return NextResponse.json(
      { error: "The voice assistant is not set up yet." },
      { status: 503 }
    );
  }

  // Use the role stored now, not the one saved in the login cookie.
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, isActive: true },
  });
  if (!user || !user.isActive) {
    return NextResponse.json({ error: "This account is not active." }, { status: 403 });
  }
  if (!(VOICE_SESSION_ROLES as readonly string[]).includes(user.role)) {
    return NextResponse.json(
      { error: "Your role cannot use the voice assistant." },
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
      return NextResponse.json(
        { error: "The staging voice assistant is not configured for this preview." },
        { status: 503 }
      );
    }
    if (stagingBranchId) signedUrlParams.set("branch_id", stagingBranchId);
    // The branch_id selects the isolated preview agent configuration. Do not
    // request an ElevenLabs environment named "staging" unless one has been
    // provisioned separately in the ElevenLabs workspace.

    const response = await fetch(
      `https://api.elevenlabs.io/v1/convai/conversation/get-signed-url?${signedUrlParams.toString()}`,
      { headers: { "xi-api-key": elevenLabsKey }, cache: "no-store" }
    );
    if (!response.ok) {
      console.error("[voice] signed url request failed:", response.status);
      return NextResponse.json(
        { error: "Could not reach the voice service. Try again shortly." },
        { status: 502 }
      );
    }
    const body = (await response.json()) as { signed_url?: string };
    signedUrl = body.signed_url;
  } catch (error) {
    console.error("[voice] signed url request error:", error);
    return NextResponse.json(
      { error: "Could not reach the voice service. Try again shortly." },
      { status: 502 }
    );
  }

  if (!signedUrl) {
    return NextResponse.json(
      { error: "The voice service gave an unexpected answer." },
      { status: 502 }
    );
  }

  return NextResponse.json({
    signedUrl,
    sessionToken: signVoiceSession({ id: user.id, role: user.role }),
    expiresInSeconds: 30 * 60,
  });
}
