# Glory AI Gateway

This integration adds a server-side, administrator-only proxy for three OpenAI-compatible model gateways.

## Supported providers

| Provider | OpenAI-compatible base URL | Server environment variable |
|---|---|---|
| One AI API Key | `https://api.oneaiapikey.com/v1` | `ONEAIAPIKEY_API_KEY` |
| Inferway | `https://api.inferway.ai/v1` | `INFERWAY_API_KEY` |
| Malibu | `https://api.malibu.tech/v1` | `MALIBU_API_KEY` |

## Configure keys

1. Create an API key in each provider's official console.
2. In Vercel, open the `school-app` project → Settings → Environment Variables.
3. Add the variables above to **Preview** first. Keep the values encrypted/sensitive.
4. Redeploy the preview after adding variables.
5. Never paste keys into chat, source code, GitHub issues, or browser JavaScript.

## Endpoints

- `GET /api/ai/models?provider=one-ai|inferway|malibu` — list models available to the configured key.
- `POST /api/ai/chat` — send an OpenAI-compatible chat completion request.

Both endpoints require a signed-in, active ADMIN account. Provider keys remain server-side. The routes do not store prompts or completions, and do not log request bodies.

Example request body:

```json
{
  "provider": "inferway",
  "model": "MODEL_ID_FROM_THE_MODELS_ENDPOINT",
  "messages": [{ "role": "user", "content": "Explain photosynthesis for Primary 5." }],
  "max_tokens": 1200
}
```

## ChatGPT connection

The application API proxy is the first implementation stage. A ChatGPT custom MCP app needs a separate authenticated MCP endpoint and an eligible ChatGPT account/workspace. Do not expose the provider API keys directly to ChatGPT. The MCP server should authenticate ChatGPT independently and call the same server-side provider adapter.

## Cost and privacy safeguards

- Requests are restricted to active school ADMIN accounts in this first stage.
- Maximum request size: 40 messages, 30,000 characters per message.
- Maximum output: 8,192 tokens.
- Calls time out after 90 seconds.
- No automatic retries or provider fallback that could create unexpected duplicate charges.
- Do not send identifiable student or parent records to external AI providers unless the school has reviewed the provider's data-processing and retention terms.
