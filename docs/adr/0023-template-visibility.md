# ADR 0023 — Template visibility and share links

- Status: **Accepted**
- Date: 2026-12-19
- Deciders: the team

## Context

ENG-TEMPLATES shipped export, import and use, but every stored template was
`private`. The schema already had `visibility` and `shareToken`, so the catalogue
could not be browsed and sharing required passing a JSON file by hand. #213 asks
for a marketplace-like catalog: other users should discover reusable workflows,
and an author should be able to share one without making it public.

A share token is a secret: anyone holding it can copy the template. It must not
appear in public listings, logs, job payloads or URLs in error messages. Account
erasure must also stop old links from working.

## Decision

- `Template.visibility` has four values: `private` (owner only), `unlisted`
  (reachable with a share token), `public` (visible to every authenticated user)
  and `system` (reserved for product templates).
- The owner changes visibility with `PATCH /templates/:id/visibility`. Switching
  to `unlisted` generates a `shareToken` if the row has none; switching to
  `private` or `public` clears it. The token is stable while the template stays
  unlisted and can be copied only by the owner.
- `GET /templates` supports `scope=mine|public`, `q`, `app` and `sort`. It never
  returns a `shareToken` to a non-owner.
- `GET /templates/shared/:token` and `POST /templates/shared/:token/import` are
  **authenticated**. A token alone is not enough; the caller needs an account.
  A wrong token returns `404`, which does not reveal whether a token exists.
- `GET /templates/:id` and `POST /templates/:id/use` allow the owner, public and
  system templates, or an unlisted template when the caller supplies the token.
- The portable file format and its checksum are unchanged: sharing changes
  *discovery*, not the artifact. Importing a shared template creates a new
  private row owned by the importer, with credential ids still bound only from
  the importer's own connections at use time.
- GDPR erasure sets `author_id = NULL`, clears `share_token` and resets
  `visibility = private`, so deleted users' share links stop working.

## Alternatives rejected

- **Making every exported template public.** Simple, but it would expose
  personal workflow names and graphs without the author's consent.
- **A public, unauthenticated share URL.** Easier to share, but it would let
  anyone with a guessed token read the graph without an account and would put a
  secret in a link that users paste into chats and logs.
- **A separate table of share grants.** More flexible, but it duplicates the
  template row and adds a second source of truth for revocation. A single token
  column with a unique index is enough for this catalogue.
- **Moderation before publishing.** Reasonable for a public SaaS, but this
  project has no moderators and no reporting flow. Public templates are user
  content, not product recommendations; the UI labels them as such.

## Consequences

- A leaked unlisted token is only useful together with a logged-in account, and
  revoking it is a single visibility change.
- Public templates expose their title, description, required services and graph
  preview to authenticated users. They contain no credentials by construction.
- The marketplace adds query parameters and three routes to the OpenAPI
  contract; both clients have fetch helpers.
- No new secret reaches Redis, a plan, a run step, a URL in an error message or
  a log. The audit log records visibility changes without the token.
