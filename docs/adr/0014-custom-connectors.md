# ADR 0014 — User-defined HTTP connectors

- Status: **Accepted**
- Date: 2026-12-01
- Deciders: the team

## Context

ENG-EXT requires connectors to be added without changing the engine or the
discovery payload shape. Built-in connectors are TypeScript modules registered
from `src/apps/index.ts`. Some services a user wants are private and do not
belong in the catalogue. The persistence model already reserved
`custom_connectors(owner_id, spec jsonb, version)` for that case.

## Decision

User-defined connectors are stored as validated JSON specs and compiled at run
time into the same `AppDefinition` shape used by built-in connectors:

- `GET /apps` merges built-in and the current user's custom apps into one
  `AppCatalogueDto[]` response. The shape does not change.
- A spec declares auth fields, actions and polling triggers. It never contains
  executable code; actions and triggers compile to the existing plan format.
- Versions are immutable. `active_version_id` selects the version used by new
  runs.
- Credentials stay in encrypted `Connection` rows. Auth mappings are resolved in
  NestJS into plan headers before the plan reaches the runner.
- Every generated URL goes through `plan-egress.ts`. The runner does not follow
  redirects.
- Deleting a connector disables workflows that reference it and revokes its
  connections.

## Alternatives rejected

- **Storing JavaScript in the spec.** It would make the worker and the security
  model undefined and would not be defensible under SEC-SSRF and SEC-GDPR.
- **A second discovery endpoint for custom apps.** It would force both clients to
  merge two catalogues and would break ENG-EXT.
- **Pinning a version in the workflow definition.** It would change the graph
  shape and add a migration path for every saved workflow. Active-version
  resolution keeps the graph unchanged.

## Consequences

- `findApp`, `findAction` and `findTrigger` now consult a registry that includes
  active custom connectors. `assertRunnable` and credential checks are performed
  with the workflow owner's identity.
- Custom connector creation is web-only in this version. Mobile monitors the
  resulting workflows but does not create connectors.
- Editing an active connector affects future runs. Existing run records keep the
  definition snapshot of the run.
- The mobile Builder still does not render `actionFields`, so configuring a
  custom action remains web-only.
- The engine still has one execution path: compiled custom plans use the same
  runner as built-in plans.
