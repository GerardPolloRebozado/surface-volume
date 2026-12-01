# SEC-SSRF — outbound plan URLs

## Attack demonstration

1. Create a directory with a file named `secret` and start a controlled target:
   ```bash
   mkdir -p /tmp/ssrf-target && printf 'SECRET' > /tmp/ssrf-target/secret
   python3 -m http.server 9876 --bind 127.0.0.1 --directory /tmp/ssrf-target
   ```
2. With the guard removed from `src/connections/plan-egress.ts`, save a workflow whose
   HTTP action URL is `http://127.0.0.1:9876/secret` and run it. The target log
   shows the request and the run step stores the response.
3. Restore the guard and repeat. The run fails, `security.ssrf.blocked` is written
   to `audit_logs`, and the target log shows no request.

## Claim
A workflow definition cannot make the runner send an HTTP request to private,
loopback, link-local or reserved addresses, and a provider redirect cannot turn
an allowed request into one.

## Attack scenario

An authenticated user creates a workflow whose HTTP action calls
`http://169.254.169.254/latest/meta-data/iam/security-credentials/` from the
worker container. Without the guard, the runner would fetch instance metadata
and the response would be written to `RunStep.outputs`, exposing credentials to
the workflow author.

## Reproduction

The validation is a pure function, so it can be run without the stack:

```bash
cd packages/backend-nestjs
pnpm exec jest src/connections/plan-egress.spec.ts --runInBand
```

The suite tries `127.0.0.1`, `10.0.0.1`, `169.254.169.254`, `[::1]`,
`localhost` and an `http` scheme. It also tries a template in the host
position, which would let a trigger payload choose the target at run time.

With the stack running, the equivalent API call is a workflow save whose HTTP
action URL is `http://169.254.169.254/latest`. The save is rejected before any
job is enqueued.

## Observed evidence

`pnpm exec jest src/connections/plan-egress.spec.ts --runInBand` reports
12 passing tests. A rejected plan also writes an `audit_logs` row with action
`security.ssrf.blocked`, target type/id, the reason and the safe host/path of
each attempted call. No credential or query string is stored in that row.

## Protection

- `src/connections/plan-egress.ts` validates every `calls[].url` in an action
  plan and every polling-trigger plan before the plan leaves NestJS.
- `assertSafeBaseUrl` (`src/connections/egress.ts`) rejects non-https schemes
  unless `ALLOW_PRIVATE_EGRESS=1` is set locally, embedded credentials, local
  names and private/link-local IPv4/IPv6 literals.
- A `{{ ... }}` expression before the first slash after the scheme is rejected,
  so a trigger value cannot choose the host.
- Both HTTP clients in `packages/runner-rs/src/client.rs` use
  `redirect::Policy::none()`, so a redirect to a private target is never
  followed. Provider calls use `PROVIDER_TIMEOUT_MS` and a maximum response
  body of `MAX_RESPONSE_BYTES`.
- `PlanEgressService` records the rejection in `audit_logs` before throwing.
- Before a call, the Rust runner resolves the host with a 5-second timeout and
  rejects any resolved address in the private, loopback, link-local, multicast
  and reserved ranges. A public hostname that resolves to `127.0.0.1` is
  therefore refused even though its name is not on the literal block list.
- The Discord action uses a stricter allowlist: https, host exactly `discord.com`
  or `discordapp.com`, path `/api/webhooks/{id}/{token}`. It is checked on
  connect and again in the action plan.

## Verification

Add a private URL to an HTTP action and save the workflow: the request fails
with a `DefinitionError`, no job appears in the `workflow` queue, and
`security.ssrf.blocked` appears in the audit log. Re-running the suite after
removing the guard fails the six rejection tests. The runner unit test
`blocks_private_addresses` covers loopback, private and link-local literals.

## Limits

- DNS rebinding is checked at connect time but not pinned: a hostname that
  resolves to a private address when the call is made is blocked, but a later
  call may see a different answer. The mitigation is to keep
  `ALLOW_PRIVATE_EGRESS` unset in production and to run workers in a network
  without routes to instance metadata.
- The guard checks URLs in plans. A connector that performs its own fetch in an
  in-process `run` implementation is not covered; production connectors should
  use `plan`.
- Response size is enforced after the body is buffered. The cap prevents the
  response from being parsed or persisted, but it is not a streaming cutoff.
- The audit row stores host and path, not the full URL, to avoid recording
  query-string secrets.
