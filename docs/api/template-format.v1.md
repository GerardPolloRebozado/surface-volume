# Workflow template format v1

A template is a single JSON file exported by `POST /templates/export` and
imported by `POST /templates/import`. It contains a workflow graph and the list
of services the importer must have connected. It contains **no** credential
value, token or `credentialId`: those are bound to the importer's own
connections at `POST /templates/{id}/use`.

```json
{
  "format": "surface-volume/template",
  "version": 1,
  "exportedAt": "2026-12-14T09:10:00.000Z",
  "title": "Weekly report",
  "description": "Collect the week's numbers and post them on Monday.",
  "requiredApps": ["http", "timer"],
  "definition": {
    "trigger": { "id": "t1", "appId": "timer", "triggerKey": "every_interval", "inputs": {} },
    "nodes": [
      { "id": "a1", "type": "action", "appId": "http", "actionKey": "request", "inputs": {} }
    ],
    "links": [{ "id": "l1", "from": "t1", "to": "a1" }]
  },
  "checksum": "sha256-of-the-canonical-document-without-this-field"
}
```

## Fields

| Field | Type | Rule |
|---|---|---|
| `format` | string | Exactly `surface-volume/template`; any other value is rejected |
| `version` | integer | `1` only; a different version is rejected, never silently upgraded |
| `exportedAt` | string | ISO timestamp, informational |
| `title`, `description` | string | Used as the new workflow's name and description |
| `requiredApps` | string[] | App ids derived from the trigger and every action node; must match the definition |
| `definition` | object | The same graph shape as `PUT /workflows/{id}`; validated by `validateDefinition` |
| `checksum` | string | SHA-256 of the canonical JSON of all fields above |

Canonical JSON sorts object keys recursively; arrays keep their order. The
checksum covers `format`, `version`, `exportedAt`, `title`, `description`,
`requiredApps` and `definition`, but not `checksum` itself.

## Validation on import

The API rejects the file, creates no template and no workflow when:

- `format` or `version` is unsupported;
- `title`, `description`, `exportedAt`, `requiredApps` or `definition` has the
  wrong shape;
- any node or link fails workflow-definition validation;
- `requiredApps` disagrees with the app ids in the definition;
- any forbidden key (`credentialId`, `credentials`, `secret`, `token`,
  `accessToken`, `refreshToken`, `apiKey`, `password`, `authorization`,
  `webhook`) appears anywhere in the definition;
- the checksum does not match the canonical document.

## Version policy

`version: 1` is the only accepted format. When a future graph shape is needed it
gets `version: 2` and a migration function from v1 to v2. Older files are then
converted explicitly by `POST /templates/import` before storage; they are never
rewritten on disk and never accepted by guessing. A file with an unknown version
is rejected with a message naming the expected version.
