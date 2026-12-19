# Connections and credentials

A `Connection` is a user's authorized link to one app. The API stores the provider
credentials encrypted; nothing else stores them, ever.

## Lifecycle

```mermaid
stateDiagram-v2
  [*] --> active: POST /connections (verify or random id)
  active --> active: POST /connections/:id/test (ok)
  active --> error: test fails, or a step reports auth_expired
  active --> revoked: DELETE /connections/:id
  error --> active: reconnect or a successful test
  revoked --> [*]
```

`ConnectionsService.create` validates the declared fields, trims them, runs
`app.verify` when present and rejects a duplicate
`(userId, appId, externalAccountId)`.

`revoke` and `markCredentialRejected` disable every trigger that uses the
connection and mark their workflows `error`. That is deliberate: a dead credential
cannot keep polling.

`DELETE /connections/:id` revokes; it does not erase rows. Run history stays
readable.

## Encryption

`ConnectionCryptoService` encrypts the full credential object with AES-256-GCM:

```
blob = iv (12 bytes) || auth tag (16 bytes) || ciphertext
```

`CONNECTION_KEY` is 32 random bytes, base64 (`openssl rand -base64 32`). A short,
missing or non-base64 key throws at use. `CONNECTION_KEY_VERSION` is stored on the
row, and `decrypt(blob, keyVersion)` picks the key by that version. Retired keys go in
`CONNECTION_KEYS_PREVIOUS` (`1:<key>,2:<key>`) and only decrypt;
`pnpm --filter backend-nestjs run rotate:key` re-encrypts every `*_enc` column with
the current key. The rotation procedure is in `docs/security/encryption-at-rest.md`.

A blob that fails the GCM tag check raises `CredentialDecryptError`; a version
with no key or a malformed key configuration raises `CredentialKeyringError`.
Neither is a provider auth failure: a step fails as `fatal`, a poll backs off and
stays enabled, and `POST /connections/:id/test` returns `ok: false`. The
connection is never disabled by a local key or integrity failure, so a bad
deployment cannot mass-disconnect users. The error message is fixed and never
contains the value.

Recovery is non-destructive: restore the key in `CONNECTION_KEY` /
`CONNECTION_KEYS_PREVIOUS`, restart the API and retry. Reconnect the account only
if the key is confirmed correct and the stored blob is genuinely unusable. See
`docs/security/encryption-at-rest.md`.

Rules:

- Never log `credentials`, `credentialsEnc`, a decrypted object, or a provider
  response that echoes a token.
- Never put a credential in `RunStep.inputs`, a `TriggerEvent.payload`, a Redis job
  or a URL. A plan carries it in headers, to the runner, for one call.
- A connector's `readCredential` should throw a plain error on a missing or
  non-string field, not return a partial object.

## Auth shapes in practice

| App | Type | What the user pastes | Identity |
|---|---|---|---|
| Mastodon | `api_key` | instance URL + access token | `verify` calls `/api/v1/accounts/verify_credentials` |
| Gmail, Drive, Calendar, Spotify, Twitch, Notion | `oauth2` | Connect starts the provider. A pasted access token (and refresh token, when the app asks for one) still works | `verify` returns a stable account id |
| HTTP | `none` | nothing | n/a |

`GET /connections/oauth/authorize?appId=&client=web|mobile` creates an `OAuthState`
row (`purpose=connect`, 10 minutes, PKCE verifier encrypted when the app sets
`pkce`). The browser goes to the provider. `GET /connections/oauth/callback`
deletes that row, exchanges the code, and stores `{ accessToken, refreshToken? }`
the same way a paste does. A second grant for the same account updates the row.
The redirect back to the web app or `surfacevolume://connections/callback` carries
only a status. The provider `client_secret` stays on the server. Login OIDC tokens
never enter `connections`.

The redirect URI registered with each provider is
`${APP_URL}/connections/oauth/callback`. Google also needs `access_type=offline`
and `prompt=consent`, which the connect service adds, so a refresh token is issued.
Notion uses `owner=user` and HTTP Basic at its token endpoint.

## The `auth_expired` path

`ActionError(..., 'auth_expired')` is a statement that the credential is dead. It
triggers `markCredentialRejected`, which disables triggers and marks workflows
`error`. Therefore:

- Map `401` to `auth_expired`.
- Map a `403` to `auth_expired` only when the provider says the token lacks a
  required scope and re-authorizing is the only fix.
- Map rate limits (`429`, provider-specific throttling) to `rate_limited`.
- Map `5xx`, timeouts and connection resets to `retryable`.
- Map validation and "not found" to `fatal`.

Getting this wrong is user-visible: one bad `403` mapping turns a temporary
throttle into "your account is disconnected" for every workflow on that connection.

## Testing a connection

`POST /connections/:id/test`:

- decrypts the stored credentials;
- re-applies `assertSafeBaseUrl` to `instanceUrl`;
- calls `app.verify`;
- on success updates `displayName`, `scopes`, `lastRefreshedAt`, `status: active`;
- on a provider failure sets `status: error`, `lastError`, and returns `{ ok: false, message }`;
- on a local decrypt/keyring failure only returns `{ ok: false, message }` — the
  connection stays `active` until an operator restores the key.

If `app.verify` is absent the endpoint returns `{ ok: true }` without calling the
provider. That is a known gap, not a feature. A new connector with an API should
implement `verify`.

## SSRF guard

`assertSafeBaseUrl` (`src/connections/egress.ts`):

- requires `https`;
- rejects embedded credentials;
- rejects `localhost`, `*.local`, loopback, link-local, private IPv4 ranges and
  private IPv6 (`fc00::/7`, `fe80::/10`, `::1`, IPv4-mapped private);
- allows `http` and private hosts only when `ALLOW_PRIVATE_EGRESS=1`, which is for
  local development and must not be set in production.

Any connector that accepts a user-supplied base URL must call it before storing and
before each use. A connector that hardcodes a public provider URL does not need it.

## Scopes

`verify` may return `scopes`, stored on the connection and displayed in Services.
Declare the minimum scopes in `auth` help text. A user who pastes a token without
the scope should see a clear `auth_expired` message at run time, not a silent empty
result.

## Checklist for a credential change

- [ ] No new secret reaches a log, error, job, fixture or `RunStep.inputs`.
- [ ] `verify` returns a stable `externalAccountId`.
- [ ] A rejected token maps to `auth_expired`; a throttle does not.
- [ ] `assertSafeBaseUrl` runs before storage and before use.
- [ ] `CONNECTION_KEY` is required outside tests; tests set a fixed 32-byte value.
- [ ] Docs and ADR updated if the auth shape or the lifecycle changes.
