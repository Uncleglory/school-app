import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { canUseVoiceAssistant } from "@/lib/voice-roles";
import {
  signVoiceSession,
  VOICE_SESSION_TTL_SECONDS,
} from "@/lib/voice-agent-token";

export const dynamic = "force-dynamic";

// The mic widget calls this when a signed-in person taps the microphone.
// It hands back:
//  - a pass (sessionToken) that proves WHO is talking. The agent sends it back
//    on every tool call, and the /api/voice routes check it, and
//  - a one-time signed link that lets the browser start a conversation with the
//    agent. The agent is set to "require sign-in", so without this link nobody
//    can start a conversation, even if they find the agent's ID.
//
// /api is skipped by the sign-in middleware, so this route checks the login itself.

function reply(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST() {
  const session = await auth();
  if (!session?.user?.id) {
    return reply({ error: "Please sign in first." }, 401);
  }
  if (session.user.mustChangePassword) {
    return reply({ error: "Please change your password first." }, 403);
  }

  // Use the role and active flag stored now, not the ones in the login cookie.
  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, role: true, isActive: true },
  });
  if (!user || !user.isActive) {
    return reply({ error: "This account is not active." }, 403);
  }
  if (!canUseVoiceAssistant(user.role)) {
    return reply(
      { error: "The voice assistant is not available for your role." },
      403
    );
  }

  const apiKey = process.env.ELEVENLABS_API_KEY;
  const agentId = process.env.ELEVENLABS_AGENT_ID;
  if (!apiKey || !agentId || !process.env.AUTH_SECRET) {
    return reply({ error: "The voice assistant is not set up yet." }, 503);
  }

  let signedUrl: string | undefined;
  try {
    const res = await fetch(
      `https://api.elevenlabs.io/v1/convai/conversation/get-signed-url?agent_id=${encodeURIComponent(agentId)}`,
      { headers: { "xi-api-key": apiKey }, cache: "no-store" }
    );
    if (!res.ok) {
      // Log the status only. Never log the key or the response headers.
      console.error("[voice] signed link request failed", res.status);
      return reply(
        { error: "The voice assistant is unavailable right now. Try again shortly." },
        502
      );
    }
    const data = (await res.json()) as { signed_url?: string };
    signedUrl = data.signed_url;
  } catch (error) {
    console.error("[voice] signed link request error", error);
    return reply(
      { error: "The voice assistant is unavailable right now. Try again shortly." },
      502
    );
  }

  if (!signedUrl) {
    return reply(
      { error: "The voice assistant is unavailable right now. Try again shortly." },
      502
    );
  }

  return reply({
    signedUrl,
    sessionToken: signVoiceSession({ id: user.id, role: user.role }),
    expiresInSeconds: VOICE_SESSION_TTL_SECONDS,
  });
}
