# ADR 0015 — Shared per-app webhook endpoint (Slack)

- Status: **Accepted**
- Date: 2026-12-02
- Deciders: @pallaresrod

## Context

Webhook triggers receive events at `/hooks/:token`. Each `WorkflowTrigger` row has its own `webhookToken` and its own signing secret, and the provider is expected to be registered once per workflow, through `subscribe`.

Slack's Events API does not fit that model. A Slack app has **one** request URL and **one** signing secret, and every subscribed event from every installed workspace goes to that URL. A per-workflow URL cannot be registered.

## Decision

Add `POST /hooks/slack`, served by `SlackEventsService`, alongside `/hooks/:token`:

- The signature is checked with an app-level secret from `SLACK_SIGNING_SECRET`, not the per-trigger `webhookSecretEnc`.
- `url_verification` is answered on the shared route.
- Each event is routed to one trigger key (`message` goes to `new_channel_message`, `reaction_added` to `reaction_added`). Dispatch matches that key and the event's `team_id` against `Connection.externalAccountId` (set by `verifySlack` from `auth.test`). It keeps triggers whose `inputs.channel_id` is empty or equals the event channel. The connection must be `active` and the trigger enabled.
- Each matched trigger goes through the same `HooksService.deliver` (build context → `parse` → `ingestEvents`) as `/hooks/:token`, so dedupe, run creation and the planner are unchanged.

```mermaid
sequenceDiagram
  participant S as Slack
  participant H as POST /hooks/slack
  participant DB as Postgres
  participant T as TriggersService
  S->>H: event (X-Slack-Signature)
  H->>H: verify HMAC + timestamp (SLACK_SIGNING_SECRET)
  alt url_verification
    H-->>S: 200 { challenge }
  else message or reaction event
    H->>DB: enabled slack triggers for trigger key + team_id
    loop each trigger
      H->>H: channel filter, then parse (filters + Slack lookups)
      H->>T: ingestEvents (dedupe on trigger_id + external_id)
    end
    H-->>S: 200
  end
```

The static `slack` route is declared before `:token`; webhook tokens are 48 hex characters and cannot collide with it.

## Consequences

- One Slack app (one signing secret) per deployment. Multi-tenant apps with several secrets would need the secret keyed by `api_app_id`.
- Delivery is inline. A slow `parse` can exceed Slack's 3 s budget and cause a retry, which dedupe absorbs. If that becomes common, enqueue the raw event and acknowledge immediately.
- Routing relies on `externalAccountId` being the `team_id`. A Slack connection created without `verify` would never match.

## Alternatives rejected

- **Polling `conversations.history`.** It needs no public URL, but it adds a minute of latency, makes one call per channel per tick, and departs from the trigger spec.
- **A `webhookToken` per Slack app stored on a fake trigger row.** That bends the schema to fake per-workflow URLs, and dispatch to the real triggers would still be needed.
