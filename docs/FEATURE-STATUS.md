# Feature status — source of truth

Checked against the 30 December tree: `dev` @ `86811fe`, including merged PRs
#241 (threat model), #252 (WCAG), #254 (OpenAPI), #256 (demo workflow), #271
(ENG-ASYNC evidence) and #272 (OIDC secret encryption), updated 2027-01-01
after #253 (AI-EVAL) and #282 (Gmail SMTP) merged. The original snapshot
was generated 2026-12-01 from the four subject PDFs, every GitHub issue and PR,
the whole working tree, and the commands listed in [§7](#7-commands-actually-run);
it was updated 2026-12-07 (OIDC), 2026-12-11 (EN+FR), 2026-12-26 (WCAG) and
reconciled 2026-12-30 (#247) and updated 2027-01-01 for the #253/#282 merges.
Rows depending on the still-open PR #275 (SEC-CRYPTO AAD) say so explicitly.

> **How to read this.** Status describes what the code in this checkout actually
> does. It is not a restatement of the plan, an issue title, or a doc claim.
> `IMPLEMENTED` = the acceptance points are observable in code/tests;
> `PARTIAL` = some are; `ABSENT` = only requirement text, a DB table or a UI stub
> exists. Empty tables for undelivered features are intentional
> ([backend AGENTS.md](../packages/backend-nestjs/AGENTS.md)) and are **not**
> evidence of delivery. Where docs and code disagree, the code is the source of
> truth and the disagreement is recorded in [§5](#5-stale-or-conflicting-sources).

**Bottom line (30 December):** the common base is implemented, including the
four-reaction demo workflow, four locales, the WCAG 2.2 AA audit and full
OpenAPI contract checks. **All 24 catalogue features are implemented**. SEC-CRYPTO's
remaining AAD half is in open PR #275. GitHub state lags merges because PRs
target `dev`: keyword links do not auto-close issues, so delivered issues were
closed manually — see [§4](#4-github-issues-vs-reality).

---

## 1. Sources read

| Source | Used as |
|---|---|
| [area-project.pdf](area-project.pdf) (text: [area-project.md](area-project.md)) | Common base, milestones, quantitative rules, documentation duties |
| [area-bootstrap.pdf](area-bootstrap.pdf) (text: [surface-volume-bootstrap.md](surface-volume-bootstrap.md)) | Spikes, weighted matrix, ADR and task-breakdown exercises |
| [area-additional_features.pdf](area-additional_features.pdf) (summary: [catalogue.md](organization/catalogue.md)) | The 24 feature IDs and their acceptance criteria — the PDF wording wins where the summary differs |
| [area-security_evidence.pdf](area-security_evidence.pdf) | Required evidence shape: Feature / Attack scenario / Reproduction / Observed evidence / Protection / Verification / Limits |
| [PLAN.md](organization/PLAN.md), [catalogue.md](organization/catalogue.md) | What was *planned* (24 features selected; 8 MVP + 16 final) |
| `gh issue list --state all`, `gh issue view`, `gh pr list --state all`, `gh pr view` | Issue/PR state and bodies, as of 2026-12-30 |
| Working tree | Every status in this document |

This model cannot read binary PDFs directly; the text was extracted with poppler
`pdftotext`. `area-project.pdf` already has a checked-in transcription; the
other three do not, so their extracted content is summarised here.

---

## 2. Subject common base

| Requirement | Status | Where implemented | Gap / note |
|---|---|---|---|
| Local register, confirm, sign in, sign out | IMPLEMENTED | [auth.controller.ts:48](../packages/backend-nestjs/src/auth/auth.controller.ts#L48), [credentials.service.ts:6](../packages/backend-nestjs/src/auth/credentials.service.ts#L6), [email-verification.controller.ts:32](../packages/backend-nestjs/src/auth/email-verification.controller.ts#L32), [authentication-storage.service.ts:126](../packages/backend-nestjs/src/auth/authentication-storage.service.ts#L126) | scrypt hashing, single-use email token, refresh rotation |
| JWT middleware / protected routes | IMPLEMENTED | [app.module.ts:53](../packages/backend-nestjs/src/app.module.ts#L53), [jwt-auth.provider.ts:10](../packages/backend-nestjs/src/auth/jwt-auth.provider.ts#L10), [token.service.ts:7](../packages/backend-nestjs/src/auth/token.service.ts#L7), [main.ts:21](../packages/backend-nestjs/src/main.ts#L21) | Global guard comes from `@nestjs/authentication` |
| OIDC / external identity provider | IMPLEMENTED (7 Dec) | [oidc.module.ts](../packages/backend-nestjs/src/auth/oidc/oidc.module.ts), [oidc.controller.ts](../packages/backend-nestjs/src/auth/oidc/oidc.controller.ts), [oidc.service.ts](../packages/backend-nestjs/src/auth/oidc/oidc.service.ts), [ADR 0017](adr/0017-oidc-login.md) | Discovery, PKCE, signed ID-token validation, link/unlink and OpenAPI routes. Limits: multiple DB providers supported (plus env fallback), verified email required, no inbound OIDC rate limit yet |
| OAuth2 delegated access and credential lifecycle | IMPLEMENTED | [oauth-connect.controller.ts](../packages/backend-nestjs/src/connections/oauth-connect.controller.ts), [oauth-connect.service.ts](../packages/backend-nestjs/src/connections/oauth-connect.service.ts), [connections.service.ts](../packages/backend-nestjs/src/connections/connections.service.ts), [run-context.ts](../packages/backend-nestjs/src/workflow/run-context.ts) | Authorize, single-use state, code exchange and encrypted upsert for Google, Spotify, Twitch and Notion. Tokens refresh lazily at use. A scheduled refresh job and provider-side revoke are still absent. Pasting a token remains available. |
| Subscribe to services | IMPLEMENTED | [connections.controller.ts:19](../packages/backend-nestjs/src/connections/connections.controller.ts#L19) | Test/recheck and revoke included |
| Service discovery (`GET /apps`) | IMPLEMENTED | [apps.controller.ts:37](../packages/backend-nestjs/src/apps/apps.controller.ts#L37), [apps/index.ts:13](../packages/backend-nestjs/src/apps/index.ts#L13), [apps.dto.ts:3](../packages/backend-nestjs/src/apps/apps.dto.ts#L3) | Generated from code; no second catalogue; includes custom connectors |
| AREA workflow, one condition, several reactions | IMPLEMENTED (model + engine) | [workflow.types.ts:1](../packages/backend-nestjs/src/workflow/workflow.types.ts#L1), [definition.ts:11](../packages/backend-nestjs/src/workflow/definition.ts#L11), [planner.ts:62](../packages/backend-nestjs/src/workflow/planner.ts#L62), [conditions.ts:3](../packages/backend-nestjs/src/workflow/conditions.ts#L3) | No structural cap of four; branch/filter/delay/loop supported |
| At least four reaction nodes demonstrated | IMPLEMENTED | [seed-demo-workflow.ts](../packages/backend-nestjs/scripts/seed-demo-workflow.ts), [verify-demo-workflow.sh](../scripts/verify-demo-workflow.sh), [demo-workflow evidence](evidence/demo-workflow.md) | One trigger, one condition (`confidence > 0.5`) and four deterministic AI reactions chained by `{{ }}` key paths, verified end-to-end (API seed and browser test run, 2026-12-29/30). Verification uses a manual run because the timer's first scheduled fire is one interval after enable; the fallback recording is still tracked in #258 |
| Key paths `{{ trigger.x }}`, declared outputs | IMPLEMENTED | [definition.ts](../packages/backend-nestjs/src/workflow/definition.ts), [inputs.ts](../packages/backend-nestjs/src/workflow/inputs.ts), [workflow-engine.md](agents/workflow-engine.md) | Save rejects paths to unknown nodes, later nodes and keys not declared by trigger/action outputs; `loopItem` is declared by loop nodes. Missing values at runtime become `''` |
| Hooks start runs without a client open | IMPLEMENTED | [schedule.service.ts:89](../packages/backend-nestjs/src/scheduler/schedule.service.ts#L89), [hooks.service.ts:50](../packages/backend-nestjs/src/hooks/hooks.service.ts#L50) | `DISABLE_CRONS=1` disables them in tests/CI |
| Event dedup, no indefinite replay | IMPLEMENTED | [triggers.service.ts:185](../packages/backend-nestjs/src/triggers/triggers.service.ts#L185), [event-id.ts:4](../packages/backend-nestjs/src/triggers/event-id.ts#L4) | `ON CONFLICT (trigger_id, external_id) DO NOTHING`; only inserted events create runs |
| First poll seeds the cursor and emits nothing | IMPLEMENTED | [new-starred-email.trigger.ts:68](../packages/backend-nestjs/src/apps/gmail/triggers/new-starred-email.trigger.ts#L68), [file-updated.trigger.ts:113](../packages/backend-nestjs/src/apps/drive/triggers/file-updated.trigger.ts#L113), [poll-helpers.ts:66](../packages/backend-nestjs/src/apps/mastodon/triggers/poll-helpers.ts#L66) | Do not "fix" this |
| OpenAPI description + browsable UI | IMPLEMENTED | [main.ts:45](../packages/backend-nestjs/src/main.ts#L45) | Swagger UI at `/api`, JSON at `/api-json`, file written on startup. A CI test fails when a registered route is undocumented, a status code or schema disagrees with the handler, or a real response does not match its documented schema ([openapi.e2e-spec.ts](../packages/backend-nestjs/test/openapi.e2e-spec.ts)) |
| Web client (all main screens) | IMPLEMENTED | [index.astro](../packages/web/src/pages/index.astro), [workflows.astro](../packages/web/src/pages/workflows.astro), [builder/[...id].astro](<../packages/web/src/pages/builder/[...id].astro>), [Builder.tsx:324](../packages/web/src/routes/Builder.tsx#L324), [Runs.tsx](../packages/web/src/routes/Runs.tsx) | Builder is a React Flow canvas; runs detail shows step inputs/outputs |
| Mobile client (Android + others), configurable server URL | IMPLEMENTED | [App.kt:14](../packages/frontend-kmp/shared/src/commonMain/kotlin/org/surfacevolume/surface/App.kt#L14), [DashboardScreen.kt:60](../packages/frontend-kmp/shared/src/commonMain/kotlin/org/surfacevolume/surface/screens/dashboard/DashboardScreen.kt#L60), [ApiConfig.kt:5](../packages/frontend-kmp/shared/src/commonMain/kotlin/org/surfacevolume/surface/ApiConfig.kt#L5), [ServerAddress.kt](../packages/frontend-kmp/shared/src/commonMain/kotlin/org/surfacevolume/surface/ServerAddress.kt), [ServerAddressDialog.kt](../packages/frontend-kmp/shared/src/commonMain/kotlin/org/surfacevolume/surface/screens/ServerAddressDialog.kt), [SettingsStorage.kt](../packages/frontend-kmp/shared/src/commonMain/kotlin/org/surfacevolume/surface/SettingsStorage.kt), [MainActivity.kt:15](../packages/frontend-kmp/androidApp/src/main/kotlin/org/surfacevolume/surface/MainActivity.kt#L15) | Android, desktop, iOS and web/Wasm targets. Server address is editable at runtime (sign-in screen and Settings), validated and persisted per device; the build-time URL is only the default. **Deviation:** a minimal linear builder exists on mobile ([BuilderScreen.kt:50](../packages/frontend-kmp/shared/src/commonMain/kotlin/org/surfacevolume/surface/screens/dashboard/BuilderScreen.kt#L50)) although the subject makes building mobile-only out of scope |
| EN, FR, CA and ES on the whole main flow | IMPLEMENTED | [i18n/locales.ts](../packages/web/src/i18n/locales.ts), [i18n/fr.ts](../packages/web/src/i18n/fr.ts), [middleware.ts](../packages/web/src/middleware.ts), [i18n/Strings.kt](../packages/frontend-kmp/shared/src/commonMain/kotlin/org/surfacevolume/surface/i18n/Strings.kt), [StringsTest.kt](../packages/frontend-kmp/shared/src/commonTest/kotlin/org/surfacevolume/surface/i18n/StringsTest.kt) | Updated 2026-12-29 (#249) from EN+FR to four locales; `pnpm i18n:check` covers 375 web and 287 mobile keys in each locale. Picker on sign-in, register and Settings on both clients; web also on the landing page. Persisted per device (cookie / platform storage), English fallback. Server-supplied catalogue labels, API messages and e-mails stay English ([i18n.md](i18n.md)) |
| WCAG AA + committed audit report | IMPLEMENTED (26 Dec) | [web.md](accessibility/web.md), [android.md](accessibility/android.md), [accessibility-audit.md](evidence/accessibility-audit.md), [scripts/audit-a11y.sh](../scripts/audit-a11y.sh) | WCAG 2.2 AA audit of the PLAN screens. Final axe run: 0 violations; token contrast: 0 AA failures. Residuals (canvas pointer limits, Android runs list as run result, TalkBack not run, axe incomplete contrast) are in the reports |
| Reproducible Docker Compose; server + web reachable | IMPLEMENTED | [app compose](../deploy/app/docker-compose.yml), [datastores compose](../deploy/datastores/docker-compose.yml), [observability compose](../deploy/observability/docker-compose.yml), [README.md:228](../README.md#L228) | Three Compose projects; healthchecks only on Postgres/Redis |
| Installable Android application | IMPLEMENTED | [README.md § Android app](../README.md#android-app-apk), [frontend-kmp/Dockerfile](../packages/frontend-kmp/Dockerfile), [deploy/app/docker-compose.yml](../deploy/app/docker-compose.yml), [client.apk.ts](../packages/web/src/pages/client.apk.ts) | The Compose `mobile` service builds the debug APK into `dist/android/client.apk`; the web serves it at `/client.apk`. `./gradlew :androidApp:assembleDebug` and the PR CI artifact still work |

---

## 3. The 24 catalogue features

All 24 were selected in [PLAN.md:28](../docs/organization/PLAN.md#L28).
Acceptance text is in [catalogue.md](organization/catalogue.md) and, authoritative,
in [area-additional_features.pdf](area-additional_features.pdf).

### 3.1 MVP features

| Id | Status | Where implemented / evidence | Gap |
|---|---|---|---|
| AI-PROMPT | IMPLEMENTED | [prompts/](../packages/backend-nestjs/prompts/), [prompt-library.ts](../packages/backend-nestjs/src/apps/ai/prompt-library.ts), [prompt-compare.ts](../packages/backend-nestjs/src/apps/ai/prompt-compare.ts), [ADR 0022](adr/0022-prompt-versions-as-files.md), [evidence](evidence/AI-PROMPT.md) | Versions are committed files, not the `prompt_versions` tables (unused). Comparison covers `classify` with the deterministic model only |
| ENG-ADR | IMPLEMENTED | [docs/adr/](../docs/adr/), engine record [0007-workflow-versioned-jsonb.md](../docs/adr/0007-workflow-versioned-jsonb.md), queue [0010-step-queue.md](../docs/adr/0010-step-queue.md) | 33 ADR files, all with a status line (missing dates on the earliest records are backfilled under #246); engine records [0007-workflow-versioned-jsonb](../docs/adr/0007-workflow-versioned-jsonb.md) and [0010-step-queue](../docs/adr/0010-step-queue.md); evidence [ENG-ADR.md](evidence/ENG-ADR.md). Duplicate numbers remain (0007x2, 0015x2, 0016x3, 0017x3, 0019x2, 0021x2) and are tracked in #246 |
| ENG-ASYNC | IMPLEMENTED | [workflow.queue.ts:49](../packages/backend-nestjs/src/queue/workflow.queue.ts#L49), [internal.controller.ts:17](../packages/backend-nestjs/src/internal/internal.controller.ts#L17), [step-runner.service.ts:82](../packages/backend-nestjs/src/internal/step-runner.service.ts#L82), [runner main.rs:103](../packages/runner-rs/src/main.rs#L103), [ADR 0010](../docs/adr/0010-step-queue.md), [evidence](evidence/ENG-ASYNC.md) | DB row committed before enqueue; the 30-minute repair cron re-enqueues due polls and stale or pending steps. Poll jobs omit the `trace` field documented at [architecture.md:77](agents/architecture.md) |
| ENG-EXT | IMPLEMENTED | [HOWTOCONTRIBUTE.md](../HOWTOCONTRIBUTE.md), [apps/index.ts](../packages/backend-nestjs/src/apps/index.ts), [apps.controller.ts](../packages/backend-nestjs/src/apps/apps.controller.ts), [evidence/ENG-EXT.md](evidence/ENG-EXT.md), [verify-eng-ext.sh](../scripts/verify-eng-ext.sh) | Final check: 12 apps in both `/apps` and `/about.json` with identical ids and field maps; mobile renders declared fields. Remaining limit: fixed `InputField.type` union |
| SEC-DEPS | IMPLEMENTED | [dependency-scanning.md](security/dependency-scanning.md), `dependency-review` and `audit` jobs in [magic_action.yml](../.github/workflows/magic_action.yml) | PRs cannot introduce high/critical dependency findings; weekly scheduled audit surfaces new advisories; accepted moderate overrides are documented in the note |
| SEC-SSRF | IMPLEMENTED | [plan-egress.ts:10](../packages/backend-nestjs/src/connections/plan-egress.ts#L10), [egress.ts:28](../packages/backend-nestjs/src/connections/egress.ts#L28), [executor.rs:401](../packages/runner-rs/src/executor.rs#L401), [client.rs:26](../packages/runner-rs/src/client.rs#L26), [security/ssrf.md](security/ssrf.md), [plan-egress.spec.ts](../packages/backend-nestjs/src/connections/plan-egress.spec.ts) | Verified 17/17 plan-egress tests plus 11 runner tests; reproduction script `scripts/verify-ssrf.sh`. The runner pins each request to its validated addresses. Limits: in-process `run` fetches not covered, cap applied after buffering; documented in [ssrf.md](security/ssrf.md) |
| SYS-HEALTH | IMPLEMENTED | [health.controller.ts](../packages/backend-nestjs/src/health/health.controller.ts), [evidence](evidence/SYS-HEALTH.md) | Liveness plus per-dependency readiness (database, Redis, hook runner, auth providers), each probe bounded to 800 ms, failures named with HTTP 503; evidence includes the stop-the-database procedure |
| SYS-SECRETS | IMPLEMENTED | [scan-secrets.sh](../scripts/scan-secrets.sh), [check-logs-for-secrets.sh](../scripts/check-logs-for-secrets.sh), [.gitleaks.toml](../.gitleaks.toml), [.env.example](../.env.example), [evidence/SYS-SECRETS.md](evidence/SYS-SECRETS.md), Secret scan job in [magic_action.yml](../.github/workflows/magic_action.yml) | Gitleaks scans the working tree and full history on PRs (#251); scripts and log scans remain for local verification |

### 3.2 Final features

| Id | Status | Where implemented / evidence | Gap |
|---|---|---|---|
| AI-GUARD | IMPLEMENTED | [guard.ts](../packages/backend-nestjs/src/apps/ai/guard.ts), [guard-attacks.json](../packages/backend-nestjs/prompts/datasets/guard-attacks.json), [ai-guard-check.ts](../packages/backend-nestjs/scripts/ai-guard-check.ts), [evidence](evidence/AI-GUARD.md) | Instruction-pattern detection, fixed-category PII redaction (`email`, `phone`, `card`) before send with byte-for-byte restore, verdicts recorded in `ai_invocations.guard_verdict`; 20-case corpus passes. Pattern-based detection limits are documented in the evidence note |
| AI-MULTIMODAL | IMPLEMENTED | [files.service.ts](../packages/backend-nestjs/src/files/files.service.ts), [multimodal.ts](../packages/backend-nestjs/src/apps/ai/actions/multimodal.ts), [evidence](evidence/AI-MULTIMODAL.md) | Uploads are content-addressed with size/type limits and 7-day retention cleanup; the node publishes deterministic transcript/description text for later key-path consumption. Deterministic stand-in only (no live transcription/vision), duration is declared not probed (see evidence) |
| AI-NODE | IMPLEMENTED | [apps/ai](../packages/backend-nestjs/src/apps/ai/), [ADR 0019](adr/0019-ai-node.md), [evidence](evidence/AI-NODE.md) | Declared fields render in the web builder and in the mobile builder inspector (generic field editor); the evidence note still lists mobile field rendering as a limit, which is outdated (see §5) |
| AI-EVAL | IMPLEMENTED | [eval/](../packages/backend-nestjs/src/apps/ai/eval/), [ai-eval.ts](../packages/backend-nestjs/scripts/ai-eval.ts), [labelled set](../packages/backend-nestjs/prompts/datasets/classify-support-eval.json), [ADR 0035](adr/0035-evaluation-as-files.md), [evidence](evidence/AI-EVAL.md) | 42 cases labelled by one team member; macro-F1 with a deterministic control and offline `--rescore`. Three dated measurements: Gemini Flash-Lite classify@2 0.975 → classify@4 0.991 mean macro-F1 (within spread); Groq gpt-oss-20b classify@2 0.928, below Gemini's worst pass. `classify` only |
| AI-REVIEW | IMPLEMENTED | [reviews.service.ts](../packages/backend-nestjs/src/internal/reviews.service.ts), [step-runner.service.ts](../packages/backend-nestjs/src/internal/step-runner.service.ts), [evidence](evidence/AI-REVIEW.md) | Review node suspends the run as `waiting` with a persisted task; approve/edit resumes with the decided value, reject and 1-minute-scale expiry finish as failed with distinct `status` outputs. Web queue acts, mobile lists read-only |
| ENG-ADMIN | IMPLEMENTED | [admin controller](../packages/backend-nestjs/src/admin/admin.controller.ts), [access policy](../packages/backend-nestjs/src/admin/access-policy.ts), [admin page](../packages/web/src/pages/admin.astro), [ADR 0028](adr/0028-administration-area.md), [evidence](evidence/ENG-ADMIN.md) | Role guard, suspension, app and connection disable, audited inspection and audit read exist with unit coverage. Limits: live reproduction is not recorded in the evidence note, and there is no mobile admin screen (ADR 0028) |
| ENG-RETRY | IMPLEMENTED | [step-runner.service.ts:264](../packages/backend-nestjs/src/internal/step-runner.service.ts#L264), [step_attempts](../docs/persistence.md#L140), [dead-letters.service.ts](../packages/backend-nestjs/src/workflow/dead-letters.service.ts), [evidence](evidence/ENG-RETRY.md) | Bounded exponential retry, dead-letter store with replay, and provider idempotency keys; the duplicate-execution window (provider key expiry, generic HTTP ignoring the header) is documented in the evidence note |
| ENG-TEMPLATES | IMPLEMENTED | [templates.service.ts](../packages/backend-nestjs/src/templates/templates.service.ts), marketplace + detail pages, [format v1](api/template-format.v1.md), [ADR 0023](adr/0023-template-visibility.md), [evidence](evidence/ENG-TEMPLATES.md) | Export strips credentials; import validates checksum/graph/required apps; use binds the importer's connections; public catalog, search, unlisted share tokens and mobile list/use are wired. Mobile publish/share actions remain web-only |
| SEC-AUTH | IMPLEMENTED | [auth-rate-limit.service.ts](../packages/backend-nestjs/src/auth/auth-rate-limit.service.ts), [auth.controller.ts](../packages/backend-nestjs/src/auth/auth.controller.ts), [oidc.config.loader.ts](../packages/backend-nestjs/src/auth/oidc/oidc.config.loader.ts), [evidence](evidence/SEC-AUTH.md) | Exact redirect allow list, single-use state, PKCE, sliding-window rate limit with 429 + Retry-After, mobile uses the same endpoints. MFA and provider-side revoke remain out of scope |
| SEC-CRYPTO | IMPLEMENTED + evidence | [encryption-at-rest.md](security/encryption-at-rest.md), [connection-crypto.service.ts](../packages/backend-nestjs/src/connections/connection-crypto.service.ts), [verify-crypto.sh](../scripts/verify-crypto.sh) | AES-256-GCM with a versioned keyring, `rotate:key` re-encryption, tamper refusal on run/poll/test/webhook paths. `verify-crypto.sh` checks dump, logs, Redis, rotation and a one-byte tamper over a full run. OIDC client secret encrypted since #272; AAD row binding for connection ciphertexts is in open PR #275 (legacy rows stay readable until `connections:bind-aad` runs); `rotate:key` does not rotate OIDC secrets yet |
| SEC-GDPR | IMPLEMENTED | [gdpr.service.ts](../packages/backend-nestjs/src/gdpr/gdpr.service.ts), [gdpr.controller.ts](../packages/backend-nestjs/src/gdpr/gdpr.controller.ts), Settings → Your data, [data inventory](security/gdpr-data-inventory.md), [evidence](evidence/SEC-GDPR.md) | Export strips credentials; erasure destroys connection blobs and de-identifies retained proof rows; 90-day run retention enforced and manually replayable. Provider-side revoke and mobile settings are documented limits |
| SEC-SSRF | see §3.1 | — | — |
| SEC-THREAT | IMPLEMENTED | [threat-model.md](security/threat-model.md), [evidence](evidence/SEC-THREAT.md), [verify-threat-model.sh](../scripts/verify-threat-model.sh) | STRIDE review, one ATT&CK-style chain, trust boundaries, implemented detection indicators; replayed SSRF step raises `security.ssrf.blocked`. Admin/grant indicators are code-tested, with live procedure in ENG-ADMIN |
| SYS-BACKUP | IMPLEMENTED | [backup sidecar](../deploy/datastores/docker-compose.yml), [scripts/backup.sh](../scripts/backup.sh), [scripts/restore.sh](../scripts/restore.sh), [ADR 0024](adr/0024-postgres-backup-restore.md), [evidence](evidence/SYS-BACKUP.md) | Hourly `pg_dump` to `backups/` outside the DB volume; one restore command; RPO one hour; 30-day retention; tokens in dumps are ciphertext |
| SYS-K8S | IMPLEMENTED (8 Dec) | [k8s/](../k8s/), [ADR 0030](adr/0030-release-and-local-cluster.md), [SYS-K8S.md](evidence/SYS-K8S.md) | Local kind cluster, Ingress, one API replica, two runner replicas, ConfigMap and Secret. Compose path in [ADR 0018](adr/0018-compose-deployment.md); not GKE |
| SYS-OBS | IMPLEMENTED | [metrics.ts:8](../packages/backend-nestjs/src/telemetry/metrics.ts#L8), [runs.controller.ts](../packages/backend-nestjs/src/workflow/runs.controller.ts), [three dashboards](../observability/grafana/dashboards/), [alert rules](../observability/grafana/provisioning/alerting/rules.yml), [Runs.tsx:33](../packages/web/src/routes/Runs.tsx#L33), [evidence](evidence/SYS-OBS.md) | Traces/metrics/logs, dashboards and persisted run records exist; HTTP metrics are exposed by the collector/Prometheus endpoints documented in the evidence note, not a Nest `/metrics` route. Some admin/mobile aggregate cards remain partial |
| SYS-RELEASE | IMPLEMENTED (7 Dec) | [magic_action.yml](../.github/workflows/magic_action.yml), [deploy.yml](../.github/workflows/deploy.yml), [deploy/gcp/](../deploy/gcp/), [ADR 0030](adr/0030-release-and-local-cluster.md), [SYS-RELEASE.md](evidence/SYS-RELEASE.md) | GHCR publish, tag release with changelog and APK, `/health` commit, Cloud Run rollback. The paid stack exists only while `DEPLOY=true`. Grafana on GCP exists only while `OBSERVABILITY=true` as well |
| SYS-SECRETS | see §3.1 | — | — |

Evidence notes required by [PLAN.md:222](organization/PLAN.md): **24 of 24** catalogue
features have an evidence note on `dev`. `docs/evidence/` holds 24 Markdown files:
21 catalogue notes ([AI-NODE](evidence/AI-NODE.md), [AI-PROMPT](evidence/AI-PROMPT.md), [AI-EVAL](evidence/AI-EVAL.md), [AI-GUARD](evidence/AI-GUARD.md),
[AI-MULTIMODAL](evidence/AI-MULTIMODAL.md), [AI-REVIEW](evidence/AI-REVIEW.md),
[ENG-ADMIN](evidence/ENG-ADMIN.md), [ENG-ADR](evidence/ENG-ADR.md),
[ENG-ASYNC](evidence/ENG-ASYNC.md), [ENG-EXT](evidence/ENG-EXT.md),
[ENG-RETRY](evidence/ENG-RETRY.md), [ENG-TEMPLATES](evidence/ENG-TEMPLATES.md),
[SEC-AUTH](evidence/SEC-AUTH.md), [SEC-GDPR](evidence/SEC-GDPR.md),
[SEC-THREAT](evidence/SEC-THREAT.md), [SYS-BACKUP](evidence/SYS-BACKUP.md),
[SYS-HEALTH](evidence/SYS-HEALTH.md), [SYS-K8S](evidence/SYS-K8S.md),
[SYS-OBS](evidence/SYS-OBS.md), [SYS-RELEASE](evidence/SYS-RELEASE.md),
[SYS-SECRETS](evidence/SYS-SECRETS.md)) plus three non-catalogue notes
([accessibility-audit](evidence/accessibility-audit.md),
[demo-workflow](evidence/demo-workflow.md), [MOBILE-APK](evidence/MOBILE-APK.md)).
Three more catalogue features are covered under `docs/security/`:
[ssrf.md](security/ssrf.md) (SEC-SSRF, following the
[PDF evidence template](area-security_evidence.pdf)),
[encryption-at-rest.md](security/encryption-at-rest.md) (SEC-CRYPTO) and
[dependency-scanning.md](security/dependency-scanning.md) (SEC-DEPS), for
24 of 24 in total.



---

## 4. GitHub issues vs reality

Issue state is a planning artefact, not delivery evidence. Snapshot at the
2026-12-30 reconciliation:

| Item | State | Reality |
|---|---|---|
| [#253 AI-EVAL](https://github.com/GerardPolloRebozado/surface-volume/issues/149) | MERGED 2027-01-01 | Delivered in PR #253 on `dev` (branch rebased and ADR renumbered to 0035 before merge); issue #149 closed manually |
| [#262 SEC-CRYPTO AAD](https://github.com/GerardPolloRebozado/surface-volume/issues/262) | OPEN, PR #275 | Part A (OIDC secret encryption) merged via #272; AAD row binding is in stacked PR #275, retargeted to `dev` |
| [#246 ADR numbering](https://github.com/GerardPolloRebozado/surface-volume/issues/246), [#247](https://github.com/GerardPolloRebozado/surface-volume/issues/247) this reconciliation, [#258 defence](https://github.com/GerardPolloRebozado/surface-volume/issues/258) | OPEN | Inventories/skeleton posted 2026-12-30; #253 has since landed as ADR 0035, which does not change the #246 renumber map |
| [#261 GitHub hygiene](https://github.com/GerardPolloRebozado/surface-volume/issues/261) | OPEN, mostly done | MVP milestone closed, merged branches deleted, deprecated label removed (2026-12-29); branch protection on `dev` still needs a repo admin |
| Delivered and closed manually | CLOSED | #218/#219/#145 (2026-12-29) and #148/#165/#267 (2026-12-30): PRs target `dev`, so keyword links do not auto-close issues on the `main` default branch |
| Pre-December planning issues (#26 Notion, #27 Spotify triggers, #28 Calendar, #89-#91 triggers 6-8) | CLOSED from that era | No longer accurate: Notion, Calendar, Spotify and Twitch apps with those triggers exist now; see the connector table below. Source of truth is §3 plus code, not those titles |



### Connectors actually shipped

From [apps/index.ts:13](../packages/backend-nestjs/src/apps/index.ts#L13)
(seed data and user-defined HTTP connectors aside):

| Service | Auth | Triggers / REActions | Definition |
|---|---|---|---|
| AI | `api_key` | actions `classify`, `extract` (deterministic offline or live provider) | [ai.app.ts:39](../packages/backend-nestjs/src/apps/ai/ai.app.ts#L39) |
| Calendar | `oauth2` (Google) | `event_starting_soon`, `new_event` triggers; `create_event`, `update_event` actions | [calendar.app.ts:15](../packages/backend-nestjs/src/apps/calendar/calendar.app.ts#L15) |
| Discord | webhook | `new_message_in_channel`, `new_member`, `new_thread` triggers; `send_message`, `send_embed`, `delete_message`, `create_invite` actions | [discord.app.ts:12](../packages/backend-nestjs/src/apps/discord/discord.app.ts#L12) |
| Google Drive | `oauth2` (Google) | `new_file_in_folder`, `file_updated` triggers; `create_folder`, `upload_file` actions | [drive.app.ts:14](../packages/backend-nestjs/src/apps/drive/drive.app.ts#L14) |
| Gmail | `oauth2` (Google) | `new_starred_email`, `new_email_matching_search` triggers; `send_email`, `add_label` actions | [gmail.app.ts:10](../packages/backend-nestjs/src/apps/gmail/gmail.app.ts#L10) |
| HTTP | none | `request` action + `poll` trigger, executed by the runner | [http.app.ts:108](../packages/backend-nestjs/src/apps/http/http.app.ts#L108) |
| Mastodon | `api_key` | triggers and actions declared in the app definition | [mastodon.app.ts:75](../packages/backend-nestjs/src/apps/mastodon/mastodon.app.ts#L75) |
| Notion | `oauth2` | `new_database_item`, `database_item_property_changed` triggers; `create_database_item`, `update_page_property` actions | [notion.app.ts:9](../packages/backend-nestjs/src/apps/notion/notion.app.ts#L9) |
| Slack | `api_key` | `new_channel_message`, `reaction_added` triggers; `send_message`, `set_channel_topic` actions | [slack.app.ts:9](../packages/backend-nestjs/src/apps/slack/slack.app.ts#L9) |
| Spotify | `oauth2` | `new_artist_release`, `new_podcast_episode` triggers; `add_tracks_to_playlist`, `save_to_library` actions | [spotify.app.ts:13](../packages/backend-nestjs/src/apps/spotify/spotify.app.ts#L13) |
| Timer | none | `every_day_at`, `every_interval` schedule triggers | [timer.app.ts:6](../packages/backend-nestjs/src/apps/timer/timer.app.ts#L6) |
| Twitch | `oauth2` | `stream_online`, `new_follower` triggers | [twitch.app.ts:11](../packages/backend-nestjs/src/apps/twitch/twitch.app.ts#L11) |
| Custom HTTP | user-defined | validated JSON spec, no executable code | [custom-connectors](../packages/backend-nestjs/src/custom-connectors/), [ADR 0014](../docs/adr/0014-custom-connectors.md) |



The subject's quantitative rules with M=4 (as recorded in the feature issues,
e.g. #150): S=12 built-in services (≥ 1+M = 5), 6 of 12 OAuth2 (at least half),
and triggers+actions across the apps above well above A+R ≥ 2M+2 = 10.
User-defined HTTP connectors come on top.

---

## 5. Stale or conflicting sources

The claims below were checked against the tree. Those marked **Resolved** were
corrected in the MVP review; the rest remain open:

- **Resolved.** [PLAN.md:76](../docs/organization/PLAN.md#L76) listed GitHub/Discord/Notion/Spotify/Clock as the service set. [ADR 0008:34](../docs/adr/0008-mvp-actions.md#L34) calls that table stale mock data, and the plan review now records the supersession explicitly; neither GitHub nor Clock exists in `src/apps/`.
- [docs/software/triggers/](software/triggers/triggers.md) and [actions/](software/actions/actions.md) are planning-era tables predating much of the current catalogue. They are marked superseded under #247; `GET /apps` generated from `src/apps/` is the source of truth. Some planned triggers listed there exist now (Spotify `new_artist_release`/`new_podcast_episode`, Twitch), others remain unimplemented.
- **Resolved.** README described a single `packages/api-client/` and `.github/workflows/generate-api-client.yml`. It now lists `api-client-kt`/`api-client-ts` ([generate-api-client.sh](../scripts/generate-api-client.sh)) and the real workflows.
- **Resolved.** [evidence/SYS-SECRETS.md:99](evidence/SYS-SECRETS.md#L99) said the secret scan was missing from PR CI. The Secret scan job (#251) now runs gitleaks over the working tree and full history in [magic_action.yml](../.github/workflows/magic_action.yml).
- **Resolved.** `testing.md` and `commands.md` documented four nonexistent smoke/helper scripts and `.github/workflows/ci.yml`; both now name the real scripts and the real workflow.
- **Resolved.** `runner-rs/AGENTS.md` documented `403 → auth_expired`; its table now matches [executor.rs:440](../packages/runner-rs/src/executor.rs#L440): only `401` expires the credential, a quota/rate-limit `403` is `rate_limited`, other `403` is `fatal`.
- [architecture.md:77](agents/architecture.md) documents a `trace` field in poll job payloads; [workflow.queue.ts:82](../packages/backend-nestjs/src/queue/workflow.queue.ts#L82) does not add one.
- **Resolved.** ADR 0005 claimed Terraform deployment; no `*.tf` file exists. It is now marked superseded by ADR 0016 for hosting; ADR 0018 records the local Compose path actually shipped.
- **Resolved in effect.** [ADR 0001:41](../docs/adr/0001-nestjs-backend.md) and [STACK-DECISION.md:42](../docs/STACK-DECISION.md#L42) claim `pnpm audit` in CI; the Dependency audit job in `magic_action.yml` now runs it, so the claim matches CI again.
- [catalogue.md](organization/catalogue.md) is a paraphrase of [area-additional_features.pdf](area-additional_features.pdf). Where they differ, use the PDF: e.g. ENG-EXT's discovery endpoint is `about.json` in the PDF; both `GET /apps` (used by clients) and the public `GET /about.json` now exist; SYS-K8S in the PDF "never requires SYS-HEALTH or SYS-SECRETS", while the summary says it builds on them.
- **Resolved.** Duplicate ADR numbers across six numbers (0007, 0015, 0016, 0017, 0019, 0021) were renumbered to unique numbers under #246; the former `0007` pair ([triggers](adr/0026-triggers.md), [versioned workflow JSONB](adr/0007-workflow-versioned-jsonb.md)) carries numbering notes and neither supersedes the other.
- [evidence/AI-NODE.md](evidence/AI-NODE.md) still lists mobile field rendering as a limit. The mobile builder inspector renders declared fields generically for any action node, so that line is outdated.

---

## 6. What is safe to claim live

Demonstrable from this checkout without inventing data:

1. `GET /apps` and `GET /about.json` list the 12 built-in apps (AI, Calendar, Discord, Drive, Gmail, HTTP, Mastodon, Notion, Slack, Spotify, Timer, Twitch) plus custom connectors from code ([apps/index.ts](../packages/backend-nestjs/src/apps/index.ts)).
2. A workflow save fails on a private SSRF URL, no job is enqueued, and `security.ssrf.blocked` is written to `audit_logs` ([ssrf.md](security/ssrf.md)).
3. A trigger event delivered twice creates one run ([triggers.service.ts:185](../packages/backend-nestjs/src/triggers/triggers.service.ts#L185)).
4. Work queued with no runner consuming completes unchanged once a runner starts ([verify-async.sh](../scripts/verify-async.sh), [ENG-ASYNC](evidence/ENG-ASYNC.md)).
5. Encrypted credentials in Postgres with tamper refusal, key rotation and wrong-row copy refusal ([verify-crypto.sh](../scripts/verify-crypto.sh)); AAD binding itself is in open PR #275.
6. The four-reaction demo workflow runs end-to-end ([seed-demo-workflow.ts](../packages/backend-nestjs/scripts/seed-demo-workflow.ts), [demo-workflow evidence](evidence/demo-workflow.md)), including a browser test run on 2026-12-30.
7. WCAG 2.2 AA audit reports for web and Android ([accessibility](accessibility/web.md)), three Grafana dashboards and alert rules, and OIDC login with rate-limited local auth.

**Not** demonstrable from this checkout: AAD row binding (open PR #275; live AI-EVAL scores need provider keys, the deterministic control is offline), and the
defence recording/post-mortem (#258).

The 1 December plan review is in [PLAN.md](../docs/organization/PLAN.md) under
"What changed by the MVP"; the architecture of what shipped and the final-product
roadmap are in [architecture/mvp.md](architecture/mvp.md).

---

## 7. Commands actually run

| Command | Result |
|---|---|
| `pdftotext <each of the 4 docs/*.pdf> -` (poppler 26.10.0 from the nix store) | Text extracted; used for §1 and §3 |
| `gh issue list --state all --limit 200`, `gh issue view` on 13 issues, `gh pr list --state all`, `gh pr view` on #139/#141 | Issue/PR states in §4 |
| `git status --short`, `git log -1`, `git log --oneline -60` | Clean tree at audit time, `dev` @ `76b31d0`; rechecked after PR #141 at `e6e980d` |
| `DISABLE_CRONS=1 pnpm test:backend` | **38/38 suites, 185/185 tests passed** (15.2 s) |
| `DISABLE_CRONS=1 pnpm --filter backend-nestjs exec jest src/connections/plan-egress.spec.ts --runInBand` | **17/17 tests passed** |
| `DISABLE_CRONS=1 pnpm --filter backend-nestjs exec jest src/connections/plan-egress.spec.ts src/apps/index.spec.ts --runInBand` | **17/17 tests passed** |
| `cd packages/frontend-kmp && ./gradlew :core:jvmTest` | **BUILD SUCCESSFUL** (1m 5s) |
| `cd packages/frontend-kmp && ./gradlew :core:jvmTest --offline` | Failed: AGP 9.5.1 plugin not in local cache — environment, not product |
| `pnpm build:backend` | Success (`nest build`) |
| `pnpm build:web` | Success (`astro build`; does not type-check React islands) |

| `pnpm i18n:check` (2026-12-30) | Pass: 375 web + 287 mobile keys × en/fr/ca/es, placeholder-safe |
| `gh pr list`, `gh issue list/view` (2026-12-30) | PR/issue states in §4 |
| File inventories: `ls docs/evidence docs/security docs/adr`, `git log` first-commit dates per ADR | Counts and renumber map in §3/§4 and the #246 inventory comment |

The 2026-12-01 checks needed no database, Redis, browser or provider
credentials. The 2026-12-30 reconciliation used live GitHub state and
read-only tree inspection, plus the i18n catalog check above.
