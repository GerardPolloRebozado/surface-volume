# SEC-THREAT — Threat model

## Feature

- Identifier: `SEC-THREAT`.
- Claim: the team models assets, entry points and trust boundaries for the whole
  product, plays one attack chain in a controlled environment, and has at least
  two implemented detection indicators that an operator can observe.

## Attack scenario

An authenticated user tries to make the worker fetch cloud instance metadata
through the HTTP action of a workflow, then tries a hostname that resolves to a
loopback address and a redirect to the same target. Without the guard, the
metadata response would be stored in `RunStep.outputs` and readable by the
workflow author. The full chain, STRIDE review and MITRE ATT&CK vocabulary are in
[`docs/security/threat-model.md`](../security/threat-model.md).

## Reproduction

```bash
bash scripts/verify-threat-model.sh
```

The script starts a controlled loopback target, shows the secret is reachable
without a plan guard, runs the rejection suite, replays an unsafe plan through
the real `PlanEgressService` against Postgres, then queries `audit_logs` for the
indicators. It needs the Compose datastores and the backend build; no provider
credentials are used. The other steps in the chain are covered by
[`verify-crypto.sh`](../../scripts/verify-crypto.sh),
[`verify-gdpr.sh`](../../scripts/verify-gdpr.sh) and the ENG-ADMIN reproduction
commands.

## Observed evidence

`bash scripts/verify-threat-model.sh` on 2026-12-20:

| Check | Result |
|---|---|
| Controlled target without the guard | returns `SYNTHETIC_SECRET` |
| Plan-egress suite with the guard | 17 tests pass |
| Unsafe plan replayed through `PlanEgressService` | refused: `The instance URL must use https` |
| `security.ssrf.blocked` audit rows | `2` (one per replay) |
| Metadata row fields | `action`, `actor_type`, `target_type/id`, reason, safe host/path |
| Runner redirect policy | `redirect::Policy::none()` in both clients, source review |
| `admin.user.suspend` indicator | implemented in `admin.service.ts`, asserted by `admin.service.spec.ts`; ENG-ADMIN documents the live replay |
| `connection.grant` indicator | implemented in `oauth-connect.service.ts` with `appId` metadata |

The two implemented detection indicators are **`security.ssrf.blocked`** (raised
by the replay above) and **`admin.user.suspend` / `admin.user.reactivate`**
(raised by admin actions; see the ENG-ADMIN evidence for the live procedure).
`connection.grant` is a third operator-visible signal.

## Protection

| Step | Mitigation | Implemented |
|---|---|---|
| Valid account | email verification, JWT, OIDC signed ID token, single-use state | yes; password rate limiting is #161 |
| Metadata URL | literal and DNS private-IP checks in `plan-egress.ts` / `executor.rs`, no private egress by default | yes |
| Redirect to metadata | `redirect::Policy::none()` in both runner clients | yes |
| Response into run output | plan refused before the provider call; credentials never in `RunStep.inputs` | yes |
| Operator response | admin suspend/reactivate with append-only audit rows | yes |
| Alerting on indicators | query `audit_logs` or Grafana dashboards | no dedicated alert |

## Verification

The script distinguishes an attempted attack from an unexecuted one: the target
returns the synthetic secret before the guard, the guard then refuses the same
plan, and the number of `security.ssrf.blocked` audit rows increases. A redirect
never produces a second call because the client does not follow redirects.

## Limits

- The runner pins each request to the addresses it validated. Connectors that
  fetch in-process are not covered; the worker should still have no route to
  instance metadata.
- The response-size cap applies after buffering.
- No dedicated alert fires on `security.ssrf.blocked`; detection means querying
  `audit_logs` or the dashboards.
- `admin.user.suspend` and `connection.grant` were not raised in this particular
  replay; their implementations and tests are referenced rather than claimed as
  observed here.
- The model does not cover compromise of a third-party identity provider or the
  hosting provider.
