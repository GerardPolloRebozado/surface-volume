# Spotify

Auth: `oauth2` (Spotify), scopes `user-follow-read`, `user-library-read` (+ `playlist-modify-public`, `playlist-modify-private` for the playlist action).

Both triggers fire on things that happen **without the user doing anything**.

> **Note:** apps in Spotify development mode only work for a small allowlist of users added by hand in the developer dashboard. That's fine for the project and the demo. Check the current developer terms when creating the app, because they have changed several times.

## Connection

- Token refresh runs before every poll (`RunContextService`), so triggers keep working after the 1 h access token expires as long as a refresh token is stored.
- `spotifyGet` maps `401` to `auth_expired`. A `403` is `auth_expired` only when Spotify says the scope is missing or the user is not on the dev-mode allowlist. Any other `403` (for example an endpoint removed for development-mode apps) is `fatal` and does not disable the connection.
- `collectPages` follows Spotify's `next` URLs (offset or cursor) up to a page cap and refuses a `next` outside `https://api.spotify.com/v1/`.
- Choices: `artistChoices` (`GET /me/following?type=artist`) and `showChoices` (`GET /me/shows`), both capped at 10 pages of 50.
- Since the February 2026 dev-mode changes, batch reads (`GET /albums?ids=`, `GET /shows?ids=`, …) are gone. Every endpoint these triggers use is still available: `/me/following`, `/artists/{id}/albums`, `/albums/{id}/tracks`, `/me/shows`, `/shows/{id}/episodes`.

## New release by artist — `new_artist_release`

Fires when one of the chosen artists releases a new album or single.

- **Type:** polling (every 6 h; releases don't need minute-level latency and this keeps us far from rate limits)
- **Inputs**
  - `artist_ids` (select, `list: true`, required, `dynamicChoices` = artists the user follows, from `GET /me/following?type=artist`)
  - `release_type` (select, default `both`): albums / singles / both
- **Outputs:** `artist_id`, `artist_name`, `album_id`, `album_name`, `album_type`, `release_date`, `track_uris` (list), `spotify_url`, `cover_url`
- **How:** for each artist, `GET /artists/{id}/albums?include_groups=album,single`, diff against the album IDs stored in `ctx.store`. First run = baseline (see conventions), so it does not fire for the existing discography.
- **Example (main use case):** new release from the artist → **Spotify action "Add tracks to playlist"** with `track_uris` → my "New music" playlist.

## New podcast episode — `new_podcast_episode`

Fires when a show the user picked publishes a new episode.

- **Type:** polling (every 3 h)
- **Inputs**
  - `show_id` (select, required, `dynamicChoices` = the user's saved shows, from `GET /me/shows`)
- **Outputs:** `episode_id`, `episode_name`, `show_name`, `description`, `release_date`, `duration_ms`, `spotify_url`
- **How:** `GET /shows/{id}/episodes`, diff against stored episode IDs.
- **Example:** new episode → send a Slack message with the link.
