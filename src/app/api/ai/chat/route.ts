import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAiProviderConfig, isAiProvider } from "@/lib/ai-gateway";
import { requireAiAdmin } from "@/lib/ai-gateway-auth";

export const dynamic = "force-dynamic";

const MessageSchema = z.object({
  role: z.enum(["system", "user", "assistant"]),
  content: z.string().min(1).max(30000),
});

const RequestSchema = z.object({
  provider: z.string(),
  model: z.string().min(1).max(200),
  messages: z.array(MessageSchema).min(1).max(40),
  temperature: z.number().min(0).max(2).optional(),
  max_tokens: z.number().int().min(1).max(8192).optional(),
});

export async function POST(request: NextRequest) {
  const access = await requireAiAdmin();
  if ("response" in access) return access.response;

  const raw = await request.json().catch(() => null);
  const parsed = RequestSchema.safeParse(raw);
  if (!parsed.success || !isAiProvider(parsed.data?.provider)) {
    return NextResponse.json({ error: "Invalid AI request. Check the provider, model and messages." }, { status: 400 });
  }

  const { provider, model, messages, temperature, max_tokens } = parsed.data;
  const config = getAiProviderConfig(provider);
  if (!config) {
    return NextResponse.json({ error: "This provider's API key is not configured yet." }, { status: 503 });
  }

  try {
    const response = await fetch(`${config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        messages,
        ...(temperature === undefined ? {} : { temperature }),
        max_tokens: max_tokens ?? 2048,
        stream: false,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(90000),
    });

    const payload = await response.json().catch(() => null);
    if (!response.ok || payload?.error) {
      // Do not relay upstream messages: they may contain provider internals or account details.
      return NextResponse.json(
        { error: "The AI provider could not complete the request.", providerStatus: response.status },
        { status: response.status === 429 ? 429 : 502, headers: { "Cache-Control": "no-store" } },
      );
    }

    return NextResponse.json(payload, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return NextResponse.json(
      { error: "The AI provider timed out or could not be reached. Try another model or provider." },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
