# ENG-TEMPLATES — Shareable templates

## Feature

- Identifier: `ENG-TEMPLATES`.
- Claim: a user exports an AREA as one portable file with no credentials; another
  user imports it, binds it to their own subscriptions and creates a workflow;
  missing subscriptions and tampered definitions are rejected without creating
  anything.

## Reproduction

The whole flow runs against a local API with one command:

```bash
bash scripts/verify-templates.sh
bash scripts/verify-marketplace.sh
```

The second script registers two users, exports and publishes a template, finds it
by search from the second account, unlists it, rejects a wrong share token,
imports by the right token and instantiates the imported copy with the
importer's own connections.

It registers a synthetic `templates-proof-<timestamp>@example.com` user, saves a
timer → HTTP workflow, exports it, tampers with the checksum, imports the valid
file, tries to use it with no connections, then connects `timer` and `http` and
uses it successfully. Evidence is written to `/tmp/opencode/sec-templates`. The
web equivalent is Workflows → Export on a workflow row, then Templates → Import
and Use template.

Unit tests cover checksum stability, credential rejection and missing-subscription
reporting:

```bash
pnpm --filter backend-nestjs run test -- src/templates --runInBand
pnpm --filter backend-nestjs run test:openapi
```

## Observed evidence

`bash scripts/verify-templates.sh` on 2026-12-14:

| Check | Result |
|---|---|
| `POST /templates/export` | `200`, `format: surface-volume/template`, `version: 1`, `requiredApps: [http, timer]`, checksum present |
| Exported definition | `hasCredential: false` — no `credentialId` in the action node |
| Tampered checksum on import | `422`, `Template checksum does not match`; no template created |
| Valid import | `201`, entry with `useCount: 0` |
| Use with no connections | `422`, `Connect these services first: HTTP, Timer`; no workflow created |
| Use after connecting both apps | `201`, new workflow `version: 1` with `trigger.credentialId` and `nodes[0].credentialId` set to the **importer's** connection ids |
| `GET /templates` | both templates listed, instantiated one has `useCount: 1` |

`pnpm test:backend` passes; `test:openapi` includes `GET /templates`,
`POST /templates/export`, `POST /templates/import` and `POST /templates/{id}/use`.

### Marketplace and sharing

`bash scripts/verify-marketplace.sh` on 2026-12-19:

| Check | Result |
|---|---|
| `PATCH /templates/{id}/visibility` → `public` | `200`, entry shows public and no share token |
| `GET /templates?scope=public&q=marketplace` from a second user | `200`, finds the template with `authorName`, no `shareToken` |
| `PATCH … → unlisted` | `200`, generates a share token |
| `GET /templates/shared/wrong-token` | `404` |
| `GET /templates/shared/{token}` | `200`, returns the graph preview with required apps |
| `POST /templates/shared/{token}/import` | `201`, new private copy owned by the importer, no share token |
| `GET /templates/{importedId}` by the original author | `404` — private templates stay owner-only |
| `POST /templates/{importedId}/use` after connecting Timer and HTTP | `201`, trigger and action `credentialId` values belong to the importer |

## Protection

- `POST /templates/export` reads the workflow's latest immutable version and
  strips `credentialId`, `credentials`, `secret`, `token`, `accessToken`,
  `refreshToken`, `apiKey`, `password`, `authorization` and `webhook` recursively.
- The portable format and its version policy are documented in
  [`docs/api/template-format.v1.md`](../api/template-format.v1.md). A SHA-256
  checksum over canonical JSON detects edits to any field.
- `POST /templates/import` validates format, version, field shapes, the workflow
  graph, the declared `requiredApps`, the absence of secret keys and the
  checksum **before** writing a `Template` row. The API writes nothing on a
  rejected file.
- `POST /templates/{id}/use` resolves `requiredApps` to the caller's **active**
  connections. If any is missing it returns `422` naming each app by its
  catalogue name before calling workflow creation. Otherwise it binds each
  node's `credentialId` to the caller's connection and saves a new workflow via
  the normal `WorkflowCrudService`, so all existing graph invariants still hold.
- The importer cannot supply credentials through the file; the optional
  `connections` map on `use` only references connection ids owned by the caller
  for the matching `appId`.
- Visibility is owner-only. `shareToken` is a bearer capability returned only to
  the owner, never in public listings or audit metadata. Share and use endpoints
  are authenticated, so a leaked token alone is not sufficient.
- GDPR erasure clears `share_token` and resets `visibility = private` on the
  deleted user's templates, so their old share links stop working.

## Verification

The script distinguishes an attempted attack from an unexecuted one: the tampered
file gets a `422` with a specific checksum message, the missing-subscription call
gets a `422` naming two apps, and only after both connections exist does a new
workflow appear with the importer's connection ids. The unit test also checks
that `workflows.create` was never called on the missing-subscription path.

## Limits

- Unlisted templates are deliberately absent from `GET /templates`; they are
  reachable only with the token. A wrong token is indistinguishable from a
  missing template.
- There is no moderation for public templates: they are user content, and the
  marketplace labels the author rather than endorsing the workflow.
- The importer's language is fixed to `en` in the stored `title`/`description`
  JSON. A multi-language template catalog is not implemented.
- Mobile lists public templates and can instantiate them, but cannot publish,
  unlist or import by token; those actions are web-only.
- The checksum detects accidental or deliberate edits to the file; it is not a
  signature and does not prove who exported it. Trust comes from the account
  that created the template row.
