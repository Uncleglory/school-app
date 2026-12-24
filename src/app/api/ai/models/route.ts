import { NextRequest, NextResponse } from "next/server";
import { getAiProviderConfig, isAiProvider } from "@/lib/ai-gateway";
import { requireAiAdmin } from "@/lib/ai-gateway-auth";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const access = await requireAiAdmin();
  if ("response" in access) return access.response;

  const provider = request.nextUrl.searchParams.get("provider");
  if (!isAiProvider(provider)) {
    return NextResponse.json({ error: "Choose one of the supported AI providers." }, { status: 400 });
  }

  const config = getAiProviderConfig(provider);
  if (!config) {
    return NextResponse.json({ error: "This provider's API key is not configured yet." }, { status: 503 });
  }

  try {
    const response = await fetch(`${config.baseUrl}/models`, {
      headers: { Authorization: `Bearer ${config.apiKey}` },
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      return NextResponse.json(
        { error: "The provider could not return its model list.", providerStatus: response.status },
        { status: 502, headers: { "Cache-Control": "no-store" } },
      );
    }

    const data = Array.isArray(payload?.data)
      ? payload.data
          .filter((item: unknown): item is { id: string } =>
            Boolean(item && typeof item === "object" && "id" in item && typeof (item as { id?: unknown }).id === "string"),
          )
          .map((item: { id: string }) => ({ id: item.id }))
      : [];

    return NextResponse.json(
      { provider, models: data },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ error: "The provider could not be reached. Try again shortly." }, { status: 502 });
  }
}
