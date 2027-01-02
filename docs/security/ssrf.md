# SEC-SSRF — outbound plan URLs

## Feature

- Identifier: `SEC-SSRF`.
- Claim: a workflow definition cannot make the runner send an HTTP request to a
  private, loopback, link-local or reserved address, and a provider redirect
  cannot turn an allowed request into one.

## Attack scenario

An authenticated user saves an HTTP action whose URL is
`http://169.254.169.254/latest/meta-data/iam/security-credentials/`. If the
guard were absent, the worker would fetch instance metadata and the response
would be stored in `RunStep.outputs`, exposing credentials to the workflow
author. The same user can point a plan at `127.0.0.1` or a hostname that resolves
to it. The asset at risk is the worker's network position, not the user's own
account.

## Reproduction

One command runs both halves of the demonstration — the unprotected target and
the guarded plan validation:

```bash
bash scripts/verify-ssrf.sh
```

With the stack running, the equivalent API call is saving a workflow whose HTTP
action URL is `http://169.254.169.254/latest`; the save is rejected before a job
is enqueued.

The checks are pure functions, so they also run without the stack:

```bash
cd packages/backend-nestjs
pnpm exec jest src/connections/plan-egress.spec.ts --runInBand
cd ../../packages/runner-rs
cargo test executor::tests::blocks_private_addresses
cargo test executor::tests::prepared_requests_connect_to_the_validated_address
```

## Observed evidence

`bash scripts/verify-ssrf.sh` on 2026-12-07:

- without the plan guard the controlled target returned `SYNTHETIC_SECRET` —
  the attacker's URL would have reached a file on the worker's loopback;
- with the guard, `plan-egress.spec.ts` passed **17 tests**, including rejection
  of `127.0.0.1`, `10.0.0.1`, `172.16.0.1`, `192.168.1.1`, `0.0.0.0`,
  `169.254.169.254`, `[::1]`, `[fd00::1]`, `localhost`, `service.local`, a `http`
  scheme and a `{{ }}` value in the host position;
- `cargo test` passed **11 runner tests**, including
  `blocks_private_addresses` over loopback, private, CGNAT, link-local,
  multicast, reserved and IPv4-mapped IPv6 ranges, plus `caps_response_size`.

A rejected plan also writes an `audit_logs` row with action
`security.ssrf.blocked`, target type/id, a reason and the safe host+path of each
attempted call. No credential or query string is stored in that row. Inspect it
with:

```sql
select action, target_type, target_id, metadata
from audit_logs
where action = 'security.ssrf.blocked'
order by created_at desc
limit 5;
```

## Protection

- `src/connections/plan-egress.ts` validates every `calls[].url` in an action
  plan and every polling-trigger plan in NestJS before the plan leaves the API.
- `assertSafeBaseUrl` (`src/connections/egress.ts`) accepts `https` only; `http`
  is accepted solely when `ALLOW_PRIVATE_EGRESS=1` is set for local development.
  It rejects embedded credentials, `localhost`/`.local` names and private,
  loopback, link-local and reserved IPv4/IPv6 literals. A `{{ ... }}` expression
  before the first slash after the scheme is rejected, so a trigger payload
  cannot choose the host.
- `PlanEgressService` writes the audit row before throwing, so a rejected call
  is always inspectable.
- The Rust runner rechecks the resolved host in `resolve_egress`
  (`src/executor.rs`) with a 5-second `lookup_host` timeout, rejecting any
  address in the private, loopback, link-local, multicast, reserved or
  IPv4-mapped ranges. This covers a public hostname that resolves to a private
  address even if the literal was not blocked in TypeScript.
- `prepare_request` sends the call through a client pinned to the addresses that
  were just validated, so a second DNS answer cannot redirect the connection
  (DNS rebinding). Each call is resolved, validated and pinned again.
- Both runner HTTP clients use `redirect::Policy::none()` (`src/client.rs`). A
  redirect is never followed, so there is no follow-up URL to revalidate; that
  is the documented choice rather than rechecking each hop.
- Outbound waits are bounded: `PROVIDER_TIMEOUT_MS` (30 s default),
  `INTERNAL_API_TIMEOUT_MS` (120 s default), the 5 s DNS lookup and
  `MAX_RESPONSE_BYTES` (5 MB default).

## Verification

`scripts/verify-ssrf.sh` reproduces the attack against a controlled target,
then shows the guard rejecting the same address. With the API running, adding a
private URL to an HTTP action and saving the workflow returns a
`DefinitionError`, enqueues no job, and writes `security.ssrf.blocked` to the
audit log. Removing the guard from `assertSafePlanUrl` makes the rejection tests
fail, so the evidence distinguishes an executed attack from an unexecuted one.

## Limits

- Address pinning covers calls sent by the runner. As defense in depth, keep
  `ALLOW_PRIVATE_EGRESS` unset in production and run workers on a network
  without routes to instance metadata.
- The guard checks URLs in plans. A connector that performs its own fetch in an
  in-process `run` implementation is not covered; production connectors should
  use `plan`.
- Response size is enforced after the body is buffered. The cap prevents the
  response from being parsed or persisted, but it is not a streaming cutoff.
- The audit row stores host and path, not the full URL, to avoid recording
  query-string secrets.
