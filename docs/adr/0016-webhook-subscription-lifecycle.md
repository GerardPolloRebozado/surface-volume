# ADR 0016 — Webhook subscription lifecycle

- Status: **Accepted**
- Date: 2026-12-07
- Issue: [#90](https://github.com/GerardPolloRebozado/surface-volume/issues/90)
- Deciders: @pallaresrod

## Context

`WebhookTrigger` has had `subscribe` and `unsubscribe` hooks since [ADR 0007](0007-triggers.md), but nothing called them. Every webhook trigger so far worked without them: the user pasted the `/hooks/:token` URL into the provider, or a shared app endpoint received the events.

Twitch EventSub does not work that way. Each subscription is created through the Helix API with:

- a callback URL;
- a signing secret, chosen by us when the subscription is created;
- a condition, such as the broadcaster id.

Twitch then sends a signed `webhook_callback_verification` challenge to that URL and only starts delivering events once the challenge is answered as `text/plain`.

So the backend has to create the subscription when a workflow is turned on and delete it when the workflow is turned off. That gives a webhook trigger an external resource whose lifecycle has to follow the trigger row.

## Decision

### Who calls the hooks

`WebhookSubscriptionsService` is the only caller of `subscribe`/`unsubscribe`. `WorkflowCrudService` uses it as follows:

| Operation | Behaviour |
|---|---|
| Enable (or save while on) | Unsubscribe the previous subscription, if any. Upsert the trigger with a **new** `webhookToken` and a new secret, and `externalSubscriptionId = null`. Call `subscribe`, then store the returned id. |
| Disable | Unsubscribe, then set `enabled = false`. |
| Delete | Unsubscribe, then delete the workflow. |

A trigger "manages its endpoint" when its definition has `subscribe`. Other webhook triggers keep their existing `webhookToken` across saves, as before.

### `subscribe` receives the secret

The signature changes from `subscribe(ctx, url)` to `subscribe(ctx, { url, secret })` (`WebhookEndpoint`). The secret is the same one that is encrypted in `webhookSecretEnc` and checked by `verify`. It goes to the provider in the subscription request and nowhere else.

### Failure handling

- **`subscribe` fails:** the trigger is set back to `enabled = false` with `lastError`, the workflow status is not changed, and the API answers:
  - `400` for a `fatal` `ActionError` (bad channel name, missing permission, invalid `APP_URL`);
  - `502` for anything else.
- **`unsubscribe` fails:** the error is written to `lastError`, and the disable or delete still goes through. A provider we can't reach must not stop a user from turning off a workflow.
- **`403` on a subscription that needs a user permission:** this is a `fatal` error with a message asking the user to reconnect. It is never `auth_expired`, because the credential still works for everything else ([invariant 8](../../AGENTS.md)).

### Signature before handshake

`HooksService.receive` now checks `verify` **before** answering `handshake`. Before, an unsigned request could get a challenge answered, which is enough to confirm a subscription the requester doesn't own. `WebhookResponse` gains an optional `contentType`, so the challenge can be answered as `text/plain`.

```mermaid
sequenceDiagram
  participant U as User
  participant API as WorkflowCrudService
  participant S as WebhookSubscriptionsService
  participant DB as Postgres
  participant P as Provider (Twitch)
  participant H as /hooks/:token

  U->>API: enable workflow
  API->>S: unsubscribe(existing)
  S->>P: DELETE old subscription
  API->>DB: upsert trigger (new token + secret, enabled)
  API->>S: subscribe(trigger, secret)
  S->>P: create subscription {url, secret}
  P-->>S: subscription id (verification pending)
  S->>DB: externalSubscriptionId = id
  P->>H: webhook_callback_verification (signed)
  H->>H: verify HMAC, then answer challenge (text/plain)
  API->>DB: workflow status = on
  alt subscribe failed
    API->>DB: trigger enabled = false, lastError
    API-->>U: 400 / 502
  end
```

Twitch answers the create call with `webhook_callback_verification_pending` and sends the challenge on its own schedule, possibly before our create call returns. So the trigger row and its secret must already be committed when `subscribe` runs. That is why the call happens after the upsert and outside any transaction.

## Consequences

- **A new token on every enable.** Events still on their way from an old subscription reach a token that no longer exists and get `404`. They can never start runs on the new version. The cost is that the `/hooks/:token` URL of a managed trigger is not stable, which is fine because no user ever sees or pastes it.
- **Orphaned subscriptions are possible.** If `unsubscribe` fails during a re-enable, the upsert then clears `externalSubscriptionId`, so we lose the id. The same happens if the process dies between the provider's answer and the `externalSubscriptionId` write. The orphan points at a dead token and gets `404`. Twitch revokes subscriptions whose deliveries keep failing, so the orphan expires on its own, but until then it uses up subscription quota. If that becomes a problem, add a reconciliation job that lists the provider's subscriptions and deletes the ones no trigger references.
- **Provider calls during a user request.** Enabling a workflow now waits for at least one provider round trip, and Twitch makes it two (app token, then subscription). A provider outage turns into a `502` on enable instead of a run failure later.
- **Public HTTPS is required.** EventSub only accepts HTTPS callbacks on port 443. `APP_URL` must be public, so local development needs a tunnel. `assertEventSubCallback` rejects any other URL before calling Twitch.
- **The handshake order applies to every webhook trigger.** Only Twitch uses `handshake` today. A future provider that sends an unsigned challenge will need to sign it or use a different hook.
- **`docs/persistence.md` must be updated.** It says the workflow goes to `error` when `subscribe` fails. The implemented behaviour leaves the workflow status unchanged and returns the error to the caller.

## Alternatives rejected

- **Reuse the existing `webhookToken` on re-enable.** Old and new subscriptions would deliver to the same URL with different secrets, and one of them would always fail verification. A new token makes the old subscription inert.
- **Subscribe inside the activation transaction.** The challenge can arrive while the transaction is still open. The callback would then look up a trigger row that isn't committed yet, and the challenge would fail.
- **Subscribe from a background job.** This would decouple enable from provider latency, but the user would get a workflow shown as on with no subscription behind it, and nothing to explain why. A synchronous error on enable is easier to act on. We may revisit this when a reconciliation job exists.
- **One shared app endpoint, as for Slack.** EventSub allows a callback per subscription and signs each one with its own secret. Per-trigger URLs reuse the existing `/hooks/:token` routing and per-trigger secret storage, without new dispatch code.
