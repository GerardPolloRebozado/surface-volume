# ADR 0016 — Administration area

- Status: Accepted
- Date: 2026-12-07
- Issue: [#155](https://github.com/GerardPolloRebozado/surface-volume/issues/155)
- Deciders: the team

## Context

Support must administer the product without opening the database or seeing user credentials (ENG-ADMIN). The schema already had `User.role`, `UserStatus.suspended` and an append-only `AuditLog`, but nothing enforced them. Apps are code (invariant 4), so "disable a service" cannot be a catalogue row.

## Decision

- Administrators are users with `role = admin`. The address in `ADMIN_EMAIL` becomes administrator only once it is verified: when the email link is confirmed, when an OIDC sign-up arrives with a verified email, or at backend start for accounts already verified. Unverified sign-ups never gain the role, because anyone can type any address at sign-up. After the bootstrap, admins promote and demote in the admin area. The last active administrator cannot be demoted or suspended.
- Access is checked against the database role on every request (`RolesGuard`), not the role claim in the JWT, so demotion takes effect immediately.
- Suspending a user blocks sign-in, refresh and access tokens (`tokenVersion` is bumped), and pauses their enabled triggers. Reactivation resumes only the triggers that suspension paused.
- Two disable switches exist:
  - a global per-app switch in `disabled_apps`, which hides the app from `GET /apps` and blocks its triggers, webhooks and steps;
  - a per-connection administrative disable, distinct from user revocation, which only an administrator can lift.
- One `AccessPolicy` service answers "may this user, app or connection run?". The scheduler, trigger claim, webhook receiver, step claim and workflow enable all call it. A blocked step fails through the normal finish path with `fatal`, so the run completes.
- The inspection view returns the workflow graph (node ids, types, app ids, trigger keys), connection status, and run and step statuses with error kinds and messages. It never returns credential fields, node inputs or credential references. Error messages are clipped by the existing redaction helper, which masks sensitive keys but not free text.
- Every administrative write and every inspection writes an `AuditLog` row, in the same transaction as the change where there is one.
- The admin screen is on the web only at `/admin`. KMP mobile is out of scope for this issue.

## Alternatives considered

- **Role in the JWT claim only.** Rejected: a demoted admin would keep the claim for up to 15 minutes.
- **Disable apps by deleting catalogue entries or seeding rows.** Rejected: breaks invariant 4 and cannot be reverted cleanly.
- **Per-connection disable only.** Rejected: an admin would have to find every connection of an app to stop it.
- **Pausing triggers on app disable instead of gating at claim time.** Rejected: the claim gate is the single point all paths pass through, so no trigger can be missed; pausing would also need to be undone per trigger.
- **Show step inputs and outputs to admins.** Rejected: they can carry provider data and break the "never learn third-party tokens" criterion.

## Consequences

- Suspension and disable take effect on the next poll, webhook or step claim, and on the next request for access tokens.
- Disabled-app triggers keep `next_run_at` in the past, so re-enabling the app fires them on the next scheduler tick. Poll cursors are kept, so the first poll after resume does not replay history beyond what the cursor already covers.
- Free-text error messages are not guaranteed to be secret-free. Connectors must keep provider error text free of tokens; this is the residual risk of showing messages.
- The `AuditLog` append-only guarantee is still a trigger, not a database role grant. The admin area does not change that.
