# Slack

Each user connects **their own Slack app** (there is no OAuth install flow yet). Auth: `api_key` with two secret fields:

- `accessToken`: the Bot User OAuth Token (`xoxb-…`) from *OAuth & Permissions*. Bot scopes: `channels:history`, `channels:read`, `reactions:read`, `users:read`.
- `signingSecret`: from *Basic Information → App Credentials*. Only our API uses it, to check that events really come from that Slack app.

`verify` requires the signing secret, calls `auth.test` (rejects a user token without `bot_id`), then `bots.info` to read the Slack app id. The connection's `externalAccountId` is `<slack app id>:<team id>`, e.g. `A0123ABCD:T0456EFGH`.

## Events endpoint — `POST /hooks/slack/:appId`

Slack's Events API takes one request URL **per Slack app**, and the signing secret belongs to the app, not to a workflow. So the endpoint is per Slack app, and each workflow's `/hooks/:token` URL is not used ([ADR 0015](../../adr/0015-shared-app-webhook-endpoint.md)). The App ID is shown on the app's *Basic Information* page, so the user can build the URL without anything from our UI.

1. `:appId` must look like a Slack app id (`A…`), otherwise `404`. For an `event_callback`, the body's `api_app_id` must equal `:appId` and carry a `team_id`, otherwise `404`.
2. Load the `active` Slack connections for that app: `externalAccountId = <appId>:<team_id>` for an event, or every `<appId>:*` for `url_verification` (Slack sends that one without a `team_id`).
3. Check `X-Slack-Signature` (HMAC-SHA256 of `v0:{timestamp}:{raw body}`, timestamp within 5 minutes) against each connection's own `signingSecret`. If none verifies, `401`. Only connections that verified receive the event.
4. Answer `url_verification` with its `challenge`.
5. Route the event to a trigger key: `message.channels` goes to `new_channel_message`, and a `reaction_added` on a message goes to `reaction_added`. Other events get a `200` and nothing else. Then select the enabled Slack webhook triggers with that key on the verified connections, and keep those whose `inputs.channel_id` is empty or equals the event channel.
6. For each trigger, `parse` applies its own filters, then events go through `ingestEvents`. If one trigger fails, the error is logged and the others are still served. The endpoint answers `200`.

Several users can share one Slack app (same signing secret): each has their own connection, and all of them receive the event. Several Slack apps in one workspace each have their own URL and secret.

Delivery is inline, and `parse` makes Slack calls (`users.info`, `chat.getPermalink`, the message lookup), so a slow response can go past Slack's 3-second budget. Slack then retries with the same event; the `(trigger_id, external_id)` dedupe drops the second insert.

### Slack app setup (per user)

1. Create an app at api.slack.com/apps → *From scratch*, in your workspace.
2. *OAuth & Permissions* → add the bot scopes above → *Install to Workspace* → copy the Bot User OAuth Token.
3. *Basic Information* → copy the Signing Secret and the App ID.
4. Connect Slack in Services with the token and the signing secret.
5. *Event Subscriptions* → enable → Request URL `<API URL>/hooks/slack/<App ID>` (it must show *Verified*) → subscribe to the bot events `message.channels` and `reaction_added` → save, and reinstall the app if Slack asks.
6. Invite the bot to every channel it should watch (`/invite @your-app`).

The connection must exist before step 5, because the challenge is verified with its signing secret.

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
- **Matching:** `emoji` is compared without colons and case-insensitively. A skin-tone variant (`thumbsup::skin-tone-2`) matches its base name, and reactions on files are ignored.
- **How:** the event only contains the message reference, so the text comes from `conversations.history` (`latest = ts`, `inclusive`, `limit = 1`). That call returns the newest *top-level* message at or before `ts`. The result is only used if its `ts` is the reacted message; otherwise (a thread reply) the text is looked up in `conversations.replies` (`ts = item.ts`). `message_author_id` is the event's `item_user`, falling back to the fetched message. If the lookups fail, the event still fires, with empty `message_text`/`message_author_id`, and `permalink` comes from `chat.getPermalink`.
- **Dedupe:** the event id is `<channel>:<message_ts>:<emoji>:<reacting user>`, so removing and re-adding the same reaction does not fire twice.
- **Implemented:** `packages/backend-nestjs/src/apps/slack/triggers/reaction-added.trigger.ts`.
- **Example:** react with 🎫 → create a row in the Notion "Tickets" database.
