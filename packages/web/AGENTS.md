# web

Astro 7 in SSR mode, React 19 islands, Tailwind 4. It is a view over the NestJS
API: no local database, no client-side store, no demo data in production screens.

## Layout

| Path | Role |
|---|---|
| `src/pages/*.astro` | Route entry: read cookie, fetch on the server, render layout |
| `src/routes/*.tsx` | React island: interaction and local state |
| `src/lib/*.ts` | Fetch helpers, auth, formatting, telemetry |
| `src/components/` | `Page`, `Topbar`, `Pill`, `Stat`, `ListRow`, charts, icons |
| `src/layouts/` | `Base.astro` (public), `App.astro` (authenticated shell) |
| `src/data/contract.ts` | Re-exports `@contract/types` |
| `src/i18n/` | `en.ts` (source of truth), `fr.ts`, `translator`, `useI18n`, locale negotiation |
| `src/middleware.ts` | Auth redirect, route span |

## Data flow

```mermaid
flowchart LR
  A[pages/x.astro] -->|SSR fetch with ACCESS_COOKIE| B[NestJS]
  A -->|props| C[routes/X.tsx]
  C -->|client fetch, credentials include| B
```

- Server fetch: `BACKEND_URL` + `authorization: Bearer <cookie>`.
- Browser fetch: same-origin `/api/backend/*` + `credentials: 'include'`. The web
  server reads the HttpOnly cookie and calls `BACKEND_URL` with a bearer token.
  `PUBLIC_BACKEND_URL` stays the public API URL for OIDC callbacks.
- Cloud Run serves the web and the API on different `*.run.app` hosts, so a
  browser call straight to the API would not send the web session cookie.
- `src/lib/services.ts`, `runs.ts`, `workflows.ts` are the only URL owners.
- A fetch failure becomes an empty state or an error banner. Never a hardcoded
  list, a fake count or a fabricated "last run".

## Adding a page

1. Add the SSR fetch in `src/pages/<name>.astro`.
2. Add the island in `src/routes/<Name>.tsx`, typed props, no fetch.
3. Add or extend a helper in `src/lib/`.
4. Add navigation in `src/layouts/App.astro` if top-level.
5. Mirror the capability on mobile, or say in the PR why it is web-only.
6. Verify: `pnpm build` and `pnpm exec tsc --noEmit`.

## Builder

`src/routes/Builder.tsx` is the graph editor (`@xyflow/react`). It reads the
catalogue from `/apps`:

- action list: `app.actions`
- action inputs: `app.actionFields[key]`
- trigger inputs: `app.triggerFields[key]`
- outputs: `app.actionOutputs` / `app.triggerOutputs`

A hardcoded action list or a field map is a bug. Adding a connector must not
require a web change; only a new node *type* does.

## Generated client

`@api-client` points at `packages/api-client-ts`, which is gitignored and generated
from the OpenAPI spec. A clean checkout needs:

```bash
bash scripts/generate-api-client.sh
```

or an already-generated directory. The web currently uses the generated client only
for auth (`src/lib/api-client.ts`); the rest uses typed `fetch` helpers.

## Languages

English and French. The middleware sets `Astro.locals.locale` from the `area.lang`
cookie, then `Accept-Language`. Pages pass `locale` to the island, and the island
wraps itself in `<I18nProvider>`. Components call `useI18n()` / `useT()`. Never
hardcode a user-facing string: add it to `en.ts` and `fr.ts`. Full guide:
[`docs/i18n.md`](../../docs/i18n.md).

## Styling

- Tailwind 4 via `@tailwindcss/vite`.
- Use `src/components` before adding markup patterns.
- Colors are CSS variables/tokens; define light and dark.
- Accessibility is not optional: real `button`/`a`, labels on inputs, `aria-*` on
  icon-only controls, visible focus.

## Commands

```bash
pnpm dev
pnpm build
pnpm exec tsc --noEmit
```

`astro build` does not type-check the islands. Run `tsc` when you change a `.tsx`.

## Do not

- Fetch the backend from a component; put it in `src/lib/`.
- Copy DTOs into `src/data`; import from `@contract/types`.
- Add a fallback list to make a screen look populated.
- Hand-edit `packages/api-client-ts`.
- Claim a visual check without a browser test. There is no browser-based visual
  suite in the repo; SSR HTML via `curl` is not a visual check.
