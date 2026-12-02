# Slack

Auth: `oauth2` (Slack app). Bot scopes: `channels:history`, `channels:read`, `reactions:read`, `users:read`.
`verify` calls `auth.test` and stores the workspace `team_id` as the connection's `externalAccountId`.

## Shared events endpoint — `POST /hooks/slack`

Slack's Events API takes **one request URL per Slack app**, not one per workflow, so Slack triggers do not use the per-trigger `/hooks/:token` URL ([ADR 0015](../../adr/0015-shared-app-webhook-endpoint.md)).

1. Check `X-Slack-Signature`: HMAC-SHA256 of `v0:{timestamp}:{raw body}` with `SLACK_SIGNING_SECRET`. A request is rejected with `401` when its signature is wrong or its timestamp is more than 5 minutes off. If the secret is unset, every request gets `503`.
2. Answer `url_verification` with its `challenge`.
3. For a `message.channels` event, select the enabled `slack` webhook triggers whose `inputs.channel_id` is the event channel. Their connection must be `active` and its `externalAccountId` must equal the event's `team_id`.
4. For each trigger, `parse` applies its own filters, then events go through `ingestEvents`. If one trigger fails, the error is logged and the other triggers are still served.
5. The endpoint always answers `200` once the signature is valid.

Delivery is inline, and `parse` makes two Slack calls (`users.info`, `chat.getPermalink`), so a slow response can go past Slack's 3-second budget. Slack then retries with the same event. That retry is harmless: the event id is `<channel>:<ts>`, and the `(trigger_id, external_id)` dedupe drops the second insert.

Slack app setup: under Event Subscriptions, set the request URL to `https://<api host>/hooks/slack` and subscribe to the bot events `message.channels` (and, later, `reaction_added`). Invite the bot to every channel it should watch.

## New message in channel — `new_channel_message`

Fires when a message is posted in a chosen channel.

- **Type:** webhook (`message.channels` event)
- **Inputs**
  - `channel_id` (select, required, `dynamicChoices` = public channels)
  - `contains` (string, optional): only fire if the text contains this keyword
  - `ignore_bots` (boolean, default `true`): avoids loops when our own action posts to the same channel
- **Outputs:** `message_ts`, `channel_id`, `user_id`, `user_name`, `text`, `permalink`, `thread_ts`
- **Fires on:** new messages, thread replies, `thread_broadcast` and `file_share` messages. It ignores edits, deletions, joins and other subtypes. Bot messages (`bot_id` or `bot_message`) are dropped unless `ignore_bots` is off.
- **How:** `user_name` comes from `users.info` and `permalink` from `chat.getPermalink`; either is `""` if the call fails.
- **Implemented:** `packages/backend-nestjs/src/apps/slack/triggers/new-channel-message.trigger.ts`.
- **Example:** message containing "urgent" in #support → create a Google Calendar event.

## Reaction added — `reaction_added`

Fires when someone adds a specific emoji to a message.

- **Type:** webhook (`reaction_added` event)
- **Inputs**
  - `channel_id` (select, optional, `dynamicChoices`): if empty, any channel
  - `emoji` (string, required): name without colons, e.g. `ticket`
- **Outputs:** `emoji`, `reacting_user_id`, `message_ts`, `message_text`, `message_author_id`, `channel_id`, `permalink`
- **How:** the event only contains the message reference, so fetch the message text with `conversations.history` (`latest = ts`, `inclusive`, `limit = 1`).
- **Example:** react with 🎫 → create a row in the Notion "Tickets" database.
