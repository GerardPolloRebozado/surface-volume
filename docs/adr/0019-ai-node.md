# ADR 0019 — AI node behind a model abstraction

- Status: **Accepted**; the provider choice is amended by
  [ADR 0021](0021-ai-providers.md); where the instructions live is amended by
  [ADR 0022](0022-prompt-versions-as-files.md)
- Date: 2026-12-12
- Deciders: the team

## Context

AI-NODE asks for a language model as a workflow capability without making the
engine depend on one provider. The node has to behave like any other step:
`{{ node.key }}` key paths, branch, filter, loop and `onError`. On top of that
it needs:

- a real model and a deterministic one, switched by configuration;
- bounded cost (quota, timeout, size limits);
- a cache for repeated identical work;
- a dry run;
- per-instance published keys, checked when the workflow is saved.

The existing invariants still hold:

- NestJS is the only planner.
- The Rust runner is provider-agnostic.
- Credentials stay in the encrypted blob.
- The catalogue is code.

## Decision

**A connector, not a node type.** The AI node is the `ai` app in
`src/apps/ai/`, with two actions:

- `classify`: declared categories in; `category`, `confidence` and `reason` out.
- `extract`: declared fields in; exactly those keys out.

Because it is an action, the planner, key paths, branch/filter/loop and
`onError` apply unchanged, and adding it needed no web or mobile node-type work.

**Executed in NestJS, not as a runner plan.** The actions have `run` and no
`plan`, so `ExecutorService` runs them in-process during the runner's `claim`
call. Several reasons:

- The cache lookup, the quota check and the declared-shape check must surround
  the model call.
- The deterministic model must run with no network at all.
- Expressing these as an HTTP plan would mean provider logic in Rust.

`AI_TIMEOUT_MS` must be lower than the runner's `INTERNAL_API_TIMEOUT_MS`; boot
refuses otherwise.

**Model abstraction.** `LanguageModel` (`complete`, `verify`) has two
implementations, chosen by `AI_PROVIDER`:

| Value | Implementation |
|---|---|
| `deterministic` (default) | Pure TypeScript and offline. Output is a function of the request: a keyword match for classify, `label: value` parsing for extract, the request hash for ties. |
| `anthropic` | The official `@anthropic-ai/sdk`. Messages API with structured output (`output_config.format` = the declared JSON schema), `effort: low`, `maxRetries: 0`, and the server-side refusal fallback. |

Provider errors map to the existing kinds:

| Error | Kind |
|---|---|
| 401, 403 | `auth_expired` (invariant 8) |
| 429 | `rate_limited`, with `Retry-After` |
| Timeout, connection error, 5xx/529 | `retryable` |
| Anything else | `fatal` |

A refusal or a `max_tokens` stop is `fatal`.

**Per-user key.** The `ai` app uses `api_key` auth (`apiKey`), stored
encrypted like any connection and decrypted per run by `RunContextService`. The
key is passed to the SDK constructor and never appears in a request preview, an
output, a trace row, a log or an error message. Under `deterministic` the key is
accepted without a network call, so a reviewer can run everything offline.

**Cost controls**, all in `AiRuntime.execute`, in this order:

1. size check (`AI_MAX_INPUT_CHARS`);
2. dry run;
3. cache;
4. daily quota (`AI_DAILY_CALLS_PER_USER`, `AI_DAILY_TOKENS_PER_USER`);
5. the call, bounded by `AI_TIMEOUT_MS` and `AI_MAX_OUTPUT_TOKENS`.

Each refusal is a step failure with a sentence the user reads in the run view.

**Cache.** `ai_response_cache` is keyed by user and by the sha256 of the
canonical request (provider, model, system prompt, prompt, schema,
`max_tokens`), with a TTL of `AI_CACHE_TTL_SEC`. A hit is published with
`meta.cached = true` and does not count against the quota. A node can opt out
with `useCache = false`.

**Trace and quota source.** Every outbound call, including failed ones, writes
an `ai_invocations` row attached to its `run_step`, with:

- model, tokens and latency;
- the request without the key;
- the response or the error.

The quota is the count and token sum of today's rows for the user. No separate
counter table exists.

**Dry run.** Two forms build the request through the same `buildRequest` used
for the real call, so the preview equals what would be sent:

- `dryRun = true` on a node publishes the request under `meta.request`, the
  declared keys as empty values, no call, no quota and no cache;
- `POST /apps/:appId/actions/:actionKey/preview` returns that request for the
  builder's *Preview request* button.

**Declared keys, checked at save.** `ActionDefinition` gains three optional
members:

- `instanceOutputs(inputs)`;
- `instanceOutputsFrom`, the input that holds the declaration, for the
  catalogue;
- `preview`.

`validateDefinition` collects every key path from action inputs, filter and
branch conditions, and loop `items`. A path to a node whose action has
`instanceOutputs` must name a declared key or `meta`; otherwise the save is
refused with a 400 that names the node and the key. Only such actions are
checked, so existing workflows are unaffected. The catalogue exposes
`actionInstanceOutputs` and `actionPreview`, so the web builder lists
per-instance outputs and shows the preview button with no AI-specific code.

```mermaid
flowchart LR
  R[runner claim] --> S[StepRunnerService]
  S --> E[ExecutorService.runAction]
  E --> A[ai.classify / ai.extract]
  A --> Z{size ok?}
  Z -->|no| F1[fatal: input too large]
  Z --> D{dryRun?}
  D -->|yes| P[publish meta.request]
  D --> C{cache hit?}
  C -->|yes| O[outputs, meta.cached]
  C --> Q{quota left?}
  Q -->|no| F2[fatal: quota reached]
  Q --> M[LanguageModel]
  M --> T[ai_invocations row]
  T --> V[declared-shape check] --> W[cache write] --> O
```

## Consequences

- A step waits for the model inside the `claim` request. That ties up one
  runner slot for up to `AI_TIMEOUT_MS`, the same as any provider call.
- A failed call still counts as a call. A timed-out request may have been
  billed by the provider.
- Duplicate windows, accepted and documented:
  - two identical requests that miss the cache at the same time both call the
    model;
  - the quota can be exceeded by the number of AI steps running at that moment.
- Mobile shows the AI actions in its catalogue but does not render their fields
  (its builder renders no action fields yet).

## Alternatives rejected

- **A new `ai` node type.** It would need planner, web and mobile node-type
  work for behaviour that the action path already gives.
- **An HTTP plan executed by the runner.** The cache, quota, shape check and
  deterministic model would move into Rust or be lost.
- **One platform API key.** A single key bills everyone to the operator, and a
  leaked key is shared. Per-user keys keep the existing credential model.
- **A separate usage-counter table.** `ai_invocations` already traces each call
  per step, and counting it avoids a second source of truth.
