# AI-PROMPT — Prompt versioning

## Feature

- Identifier: `AI-PROMPT`
- Claim: when a prompt change breaks the sorting, the old prompt can be brought
  back and the two versions compared. No source code is touched in either case.
- Design and trade-offs: [ADR 0022](../adr/0022-prompt-versions-as-files.md).
- Code: [`prompt-library.ts`](../../packages/backend-nestjs/src/apps/ai/prompt-library.ts),
  [`prompt-compare.ts`](../../packages/backend-nestjs/src/apps/ai/prompt-compare.ts),
  [`scripts/prompt-compare.ts`](../../packages/backend-nestjs/scripts/prompt-compare.ts),
  and the signal reading in
  [`deterministic.model.ts`](../../packages/backend-nestjs/src/apps/ai/models/deterministic.model.ts).
- Artifacts: [`packages/backend-nestjs/prompts/`](../../packages/backend-nestjs/prompts/).

```
prompts/
  active.json                     {"classify": "classify@2", "extract": "extract@1"}
  classify/v1.md                  2026-12-12  the prompt that was in ai.request.ts
  classify/v2.md                  2026-12-15  adds signal words per category
  classify/v3.md                  2026-12-15  "shorter prompt" edit that breaks the sorting
  extract/v1.md                   2026-12-12  the prompt that was in ai.request.ts
  datasets/classify-support.json  14 labelled support messages
```

```mermaid
flowchart LR
  N[classify node<br/>promptVersion input] -->|pinned id| L[PromptLibrary]
  A[prompts/active.json] -->|no pin| L
  L -->|reads on each run| F[prompts/classify/vN.md]
  L --> R[AiRequest<br/>promptVersion, system, prompt]
  R --> M[model]
  R --> I[(ai_invocations.request)]
```

## Criteria, reproduction and observed results

Observed on 2026-12-15 on macOS, against a local API (`pnpm build:backend`, then
`node dist/main` with `DISABLE_CRONS=1` and `AI_PROVIDER=deterministic`), the Rust
runner, and Postgres and Redis from `deploy/datastores`.

### 1. Every instruction lives in a versioned artifact with an id and a date

- `ai.request.ts` no longer holds any text sent to a model. The system prompt, the
  user prompt template and the schema line, which `openai-compatible.model.ts` used
  to append itself, all come from `prompts/<task>/v<n>.md`.
- Each file declares `id`, `task`, `date` and `changelog`. The loader refuses a file
  in these cases: no date, an impossible date, an id that disagrees with its path,
  an unknown key, a missing section, an unknown placeholder, or no `{{text}}`
  (`prompt-library.spec.ts`, *file format*).
- `classify@1` and `extract@1` render **byte for byte** the prompts that used to be
  in the source (`prompt-library.spec.ts`, *renders classify@1 exactly…*). Moving
  them into files changed no behaviour.

```bash
grep -rn "You sort a piece of text\|must match this JSON schema" packages/backend-nestjs/src --include=*.ts | grep -v spec
# no output: the only copies are in prompts/
```

### 2. The version a node uses is configuration; rollback takes effect on the next run

Two levers, neither of them source code:

| Lever | Scope | How |
|---|---|---|
| `prompts/active.json` | every node that pins nothing | edit the file; the next run reads it, without a restart |
| `promptVersion` input on the node | one workflow | set it in the builder (*Prompt version*) and save; a new `WorkflowVersion` is created |

`bash scripts/ai-node-demo.sh prompts` runs this against the live stack. It edits
`active.json` and restores it when it exits. Observed output:

```
== 1. The bad prompt change is live (no pin on the node)
active.json -> classify: classify@3
run 01a279c4-a24a-…: {"status":"succeeded","promptVersion":"classify@3","category":"question","reason":"No category word found in the text; picked from the request hash."}

== 2. Rollback: active.json points back to classify@2; same API process, no source change
active.json -> classify: classify@2
run 01a279c4-a280-…: {"status":"succeeded","promptVersion":"classify@2","category":"bug","reason":"The text mentions \"crashes\", a signal for \"bug\"."}

== 3. Per-node pin: promptVersion = classify@1 saved on the node (new workflow version)
run 01a279c4-a502-…: {"status":"succeeded","promptVersion":"classify@1","category":"spam","reason":"No category word found in the text; picked from the request hash."}

== 4. Unknown version pinned: the step fails before any call
{"status":"failed","errorKind":"fatal","errorMessage":"Unknown prompt version classify@9; available: classify@1, classify@2, classify@3"}

== 5. Recorded version of every outbound call (ai_invocations.request)
         created_at         | prompt_version | category
 2026-12-15 12:54:19.482+00 | classify@3     | question
 2026-12-15 12:54:19.535+00 | classify@2     | bug
 2026-12-15 12:54:20.186+00 | classify@1     | spam
```

The text was "The builder crashes every time I drop a second node." (expected
`bug`). Steps 1 and 2 ran 53 ms apart in the same API process. The results match the
`b-crash` row of the comparisons below.

More checks:

- An edit to `active.json` is picked up by the same `PromptLibrary` instance
  (`prompt-library.spec.ts`, *takes a rollback in active.json…*).
- The pinned version is what is sent and what is recorded
  (`ai.runtime.spec.ts`, *sends the instructions of the version pinned…*).
- One version is never served from another version's cache
  (`ai.runtime.spec.ts`, *does not serve one version from the cache of another*).
- The boot fails if `active.json` names a version that does not exist
  (`prompt-library.spec.ts`).

### 3. One command compares two versions on a committed set of at least 10 inputs

```bash
pnpm --filter backend-nestjs run prompts:compare -- classify@1 classify@2
pnpm --filter backend-nestjs run prompts:compare -- classify@2 classify@3
# --out <file.md> also writes the report; --dataset <file> picks another set
```

It prints the date, the dataset path, case count and sha256, the model, and each
version's id, date and changelog. It then prints **one named measure, `accuracy`,
side by side**, followed by every case with the answers that changed marked:

```
| measure | classify@1 | classify@2 |
| --- | ---: | ---: |
| accuracy | 6/14 (42.9%) | 13/14 (92.9%) |
```

It refuses these inputs and exits 1:
- a dataset with fewer than 10 cases;
- a case whose expected answer is not a category;
- the same version twice;
- versions of another task (`classify@1 extract@1` → *Prompt version extract@1 is
  for extract, not classify*);
- an unknown id.

The dataset is [`classify-support.json`](../../packages/backend-nestjs/prompts/datasets/classify-support.json):
14 messages over `question`, `bug`, `praise` and `spam`. Some name their category
and most do not, and one is sarcastic (`b-sarcasm`).

### 4. It runs with no model available

The command always uses `DeterministicModel`. It opens no database, reads no key and
makes no network call. `prompt-compare.spec.ts` asserts that `fetch` is never
called and that two runs give identical results. It also pins the exact scores
(6/14, 13/14, 5/14), so a change to a prompt or to the dataset that moves a score
fails the test until the evidence is regenerated.

The offline model follows the `- <category>: term, …` signal lines in the system
prompt it is sent. A version that adds, drops or corrupts them therefore changes its
answers. Without matching signals, it falls back to a choice derived from the
request hash, which differs per version.

### 5. Two dated comparisons are committed with their version ids

| File | Versions | accuracy |
|---|---|---|
| [2026-12-15-classify@1-vs-classify@2.md](prompt-comparisons/2026-12-15-classify@1-vs-classify@2.md) | classify@1 → classify@2 | 6/14 → 13/14 |
| [2026-12-15-classify@2-vs-classify@3.md](prompt-comparisons/2026-12-15-classify@2-vs-classify@3.md) | classify@2 → classify@3 | 13/14 → 5/14 |

The second file is the regression this feature exists for. `classify@3`
"shortened" the prompt: it dropped the question, bug and praise signals and widened
the spam ones (`thanks`, `update`, `every week`). That moved 8 of the 13 correct
answers. The rollback in criterion 2 returns to `classify@2`. Both files were
written with `--out` and are reproduced by the commands in criterion 3.

## Secrets

The demo connection key (`offline-demo-key`) was searched for after the live run:
0 matches in the API log, 0 in the runner log, and 0 rows in
`ai_invocations.request`/`response`. Prompt files and comparison reports hold no
credentials.

## Automated checks

| Command | Result (2026-12-15) |
|---|---|
| `NODE_OPTIONS=--experimental-vm-modules pnpm --filter backend-nestjs exec jest` | 101 suites, 694 tests passed |
| `pnpm --filter backend-nestjs exec jest src/apps/ai` | prompt-library, prompt-compare, runtime, request and model specs pass |
| `pnpm build:backend` | OK; `dist/` resolves `prompts/` by default |
| `bash scripts/check-env-example.sh` | clean (`AI_PROMPTS_DIR` documented) |

## Limits of this evidence

- The scores come from the deterministic stand-in, which reads the signal lines
  only. They show that a version change is measurable and reversible. They do not
  show how a live model would score. The dataset was written together with
  `classify@2`, so its 13/14 is not a generalisation claim.
- The comparison covers `classify` (accuracy) and `extract` (field accuracy,
  `prompts/datasets/extract-support.json`, extract@1 vs extract@2 both 36/36
  on the deterministic model). The extract support set uses labelled lines,
  which the deterministic extractor reads exactly, so it guards dataset and
  format regressions rather than live-model quality; live scoring is available
  with `prompts:compare --provider anthropic` (needs `ANTHROPIC_API_KEY`) and
  is not run in CI.
- `active.json` applies server-wide. In a container it is baked into the image
  unless `AI_PROMPTS_DIR` points to a mounted folder.
- The `prompts` / `prompt_versions` DB tables are unused (see ADR 0022), and
  `ai_invocations.prompt_version_id` stays null. The id is in
  `ai_invocations.request->>'promptVersion'`.
- Mobile renders declared fields generically, including AI inputs; per-node
  prompt pinning in the UI remains web-only.
