# SEC-AUTH — Authentication hardening

## Feature

- Identifier: `SEC-AUTH`.
- Claim: redirect targets are an exact operator-controlled allow list, OIDC
  callbacks cannot be replayed, authorization-code interception is mitigated by
  PKCE, the same endpoints protect mobile login, and registration/sign-in are
  rate limited with a dedicated status and retry signal.

## Attack scenario

An attacker guesses passwords for a known email in a loop, then tries to reuse a
captured OIDC callback and a redirect target just outside the allow list. Without
rate limiting the loop is free; without single-use state and PKCE a stolen code
could be exchanged. With the controls, the third failed sign-in gets `429` with
`Retry-After`, a replayed OIDC state is refused, and a close but unlisted redirect
URI is rejected before any provider request.

## Reproduction

```bash
# rate-limit replay (expects the API with a low limit; see below)
AUTH_RATE_LIMIT=2 AUTH_RATE_WINDOW_SEC=10 bash scripts/verify-auth.sh

# OIDC and redirect rules (no database or network needed)
cd packages/backend-nestjs
pnpm exec jest src/auth/oidc src/auth/auth-rate-limit.service.spec.ts src/auth/auth.controller.spec.ts --runInBand
```

The live replay used `AUTH_RATE_LIMIT=2` and `AUTH_RATE_WINDOW_SEC=10` to keep the
test short; the product defaults are **10 failed attempts per 15 minutes** per
identifier (`sign_in:<email>` or `sign_up:<email>`). The window slides, so a
legitimate user is never permanently locked out and can retry when it expires.

## Observed evidence

`bash scripts/verify-auth.sh` on 2026-12-20:

| Check | Result |
|---|---|
| Failed sign-in 1 and 2 | `401 Invalid email or password` |
| Failed sign-in 3 | `429`, `Retry-After: 10` |
| Stored attempts | `identifier`, `ip`, `success`, `reason`, `created_at` present |
| Password in stored rows | `0` matches |
| Detection indicator | `auth.rate_limited` audit row with `ip` and `{kind, limit, windowSec}` |

OIDC controls are asserted by the unit suites:
`oidc.config.spec.ts` proves the exact allow list from `OIDC_ALLOWED_REDIRECT_URIS`
and rejects a redirect not in it; `oidc.service.spec.ts` covers single-use state,
callback state mismatch and PKCE verifier use. No live identity provider is
needed for those checks.

## Protection

| Control | Where | Notes |
|---|---|---|
| Exact redirect allow list | `src/auth/oidc/oidc.config.loader.ts` (`assertRedirectUri`) | The **operator** controls it through `OIDC_ALLOWED_REDIRECT_URIS`; only exact strings are accepted, no wildcards or close matches |
| Unsolicited/replayed callback | `src/auth/oidc/oidc.service.ts` + `oauth_states` | State is created with the authorize request, consumed once, and compared on callback; a second attempt has no live state row |
| Code interception | PKCE `code_verifier` encrypted in `oauth_states` | Limits: the provider must support PKCE and the state row expires in ~10 minutes |
| Password/rate limiting | `src/auth/auth-rate-limit.service.ts`, `auth.controller.ts` | Sliding window over failed attempts; `429` plus `Retry-After`; no permanent lockout |
| Mobile | `packages/frontend-kmp/.../AuthApi.kt` | Mobile calls the same `/auth/sign-in`, `/auth/sign-up` and OIDC routes, so the server-side controls apply equally |
| Attempt records | `login_attempts` | Identifier, address, timestamp, success and reason only; never a password |

## Verification

The replay distinguishes a real attack from an unexecuted one: the first two
attempts show the expected `401`, the third shows `429` and a concrete retry
header, and both the attempt rows and the audit indicator appear. Raising
`AUTH_RATE_LIMIT` or waiting out the window lets the same user sign in again,
which demonstrates the absence of a permanent lockout.

## Limits

- The limit is per identifier, not per source address; a distributed attack
  across many emails is not covered by this window.
- An `auth.rate_limited` audit row is append-only by design; the verification
  script deletes its synthetic `login_attempts` rows but leaves the audit row.
- OIDC evidence is code-level here; there is no live IdP in the local stack.
- Provider-side token revocation remains absent (see SEC-GDPR limits), and
  password sign-in has no MFA step in this milestone.
