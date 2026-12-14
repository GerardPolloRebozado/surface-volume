# ADR 0015 — Public service discovery endpoint

- Status: **Accepted**
- Date: 2026-12-07
- Deciders: the team

## Context

The subject requires a machine-readable `about.json` describing the services,
actions, triggers and their parameters, and requires a new node to appear there
without a second hard-coded catalogue or a payload-shape change. `GET /apps`
already serialises the code catalogue as `AppCatalogueDto[]`, but it requires a
bearer token and includes the caller's private custom connectors. There is no
public, named discovery endpoint and no explicit schema version.

## Decision

`GET /about.json` is a `@Public()` NestJS endpoint returning
`{ schema_version, generated_at, services }`, where `services` is the built-in
`apps` array mapped through the same `toAppCatalogueDto` helper used by
`GET /apps`.

- The payload shape is stable. Adding a service, action or trigger changes only
  the data inside `services`, never the envelope or the field DTO.
- The schema version is `CATALOGUE_SCHEMA_VERSION` in `apps.dto.ts`. A version
  bump is required for any field or envelope change; the JSON Schema at
  `docs/api/catalogue.v1.schema.json` and this ADR must be updated in the same
  change.
- Custom connectors stay on the authenticated `GET /apps` only. A public
  endpoint has no caller whose private specs it could return, and ADR 0014
  rejects a second catalogue for them.
- Web and mobile keep using `GET /apps`; no client hard-codes the catalogue and
  no generated client is committed for this endpoint.

## Alternatives rejected

- **Renaming `/apps` to `/about.json`.** It would be a breaking change for both
  clients and would still expose user-specific custom connectors on a public
  route.
- **Returning the bare `AppCatalogueDto[]` from `/about.json`.** There would be
  no machine-readable version marker, so a future field change could not be
  detected by a client.
- **Returning a separate hand-maintained catalogue file.** It would duplicate
  `src/apps/index.ts` and break ENG-EXT's single-registry rule.
- **Including custom connectors behind an optional bearer token.** It would
  make a public endpoint's contents depend on the caller and risk leaking a
  user's private specs; `/apps` already covers that case.

## Consequences

- `AboutController` is registered in `AppsModule`; its route is documented in
  the served OpenAPI document and checked by `test/openapi.e2e-spec.ts`.
- `toAppCatalogueDto` moves out of `AppsController` into `apps.catalogue.ts` so
  both endpoints share one serializer.
- The endpoint reveals connector *metadata only*: field keys, labels and
  `secret` markers. No credential value is read or returned.
- README documents the two endpoints and the versioning rule; the ENG-EXT
  evidence note records the reproduction command.
