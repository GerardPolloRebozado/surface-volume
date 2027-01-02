# AI-MULTIMODAL — Multimodal inputs

## Feature

- Identifier: `AI-MULTIMODAL`.
- Claim: a sound recording or image produced by an earlier workflow step (or
  uploaded directly) becomes text through the ordinary key-path mechanism —
  a later node consumes `{{ media.text }}` like any other output — with
  stated size, duration and format limits, and a stated, enforced retention.

## How it works

- **Files API.** `POST /files` stores base64-decoded bytes under a
  content-addressed key (`<userId>/<sha256[0:2]>/<sha256>`) in local
  filesystem storage (`FILE_STORAGE_DIR`), records metadata in the `files`
  table (mime, size, sha256, purpose, `expires_at` = now +
  `AI_FILE_RETENTION_DAYS`, default 7), and serves owner-scoped
  list/get/delete. A daily cron deletes expired rows and their blobs.
- **Limits, all named in the refusal.** Unsupported media types are refused
  at upload (allowlist: wav/mp3/ogg/mp4/webm audio, png/jpeg/webp images);
  uploads over `AI_FILE_MAX_BYTES` (default 5 MiB) are refused naming the
  byte limit; the multimodal node refuses declared audio durations over
  `AI_AUDIO_MAX_SECONDS` (default 600) naming the second limit, and re-checks
  the stored mime at run time — an unsupported type ends the step as `fatal`
  with the supported list in the message, leaving the run in the documented
  failed state rather than crashing the chain.
- **Multimodal node.** The `multimodal` AI action takes `file_id` (typically
  a `{{ }}` reference streamed from an earlier HTTP step's JSON) and loads
  the owner's file. The deterministic implementation derives its text from
  the file's identity (kind, filename, mime, size, sha256 prefix), so the
  same input always yields the same text and no model is called. Outputs:
  `text`, `mime`, `sizeBytes`, `sha256` — consumable by any later node via
  ordinary key paths.

## Reproduction

```bash
# 1. Upload a file (API + datastores running):
curl -X POST http://localhost:8080/files -H "authorization: Bearer <token>" \
  -H 'content-type: application/json' \
  -d "{\"filename\":\"voice.wav\",\"mime\":\"audio/wav\",\"contentBase64\":\"$(base64 -w0 voice.wav)\"}"

# 2. Save a timer -> multimodal workflow with inputs.file_id = <uploaded id>,
#    enable it and POST /workflows/:id/run, then GET /runs/:runId.
```

## Observed evidence

Live run on 2026-12-31/2027-01-02 against the local stack: uploaded a
57-byte `audio/wav` file, ran timer → multimodal:

```text
uploaded: 01a2d5c8-9de9-7428-aa87-61d89e6d0467 mime=audio/wav size=57 sha=26a732eab0e1…
run: 01a2c… status=succeeded
  step trigger: succeeded
  step media: succeeded outputs={"mime":"audio/wav","text":"Transcript: voice.wav (audio/wav, 57 bytes, sha256 26a732eab0e1e033…) — deterministic stand-in transcript.",…}
```

Unit coverage (`files.service.spec.ts`, `multimodal.spec.ts`): content-addressed
storage and restore, size-limit refusal naming the limit, unsupported-type
refusal at upload and at run time, owner isolation, shared-blob retention
until the last referencing row is deleted, expiry cleanup, deterministic
repeatability, and the duration-limit refusal.

## Limits

- The transcript/description is a deterministic stand-in derived from file
  identity, not speech recognition or vision. It demonstrates the plumbing
  (limits, key paths, determinism) honestly; a live model integration is a
  follow-up behind the same action interface.
- Duration is a declared input (`duration_sec`), not probed from the bytes;
  only the declared value is checked against the limit.
- Storage is the local filesystem of the API container (`FILE_STORAGE_DIR`),
  not object storage; retention is enforced by expiry timestamp + daily
  cleanup, and `storage_key` is content-addressed per user.
