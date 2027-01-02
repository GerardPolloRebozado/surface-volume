# AI-EVAL — Model evaluation

## Feature

- Identifier: `AI-EVAL` (depends on [AI-NODE](AI-NODE.md))
- Claim: how well a real model routes support messages is measured on a set
  labelled by a person, against the deterministic implementation as a control,
  with dated reports that name the model. A prompt change shows up as a number.
- Design and trade-offs: [ADR 0035](../adr/0035-evaluation-as-files.md).
- Code: [`src/apps/ai/eval/`](../../packages/backend-nestjs/src/apps/ai/eval/)
  (`dataset.ts`, `metrics.ts`, `evaluate.ts`, `report.ts`, `labelling.ts`),
  [`scripts/ai-eval.ts`](../../packages/backend-nestjs/scripts/ai-eval.ts) and
  [`scripts/ai-label.ts`](../../packages/backend-nestjs/scripts/ai-label.ts).
- Artifacts: [`classify-support-eval.json`](../../packages/backend-nestjs/prompts/datasets/classify-support-eval.json),
  [`LABELLING.md`](../../packages/backend-nestjs/prompts/datasets/LABELLING.md),
  [`classify@4`](../../packages/backend-nestjs/prompts/classify/v4.md),
  [`ai-eval/`](ai-eval/).

## Need

The `ai.classify` node routes an incoming message (a Mastodon mention, an email)
into `question`, `bug`, `praise` or `spam`, and a branch acts on the answer
([AI-NODE use case](AI-NODE.md#use-cases-declared-input-and-output-shapes)). Each
wrong answer has a cost:

- a `bug` routed as `praise` or `spam` is a report nobody reads;
- a real message routed as `spam` is dropped;
- `spam` routed anywhere else wastes a person's time.

Before AI-EVAL, the only number was the deterministic stand-in's accuracy on 14
cases written with `classify@2` ([AI-PROMPT](AI-PROMPT.md)). That shows that a
version change is measurable. It says nothing about a real model.

## Implementation

```mermaid
flowchart LR
  D[classify-support-eval.json<br/>labelled by a person] --> P[parseEvalDataset<br/>≥15 cases, labels block,<br/>no unlabelled case]
  V[prompts/classify/vN.md] --> E
  P --> E[evaluate<br/>classifyTask → renderPrompt → buildRequest]
  E -->|every run| C[DeterministicModel<br/>control]
  E -->|--provider --model<br/>AI_EVAL_API_KEY| L[live LanguageModel<br/>× --repeat passes]
  C --> R[record .json<br/>raw answers]
  L --> R
  R --> M[macro-F1, per category,<br/>confusion matrix]
  M --> O[report .md]
  R -->|--rescore, offline| M
```

- Each case goes through the node's own request path. The live model gets
  byte for byte the request a workflow step would send (`evaluate.spec.ts`,
  *sends the live model the same request as the node*).
- The live model is any provider of the AI connection (ADR 0021), built with
  `readConnection` and `languageModels`, so `assertSafeBaseUrl` guards a custom
  base URL. The measurements below used a free OpenAI-compatible provider.
- A `rate_limited` or `retryable` error is retried with backoff (or after
  `Retry-After`). Once the retries run out, or on any other error, the answer is
  recorded as invalid with the error message.

## Metric

**Macro-F1**: the F1 score of each category, averaged with equal weight.

- Every route matters, so each category has to be found (recall) without pulling
  in other messages (precision). Accuracy hides a model that ignores a small
  category: in `metrics.spec.ts` a model that always answers the majority class
  gets 90% accuracy and macro-F1 0.47.
- An error, an empty answer or an answer outside the categories counts as wrong
  for its label (column `(invalid)` in the confusion matrix).
- The report also shows accuracy, per-category precision / recall / F1, the
  confusion matrix and every answer. With `--repeat N`, it shows min / mean / max
  macro-F1 over the passes.

## The labelled set

[`classify-support-eval.json`](../../packages/backend-nestjs/prompts/datasets/classify-support-eval.json):
42 support messages, ids `e01`…`e42`, none reused from the AI-PROMPT set. They were
written with deliberate hard cases: sarcasm, a bug phrased as a question, praise
that says "bug" or "error", a bug that says "spam", polite spam and phishing,
mixed messages, French and Spanish, and messages that fit no category well.

**How and by whom**:

- texts: written by Claude (`claude-opus-5-5`) on 2026-12-23, committed **without
  labels**, so no model's opinion is in the ground truth;
- labels: one team member, **Ana P**, on **2026-12-28**, following
  [`LABELLING.md`](../../packages/backend-nestjs/prompts/datasets/LABELLING.md) v1,
  with `pnpm --filter backend-nestjs run ai:label` (shows only the text and the
  definitions, no suggestion), before any model was run on the set and without
  seeing any model output;
  hesitations are recorded as `doubt` on the case and shown in the reports.

The parser refuses the set until every case is labelled and the `labels` block
names the labeller and the date (`dataset.spec.ts`).

## Criteria, reproduction and observed results

### 1. A committed labelled set of at least 15 examples, with its provenance

42 cases, labelled by Ana P on 2026-12-28: 12 `question`, 11 `bug`, 10 `praise`,
9 `spam`, no case marked as a doubt. Check:

```bash
jq '.labels, (.cases | length), ([.cases[].expected] | group_by(.) | map({(.[0]): length}) | add)' \
  packages/backend-nestjs/prompts/datasets/classify-support-eval.json
```

`dataset.spec.ts` (*accepts the committed set, labelled by a named person on a date*)
fails if the labeller, the date or a label is removed.

### 2. A reproducible command computes a metric suited to the use case

```bash
# no key needed: deterministic control only
pnpm --filter backend-nestjs run ai:eval -- --prompt classify@2

# live model (key from the environment only; never on the command line)
export AI_EVAL_API_KEY=...
pnpm --filter backend-nestjs run ai:eval -- --prompt classify@2 \
  --provider groq --model <model> --repeat 3 --delay-ms 2000 \
  --out docs/evidence/ai-eval/<date>-<model>-classify@2

# recompute any committed report from its raw answers, offline
pnpm --filter backend-nestjs run ai:eval -- --rescore docs/evidence/ai-eval/<file>.json
```

`--provider` accepts every AI connection provider (`groq`, `gemini`, `openrouter`,
`openai`, `mistral`, `deepseek`, `anthropic`, `openai_compatible` with
`--base-url`). The command refuses: an unlabelled or too-small set, a missing key,
`--provider` without `--model`, an unknown prompt version, unknown arguments.

### 3. The same measurement runs against the deterministic implementation

Every run, with or without `--provider`, scores `DeterministicModel` on the same
cases and the same prompt, and prints it as the last row of the summary. It
makes no network call, and two runs give identical results (`evaluate.spec.ts`).

What the control proves: the set, the prompt files and the scoring code did not
change between two dated live measurements. If the control's score is the same
in both reports, a difference in the live row comes from the model's answers.
`classify@4` keeps the `classify@2` signal lines unchanged, so the control gives
the same answer for both versions on every case that a signal word decides
(`evaluate.spec.ts`, *classify@4 against the control*). Cases that no signal word
decides fall back to a choice derived from the request hash, which includes the
prompt, so those may differ.

On the labelled set, the control scores macro-F1 **0.445** (19/42) with
`classify@2` and **0.400** (17/42) with `classify@4`. The two differ only on cases
that the hash fallback decides. Both scores are pinned in `evaluate.spec.ts`
(*the control on the committed labelled set*), so a change to the set, a prompt or
the scoring fails the suite until the evidence is updated.

### 4. Two dated measurements show a visible change and name the model

Run on 2026-12-28 against **Google Gemini `models/gemini-3.5-flash-lite`** (free
tier, OpenAI-compatible endpoint), with the same labelled set (sha256
`56dadd6213c9caa2`) and `--repeat 3 --delay-ms 4500`. Only the prompt changed:

| Report | Prompt | Live macro-F1 min / mean / max | Live accuracy (3 passes) | Invalid | Control macro-F1 |
|---|---|---|---|---:|---:|
| [classify@2](ai-eval/2026-12-28-gemini-3.5-flash-lite-classify@2.md) ([record](ai-eval/2026-12-28-gemini-3.5-flash-lite-classify@2.json)) | classify@2 | 0.951 / 0.975 / 1.000 | 123/126 (97.6%) | 0 | 0.445 (pinned) |
| [classify@4](ai-eval/2026-12-28-gemini-3.5-flash-lite-classify@4.md) ([record](ai-eval/2026-12-28-gemini-3.5-flash-lite-classify@4.json)) | classify@4 | 0.974 / 0.991 / 1.000 | 125/126 (99.2%) | 0 | 0.400 (pinned) |

`classify@4` adds what a live model needs and the signal lines cannot say: what
each category means for routing, "a broken feature beats a thank-you", "sarcasm
counts as what it means", and "polite promotion is still spam".

The cases where the answers changed:

| Case | Label | classify@2 (3 passes) | classify@4 (3 passes) |
|---|---|---|---|
| `e06` "Great, another update and the dark mode is gone again. Fantastic work." | bug | **praise**, bug, bug | bug, bug, bug |
| `e32` "lol" | spam | **praise**, **praise**, spam | spam, **bug**, spam |

What this shows:

- **The change is visible and is the one the prompt was written for.** The
  sarcastic complaint (`e06`) was read as praise once with `classify@2` and never
  with `classify@4`, which adds "sarcasm counts as what it means". `praise`
  precision goes from 0.909 to 1.000. Wrong answers go from 3 to 1 out of 126.
- **It is not a significant change.** The min / max ranges overlap
  (0.951–1.000 and 0.974–1.000), and the difference is two answers. By the rule
  set before the runs, this is not enough to switch, so **`active.json` stays on
  `classify@2`**. `classify@4` is available to pin per node.
- **The control did not move.** Both reports show the pinned control scores, so the
  set, the prompt files and the scoring were the same in both runs. The live
  difference comes from the model's answers.
- **This model is near the ceiling on this set.** Every miss is on one of two
  cases, and one of them (`lol`, labelled `spam`) has no clear right answer. To
  tell two good prompts or models apart, the set needs more and harder cases (see
  the limits below).

#### Same prompt, another model

A third measurement on the same day keeps the set and the prompt (`classify@2`) and
changes the model to **Groq `openai/gpt-oss-20b`** (free tier, one pass, because of
the 100-requests-a-day limit):

| Report | Model | Passes | Correct per pass | macro-F1 | Control |
|---|---|---:|---|---:|---:|
| [gemini classify@2](ai-eval/2026-12-28-gemini-3.5-flash-lite-classify@2.md) | Gemini `models/gemini-3.5-flash-lite` | 3 | 40, 41, 42 / 42 | 0.951 / 0.975 / 1.000 | 0.445 |
| [gpt-oss classify@2](ai-eval/2026-12-28-gpt-oss-20b-classify@2.md) ([record](ai-eval/2026-12-28-gpt-oss-20b-classify@2.json)) | Groq `openai/gpt-oss-20b` | 1 | 39 / 42 | 0.928 | 0.445 |

| Case | Label | Gemini (3 passes) | gpt-oss-20b |
|---|---|---|---|
| `e06` "Great, another update and the dark mode is gone again. Fantastic work." | bug | **praise**, bug, bug | **praise** |
| `e31` "Thanks for nothing. Three tickets and no reply." | bug | bug, bug, bug | **praise** |
| `e32` "lol" | spam | **praise**, **praise**, spam | **question** |

- gpt-oss-20b scores below Gemini's worst pass. It misses both sarcastic complaints:
  `bug` recall is 0.818 and `praise` precision 0.833, where Gemini's `classify@2`
  passes had 0.970 and 0.909. The weakness is the same one `classify@4` was written
  for, so this model is the natural next target for that prompt.
- The control is identical (0.445) in both reports, so only the model changed.
- With one pass, gpt-oss-20b's own spread is unknown, and the gap to Gemini's
  worst pass is one case. The ordering is clear; how big the gap is would need
  more passes.

To reproduce (the key comes from the environment; check the exact model id your key
can use first):

```bash
curl -s -H "Authorization: Bearer $AI_EVAL_API_KEY" \
  https://generativelanguage.googleapis.com/v1beta/openai/models | grep -o '"id": *"[^"]*lite[^"]*"'
M=models/gemini-3.5-flash-lite
for v in 2 4; do
  pnpm --filter backend-nestjs run ai:eval -- --prompt classify@$v --provider gemini --model "$M" \
    --repeat 3 --delay-ms 4500 --out "docs/evidence/ai-eval/$(date +%F)-${M#models/}-classify@$v"
done
```

A new run gives new answers, because the provider is not deterministic. To check the
committed numbers without a key:

```bash
pnpm --filter backend-nestjs run ai:eval -- --rescore "$PWD/docs/evidence/ai-eval/2026-12-28-gemini-3.5-flash-lite-classify@2.json"
pnpm --filter backend-nestjs run ai:eval -- --rescore "$PWD/docs/evidence/ai-eval/2026-12-28-gemini-3.5-flash-lite-classify@4.json"
pnpm --filter backend-nestjs run ai:eval -- --rescore "$PWD/docs/evidence/ai-eval/2026-12-28-gpt-oss-20b-classify@2.json"
```

All three reproduce the committed reports byte for byte (checked on 2026-12-28 with
`diff`).

## Secrets

- The key is read from `AI_EVAL_API_KEY` only, never from argv (so not in shell
  history or `ps`), and is replaced by `[redacted]` in any recorded error
  (`evaluate.spec.ts`, *never writes the API key*).
- The six committed files contain no error message (0 invalid answers, no
  *Errors* section) and no key-shaped string. Check, in the shell that holds the
  key: `grep -rF "$AI_EVAL_API_KEY" docs/evidence/ai-eval || echo "key absent"`.

## Automated checks

| Command | Result (2026-12-28) |
|---|---|
| `NODE_OPTIONS=--experimental-vm-modules pnpm --filter backend-nestjs exec jest` | 114 suites, 766 tests passed |
| `NODE_OPTIONS=--experimental-vm-modules pnpm --filter backend-nestjs exec jest src/apps/ai` | 14 suites, 117 tests passed (metrics, dataset, labelling, evaluate with pinned control scores) |
| `pnpm --filter backend-nestjs run build` | OK |
| `bash scripts/check-env-example.sh` | clean (`AI_EVAL_API_KEY` documented) |
| `ai:eval --rescore` on the three committed records | identical to the committed reports |

## Limits of this evidence and weaknesses of the set

- **One annotator.** No second labeller, so there is no inter-annotator
  agreement. Some cases have no single right answer (`lol`, "Thanks for nothing",
  a feature request), and the `doubt` field marks them but does not resolve them.
- **Small.** About 10 cases per category: one case moves accuracy by 2.4 points and
  a category's recall by about 10. Differences of one or two cases are noise.
- **Synthetic.** The messages were written by Claude to be hard, not sampled from
  real traffic. The hard cases are over-represented, so the score is pessimistic
  for easy traffic and says nothing about kinds of messages nobody thought of.
- **Written by a model of the same kind as the one evaluated.** Its phrasing may be
  easier for language models than real users' phrasing.
- **Balanced classes, English-heavy.** Real support traffic is not balanced, and
  only two messages are in another language.
- **Non-deterministic provider.** The OpenAI-compatible path sends no temperature,
  so the provider default applies. The repeats show the spread; they do not remove it.
- **Near the ceiling.** Gemini Flash-Lite gets 97–99% on this set, so it can only
  show small differences. The set should grow with the cases that real traffic gets
  wrong.
- **All measurements on one day.** They show the effect of a prompt change and of a
  model change, not drift over time. The second model has a single pass.
- **The model evaluated is not the production default.** The measurements use a
  free-tier model; the default `AI_MODEL` is `claude-opus-5-5`. Re-run the command
  with `--provider anthropic` to measure it.
- **`classify` only.** `ai.extract` has no labelled set.
- **No held-out set.** `classify@4` was written on 2026-12-23, before the set was
  labelled and before any live run, so it was not tuned on these answers. A later
  version written after reading these reports would be, and would need new cases
  to show a real gain.
