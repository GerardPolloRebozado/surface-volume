# ADR 0019 — Delegated OAuth connect

- Status: Accepted
- Date: 2026-12-13
- Issue: #208
- Related: [ADR 0011](0011-connections-and-mastodon.md), [ADR 0017](0017-oidc-login.md), [persistence.md](../persistence.md)

## Context

OAuth2 apps (Gmail, Drive, Calendar, Spotify, Twitch, Notion) already refresh and
read an encrypted `{ accessToken, refreshToken? }` blob. Users could only paste
those tokens. `oauth_states.purpose=connect` was reserved and unused. OIDC login
is a different flow and must not write service tokens into `connections`.

Actions and triggers must keep working without reading the provider or the graph
differently. One Google client covers Gmail, Drive and Calendar; each connect
asks only for that app's scopes, and Google must be asked for offline access or
the refresh token never arrives.

## Decision

```mermaid
sequenceDiagram
  participant Browser
  participant Api
  participant Provider
  Browser->>Api: GET /connections/oauth/authorize
  Api->>Api: insert oauth_states purpose connect
  Api-->>Browser: authorize URL
  Browser->>Provider: consent
  Provider->>Api: GET /connections/oauth/callback
  Api->>Api: delete state then exchange the code
  Api->>Api: verify then upsert connection
  Api-->>Browser: redirect with status only
```

- The redirect URI sent to every provider is `${APP_URL}/connections/oauth/callback`.
  The browser is not given a free-form return URL.
- `purpose=connect` rows store the user id, the app id (with a `:mobile` suffix
  when the client is the app), and the PKCE verifier encrypted with
  `CONNECTION_KEY` when `auth.pkce` is set. The row is deleted before the code
  is exchanged. A replay fails.
- Provider differences (`access_type=offline` and `prompt=consent` for Google,
  `owner=user` and HTTP Basic for Notion, no PKCE for Twitch) live in one map
  selected by `auth.provider`. Client secrets stay in the environment. Spotify
  uses PKCE, so its token and refresh requests send `client_id` and
  `code_verifier` and omit the client secret.
- The exchange result is stored as `{ accessToken, refreshToken? }`. `verify`
  supplies the account id. The same account updates the existing connection.
- `connection.grant` is audited with the app id and connection id. The code, the
  verifier and the tokens are not written to the audit row, the redirect, or an
  error string.
- Web and Android offer Connect. The paste form stays for a token obtained
  outside this flow.

## Consequences

- Enabling a workflow still does not replay history. The first poll only seeds
  the cursor.
- A missing client id fails before any redirect.
- Notion tokens do not expire and have no refresh function. Google, Spotify and
  Twitch still refresh lazily in `RunContextService`.
- There is still no scheduled refresh job and no call to a provider revoke
  endpoint on disconnect.
- Slack, Discord, Mastodon, HTTP and timer are unchanged. They are not `oauth2`.
