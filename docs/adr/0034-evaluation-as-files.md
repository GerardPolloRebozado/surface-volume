# ADR 0034 — Model evaluation is a committed labelled set and committed reports

- Status: **Accepted**
- Date: 2026-12-23
- Amends: [ADR 0022](0022-prompt-versions-as-files.md) (how prompt versions are measured)

## Context

`prompts:compare` (ADR 0022) scores two prompt versions with the deterministic
stand-in only. It shows that a version change is measurable. It cannot say how a
real model classifies, and its 14 cases were written together with `classify@2`.

AI-EVAL has to score a real model against labels made by a person, keep the
deterministic implementation as a control, and keep dated measurements that name
the model. The schema has `eval_datasets`, `eval_cases`, `eval_runs` and
`eval_results` tables from the initial migration. Nothing writes or reads them.

## Decision

**The labelled set, the evaluation records and the reports are files in git, and
every evaluation also runs the deterministic control.**

- The labelled set is `packages/backend-nestjs/prompts/datasets/classify-support-eval.json`.
  Its `labels` block (`labelledBy`, `date`, `method`, `guideline`) is required. The
  parser refuses a set with fewer than 15 cases or with an unlabelled case.
  Labelling follows `prompts/datasets/LABELLING.md`.
- `pnpm --filter backend-nestjs run ai:eval` sends each case through the node's own
  request path (`classifyTask` → `renderPrompt` → `buildRequest` → `LanguageModel`).
  It always scores `DeterministicModel` on the same cases and prompt, and adds a live
  model when `--provider` and `--model` are given.
- The headline metric is **macro-F1** over the categories. An error or an answer
  outside the categories counts as wrong.
- `--out` writes a Markdown report and a JSON record of every raw answer, under
  `docs/evidence/ai-eval/`. `--rescore` recomputes the report from the record,
  offline.
- The live key is read from `AI_EVAL_API_KEY` only and is scrubbed from recorded
  error messages. The connection goes through `readConnection`, so
  `assertSafeBaseUrl` applies to a custom base URL.

## Alternatives

- **The `eval_*` tables.** Results would live in one developer's database. The
  evaluator could not see them in the repository, and the command would need a
  database. A reviewer can diff committed files, and git dates them. The tables
  stay as they are, unused, like `prompts` / `prompt_versions` (ADR 0022).
- **Extend `prompts:compare`.** Its job is a quick, key-free regression check
  between two versions. Live calls, repeats, rate limits and provenance would turn
  it into a different tool, so AI-EVAL gets its own command and reuses its dataset
  parser.
- **Accuracy as the metric.** Accuracy rewards a model that sends everything to the
  biggest category. Routing needs every category to work, so a missed `spam` or
  `bug` has to show.

## Consequences

- A live measurement needs a person with a key. Reproducing the metric does not:
  `--rescore` recomputes it from the committed record, and the control runs offline.
- Live answers are not reproducible call for call. Reports keep several passes and
  show min / mean / max, and a change smaller than that spread is not claimed.
- Changing a label after a measurement makes old reports stale. The guide asks for
  a separate commit and new measurements.
