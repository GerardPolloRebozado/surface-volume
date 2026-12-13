# Adding a connector

A connector is a TypeScript declaration in `packages/backend-nestjs/src/apps/<id>/`.
The catalogue, the web form and the mobile form all read that declaration. There is
no seed row, no JSON registry and no per-platform list to update.

Use `src/apps/mastodon/` as the reference implementation: it has 18 actions, 9
polling triggers, a `verify` hook and a client with typed request helpers. `gmail`
shows the polling-only shape; `http` shows a plan-only app with `auth: none`.

## 1. Create the folder

```
src/apps/<id>/
  <id>.app.ts          # AppDefinition: auth, verify, triggers, actions
  <id>.client.ts       # typed provider calls, credential reader, verifyCredential
  <id>.parse.ts        # pure mapping provider payload -> TriggerEvent / outputs
  <id>.outputs.ts      # shared OutputField[] and samples
  actions/*.action.ts  # one ActionDefinition per file when it grows
  triggers/*.trigger.ts
  *.spec.ts
```

Register the app in `src/apps/index.ts`:

```ts
export const apps: AppDefinition[] = [gmailApp, httpApp, mastodonApp, myApp];
```

That is the whole catalogue change. `GET /apps` serialises it for both UIs.

## 2. Declare auth

`AppDefinition.auth` is one of the shapes in `src/workflow/auth.types.ts`:

| Type | Use when | Fields |
|---|---|---|
| `none` | Public API | No connection needed |
| `api_key` | Token pasted by the user | `fields[]`, secrets marked `secret: true` |
| `basic` | Username/password | Reserved |
| `oauth2` | Real OAuth | `provider`, `authorizeUrl`, `tokenUrl`, `scopes`, optional `pkce`, optional `refresh` |
| `custom` | Anything else | `fields[]` plus a `test(ctx)` |

`GET /connections/oauth/authorize` and `GET /connections/oauth/callback` complete
the code exchange for every app whose `auth.provider` is `google`, `spotify`,
`twitch` or `notion`. The stored credential is `{ accessToken, refreshToken? }`,
which is what actions and triggers already read. A pasted token still works when
the app declares `fields`. A new `oauth2` app must set `provider` and `verify`,
and its client id and secret must be in the environment. Do not put the client
secret or the resulting tokens in a log, a job, or the browser redirect.

Mastodon stays `api_key`: a pasted token and a per-connection base URL.

Every field is an `InputField` (`src/workflow/fields.types.ts`): `key`, `label`,
`type`, `required`, `secret`, `helpText`, `default`, `list`, `choices`. Only
`secret: true` fields are masked by the UIs. `helpText` should name the exact
provider screen and scopes; "get a token from settings" is not enough.

## 3. Implement `verify` when the provider can identify the account

Without `verify`, `ConnectionsService` assigns a random UUID as
`externalAccountId`. The consequences are real: the same account can be connected
twice, and `POST /connections/:id/test` cannot call the provider. Implement it:

```ts
export async function verifyCredential(
  credentials: Record<string, unknown>,
): Promise<VerifiedCredential> {
  const credential = readCredential(credentials);
  const account = await request<Account>(credential, '/api/v1/accounts/verify_credentials');
  return {
    externalAccountId: `${account.id}@${new URL(credential.instanceUrl).host}`,
    displayName: `@${account.acct}`,
    scopes: [],
  };
}
```

`externalAccountId` must be stable and unique per provider account. Use the
provider's id, not the display name. `displayName` is what the user sees in
Services.

`verify` is called during `create` and during `test`. It must throw a meaningful
error on a rejected token; `ConnectionsService` maps that to a 422/409 path rather
than storing a dead credential as active.

## 4. Put the network call in `plan`, not `run`

`plan(ctx)` returns an `ActionPlan`:

```ts
{
  calls: [{
    id: 'status',
    method: 'POST',
    url: `${credential.instanceUrl}/api/v1/statuses`,
    headers: { Accept: 'application/json', Authorization: `Bearer ${credential.accessToken}` },
    body: { status: input.status },
    outputs: { id: '$.id', url: '$.url', createdAt: '$.created_at' },
  }],
}
```

The runner executes the calls. `outputs` maps a name to a JSON path (`$.id`,
`$.items[*].id`); `forEach` and `as` iterate over a previous call's array. The
runner resolves `{{ ... }}` in URLs, headers and body from earlier call outputs.

Rules:

- Put the credential in headers only. Never in the URL, never in the body.
- Add `Idempotency-Key` when the provider supports it. Mastodon uses
  `idempotencyKey(runId, nodeId)` in `mastodon.client.ts`; reuse that helper.
- Keep `run(ctx)` only when the action genuinely cannot be an HTTP call. If both
  exist, they must produce the same outputs.
- Classify errors with `ActionError(message, kind, retryAfterMs?)`. `401` and a
  genuine missing-scope `403` are `auth_expired`; throttling is `rate_limited`;
  `5xx` and network failures are `retryable`; bad input is `fatal`.

## 5. Write triggers

A `PollingTrigger` needs:

- `key`, `name`, `description`, `defaultIntervalSec`, `inputFields`,
  `outputFields`, `sample`;
- `plan(ctx)` returning the GET call plus a cursor parameter;
- `map(outputs, ctx)` returning `TriggerEvent[]` with a stable `id` and `data`.

Cursor rules:

- Read the cursor from `ctx.store` (keyed per workflow and node).
- On the first poll, store the cursor and return `[]`. This is the "seed, do not
  replay" rule. `mastodonPollingTrigger` and `newNotificationTrigger` both do it.
- Use `since_id`/`updated_since` where the provider offers it; otherwise filter by
  the stored cursor.
- `event.id` must be stable for the same provider object. It is the dedupe key.

A `WebhookTrigger` needs `verify(req, secrets)` before `parse(req, ctx)`, plus
`subscribe`/`unsubscribe` if the provider requires registration. Never trust a
webhook body before the signature check.

A `ScheduleTrigger` is cron-driven and has no provider call.

## 6. Outputs and samples

`outputFields` is the contract used by the builder to show `{{ node.field }}`.
Every field a later node may reference must be declared. `sample` is used where a
preview is needed; it must look like the real provider response, not a marketing
example. `outputs` actually stored on the step must match the declared fields.

## 7. Tests

Minimum for a new connector:

| Test | What it proves |
|---|---|
| `*.parse.spec.ts` | Provider payload → event/output mapping, including empty and malformed input |
| `*.action.spec.ts` | `plan` produces the expected URL, headers, body and output paths |
| `*.trigger.spec.ts` | First poll seeds the cursor and emits nothing; second poll emits once; duplicate ids are stable |
| Catalogue test | `GET /apps` exposes the app, its fields and its actions |

Tests call `plan` directly and assert the shape; where a `run` implementation is
needed, replace `global.fetch` with a fake like `gmail.testing-spec.ts`. Do not add
a live-network test to CI.

Run:

```bash
pnpm --filter backend-nestjs exec jest src/apps/<id>
```

## 8. Checklist

- [ ] App registered in `src/apps/index.ts`.
- [ ] `auth.fields` help text names the provider screen and the exact scopes.
- [ ] Secret fields marked `secret: true`.
- [ ] `verify` implemented and `externalAccountId` stable.
- [ ] Every action has `plan` with outputs; no credential outside headers.
- [ ] Every polling trigger seeds the cursor on first poll.
- [ ] Errors classified (`auth_expired` only for dead credentials).
- [ ] Unknown/malformed provider data does not throw out of `parse`/`map`.
- [ ] Tests cover parse, plan and cursor behaviour.
- [ ] ADR added if the connector introduces a new auth shape or a new provider
      convention.
- [ ] No UI change needed: the builder and Services read the catalogue.

## Common mistakes

| Mistake | Result |
|---|---|
| Returning `[]` forever because the cursor is never stored | Trigger never fires after the first poll |
| Storing the cursor before comparing | Events between polls are skipped |
| `externalAccountId: randomUUID()` | Duplicate connections, fake Test button |
| `403` → `auth_expired` | A rate limit disables the user's triggers |
| Token in a query string | Token lands in logs, traces and provider access logs |
| Raw `subject` with non-ASCII in a mail header | Invalid header or mojibake |
| Declaring `oauth2` without `provider` or `verify` | Authorize fails, or a second connect creates another row |
