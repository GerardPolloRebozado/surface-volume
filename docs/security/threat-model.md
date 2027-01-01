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

## Limits

- DNS rebinding between the resolution check and connect is not pinned; the
  worker must not have a route to instance metadata.
- The response-size cap is applied after buffering, so an oversized public
  response can still consume memory before it is refused.
- There is no dedicated alert on `security.ssrf.blocked`; detection currently
  means querying `audit_logs` or the Grafana dashboards fed by the API.
- This model does not claim that provider-issued tokens can be revoked by the
  platform; erasure destroys the stored copy only.
