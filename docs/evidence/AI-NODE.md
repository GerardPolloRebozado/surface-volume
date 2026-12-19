# AI-NODE — Autonomous AI node

## Feature

- Identifier: `AI-NODE`
- Claim: a language model is a workflow capability that does not tie the engine
  to one provider. The model sits behind `LanguageModel`, with a real
  implementation (Claude, through `@anthropic-ai/sdk`) and a deterministic,
  offline one. `AI_PROVIDER` selects between them.
- Design and trade-offs: [ADR 0019](../adr/0019-ai-node.md).
- Since [ADR 0021](../adr/0021-ai-providers.md), each connection names its
  provider and `AI_PROVIDER` is `deterministic` or `live`. The observations
  below were recorded before that change.
- Code: [`src/apps/ai/`](../../packages/backend-nestjs/src/apps/ai/),
  [`src/ai/`](../../packages/backend-nestjs/src/ai/), the key-path check in
  [`definition.ts`](../../packages/backend-nestjs/src/workflow/definition.ts),
  and the preview route in
  [`apps.controller.ts`](../../packages/backend-nestjs/src/apps/apps.controller.ts).

## Use cases (declared input and output shapes)

| Action | Inputs | Published keys | User story |
|---|---|---|---|
| `ai.classify` | `text` (text, required); `categories` (JSON or comma list, 2–50, required); `instructions`; `dryRun`; `useCache` | `category` (string, one of the categories, enforced by a schema `enum`); `confidence` (number 0–1); `reason` (string); `meta` | As a community manager, when a Mastodon mention or an email arrives, I want it sorted into `question`, `bug`, `praise` or `spam`. A branch on `classify_1.category` then sends questions to Slack and drops spam. |
| `ai.extract` | `text` (required); `fields`: JSON list of `{key, type, description}` with type `string`, `number`, `boolean` or `list`, at most 20 (required); `instructions`; `dryRun`; `useCache` | exactly the declared keys, plus `meta` | As a freelancer, when an order email arrives, I want `invoiceNumber`, `amount` and `dueDate` extracted, so a Notion row can be created from `{{ extract_1.amount }}`. |

`meta` holds `{ provider, model, promptVersion, cached, dryRun, inputTokens, outputTokens }`,
plus `request` on a dry run. `promptVersion` was added by AI-PROMPT
([evidence](AI-PROMPT.md)): instructions now come from `prompts/`, and both actions
take an optional `promptVersion` input. `model` is the configured `AI_MODEL`. Under the
deterministic provider no model is called, and `provider` says so.

The model's answer is validated against the declared shape before it is
published. A wrong type fails the step with, for example,
`Model output did not match the declared shape: amount must be a number`.

## Setup for the reproduction

```bash
docker compose -f deploy/datastores/docker-compose.yml up -d
pnpm --filter backend-nestjs exec prisma migrate deploy
pnpm build:backend
# terminal 1: API (AI_PROVIDER=deterministic is the default)
DISABLE_CRONS=1 pnpm --filter backend-nestjs run start:prod
# terminal 2: runner
cd packages/runner-rs && cargo run -- work
```

The script below signs up a fresh user per mode and creates an `ai` connection.
Any key value works under the deterministic provider. It then builds this
workflow:

```mermaid
flowchart LR
  T[timer trigger<br/>manual run] --> C[classify_1<br/>ai.classify]
  C --> B{route<br/>classify_1.category}
  B -->|bug| E[extract_1<br/>ai.extract<br/>text uses classify_1.category, classify_1.reason]
```

The AI nodes take part in the ordinary workflow and key-path mechanism.
`route` branches on `classify_1.category`, and `extract_1` reads
`{{ classify_1.category }}` and `{{ classify_1.reason }}` and publishes them on
as `extract_1.category`.

Set `API` if the API is not on `http://localhost:8080`. The run recorded below
used `:8081` because another stack held `:8080`.

## Criteria, reproduction and observed results

Observed on 2026-12-12 against a local API and runner, with Postgres from
`deploy/datastores`.

### 1. Participates in the ordinary workflow and key paths

`bash scripts/ai-node-demo.sh core`, section 1:

| Step | Observed |
|---|---|
| `classify_1` | `succeeded`, `{category: "bug", confidence: 0.9, reason: "The text mentions \"bug\"."}` |
| `route` | `succeeded`, `branchTaken: "bug"` |
| `extract_1` | `succeeded`, `{ticket: "SUP-311", severity: 2, regression: true, category: "bug"}`; `category` came through `{{ classify_1.category }}` |

### 2. Abstraction with a real and a deterministic implementation, switched by configuration

| Check | Observed |
|---|---|
| `AI_PROVIDER=deterministic` (default) | `meta.provider: "deterministic"` on every step above |
| `AI_PROVIDER=anthropic` | the same workflow went through the Anthropic SDK client (criterion 4, timeout row) |
| Unknown value | boot fails: `AI_PROVIDER must be "deterministic" or "anthropic"` (`ai.config.spec.ts`) |

### 3. Deterministic runs are reproducible, and nothing leaves the machine

The script runs the same workflow twice with `useCache = false`, then diffs
every step's outputs:

```
IDENTICAL: run 01a26b11-3e54-… and run 01a26b11-40b5-… published the same outputs
outbound calls so far: 4
```

Four model calls were made (two runs × two AI nodes), so the second result was
recomputed, not cached.

`DeterministicModel` imports no HTTP client. `deterministic.model.spec.ts`
spies on `globalThis.fetch` and asserts it is never called, for `complete` or
for `verify`.

### 4. Cost is bounded by documented controls

All of these are documented in [`.env.example`](../../.env.example). When one
is reached, the step fails and its `errorMessage` appears in the run detail
([RunDetail.tsx](../../packages/web/src/routes/RunDetail.tsx)). The messages
below are the API's run-detail responses; there is no browser screenshot.

| Control | Start the API with | Command | What the user sees |
|---|---|---|---|
| Size | `AI_MAX_INPUT_CHARS=50` | `scripts/ai-node-demo.sh size` | `classify_1` failed, `fatal`: **AI input is 113 characters; the limit is 50** (no call made) |
| Daily call quota | `AI_DAILY_CALLS_PER_USER=2` | `scripts/ai-node-demo.sh quota` | runs 1 and 2 succeeded; run 3: **Daily AI quota reached: 2/2 calls. It resets at 00:00 UTC.** |
| Daily token quota | `AI_DAILY_TOKENS_PER_USER` | `ai.runtime.spec.ts` | **Daily AI quota reached: N/M tokens. It resets at 00:00 UTC.** |
| Timeout | `AI_PROVIDER=anthropic AI_TIMEOUT_MS=500 ANTHROPIC_BASE_URL=http://127.0.0.1:9555`, plus `node scripts/ai-hanging-provider.mjs` | `scripts/ai-node-demo.sh timeout` | `classify_1` failed, `retryable`: **AI request timed out after 500 ms**; `ai_invocations` row `latency_ms = 510` |
| Output size | `AI_MAX_OUTPUT_TOKENS` | `anthropic.model.spec.ts` | sent as `max_tokens`; a truncated answer fails: **Model output exceeded the 1024-token limit** |

More detail on how these controls behave:

- The quota is counted from `ai_invocations`, one row per outbound call,
  including failed ones. Cache hits and dry runs do not count.
- `AI_TIMEOUT_MS` must be lower than the runner's `INTERNAL_API_TIMEOUT_MS`;
  boot refuses otherwise.
- A timeout is `retryable`, so a node with `onError: retry` tries again; each
  try counts toward the quota.

### 5. Repeated identical work makes no second outbound call

`core`, section 2 (same workflow, cache on, run twice):

```
first run : [{"nodeId":"classify_1","cached":false},{"nodeId":"extract_1","cached":false}]
second run: [{"nodeId":"classify_1","cached":true},{"nodeId":"extract_1","cached":true}]
outbound calls: before=4 after=6 (2 nodes x 1 run = 2 new calls)
```

The cache key is the sha256 of the canonical request (provider, model, system
prompt, prompt, schema, `max_tokens`), scoped per user, and kept for
`AI_CACHE_TTL_SEC`. `ai.runtime.spec.ts` asserts the model was called exactly
once.

### 6. A dry run exposes the request without sending it

`core`, section 3 (`dryRun = true` on the nodes):

- `classify_1` published `meta.dryRun: true` and `meta.request` with `provider`,
  `model`, `maxOutputTokens`, `system`, `prompt` and the JSON `schema`, with
  the categories as an `enum`;
- the declared keys were published as empty values;
- `outbound calls: before=6 after=6`.

`core`, section 4: `POST /apps/ai/actions/extract/preview` returns the same
request shape, with `{{ }}` left unresolved. In the web builder this is the
*Preview request* button. The dry run, the preview and the real call all use
the same `buildRequest`, and `ai.runtime.spec.ts` asserts that
`meta.request` equals `preview()`.

### 7. Published keys declared per instance; an undeclared key path is refused at save

`core`, section 5 adds a node reading `{{ extract_1.total }}`, then saves:

```
HTTP 400
{ "message": "Node extract_1 publishes ticket, severity, regression, category, meta; \"extract_1.total\" used by notify is not declared", ... }
```

The check applies to every save, drafts included. It covers action inputs,
filter and branch conditions (`left` and `{{ }}` in `right`) and loop `items`
(`definition.spec.ts`). A malformed declaration, such as a reserved key `meta`
or a `{{ }}` in `fields`, is also refused at save.

### Secrets

The demo key values (`offline-demo-key`, `sk-ant-demo-not-a-real-key`) were
searched for in four places, with these results:

| Searched | Result |
|---|---|
| API log | 0 matches (134 lines) |
| Runner log | 0 matches |
| `run_steps.inputs` / `run_steps.outputs` | 0 rows |
| `ai_response_cache.outputs`, `ai_invocations.request` / `ai_invocations.response` | 0 rows |

Unit tests assert that the key is absent from SDK error messages, from outputs
and from trace records.

## Automated checks

| Command | Result (2026-12-12) |
|---|---|
| `NODE_OPTIONS=--experimental-vm-modules pnpm --filter backend-nestjs exec jest` | 87 suites, 588 tests passed |
| `pnpm --filter backend-nestjs exec prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma` | empty (migration matches schema) |
| `pnpm build:backend`, `pnpm build:web` | OK |
| `cd packages/frontend-kmp && ./gradlew :core:jvmTest` | OK (catalogue fixture includes the `ai` entry) |

## Limits of this evidence

- The real provider was exercised against a local stand-in endpoint, not the
  live Anthropic API. To try it live, run the classify workflow with
  `AI_PROVIDER=anthropic` and a real key in the `ai` connection.
- Mobile lists the AI actions but does not render their fields.
- Concurrency windows (see ADR 0019): two identical requests that miss the
  cache at the same moment both call the model, and the quota can be exceeded
  by the number of AI steps running at that moment.
