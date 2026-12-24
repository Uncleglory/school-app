import "server-only";

export const AI_PROVIDERS = ["one-ai", "inferway", "malibu"] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];

type ProviderConfig = {
  name: string;
  baseUrl: string;
  apiKey: string;
};

const PROVIDERS: Record<AiProvider, { name: string; baseUrl: string; envKey: string }> = {
  "one-ai": {
    name: "One AI API Key",
    baseUrl: "https://api.oneaiapikey.com/v1",
    envKey: "ONEAIAPIKEY_API_KEY",
  },
  inferway: {
    name: "Inferway",
    baseUrl: "https://api.inferway.ai/v1",
    envKey: "INFERWAY_API_KEY",
  },
  malibu: {
    name: "Malibu",
    baseUrl: "https://api.malibu.tech/v1",
    envKey: "MALIBU_API_KEY",
  },
};

export function isAiProvider(value: unknown): value is AiProvider {
  return typeof value === "string" && AI_PROVIDERS.includes(value as AiProvider);
}

export function getAiProviderConfig(provider: AiProvider): ProviderConfig | null {
  const definition = PROVIDERS[provider];
  const apiKey = process.env[definition.envKey];
  if (!apiKey) return null;

  return {
    name: definition.name,
    baseUrl: definition.baseUrl,
    apiKey,
  };
}

export function getAiProviderStatus() {
  return AI_PROVIDERS.map((provider) => {
    const definition = PROVIDERS[provider];
    return {
      id: provider,
      name: definition.name,
      configured: Boolean(process.env[definition.envKey]),
    };
  });
}
