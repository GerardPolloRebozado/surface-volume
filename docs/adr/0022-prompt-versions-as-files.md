# ADR 0022 — Prompt versions are committed files

- Status: **Accepted**
- Date: 2026-12-15
- Amends: [ADR 0019](0019-ai-node.md) (where the AI node's instructions live)

## Context

The AI node's instructions were string constants in `ai.request.ts` (`SYSTEM`,
`promptFor`), and `openai-compatible.model.ts` added one more line of its own. A
prompt edit that broke the sorting could only be undone by another code change and
a deploy, and there was no way to measure two versions against each other.

The schema has `prompts` / `prompt_versions` tables from the initial migration.
Nothing writes or reads them.

## Decision

**Every instruction sent to a model is a versioned file under
`packages/backend-nestjs/prompts/`.**

- `<task>/v<n>.md` holds one version. A front matter block gives `id`
  (`<task>@<n>`, which must match the path), `task`, `date` and `changelog`. Three
  sections follow: `## system`, `## prompt` and `## schema fallback`. Placeholders
  (`{{categories}}`, `{{fields}}`, `{{instructions}}`, `{{text}}`, `{{schema}}`)
  are checked per task, and any other placeholder refuses the file.
- `active.json` maps each task to the version used when a node pins none.
- A node can pin a version through its `promptVersion` input. That is workflow
  configuration, so saving it creates a new `WorkflowVersion`.
- `PromptLibrary` re-reads the files on each resolve and re-parses one only when
  its content has changed. An edit to `active.json` is therefore picked up by the
  next run, with no restart.
- The boot fails if an active version does not load. An unknown pinned version
  fails the step as `fatal` before any call is made.
- The chosen id goes into `AiRequest.promptVersion`. It is therefore part of the
  cache key, it appears in `meta.promptVersion` and in the dry run, and it is
  stored in `ai_invocations.request`.
- The deterministic model reads `- <category>: term, term` signal lines from the
  system prompt it receives. Without that, the offline model would ignore the
  instructions and every version would score the same.
- `pnpm --filter backend-nestjs run prompts:compare -- <a> <b>` scores two versions
  on a committed dataset (at least 10 cases) with one named measure, `accuracy`,
  and needs no database, network or key.

## Alternatives

- **The existing DB tables.** These need a seed or an admin API before the first
  run, and the compare command would need a database. Git already provides the
  history, dates and review. The tables stay as they are, unused, and
  `ai_invocations.prompt_version_id` stays null.
- **An environment variable per task.** Changing it needs a restart, and nothing
  records what each value meant.

## Consequences

- Rolling back through `active.json` applies to the whole server; a pin on the node
  applies to one workflow.
- In a container, `prompts/` is copied into the image. To roll back without
  rebuilding, mount the folder and point `AI_PROMPTS_DIR` at it.
- The deterministic comparison measures how the offline stand-in follows the
  signal lines, not how a real model reads the prose. It catches a version that
  drops or corrupts its instructions, as `classify@3` does. It is not a quality
  benchmark for a live model.
