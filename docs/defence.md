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

## The additional features, in plain language

What each delivered feature does for the person using the product, without
implementation detail. Technical detail lives in the linked evidence notes.

- **AI node** — Ask the computer to sort and pull key facts out of text for you, instead of reading everything yourself. ([AI-NODE](evidence/AI-NODE.md))
- **Prompt versioning** — Wording instructions to the AI are kept as versions you can compare, so a change never silently makes answers worse. ([AI-PROMPT](evidence/AI-PROMPT.md))
- **Administration area** — Team admins can suspend an account and switch off its automations when something is misbehaving. ([ENG-ADMIN](evidence/ENG-ADMIN.md))
- **Decision records** — Every important choice is written down with its reasons, so anyone can see why the product is built the way it is. ([ENG-ADR](evidence/ENG-ADR.md))
- **Background execution** — Long automations keep running reliably in the background and pick up where they left off if something restarts. ([ENG-ASYNC](evidence/ENG-ASYNC.md))
- **New services without a rewrite** — New tools can be connected (even your own internal ones) without rebuilding the product. ([ENG-EXT](evidence/ENG-EXT.md))
- **Automatic retries** — When a step fails, it tries again a few times on its own; what still fails is parked safely where you can look at it and replay it, never silently lost. ([ENG-RETRY](evidence/ENG-RETRY.md))
- **Shareable workflow recipes** — Share a finished automation as a template; someone else copies it and connects their own accounts. ([ENG-TEMPLATES](evidence/ENG-TEMPLATES.md))
- **Safer sign-in** — Guessing passwords is slowed down automatically, and sign-in redirects and codes cannot be replayed by an attacker. ([SEC-AUTH](evidence/SEC-AUTH.md))
- **Locked-up stored secrets** — Access tokens the product keeps for you are scrambled; if the database is copied, the secrets inside are useless without the key. ([encryption at rest](security/encryption-at-rest.md))
- **Library safety checks** — A new piece of outside software with a known security flaw cannot be merged until it is fixed. ([dependency scanning](security/dependency-scanning.md))
- **Your data, your rights** — Download everything stored about you, or delete your account and have your data erased. ([SEC-GDPR](evidence/SEC-GDPR.md))
- **No calling private addresses** — An automation cannot be tricked into knocking on internal-only network addresses. ([SSRF](security/ssrf.md))
- **Threat review** — We wrote down how someone might try to abuse unattended automations, and what watches for each attempt. ([threat model](security/threat-model.md))
- **Automatic backups** — The database is backed up every hour and can be restored after a disaster. ([SYS-BACKUP](evidence/SYS-BACKUP.md))
- **Health at a glance** — Status pages say exactly which part (database, queues, sign-in providers) is down, in seconds. ([SYS-HEALTH](evidence/SYS-HEALTH.md))
- **Runs on Kubernetes** — The whole product runs on a managed cluster that keeps copies running and restarts what crashes. ([SYS-K8S](evidence/SYS-K8S.md))
- **See everything the automations do** — Dashboards show runs, failures and timing per workflow, so nothing happens invisibly. ([SYS-OBS](evidence/SYS-OBS.md))
- **One-click releases** — Every version is published automatically (server, website and phone app), with a one-step rollback if a release is bad. ([SYS-RELEASE](evidence/SYS-RELEASE.md))
- **No secrets in the code** — Automatic scans stop passwords and keys from ever being committed or written to logs. ([SYS-SECRETS](evidence/SYS-SECRETS.md))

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
