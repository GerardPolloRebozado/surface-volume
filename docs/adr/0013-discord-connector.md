# ADR 0013 — Discord connector

- Status: **Accepted**
- Date: 2026-11-30
- Deciders: the team

## Context

Discord appears in `docs/organization/PLAN.md` as a webhook credential, but no connector exists. Closed issue #50 specified only a channel-message reaction. Discord has incoming webhooks for posting, but no outgoing webhook that reports channel messages to us. A trigger therefore needs either a bot token or a Gateway connection.

The existing connector contract is `AppDefinition`: one auth shape, a `verify` hook, action definitions with `plan`, and polling triggers with `plan`/`map`. The app catalogue is generated from code and read by both clients.

## Decision

Add one app, `discord`, with `auth.type = 'custom'` and two optional secret fields:

- `webhookUrl` for `send_message`;
- `botToken` for `new_message_in_channel`.

`verify` uses `/users/@me` when a bot token is present and otherwise derives `webhook:<id>` from the webhook URL. The action posts to the webhook with `?wait=true` so the message id can be published. The trigger polls `GET /channels/{channelId}/messages?after=<cursor>`, seeds the cursor on the first poll, skips bot-authored messages and uses the Discord message id as the dedupe key.

The webhook URL is checked on connect and again in the action plan: https only, host exactly `discord.com` or `discordapp.com`, path `/api/webhooks/{id}/{token}`, no embedded credentials. Runner redirects are disabled, so a redirect cannot bypass the check.

## Alternatives rejected

- **Two apps**, one for webhooks and one for bots. It would fragment the catalogue for one service and force clients to explain which “Discord” to pick.
- **OAuth2 bot installation.** Correct for a public product, but it needs a callback route, state store and redirect allowlist that do not exist yet. It would delay the connector and duplicate work scheduled for SEC-AUTH.
- **Gateway WebSocket trigger.** Lower latency, but a long-lived connection per workflow is a second execution model. The runner is built around bounded HTTP jobs.
- **No trigger.** A webhook-only service has one component and does not meet the subject's per-service minimum.

## Consequences

- Polling adds up to 60 seconds of latency and consumes Discord API calls even when nothing happens. Bot rate limits must be watched.
- A bot needs `VIEW_CHANNEL` and `READ_MESSAGE_HISTORY` on the selected channel; the help text says so.
- Discord webhooks have no idempotency key. At-least-once delivery leaves a duplicate-message window that must be documented in the evidence.
- The webhook host allowlist is part of SEC-SSRF, not a substitute for the general plan URL guard.
- No web or mobile change is needed: both UIs read the new app from `GET /apps`.
