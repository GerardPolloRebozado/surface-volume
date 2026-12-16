# ADR 0017 — Versioned keyring for encrypted credentials

- Status: **Accepted**
- Date: 2026-12-14
- Deciders: the team

## Context

Every `*_enc` column is AES-256-GCM ciphertext and stores a `key_version`. Before
this decision, `ConnectionCryptoService` read only `CONNECTION_KEY` and ignored
`key_version` on decrypt. Changing the key therefore made every stored credential
unreadable at once, so the key could not be rotated without disconnecting every
user. A blob that failed the GCM tag check also threw a raw `node:crypto` error
from inside `StepRunnerService.claim`, after the step had moved to `running`. The
step stayed stuck, and the connection stayed `active`.

`SEC-CRYPTO` asks for documented rotation and for tampered credentials to be
detected and refused.

## Decision

- The key comes from the environment as a keyring. `CONNECTION_KEY` with
  `CONNECTION_KEY_VERSION` is the current key and the only one that encrypts.
  `CONNECTION_KEYS_PREVIOUS=version:key,...` lists retired keys that only
  decrypt.
- `decrypt(blob, keyVersion)` selects the key by the row's `key_version`. Every
  caller passes it.
- A GCM failure or an unknown version raises `CredentialDecryptError` with a fixed
  message. Callers treat it as a dead credential, the same as invariant 8
  (`auth_expired`): the step fails, the connection is rejected and its triggers
  stop. A webhook whose secret cannot be read gets `401`.
- `scripts/rotate-connection-key.ts` (`pnpm run rotate:key`) re-encrypts every
  `*_enc` column with the current key. It uses a compare-and-set on
  `key_version`, so a concurrent OAuth refresh wins.

The blob format (`iv ‖ tag ‖ ciphertext`) and the schema do not change. No
migration is needed.

## Consequences

- Rotation runs online: deploy with both keys, re-encrypt, then drop the old key.
  The procedure is in `docs/security/encryption-at-rest.md`.
- Dropping a previous key before re-encryption finishes disables the connections
  still on it. Users must reconnect; nothing leaks.
- The key still sits in the API's environment. A KMS with envelope encryption, and
  binding the row id as GCM associated data, remain possible later changes. Both
  would change the blob format and need their own record.
