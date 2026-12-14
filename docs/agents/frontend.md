# Web and mobile

Two UIs, one API, and a strict contract between them. Every user-facing value is
fetched or is an honest empty state. Feature parity is a requirement, not a goal.

## Web

Astro SSR shell + React islands. There is no client-side data store; each page
fetches on the server and passes props to an island.

```
src/pages/<screen>.astro     SSR: read cookie, fetch, render <App>
src/routes/<Screen>.tsx      React island: state, interactions
src/lib/<domain>.ts          fetch helpers (public + SSR)
src/components/*             Page, Topbar, Pill, Stat, ListRow, charts
src/layouts/App.astro        authenticated shell + nav
```

Example flow (`services.astro`):

1. Read `ACCESS_COOKIE` from `Astro.cookies`.
2. `fetchApps` and `fetchConnections` with `BACKEND_URL` and the bearer token.
3. Render `<ServicesRoute client:load apps={...} connections={...} />`.

Rules:

- `src/lib/*.ts` is the only place that knows URLs and auth headers. Do not
  `fetch` the backend from a component.
- SSR fetches use `authorization: Bearer <token>`; client interactions use
  `credentials: 'include'` plus the backend's cookie-to-bearer middleware.
- A failed fetch renders an empty state or an error banner. It never falls back to
  a hardcoded list.
- Forms are generated from the catalogue: `auth.fields` for connections, and
  `actionFields`/`triggerFields` for nodes on the web. Adding a field in the
  backend must not require a web change.
- `@contract/*` points at `packages/contract`. Do not copy types into `src/data`.
- The builder uses `@xyflow/react`. Catalogue entries come from `apps`; node
  inputs are keyed by the declared field keys.

### Adding a screen

1. Ask what the API already exposes. Add a route only if a real screen needs it.
2. Add the fetch helper in `src/lib/`, typed from `@contract/types`.
3. Add `src/pages/<screen>.astro` with the SSR fetch.
4. Add `src/routes/<Screen>.tsx` and pass the data as props.
5. Add the nav entry in `App.astro`/`Topbar.tsx` if it is a top-level screen.
6. Mirror it on mobile (below) or state explicitly why it is web-only.

## Mobile (Kotlin Multiplatform)

```
shared/src/commonMain/.../App.kt           auth gate
shared/src/commonMain/.../MobileApi.kt     HTTP calls, DTOs for request bodies
shared/src/commonMain/.../screens/...      Compose screens
core/src/commonMain/.../Models.kt          shared models
core/src/commonMain/.../DemoData.kt        fixtures decoded from contract/, used by ContractTest
core/src/commonTest/.../ContractTest.kt    strict fixture decode
```

`MobileApi` is the only HTTP layer. It uses Ktor with `ignoreUnknownKeys = true`
for API responses; `:core` uses `ignoreUnknownKeys = false` on the bundled
fixtures, so a contract change that the DTOs do not know fails `:core:jvmTest`.

Rules:

- Screens receive data and callbacks. They do not call `HttpClient` directly.
- `DashboardScreen` loads apps, connections, workflows and runs in one refresh;
  avoid duplicating that state per tab.
- A new API field that the mobile needs goes into `core/Models.kt` and the matching
  fixture, or it will be dropped by `ignoreUnknownKeys`.
- Icons and labels for apps come from the catalogue (`AppCatalogueEntry`), with
  `Service.from` as the display fallback. Do not add a service to a hardcoded list.
- Android base URL is `SURFACE_VOLUME_API_BASE_URL`, `-Psurface.api.baseUrl`, or
  `http://10.0.2.2:8080`.

## Parity checklist

For any user-visible change, answer both columns:

| Capability | Web | Mobile |
|---|---|---|
| See the app catalogue | `/services` + builder | Services + Builder |
| Connect with `auth.fields` | Services form | Services form |
| Test / disconnect | Services row actions | Services row actions |
| Create / rename / delete workflow | Workflows + Builder | Workflows |
| Enable / disable / run now | Workflows + Builder | Workflows |
| Edit graph | Builder: actions, filters, branches, loops, links | Builder: linear action chain; filter/branch/loop editing is not implemented |
| See run history and error detail | `/runs`, `/runs/:id` | Runs |
| Empty and error states | Every list | Every list |
| Languages (en, fr) and picker | `src/i18n/`, landing/sign-in/register/Settings | `i18n/`, sign-in/register/Settings |

If one side cannot do something, the PR says so and links the follow-up issue. Do
not silently ship a web-only capability.

A new user-facing string is added in English **and** French on both clients
(`packages/web/src/i18n/en.ts` + `fr.ts`, mobile `S` + `EnStrings` + `FrStrings`).
See [`../i18n.md`](../i18n.md).

Current mobile gap: `BuilderScreen.kt` selects a service/action/connection and
edits one hardcoded status field. It does not render `actionFields` or
`triggerFields`, and it cannot author filters, branches or loops. A connector whose
action needs other inputs is therefore only fully usable on the web today. Fixing
that is a UI change, not a catalogue change.

## Contract

`packages/contract/` holds:

- `types.ts` — API shapes for web, derived from the backend types.
- `fixtures/*.json` — what the API returns today, decoded by Kotlin tests.

The contract is not a mock for production UI. It is a compile-time and test-time
guard. When the backend shape changes:

1. Update the backend DTO/type.
2. Update `packages/contract/types.ts`.
3. Update the fixtures.
4. Run `:core:jvmTest`; it fails if a fixture gained a field the DTOs do not know.
5. Run the web type-check/build.

`packages/api-client-ts` and `packages/api-client-kt` are generated and ignored.
Regenerate with `bash scripts/generate-api-client.sh`; never hand-edit them.

## Styling

- Web: Tailwind 4, tokens in `src/index.css` / `src/styles`. Use existing
  components before adding a new one.
- Mobile: Compose, `LocalAppColors` and the components in `.../components/`. Match
  the web's information hierarchy; do not introduce a second design language.
- Dark mode exists in both. A new color must be defined for both palettes.

## Empty, loading and error states

| State | Rule |
|---|---|
| Loading | Skeleton or a single quiet line, not a spinner over fake rows |
| Empty | Say what is empty and the next action ("No connections yet. Connect a service below.") |
| Error | Show the API message when it is safe; never a stack trace or a token |
| Partial | Render what loaded; show one banner for what failed |

Never make a screen look full to avoid designing an empty state. The demo fixtures
exist only for the contract tests.
