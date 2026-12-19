# ADR 0021 — The AI connection chooses its provider

- Status: **Accepted**
- Date: 2026-12-14
- Amends: [ADR 0019](0019-ai-node.md) (model abstraction, per-user key)

## Context

ADR 0019 chose the model for the whole server with `AI_PROVIDER`
(`deterministic` or `anthropic`). Every user brought a key, but it had to be an
Anthropic key, so anyone without one could not use the AI node.

## Decision

**The provider is part of the connection.** The `ai` app's credential gains
three fields next to `apiKey`, all stored in the encrypted blob:

| Field | Meaning |
|---|---|
| `provider` | `anthropic` (default), `openai`, `gemini`, `mistral`, `groq`, `deepseek`, `openrouter`, `openai_compatible` |
| `model` | Model id as the provider names it. Optional for Anthropic, where `AI_MODEL` is the fallback; required otherwise |
| `baseUrl` | Used only by `openai_compatible`; every other provider has a fixed URL in code, and a typed value is ignored |

A connection saved before this change has no `provider` and is read as
`anthropic` with the server model, so it keeps working without a migration.

**Two model implementations.** `AnthropicModel` stays. `OpenAiCompatibleModel`
calls `POST {baseUrl}/chat/completions` with `fetch`, so no new dependency. The
presets in `ai.providers.ts` describe how each provider differs:

- `structuredOutput`: `json_schema` (strict, for OpenAI, Gemini and Mistral) or
  `json_object` with the schema appended to the system prompt (Groq, DeepSeek,
  OpenRouter, custom). The declared-shape check rejects a wrong answer either way.
- `maxTokensParam`: OpenAI wants `max_completion_tokens`; the others `max_tokens`.
- `verifyPath`: `/models`, or `/key` for OpenRouter, whose model list is public
  and would accept any key.

`AI_PROVIDER` is now `deterministic` (default, offline) or `live`. `anthropic`
is accepted as a synonym of `live` for existing deployments. Under
`deterministic` the connection's provider is ignored and nothing leaves the
machine.

```mermaid
flowchart LR
  C[connection credentials] --> R[readConnection]
  R -->|anthropic| A[AnthropicModel]
  R -->|preset or custom URL| O[OpenAiCompatibleModel]
  M{AI_PROVIDER} -->|deterministic| D[DeterministicModel]
  M -->|live| R
```

**Errors.** The OpenAI-compatible mapping is stricter than Anthropic's:

| Status | Kind |
|---|---|
| 401 | `auth_expired` |
| 403 | `fatal`: these providers use it for region blocks and models the key cannot use, so it must not disable the connection (invariant 8) |
| 429 | `rate_limited`, with `Retry-After` |
| 408, 5xx, timeout, network error | `retryable` |
| anything else | `fatal` |

Provider error bodies are never copied into the message: OpenAI echoes part of
a rejected key.

**Egress.** A custom `baseUrl` goes through `assertSafeBaseUrl` each time the
connection is read, which covers saving, testing and every run (invariant 10).
Requests do not follow redirects. A local model server (Ollama, LM Studio) is
reachable only with `ALLOW_PRIVATE_EGRESS=1`.

## Consequences

- The cache key and `meta` carry the connection's provider and model, so an
  answer from one provider or model is never served for another.
- The `ai.requests` and `ai.tokens` metrics are labelled with the
  connection's provider instead of the server's.
- The preview route has no connection, so under `live` it shows the request
  with the server's Anthropic defaults.
- Under `json_object`, the prompt actually sent has the schema appended, which
  the preview does not show.
- The web connection form renders `select` fields and sends field defaults.
  Mobile still renders every field as text: a user there can type a provider id
  or leave it empty for Anthropic.

## Alternatives rejected

- **The `openai` SDK.** One endpoint, and we need our own error mapping and
  redirect policy anyway.
- **A user-supplied base URL for every provider.** Fixed URLs for known
  providers remove an SSRF surface and a typo class.
- **Provider on the node instead of the connection.** The key and the provider
  belong together; a node already picks a connection.
