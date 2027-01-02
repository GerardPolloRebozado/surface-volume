# Surface Volume threat model

## Method and scope

This model uses **STRIDE** for the component review and one MITRE ATT&CK-style
attack chain for the end-to-end story. It covers the application server, the
Rust worker, Postgres, Redis/queue, the web and mobile clients, and the three
external boundaries (user, provider, infrastructure). It does not cover the
hosting provider's physical security or third-party provider compromise.

The authoritative implementation is the code; this document records the
boundaries and what is mitigated today. Evidence is in
[`docs/evidence/SEC-THREAT.md`](../evidence/SEC-THREAT.md).

## Assets

| Asset | Why it matters |
|---|---|
| User credentials (password hash, OIDC identities) | Account takeover and cross-service access |
| Delegated provider tokens (`connections.credentials_enc`) | Access to Gmail, Drive, Notion, Spotify and other linked accounts |
| Encryption key (`CONNECTION_KEY`) | Decrypts every stored credential |
| Workflow definitions and run outputs | Business logic and provider data returned to the workflow author |
| `audit_logs` | Detection and proof of admin/security actions |
| Internal service token | Access to `/internal/*` claim/result routes |
| Webhook tokens and signing secrets | Ability to forge trigger events |

## Entry points and trust boundaries

| Entry point | Boundary | Control today |
|---|---|---|
| HTTPS API (web/mobile) | Internet → NestJS | JWT bearer; DTO validation; global guard |
| `/hooks/:token` | Provider → NestJS | Opaque token plus provider HMAC in `verify` |
| OIDC authorize/callback | IdP → NestJS | Exact redirect allow list, single-use state, PKCE, signed ID token |
| Template import / share token | Internet → NestJS | Authenticated session; checksum; secret-key rejection; token only with account |
| `/internal/*` | Runner → NestJS | `x-service-token`; not publicly routed |
| API → runner plan | NestJS → worker | Plan contains ids and HTTP calls; credentials only as redacted plan headers |
| Worker → provider | Worker → Internet | `assertSafeBaseUrl`, DNS/private-IP recheck, no redirects, timeout and response cap |

## STRIDE review

| Threat | Status | Mitigation / gap |
|---|---|---|
| **Spoofing** a user | Mitigated | JWT, OIDC signed ID token, single-use state, redirect allow list; inbound rate limiting is still open (#161) |
| **Spoofing** a provider webhook | Mitigated | Opaque webhook path plus HMAC `verify` per connector |
| **Tampering** with a workflow graph | Mitigated | `validateDefinition` rejects unknown node types, bad links and undeclared key paths; every save is a new immutable version |
| **Tampering** with a template file | Mitigated | SHA-256 over canonical JSON, graph validation, no secret keys; wrong token returns 404 |
| **Repudiation** of admin actions | Mitigated | Append-only `audit_logs` for suspend/reactivate, bootstrap, connection grants and blocked egress |
| **Information disclosure** via SSRF | Mitigated | Literal and DNS private/loopback/link-local checks, no redirects, no private egress by default, audit row |
| **Information disclosure** via token in logs | Mitigated | Redaction layer, no credentials in `RunStep.inputs`, job payloads, URLs or error messages; evidence scripts grep for markers |
| **Denial of service** via slow/oversized provider | Partial | `PROVIDER_TIMEOUT_MS`, `MAX_RESPONSE_BYTES` and DNS timeout; response cap is applied after buffering |
| **Elevation of privilege** via admin role | Mitigated | Admin-only guard on `/admin/*`; bootstrap promotion only for verified addresses; templates cannot publish as `system` |

## Attack chain: instance metadata theft through a workflow action

Vocabulary: **T1078 Valid Accounts** → **T1552.005 Unsecured Credentials: Cloud
Instance Metadata API** → **T1071.001 Application Layer Protocol: Web Protocols**
→ **T1567 Exfiltration Over Web Service**.

1. **Initial access — create a valid account.** The attacker registers and
   verifies a normal user account, then signs in. *Mitigated today:* email
   verification and JWT; *not* a vulnerability by itself. *Detection:* normal
   login/creation is observable in `auth.oidc_signup` for OIDC accounts and in
   the user table; rate limiting for password sign-in remains #161.
2. **Weaponise the workflow graph.** The attacker saves an HTTP action whose URL
   is `http://169.254.169.254/latest/meta-data/iam/security-credentials/`.
   *Mitigated today:* `PlanEgressService` rejects the plan before a job is
   enqueued and writes `security.ssrf.blocked`. *Detection indicator 1:* the
   audit row contains `actor`, `target_type/id`, reason and safe host/path.
3. **Bypass attempt with a public hostname.** The attacker points at a public
   hostname that resolves to `127.0.0.1`. *Mitigated today:* the runner resolves
   with a 5 s timeout and rejects private results before sending. *Detection:*
   the same `security.ssrf.blocked` audit row records the host/path; no request
   reaches the target.
4. **Redirect attempt.** The attacker uses a public URL that 302-redirects to the
   metadata address. *Mitigated today:* both runner clients use
   `redirect::Policy::none()`, so the second URL is never fetched or revalidated.
   *Gap:* no separate audit row for the redirect; the observer sees only the
   original allowed call.
5. **Impact if the guard were absent.** The runner would fetch the metadata and
   store the response in `RunStep.outputs`, which the workflow author can read.
   *Mitigated today:* blocked at save/plan plus no network route to metadata in
   the deployed worker; encryption at rest does not help here because the secret
   would be plaintext in the run output.
6. **Response.** An operator queries `audit_logs` for
   `action = 'security.ssrf.blocked'`, identifies the actor and disables or
   suspends the account. *Detection indicator 2:* `admin.user.suspend` records
   the operator action, reason and timestamp. The attacker's connection grants
   are visible through `connection.grant` audit rows.

## Impact assessment: unattended automation, people and costs

Security controls above decide what an attacker cannot do. This section
records what the product itself does to users, third parties and the
operating bill, tied to the mechanisms that bound each effect.

### Legal

- Delegated credentials are encrypted at rest (AES-256-GCM keyring) and
  plaintext is never stored for connections or OIDC secrets; account erasure
  under [SEC-GDPR](gdpr-data-inventory.md) destroys the stored blobs and
  de-identifies retained proof rows, with a 90-day run-retention limit.
  Stored copies are destroyed on erasure; provider-side tokens remain the
  provider's to revoke (see Limits).
- Provider terms are respected mechanically: polling triggers have minimum
  intervals, `429`/quota `403` responses become `rate_limited` with bounded
  exponential retry honouring `Retry-After`
  ([ENG-RETRY](../evidence/ENG-RETRY.md)), and `401` expires the credential
  instead of retrying it.

### Ethical

- Hooks act while nobody is watching, but only within grants the user
  created: an action can only use connections the workflow owner connected,
  with the scopes those providers issued. There is no cross-user path: run
  contexts are built per owner and every API route is owner-scoped.
- Third-party data (a mail sender, a post author, a file owner) flows
  through workflows only into destinations the workflow owner configured —
  that configuration is the consent mechanism, and it is inspectable: run
  detail shows step inputs/outputs (credentials redacted), and audit logs
  record grants, disables and admin actions.
- The user can stop everything at three levels: pause/disable the workflow,
  revoke the connection, or be suspended by an admin (which pauses their
  triggers). Runs a user did not ask for cannot start: trigger events are
  deduplicated and the first poll only seeds the cursor.

### Business

- Polling is the cheap default (a claim every 15 s when due,
  `POLL_CLAIM_CRON`), webhooks are used where providers offer them (Slack
  events, custom webhook triggers). Polling cost is bounded by per-trigger
  minimum intervals; webhook cost is bounded by signature verification
  before any work is enqueued.
- The expensive failure mode is provider quota exhaustion, bounded by the
  retry policy above: at most the configured attempts per step, then a dead
  letter — a misbehaving workflow cannot hammer a provider indefinitely.
- At 1,000 users the first bottleneck is the design's centre, not its edges:
  Postgres holds run/step truth and the repair cron scans it in batches of
  100 every 30 minutes. API and runner are stateless and replica-scalable
  (the k8s manifests run 1 API + 2 runner replicas); the DB and its poll
  scans saturate before the workers do. The corrective step is index/claim
  tuning and sharding poll claims, not a rewrite.

### UX

- Provider down: steps surface as `retryable`/`fatal` with the provider
  error in run detail; the Runs page aggregates success rate and the most
  failing workflow, and dead-lettered steps stay inspectable and replayable
  instead of vanishing.
- Token expired: the connection is marked `auth_expired`/error with
  `lastError` visible on the Services screen, prompting reconnect instead
  of silent failure; the workflow stops at the failing step rather than
  half-applying later steps.
- Language and accessibility are product choices with support cost: four
  locales (en/fr/ca/es) and WCAG 2.2 AA audits on both clients
  ([accessibility](../accessibility/web.md)) were shipped together because
  an automation tool that acts unattended must be monitorable by the user
  it acts for, in their language and with assistive tech.

## Limits

- The runner pins each request to the addresses it validated. Connectors that
  fetch in-process are not covered; the worker should still have no route to
  instance metadata.
- The response-size cap is applied after buffering, so an oversized public
  response can still consume memory before it is refused.
- There is no dedicated alert on `security.ssrf.blocked`; detection currently
  means querying `audit_logs` or the Grafana dashboards fed by the API.
- This model does not claim that provider-issued tokens can be revoked by the
  platform; erasure destroys the stored copy only.
