# Defence pack

Live-demo script, fallback recording steps, rehearsal checklist and the
post-mortem skeleton for the final defence. Issue #258; workflow evidence in
[demo-workflow](evidence/demo-workflow.md).

## Live demo script

1. **Problem.** Surface Volume is an AREA platform: connect services, then
   react automatically when something happens.
2. **Sign in.** Four locales in the picker (EN/FR/CA/ES). Sign in with the
   demo account (`pnpm --filter backend-nestjs run seed:demo` prints a fresh
   one, or reuse the seeded user below).
3. **Connect.** Services page: OAuth2 delegated access (Google, Spotify,
   Twitch, Notion). Credentials are AES-256-GCM encrypted at rest; a tampered
   or misplaced ciphertext is refused ([encryption-at-rest](security/encryption-at-rest.md)).
4. **Build.** Open the seeded workflow "Final demo - four reactions and
   condition": timer trigger → AI `classify` → filter condition
   (`confidence > 0.5`) → AI `extract` → AI `classify` → AI `extract`.
   Point at the `{{ }}` key paths between nodes (`trigger.fired_at`,
   `classify_1.category`, `extract_2.severity`, …) and the declared outputs
   the builder validates on save.
5. **Run.** Test run in the builder, or Run now on the workflows list. The
   run is planned in Postgres first; the Rust runner executes one planned
   call at a time.
6. **Run detail.** Steps succeeded list with per-step inputs/outputs; show
   the interpolated values arriving from previous nodes. Failure semantics
   in 30 seconds: bounded exponential retry, dead letters with replay,
   trigger-event dedupe.
7. **Architecture.** NestJS planner + BullMQ per-step jobs + Rust runner +
   Postgres source of truth with a 30-minute repair cron
   ([ENG-ASYNC](evidence/ENG-ASYNC.md)); OTel metrics/traces/logs to
   Prometheus/Tempo/Loki with provisioned dashboards.
8. **Trade-off.** One accepted trade-off, from the post-mortem below.

The whole flow is deterministic offline (no provider keys needed): the four
reactions use the deterministic AI model, so the demo cannot fail on
third-party availability.

## Fallback recording

Record on a machine with the full stack running (datastores, API, runner, web):

1. `pnpm --filter backend-nestjs run seed:demo` in one terminal; keep the
   printed demo email/password, workflow id and run id.
2. Browser: sign in with the demo account, open Workflows, open the demo
   workflow in the builder, click **Test run**, wait for the succeeded
   status.
3. Open Runs, open the newest run, scroll the six succeeded steps with
   their inputs/outputs.
4. Terminal fallback if the UI fails live: `bash scripts/verify-demo-workflow.sh`
   and show its output.

Automated rehearsal of exactly this flow was run on 2026-12-30 (headless
browser): sign-in, builder test run succeeded, run detail showed all six
steps with interpolated inputs, no dead letters (recorded on issue #258).
A screen recording of that automated run is committed at
[demo-recording.webm](defence/demo-recording.webm): sign-in as the seeded
demo user, builder test run to "Run Succeeded", then the run detail page.
Re-record with a real browser before the defence if a human-paced take is
preferred; the steps above are the script.

## Rehearsal checklist (2027-01-02)

- [ ] Clean-stack smoke: datastores, API, runner, web up; demo seeded.
- [ ] Live script above run top to bottom on the hand-in build.
- [ ] Fallback recording captured and played back once from the hand-in machine.
- [ ] Each member can explain their post-mortem decision below.
- [ ] Output is a fix list only; no new features after rehearsal.

## Post-mortem (to complete with the team before the defence)

1. **What the spikes showed.** One paragraph per spike (backend, KMP
   frontend, workflow engine/queue, AI node): what held up, what changed.
2. **What moved past 1 December and why.** OIDC, four locales, the WCAG
   audit, and late catalogue landings (backup, K8s, templates marketplace,
   secret-scan CI), each with the reason it slipped or was pulled forward.
3. **Larger than its category.** Name the features that outgrew their
   estimate and what the miss was.
4. **Accepted trade-off.** The planner/runner split (NestJS plans, Rust
   executes one HTTP call per step, Postgres is the truth) and its cost:
   one HTTP hop per step, at-least-once delivery.
5. **What we would do differently.**
6. **Per-member decisions.** Each member: the decision you can defend in the
   room, in 3–5 sentences. (To fill in per member before 2027-01-02 noon.)
