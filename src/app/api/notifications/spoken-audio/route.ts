import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";

export const dynamic = "force-dynamic";

const requestSchema = z.object({
  text: z.string().trim().min(1).max(1200),
});

// Existing Glory AI female voice: Osayuwamen (Nigerian English).
const GLORY_VOICE_ID = "yBdk8cfRpRRqBqnITP3I";

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Provide a valid alert message." }, { status: 400 });
  }

  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "Spoken audio is not configured." }, { status: 503 });
  }

  try {
    const response = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${GLORY_VOICE_ID}?output_format=mp3_44100_128`,
      {
        method: "POST",
        headers: {
          "xi-api-key": apiKey,
          "Content-Type": "application/json",
          Accept: "audio/mpeg",
        },
        body: JSON.stringify({
          text: parsed.data.text,
          model_id: "eleven_multilingual_v2",
          voice_settings: { stability: 0.55, similarity_boost: 0.8, style: 0.15, use_speaker_boost: true },
        }),
        cache: "no-store",
      },
    );

    if (!response.ok) {
      // Do not expose provider response bodies or credentials to the browser.
      console.error("[spoken-alert-audio] ElevenLabs request failed:", response.status);
      return NextResponse.json({ error: "Voice generation is temporarily unavailable." }, { status: 502 });
    }

    return new Response(response.body, {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "no-store, private",
        "Content-Disposition": 'inline; filename="glory-school-alert.mp3"',
      },
    });
  } catch (error) {
    console.error("[spoken-alert-audio] Request failed:", error);
    return NextResponse.json({ error: "Voice generation is temporarily unavailable." }, { status: 502 });
  }
}
