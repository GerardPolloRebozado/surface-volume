# Feature status — source of truth

Checked against the 1 December tree: `dev` @ `e6e980d`, including the CI merge in PR #141. The stale claims that were fixed in the MVP review are marked as resolved in §5.
Generated 2026-12-01 from the four subject PDFs, every GitHub issue and PR, the
whole working tree, and the commands listed in [§7](#7-commands-actually-run).
Updated 2026-12-07 for issue #143: OIDC moved from `ABSENT` to `IMPLEMENTED`
below. Updated 2026-12-11 for issue #144: EN + FR moved from `ABSENT` to
`IMPLEMENTED`. Updated 2026-12-26 for issue #145: WCAG AA moved from `PARTIAL`
to `IMPLEMENTED`. The rest of this snapshot still describes the 1 December tree.

> **How to read this.** Status describes what the code in this checkout actually
> does. It is not a restatement of the plan, an issue title, or a doc claim.
> `IMPLEMENTED` = the acceptance points are observable in code/tests;
> `PARTIAL` = some are; `ABSENT` = only requirement text, a DB table or a UI stub
> exists. Empty tables for undelivered features are intentional
> ([backend AGENTS.md](../packages/backend-nestjs/AGENTS.md)) and are **not**
> evidence of delivery. Where docs and code disagree, the code is the source of
> truth and the disagreement is recorded in [§5](#5-stale-or-conflicting-sources).

**Bottom line (1 December):** the common base is largely implemented (OIDC, EN/FR,
the WCAG audit and generic key-path validation were the holes; CI lint/test/build
and an OpenAPI route test now run on PRs). OIDC was closed on 7 December; EN/FR,
the WCAG audits and declared key-path validation were closed later. Of the
24 catalogue features, **4 are implemented, 9 are partial, 11 are absent**.
GitHub state is not reliable: two delivered issues are still open and one
implemented feature was reverted — see [§4](#4-github-issues-vs-reality).

---

## 1. Sources read

| Source | Used as |
|---|---|
| [area-project.pdf](area-project.pdf) (text: [area-project.md](area-project.md)) | Common base, milestones, quantitative rules, documentation duties |
| [area-bootstrap.pdf](area-bootstrap.pdf) (text: [surface-volume-bootstrap.md](surface-volume-bootstrap.md)) | Spikes, weighted matrix, ADR and task-breakdown exercises |
| [area-additional_features.pdf](area-additional_features.pdf) (summary: [catalogue.md](organization/catalogue.md)) | The 24 feature IDs and their acceptance criteria — the PDF wording wins where the summary differs |
| [area-security_evidence.pdf](area-security_evidence.pdf) | Required evidence shape: Feature / Attack scenario / Reproduction / Observed evidence / Protection / Verification / Limits |
| [PLAN.md](organization/PLAN.md), [catalogue.md](organization/catalogue.md) | What was *planned* (24 features selected; 8 MVP + 16 final) |
| `gh issue list --state all`, `gh issue view`, `gh pr list --state all`, `gh pr view` | Issue/PR state and bodies, as of 2026-12-01 |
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
| OIDC / external identity provider | IMPLEMENTED (7 Dec) | [oidc.module.ts](../packages/backend-nestjs/src/auth/oidc/oidc.module.ts), [oidc.controller.ts](../packages/backend-nestjs/src/auth/oidc/oidc.controller.ts), [oidc.service.ts](../packages/backend-nestjs/src/auth/oidc/oidc.service.ts), [ADR 0017](adr/0017-oidc-login.md) | Discovery, PKCE, signed ID-token validation, link/unlink and OpenAPI routes. Limits: one configured provider, verified email required, no inbound OIDC rate limit yet |
| OAuth2 delegated access and credential lifecycle | IMPLEMENTED | [oauth-connect.controller.ts](../packages/backend-nestjs/src/connections/oauth-connect.controller.ts), [oauth-connect.service.ts](../packages/backend-nestjs/src/connections/oauth-connect.service.ts), [connections.service.ts](../packages/backend-nestjs/src/connections/connections.service.ts), [run-context.ts](../packages/backend-nestjs/src/workflow/run-context.ts) | Authorize, single-use state, code exchange and encrypted upsert for Google, Spotify, Twitch and Notion. Tokens refresh lazily at use. A scheduled refresh job and provider-side revoke are still absent. Pasting a token remains available. |
| Subscribe to services | IMPLEMENTED | [connections.controller.ts:19](../packages/backend-nestjs/src/connections/connections.controller.ts#L19) | Test/recheck and revoke included |
| Service discovery (`GET /apps`) | IMPLEMENTED | [apps.controller.ts:37](../packages/backend-nestjs/src/apps/apps.controller.ts#L37), [apps/index.ts:13](../packages/backend-nestjs/src/apps/index.ts#L13), [apps.dto.ts:3](../packages/backend-nestjs/src/apps/apps.dto.ts#L3) | Generated from code; no second catalogue; includes custom connectors |
| AREA workflow, one condition, several reactions | IMPLEMENTED (model + engine) | [workflow.types.ts:1](../packages/backend-nestjs/src/workflow/workflow.types.ts#L1), [definition.ts:11](../packages/backend-nestjs/src/workflow/definition.ts#L11), [planner.ts:62](../packages/backend-nestjs/src/workflow/planner.ts#L62), [conditions.ts:3](../packages/backend-nestjs/src/workflow/conditions.ts#L3) | No structural cap of four; branch/filter/delay/loop supported |
| At least four reaction nodes demonstrated | ABSENT | [seed-observability.ts:121](../packages/backend-nestjs/scripts/seed-observability.ts#L121) | Seed patterns have trigger → filter → **one** action; no four-reaction demo workflow or recording exists |
| Key paths `{{ trigger.x }}`, declared outputs | IMPLEMENTED | [definition.ts](../packages/backend-nestjs/src/workflow/definition.ts), [inputs.ts](../packages/backend-nestjs/src/workflow/inputs.ts), [workflow-engine.md](agents/workflow-engine.md) | Save rejects paths to unknown nodes, later nodes and keys not declared by trigger/action outputs; `loopItem` is declared by loop nodes. Missing values at runtime become `''` |
| Hooks start runs without a client open | IMPLEMENTED | [schedule.service.ts:89](../packages/backend-nestjs/src/scheduler/schedule.service.ts#L89), [hooks.service.ts:50](../packages/backend-nestjs/src/hooks/hooks.service.ts#L50) | `DISABLE_CRONS=1` disables them in tests/CI |
| Event dedup, no indefinite replay | IMPLEMENTED | [triggers.service.ts:185](../packages/backend-nestjs/src/triggers/triggers.service.ts#L185), [event-id.ts:4](../packages/backend-nestjs/src/triggers/event-id.ts#L4) | `ON CONFLICT (trigger_id, external_id) DO NOTHING`; only inserted events create runs |
| First poll seeds the cursor and emits nothing | IMPLEMENTED | [new-starred-email.trigger.ts:68](../packages/backend-nestjs/src/apps/gmail/triggers/new-starred-email.trigger.ts#L68), [file-updated.trigger.ts:113](../packages/backend-nestjs/src/apps/drive/triggers/file-updated.trigger.ts#L113), [poll-helpers.ts:66](../packages/backend-nestjs/src/apps/mastodon/triggers/poll-helpers.ts#L66) | Do not "fix" this |
| OpenAPI description + browsable UI | IMPLEMENTED | [main.ts:45](../packages/backend-nestjs/src/main.ts#L45) | Swagger UI at `/api`, JSON at `/api-json`, file written on startup. A CI test fails when a registered route is undocumented, a status code or schema disagrees with the handler, or a real response does not match its documented schema ([openapi.e2e-spec.ts](../packages/backend-nestjs/test/openapi.e2e-spec.ts)) |
| Web client (all main screens) | IMPLEMENTED | [index.astro](../packages/web/src/pages/index.astro), [workflows.astro](../packages/web/src/pages/workflows.astro), [builder/[...id].astro](<../packages/web/src/pages/builder/[...id].astro>), [Builder.tsx:324](../packages/web/src/routes/Builder.tsx#L324), [Runs.tsx](../packages/web/src/routes/Runs.tsx) | Builder is a React Flow canvas; runs detail shows step inputs/outputs |
| Mobile client (Android + others), configurable server URL | IMPLEMENTED | [App.kt:14](../packages/frontend-kmp/shared/src/commonMain/kotlin/org/surfacevolume/surface/App.kt#L14), [DashboardScreen.kt:60](../packages/frontend-kmp/shared/src/commonMain/kotlin/org/surfacevolume/surface/screens/dashboard/DashboardScreen.kt#L60), [ApiConfig.kt:5](../packages/frontend-kmp/shared/src/commonMain/kotlin/org/surfacevolume/surface/ApiConfig.kt#L5), [ServerAddress.kt](../packages/frontend-kmp/shared/src/commonMain/kotlin/org/surfacevolume/surface/ServerAddress.kt), [ServerAddressDialog.kt](../packages/frontend-kmp/shared/src/commonMain/kotlin/org/surfacevolume/surface/screens/ServerAddressDialog.kt), [SettingsStorage.kt](../packages/frontend-kmp/shared/src/commonMain/kotlin/org/surfacevolume/surface/SettingsStorage.kt), [MainActivity.kt:15](../packages/frontend-kmp/androidApp/src/main/kotlin/org/surfacevolume/surface/MainActivity.kt#L15) | Android, desktop, iOS and web/Wasm targets. Server address is editable at runtime (sign-in screen and Settings), validated and persisted per device; the build-time URL is only the default. **Deviation:** a minimal linear builder exists on mobile ([BuilderScreen.kt:50](../packages/frontend-kmp/shared/src/commonMain/kotlin/org/surfacevolume/surface/screens/dashboard/BuilderScreen.kt#L50)) although the subject makes building mobile-only out of scope |
| EN + FR on the whole main flow | IMPLEMENTED | [i18n/locales.ts](../packages/web/src/i18n/locales.ts), [i18n/fr.ts](../packages/web/src/i18n/fr.ts), [middleware.ts](../packages/web/src/middleware.ts), [i18n/Strings.kt](../packages/frontend-kmp/shared/src/commonMain/kotlin/org/surfacevolume/surface/i18n/Strings.kt), [StringsTest.kt](../packages/frontend-kmp/shared/src/commonTest/kotlin/org/surfacevolume/surface/i18n/StringsTest.kt) | Updated 2026-12-11 (#144). Picker on sign-in, register and Settings on both clients; web also on the landing page. Persisted per device (cookie / platform storage), English fallback. Server-supplied catalogue labels, API messages and e-mails stay English ([i18n.md](i18n.md)) |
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
| ENG-ADR | IMPLEMENTED | [docs/adr/](../docs/adr/), engine record [0007-workflow-versioned-jsonb.md](../docs/adr/0007-workflow-versioned-jsonb.md), queue [0010-step-queue.md](../docs/adr/0010-step-queue.md) | 19 ADRs, all dated with status and alternatives; engine records [0007-workflow-versioned-jsonb](../docs/adr/0007-workflow-versioned-jsonb.md) and [0010-step-queue](../docs/adr/0010-step-queue.md); evidence [ENG-ADR.md](evidence/ENG-ADR.md). Two distinct `0007` records carry numbering notes; the `0015` collision was resolved by renumbering OIDC to `0017` (`0016` is Google Cloud hosting) |
| ENG-ASYNC | IMPLEMENTED | [workflow.queue.ts:49](../packages/backend-nestjs/src/queue/workflow.queue.ts#L49), [internal.controller.ts:17](../packages/backend-nestjs/src/internal/internal.controller.ts#L17), [step-runner.service.ts:82](../packages/backend-nestjs/src/internal/step-runner.service.ts#L82), [runner main.rs:103](../packages/runner-rs/src/main.rs#L103), [ADR 0010](../docs/adr/0010-step-queue.md) | DB row committed before enqueue; sweeper repairs lost jobs. Poll jobs omit the `trace` field documented at [architecture.md:77](agents/architecture.md) |
| ENG-EXT | IMPLEMENTED | [HOWTOCONTRIBUTE.md](../HOWTOCONTRIBUTE.md), [apps/index.ts](../packages/backend-nestjs/src/apps/index.ts), [apps.controller.ts](../packages/backend-nestjs/src/apps/apps.controller.ts), [evidence/ENG-EXT.md](evidence/ENG-EXT.md), [verify-eng-ext.sh](../scripts/verify-eng-ext.sh) | Final check: 12 apps in both `/apps` and `/about.json` with identical ids and field maps; mobile renders declared fields. Remaining limit: fixed `InputField.type` union |
| SEC-DEPS | ABSENT | Issue [#118](https://github.com/GerardPolloRebozado/surface-volume/issues/118); PR [#139](https://github.com/GerardPolloRebozado/surface-volume/pull/139) implemented it and was then **reverted** | No dependency-scanning step in [magic_action.yml](../.github/workflows/magic_action.yml) or [mirror.yml](../.github/workflows/mirror.yml), no `docs/security/dependency-scanning.md` |
| SEC-SSRF | IMPLEMENTED | [plan-egress.ts:10](../packages/backend-nestjs/src/connections/plan-egress.ts#L10), [egress.ts:28](../packages/backend-nestjs/src/connections/egress.ts#L28), [executor.rs:353](../packages/runner-rs/src/executor.rs#L353), [client.rs:26](../packages/runner-rs/src/client.rs#L26), [security/ssrf.md](security/ssrf.md), [plan-egress.spec.ts](../packages/backend-nestjs/src/connections/plan-egress.spec.ts) | Verified 17/17 plan-egress tests plus 11 runner tests; reproduction script `scripts/verify-ssrf.sh`. Limits: DNS rebinding not pinned, cap applied after buffering; documented in [ssrf.md](security/ssrf.md) |
| SYS-HEALTH | PARTIAL | [health.controller.ts:21](../packages/backend-nestjs/src/health/health.controller.ts#L21), [redis.health.ts:20](../packages/backend-nestjs/src/health/redis.health.ts#L20) | Checks DB + Redis only — no auth-provider or hook dependency, no explicit <1s bound, no container-stop evidence note |
| SYS-SECRETS | PARTIAL (implemented, CI missing) | [scan-secrets.sh](../scripts/scan-secrets.sh), [check-logs-for-secrets.sh](../scripts/check-logs-for-secrets.sh), [.gitleaks.toml](../.gitleaks.toml), [.env.example](../.env.example), [evidence/SYS-SECRETS.md](evidence/SYS-SECRETS.md) | Scripts, complete `.env.example` and evidence exist; fresh-clone boot and log scan re-verified 2026-12-07. PR CI still does not run `scan-secrets.sh` |

### 3.2 Final features

| Id | Status | Where implemented / evidence | Gap |
|---|---|---|---|
| AI-GUARD | ABSENT | [ai_invocations schema](../packages/backend-nestjs/prisma/schema.prisma#L769) | No corpus, node, guard command or evidence |
| AI-MULTIMODAL | ABSENT | [files schema](../docs/persistence.md#L165) | Metadata only; no node, limits or retention code |
| AI-NODE | IMPLEMENTED | [apps/ai](../packages/backend-nestjs/src/apps/ai/), [ADR 0019](adr/0019-ai-node.md), [evidence](evidence/AI-NODE.md) | Web builder only; mobile lists the actions but does not render their fields |
| AI-EVAL | IMPLEMENTED | [eval/](../packages/backend-nestjs/src/apps/ai/eval/), [ai-eval.ts](../packages/backend-nestjs/scripts/ai-eval.ts), [labelled set](../packages/backend-nestjs/prompts/datasets/classify-support-eval.json), [ADR 0034](adr/0034-evaluation-as-files.md), [evidence](evidence/AI-EVAL.md) | 42 cases labelled by one team member; macro-F1 with a deterministic control and offline `--rescore`. Three dated measurements: Gemini Flash-Lite classify@2 0.975 → classify@4 0.991 mean macro-F1 (within spread); Groq gpt-oss-20b classify@2 0.928, below Gemini's worst pass. `classify` only |
| AI-REVIEW | ABSENT | [review_tasks schema](../docs/persistence.md#L163) | No review node, suspension, web/mobile review UI |
| ENG-ADMIN | PARTIAL | [admin controller](../packages/backend-nestjs/src/admin/admin.controller.ts), [access policy](../packages/backend-nestjs/src/admin/access-policy.ts), [admin page](../packages/web/src/pages/admin.astro), [ADR 0016](adr/0016-administration-area.md) | Role guard, suspension, app and connection disable, audited inspection and audit read exist. Live evidence still to record in [ENG-ADMIN](evidence/ENG-ADMIN.md) |
| ENG-RETRY | PARTIAL | [step-runner.service.ts:264](../packages/backend-nestjs/src/internal/step-runner.service.ts#L264), [step_attempts](../docs/persistence.md#L140), [Idempotency-Key table](../packages/backend-nestjs/prisma/schema.prisma#L672) | Bounded exponential retry and Mastodon idempotency keys exist; no dead-letter store, replay UI or evidence note |
| ENG-TEMPLATES | IMPLEMENTED | [templates.service.ts](../packages/backend-nestjs/src/templates/templates.service.ts), marketplace + detail pages, [format v1](api/template-format.v1.md), [ADR 0023](adr/0023-template-visibility.md), [evidence](evidence/ENG-TEMPLATES.md) | Export strips credentials; import validates checksum/graph/required apps; use binds the importer's connections; public catalog, search, unlisted share tokens and mobile list/use are wired. Mobile publish/share actions remain web-only |
| SEC-AUTH | IMPLEMENTED | [auth-rate-limit.service.ts](../packages/backend-nestjs/src/auth/auth-rate-limit.service.ts), [auth.controller.ts](../packages/backend-nestjs/src/auth/auth.controller.ts), [oidc.config.loader.ts](../packages/backend-nestjs/src/auth/oidc/oidc.config.loader.ts), [evidence](evidence/SEC-AUTH.md) | Exact redirect allow list, single-use state, PKCE, sliding-window rate limit with 429 + Retry-After, mobile uses the same endpoints. MFA and provider-side revoke remain out of scope |
| SEC-CRYPTO | IMPLEMENTED + evidence | [encryption-at-rest.md](security/encryption-at-rest.md), [connection-crypto.service.ts](../packages/backend-nestjs/src/connections/connection-crypto.service.ts), [verify-crypto.sh](../scripts/verify-crypto.sh) | AES-256-GCM with a versioned keyring, `rotate:key` re-encryption, tamper refusal on run/poll/test/webhook paths. `verify-crypto.sh` checks dump, logs, Redis, rotation and a one-byte tamper over a full run. Open: no AAD row binding, OIDC client secret still plain text |
| SEC-GDPR | PARTIAL (schema + documented procedure only) | [persistence.md:177](persistence.md#L177), [data_requests](../packages/backend-nestjs/prisma/schema.prisma) | No export/erasure endpoint or web action; no evidence note |
| SEC-CRYPTO | IMPLEMENTED in code / PARTIAL evidence | [connection-cipher.ts:3](../packages/backend-nestjs/src/connections/connection-cipher.ts#L3), [connection-crypto.service.ts:6](../packages/backend-nestjs/src/connections/connection-crypto.service.ts#L6), [connection-cipher.spec.ts:8](../packages/backend-nestjs/src/connections/connection-cipher.spec.ts#L8) | AES-256-GCM, env key + version, tamper test. No SEC-CRYPTO evidence note; log check does not exercise a credential round trip |
| SEC-GDPR | IMPLEMENTED | [gdpr.service.ts](../packages/backend-nestjs/src/gdpr/gdpr.service.ts), [gdpr.controller.ts](../packages/backend-nestjs/src/gdpr/gdpr.controller.ts), Settings → Your data, [data inventory](security/gdpr-data-inventory.md), [evidence](evidence/SEC-GDPR.md) | Export strips credentials; erasure destroys connection blobs and de-identifies retained proof rows; 90-day run retention enforced and manually replayable. Provider-side revoke and mobile settings are documented limits |
| SEC-SSRF | see §3.1 | — | — |
| SEC-THREAT | IMPLEMENTED | [threat-model.md](security/threat-model.md), [evidence](evidence/SEC-THREAT.md), [verify-threat-model.sh](../scripts/verify-threat-model.sh) | STRIDE review, one ATT&CK-style chain, trust boundaries, implemented detection indicators; replayed SSRF step raises `security.ssrf.blocked`. Admin/grant indicators are code-tested, with live procedure in ENG-ADMIN |
| SYS-BACKUP | IMPLEMENTED | [backup sidecar](../deploy/datastores/docker-compose.yml), [scripts/backup.sh](../scripts/backup.sh), [scripts/restore.sh](../scripts/restore.sh), [ADR 0024](adr/0024-postgres-backup-restore.md), [evidence](evidence/SYS-BACKUP.md) | Hourly `pg_dump` to `backups/` outside the DB volume; one restore command; RPO one hour; 30-day retention; tokens in dumps are ciphertext |
| SYS-K8S | IMPLEMENTED (8 Dec) | [k8s/](../k8s/), [ADR 0017](adr/0017-release-and-local-cluster.md), [SYS-K8S.md](evidence/SYS-K8S.md) | Local kind cluster, Ingress, one API replica, two runner replicas, ConfigMap and Secret. Compose path in [ADR 0018](adr/0018-compose-deployment.md); not GKE |
| SYS-OBS | PARTIAL | [metrics.ts:8](../packages/backend-nestjs/src/telemetry/metrics.ts#L8), [runs.controller.ts](../packages/backend-nestjs/src/workflow/runs.controller.ts), [three dashboards](../observability/grafana/dashboards/), [alert rules](../observability/grafana/provisioning/alerting/rules.yml), [Runs.tsx:33](../packages/web/src/routes/Runs.tsx#L33) | Traces/metrics/logs, dashboards and persisted run records exist. No documented HTTP metrics endpoint on the API; mobile stats card is partly hardcoded ([WorkflowsPage.kt:159](../packages/frontend-kmp/shared/src/commonMain/kotlin/org/surfacevolume/surface/screens/dashboard/WorkflowsPage.kt#L159)); no evidence note |
| SYS-RELEASE | IMPLEMENTED (7 Dec) | [magic_action.yml](../.github/workflows/magic_action.yml), [deploy.yml](../.github/workflows/deploy.yml), [deploy/gcp/](../deploy/gcp/), [ADR 0017](adr/0017-release-and-local-cluster.md), [SYS-RELEASE.md](evidence/SYS-RELEASE.md) | GHCR publish, tag release with changelog and APK, `/health` commit, Cloud Run rollback. The paid stack exists only while `DEPLOY=true`. Grafana on GCP exists only while `OBSERVABILITY=true` as well |
| SYS-SECRETS | see §3.1 | — | — |

Evidence notes required by [PLAN.md:222](organization/PLAN.md): **11 of 24**
exist: [ENG-EXT.md](evidence/ENG-EXT.md), [SEC-AUTH.md](evidence/SEC-AUTH.md),
[SEC-THREAT.md](evidence/SEC-THREAT.md), [ENG-TEMPLATES.md](evidence/ENG-TEMPLATES.md),
[SYS-SECRETS.md](evidence/SYS-SECRETS.md),
[ENG-ADR.md](evidence/ENG-ADR.md), [SEC-GDPR.md](evidence/SEC-GDPR.md),
[SYS-RELEASE.md](evidence/SYS-RELEASE.md),
[SYS-K8S.md](evidence/SYS-K8S.md), [SYS-BACKUP.md](evidence/SYS-BACKUP.md), and [ssrf.md](security/ssrf.md), which follows
the [PDF evidence template](area-security_evidence.pdf) but lives under
`docs/security/`.

---

## 4. GitHub issues vs reality

Issue state is a planning artefact, not delivery evidence. The discrepancies:

| Issue | `gh` state | Reality |
|---|---|---|
| [#137 seeding](https://github.com/GerardPolloRebozado/surface-volume/issues/137) | OPEN | **Delivered** — [PR #140 MERGED](https://github.com/GerardPolloRebozado/surface-volume/pull/140), [seed-observability.ts](../packages/backend-nestjs/scripts/seed-observability.ts) |
| [#109 Action 2](https://github.com/GerardPolloRebozado/surface-volume/issues/109) | OPEN | **Delivered** — [PR #138 MERGED](https://github.com/GerardPolloRebozado/surface-volume/pull/138), Spotify `add_tracks_to_playlist` |
| [#118 SEC-DEPS](https://github.com/GerardPolloRebozado/surface-volume/issues/118) | OPEN | Implemented in [PR #139](https://github.com/GerardPolloRebozado/surface-volume/pull/139), then **reverted** ("Reverted: dependency scanning PR undone") — not in the tree |
| [#121 CI lint/test/build](https://github.com/GerardPolloRebozado/surface-volume/issues/121) | OPEN, but delivered | [PR #141 MERGED](https://github.com/GerardPolloRebozado/surface-volume/pull/141): [magic_action.yml](../.github/workflows/magic_action.yml) runs backend lint/test/build, OpenAPI route test + client generation, Kotlin lint/test/build and an APK artifact on PRs |
| [#133 GitHub actions / release](https://github.com/GerardPolloRebozado/surface-volume/issues/133) | OPEN | No PR, no release automation |
| [#53 CI runs lint/tests/build](https://github.com/GerardPolloRebozado/surface-volume/issues/53) | CLOSED 16 Nov | Closed at planning time, before the work existed; still absent |
| [#55 Dependency scanning](https://github.com/GerardPolloRebozado/surface-volume/issues/55) | CLOSED 16 Nov | Same; reopened as #118, then reverted |
| [#26 Triggers 3 / Notion](https://github.com/GerardPolloRebozado/surface-volume/issues/26) | CLOSED | No Notion app or triggers in `src/apps/` |
| [#27 Triggers 4 / Spotify](https://github.com/GerardPolloRebozado/surface-volume/issues/27) | CLOSED | No `new_artist_release` / `new_podcast_episode`; only the playlist action exists |
| [#28 Triggers 5 / Calendar](https://github.com/GerardPolloRebozado/surface-volume/issues/28) | CLOSED | No Calendar app |
| [#24 Triggers 1 / Gmail](https://github.com/GerardPolloRebozado/surface-volume/issues/24), [#25 Triggers 2 / Drive](https://github.com/GerardPolloRebozado/surface-volume/issues/25) | CLOSED | Delivered: [gmail triggers](../packages/backend-nestjs/src/apps/gmail/triggers/), [drive triggers](../packages/backend-nestjs/src/apps/drive/triggers/) |
| [#89/#90/#91 Triggers 6–8](https://github.com/GerardPolloRebozado/surface-volume/issues/89) | OPEN | Spotify/Twitch/Timer triggers not implemented |
| [#116 ENG-EXT](https://github.com/GerardPolloRebozado/surface-volume/issues/116), [#117 SEC-SSRF](https://github.com/GerardPolloRebozado/surface-volume/issues/117), [#119 SYS-SECRETS](https://github.com/GerardPolloRebozado/surface-volume/issues/119), [#134 custom connectors UI](https://github.com/GerardPolloRebozado/surface-volume/issues/134), [#127 Discord](https://github.com/GerardPolloRebozado/surface-volume/issues/127), [#130 Drive registration](https://github.com/GerardPolloRebozado/surface-volume/issues/130) | CLOSED | Delivered in code; see §3 and the connector table below |
| [#101 Mastodon connection](https://github.com/GerardPolloRebozado/surface-volume/issues/101), [#99 runner](https://github.com/GerardPolloRebozado/surface-volume/issues/99), [#95 queue](https://github.com/GerardPolloRebozado/surface-volume/issues/95) | CLOSED | Delivered |

### Connectors actually shipped

From [apps/index.ts:13](../packages/backend-nestjs/src/apps/index.ts#L13)
(seed data and user-defined HTTP connectors aside):

| Service | Auth | Triggers / REActions | Definition |
|---|---|---|---|
| Mastodon | `api_key` | 9 triggers, 19 actions | [mastodon.app.ts:74](../packages/backend-nestjs/src/apps/mastodon/mastodon.app.ts#L74) |
| Gmail | `oauth2` | 2 polling triggers, `send_email` | [gmail.app.ts:7](../packages/backend-nestjs/src/apps/gmail/gmail.app.ts#L7) |
| Google Drive | `oauth2` | 2 polling triggers | [drive.app.ts:5](../packages/backend-nestjs/src/apps/drive/drive.app.ts#L5) |
| Spotify | `oauth2` | `add_tracks_to_playlist` | [spotify.app.ts:9](../packages/backend-nestjs/src/apps/spotify/spotify.app.ts#L9) |
| Discord | webhook | actions + triggers | [discord.app.ts:11](../packages/backend-nestjs/src/apps/discord/discord.app.ts#L11) |
| HTTP | none | `request` action + `poll` trigger, executed by the runner | [http.app.ts:10](../packages/backend-nestjs/src/apps/http/http.app.ts#L10) |
| Custom HTTP | user-defined | validated JSON spec, no executable code | [custom-connectors](../packages/backend-nestjs/src/custom-connectors/), [ADR 0014](../docs/adr/0014-custom-connectors.md) |

The subject's quantitative rules (S ≥ 1+M, A+R ≥ 2M+2, at least half of services
OAuth2) cannot be scored here because the group size M is not in the repo. There
are 7 built-in services, 3 of them OAuth2.

---

## 5. Stale or conflicting sources

The claims below were checked against the tree. Those marked **Resolved** were
corrected in the MVP review; the rest remain open:

- **Resolved.** [PLAN.md:76](../docs/organization/PLAN.md#L76) listed GitHub/Discord/Notion/Spotify/Clock as the service set. [ADR 0008:34](../docs/adr/0008-mvp-actions.md#L34) calls that table stale mock data, and the plan review now records the supersession explicitly; neither GitHub nor Clock exists in `src/apps/`.
- [docs/software/triggers/](software/triggers/triggers.md) and [actions/](software/actions/actions.md) list eight planned services (Notion, Slack, Calendar, Twitch, Timer…). Only Gmail, Drive and Spotify of that list have code.
- **Resolved.** README described a single `packages/api-client/` and `.github/workflows/generate-api-client.yml`. It now lists `api-client-kt`/`api-client-ts` ([generate-api-client.sh](../scripts/generate-api-client.sh)) and the real workflows.
- [evidence/SYS-SECRETS.md:99](evidence/SYS-SECRETS.md#L99) says the secret scan belongs to the #121 PR gate. [magic_action.yml](../.github/workflows/magic_action.yml) now runs lint/test/build but does not run `scan-secrets.sh`, so the gate is still only partly wired.
- **Resolved.** `testing.md` and `commands.md` documented four nonexistent smoke/helper scripts and `.github/workflows/ci.yml`; both now name the real scripts and the real workflow.
- **Resolved.** `runner-rs/AGENTS.md` documented `403 → auth_expired`; its table now matches [executor.rs:440](../packages/runner-rs/src/executor.rs#L440): only `401` expires the credential, a quota/rate-limit `403` is `rate_limited`, other `403` is `fatal`.
- [architecture.md:77](agents/architecture.md) documents a `trace` field in poll job payloads; [workflow.queue.ts:82](../packages/backend-nestjs/src/queue/workflow.queue.ts#L82) does not add one.
- **Resolved.** ADR 0005 claimed Terraform deployment; no `*.tf` file exists. It is now marked superseded by ADR 0016 for hosting; ADR 0018 records the local Compose path actually shipped.
- [ADR 0001:41](../docs/adr/0001-nestjs-backend.md) and [STACK-DECISION.md:42](../docs/STACK-DECISION.md#L42) claim `pnpm audit` in CI; no such workflow exists.
- [catalogue.md](organization/catalogue.md) is a paraphrase of [area-additional_features.pdf](area-additional_features.pdf). Where they differ, use the PDF: e.g. ENG-EXT's discovery endpoint is `about.json` in the PDF; both `GET /apps` (used by clients) and the public `GET /about.json` now exist; SYS-K8S in the PDF "never requires SYS-HEALTH or SYS-SECRETS", while the summary says it builds on them.
- **Resolved.** Two ADRs shared the number `0007`: [triggers](../docs/adr/0007-triggers.md) and [versioned workflow JSONB](../docs/adr/0007-workflow-versioned-jsonb.md). Both now carry a numbering note stating that neither supersedes the other.

---

## 6. What is safe to claim live

Demonstrable from this checkout without inventing data:

1. `GET /apps` lists Mastodon, Gmail, Drive, Spotify, Discord, HTTP and custom connectors from code ([apps.controller.ts:37](../packages/backend-nestjs/src/apps/apps.controller.ts#L37)).
2. A workflow save fails on a private SSRF URL, no job is enqueued, and `security.ssrf.blocked` is written to `audit_logs` ([ssrf.md](security/ssrf.md)); 17 plan-egress tests pass.
3. A trigger event delivered twice creates one run ([triggers.service.ts:198](../packages/backend-nestjs/src/triggers/triggers.service.ts#L198)).
4. A stopped runner leaves queued work; a restarted runner claims it ([architecture.md:43](agents/architecture.md#L43), [job ids](../packages/backend-nestjs/src/queue/job-ids.ts)).
5. Encrypted credentials in Postgres and a tamper test ([connection-cipher.spec.ts:8](../packages/backend-nestjs/src/connections/connection-cipher.spec.ts#L8)).
6. Three provisioned Grafana dashboards and five alert rules ([dashboards](../observability/grafana/dashboards/), [rules.yml](../observability/grafana/provisioning/alerting/rules.yml)).

**Not** demonstrable from this checkout: a four-reaction workflow, EN/FR flow,
OIDC login, inbound rate limiting, AI node/guard/review/eval, admin area,
template export/import, GDPR export/deletion, backups, K8s, release rollback,
dependency scanning or a secret-scan CI gate.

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

No database, Redis, browser or provider credentials were needed for these checks.
