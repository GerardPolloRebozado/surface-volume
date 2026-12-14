# ADR 0015 — Per-Slack-app webhook endpoint

- Status: **Accepted**
- Date: 2026-12-02
- Deciders: @pallaresrod

## Context

Webhook triggers receive events at `/hooks/:token`. Each `WorkflowTrigger` row has its own `webhookToken` and its own signing secret, and the provider is expected to be registered once per workflow, through `subscribe`.

Slack's Events API does not fit that model. A Slack app has **one** request URL and **one** signing secret. Every subscribed event from every workspace that installed the app goes to that URL, signed with that secret. A per-workflow URL cannot be registered.

There is no OAuth install flow, so the platform cannot offer a single distributed Slack app yet. Every user must be able to use Slack triggers, so each user connects their own Slack app, the same way Mastodon and Discord credentials are pasted.

## Decision

- The Slack connection is `api_key` with two secret fields: the bot token and the app's **signing secret**. Both are stored in the encrypted credential blob, like any other credential.
- `verify` derives the Slack app id (`auth.test` → `bot_id` → `bots.info` → `app_id`). `externalAccountId` is `<app id>:<team id>`.
- Add `POST /hooks/slack/:appId`, served by `SlackEventsService`, alongside `/hooks/:token`. The user puts their App ID in the URL; it is shown in Slack, so no UI or API change is needed.
- The signature is checked against the signing secret of each `active` connection for that app (for an event, the connections for `<app id>:<team id>`; for `url_verification`, which has no `team_id`, every connection of the app). Only connections whose secret verifies are used; none means `401`.
- Each event is routed to one trigger key (`message` goes to `new_channel_message`, `reaction_added` to `reaction_added`). Dispatch selects enabled triggers with that key on the verified connections, and keeps those whose `inputs.channel_id` is empty or equals the event channel.
- Each matched trigger goes through the same `HooksService.deliver` (build context → `parse` → `ingestEvents`) as `/hooks/:token`, so dedupe, run creation and the planner are unchanged.

```mermaid
sequenceDiagram
  participant S as Slack app (user's)
  participant H as POST /hooks/slack/:appId
  participant DB as Postgres
  participant T as TriggersService
  S->>H: event (X-Slack-Signature)
  H->>DB: active slack connections for appId (+ team_id)
  H->>H: decrypt each, verify HMAC + timestamp with its signingSecret
  alt no connection verifies
    H-->>S: 401
  else url_verification
    H-->>S: 200 { challenge }
  else message or reaction event
    H->>DB: enabled triggers for trigger key on verified connections
    loop each trigger (channel empty or equal)
      H->>H: parse (filters + Slack lookups)
      H->>T: ingestEvents (dedupe on trigger_id + external_id)
    end
    H-->>S: 200
  end
```

`slack/:appId` has two path segments, so it cannot collide with `/hooks/:token`.

## Consequences

- No platform-level Slack secret or env var. A leaked signing secret affects only that user's Slack app.
- The connection must exist before the user saves the Request URL in Slack, because the challenge is verified with its secret. The setup steps are in `docs/software/triggers/slack.md` and the connection form help text.
- Each request decrypts the candidate connections' credentials to try their secrets. There is usually one; several users sharing one Slack app means several.
- Delivery is inline. A slow `parse` can exceed Slack's 3 s budget and cause a retry, which dedupe absorbs. If that becomes common, enqueue the raw event and acknowledge immediately.
- When an OAuth install flow exists, a platform-owned app can use the same endpoint: its connections would store its signing secret, or the endpoint could fall back to a platform secret for that one app id.

## Alternatives rejected

- **One platform Slack app with `SLACK_SIGNING_SECRET` in `.env`.** It is right once OAuth exists. Without OAuth, users paste tokens from their own apps, whose events would fail the platform signature check.
- **Signing secret per workflow.** The secret belongs to the Slack app, and Slack has no per-workflow URL; every workflow on the same app would have to repeat the same value.
- **URL per connection (`/hooks/slack/:connectionId`).** It needs the UI to show the connection's URL, and so a contract change on web and mobile. The App ID is already visible in Slack.
- **Polling `conversations.history`.** It needs no public URL, but it adds a minute of latency, makes one call per channel per tick, and departs from the trigger spec.
