# ADR 0017 — OIDC login and identity linking

- Status: Accepted
- Date: 2026-12-07
- Issue: [#143](https://github.com/GerardPolloRebozado/surface-volume/issues/143)
- Supersedes: the "OIDC is planned" statements in [PLAN.md](../organization/PLAN.md)

## Context

The subject requires local username/password authentication **and** login through
an external identity provider using OpenID Connect. It also requires a documented
answer to two questions the subject leaves to us: how an external identity is
linked to a local user, and how that differs from the lifecycle of delegated
OAuth 2.0 credentials used later by connectors.

The schema already had `users`, `user_identities`, `oauth_states` and
`audit_logs`, but no provider, controller, client flow or documentation. The
existing local flow (scrypt password, JWT access/refresh tokens, HttpOnly
cookies, token version) must stay the source of session state for both login
methods.

## Decision

1. **One environment-configured provider.** `OIDC_ISSUER`, `OIDC_CLIENT_ID`,
   `OIDC_CLIENT_SECRET`, `OIDC_PROVIDER_ID`, `OIDC_PROVIDER_NAME`,
   `OIDC_SCOPES`, `OIDC_ALLOWED_REDIRECT_URIS`, `WEB_URL` and the post-login
   URLs define the provider at startup. OpenID discovery supplies the
   authorize, token, JWKS and userinfo endpoints. With no issuer/client id the
   provider list is empty and the OIDC buttons are not rendered. No service
   catalogue row or database row declares the provider.
2. **Authorization code + PKCE.** The API creates a 32-byte `state`, a 32-byte
   PKCE verifier and a `S256` challenge. The verifier is encrypted with the
   existing `CONNECTION_KEY` and stored with `state` in `oauth_states`
   (`purpose=login`, 10-minute expiry). The random `state` is also sent as
   `nonce`, so it binds the ID token to the same single-use login without a new
   column. A callback deletes the state row before doing anything else; a
   replayed code or state cannot start a second session.
3. **Strict ID-token validation.** The signature is checked against the cached
   JWKS (RS/PS/ES 256/384/512, `alg` must be one the provider advertises), then
   `iss`, `aud`/`azp`, `exp`, `iat`, `nbf`, `nonce` and `sub`. The userinfo
   endpoint may supplement `email`/`email_verified`, never replace `sub`.
4. **Emails are never a link key.** `user_identities` is unique on
   `(provider, sub)`. A known `(provider, sub)` signs that user in. A verified
   email with no identity creates a passwordless local user (`status=active`,
   `email_verified_at` set). A verified email that already belongs to a local
   account **does not link automatically**: the callback hands back a
   10-minute signed `oidc_link` token, and the user must sign in locally before
   `POST /auth/oidc/link` creates the link.
5. **Sessions are unchanged.** Both login methods call the same `TokenService`,
   set the same HttpOnly cookies, and native clients get the same token pair in
   the response body. Unlinking the last identity is refused while the account
   has no password, so a user cannot lock themselves out.
6. **Redirects are allow-listed.** `redirectUri` must be an exact byte-for-byte
   match in `OIDC_ALLOWED_REDIRECT_URIS`; the registered callback is always
   included. The browser callback 303-redirects to `WEB_URL/workflows`, or to
   `WEB_URL/signin?oidcLink=…` when a local sign-in must confirm the link.

```mermaid
sequenceDiagram
  participant C as Web / mobile client
  participant API as NestJS API
  participant IdP as OIDC provider
  participant DB as Postgres

  C->>API: GET /auth/oidc/authorize?redirectUri=...
  API->>DB: INSERT oauth_states (state, encrypted verifier, 10 min)
  API-->>C: { url, state }
  C->>IdP: browser opens authorize URL (PKCE challenge, nonce=state)
  IdP-->>C: redirect with code + state
  C->>API: GET/POST /auth/oidc/callback
  API->>DB: DELETE state (single use)
  API->>IdP: exchange code + verifier, fetch JWKS/userinfo
  API->>API: verify ID token (iss, aud, exp, nonce, signature)
  alt (provider, sub) known
    API->>DB: load linked user
  else verified email is new
    API->>DB: insert passwordless user + identity
  else verified email belongs to a local account
    API-->>C: LINK_REQUIRED + short-lived signed token
    C->>API: local sign-in, then POST /auth/oidc/link
  end
  API-->>C: JWT access/refresh tokens (body or HttpOnly cookies)
```

## Alternatives considered

- **Passport / `openid-client` dependency.** Better-covered protocol edge cases,
  but it fixes the provider shape in code and adds a dependency to every
  deployment. A discovery-driven client built on `fetch` and Node `crypto`
  keeps the provider configurable and is enough for one confidential client.
- **Auto-link on email equality.** One line of code, but an IdP that does not
  verify email addresses could take over a local account. Explicit confirmation
  after a local sign-in is slower and safe.
- **Store `nonce` in its own column.** Cleaner separation of state and nonce,
  but a migration for a value that is already single-use and high-entropy.
  Reusing `state` is documented and tested.
- **Keep login state in a cookie.** No table needed, but the native flow has no
  browser cookie jar to rely on. Postgres is already the source of truth and
  `oauth_states` exists for both login and connect flows.

## Consequences

- One provider is active at a time; a second IdP needs a config change, not a
  schema change. The endpoint is data-driven so both clients render from it.
- The IdP must return an email with `email_verified: true` (in the ID token or
  userinfo). Providers that only return an opaque `sub` cannot be used.
- Provider metadata and JWKS are cached for one hour; key rotation is picked up
  after the cache expires or a process restart.
- Redirect allow-listing and single-use state close the redirect and replay
  cases. Inbound rate limiting and account-linking policy remain part of
  [SEC-AUTH](../organization/catalogue.md); the login endpoint records audit
  entries but does not yet lock out repeated failures.
- **Delegated OAuth 2.0 is a different flow.** `connections` stores encrypted
  service credentials and their refresh/revoke lifecycle in
  [persistence.md §2](../persistence.md#2-connections-what-the-app-may-do-on-the-users-behalf)
  and [credentials.md](../agents/credentials.md). OIDC login tokens are never
  written to `connections`, Redis, `RunStep.inputs`, URLs or logs. The delegated
  connection flow still has no provider-wide authorize/callback route.

## Verification

```bash
pnpm --filter backend-nestjs exec jest src/auth/oidc
pnpm --filter backend-nestjs run test:openapi
```
