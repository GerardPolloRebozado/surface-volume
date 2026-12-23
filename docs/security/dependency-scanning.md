# SEC-DEPS — Dependency scanning

## Threshold

A pull request cannot merge if it introduces a dependency at `high` or
`critical` severity. Existing findings below that threshold are tracked here.

## Automation

- `.github/workflows/magic_action.yml` runs `actions/dependency-review-action`
  on every pull request. It blocks newly introduced high or critical findings
  and posts a summary on the PR.
- The same workflow runs `pnpm audit --audit-level high` for the backend and
  web packages on every run. JSON reports are uploaded as workflow artifacts.
- A weekly scheduled run repeats the audit so a newly disclosed advisory is
  surfaced even without a pull request.

## Report

The latest dependency-review result is on the pull request checks page. The
`backend-audit` and `web-audit` artifacts are attached to every workflow run.
The full Dependabot alerts list is available in the repository Security tab.

## Most severe open finding

No high or critical finding is currently open. The highest remaining findings
are moderate and come from transitive build and test dependencies.

## Accepted findings

No high or critical findings are currently accepted. The overrides in
`pnpm-workspace.yaml` pin `effect`, `picomatch`, `cross-spawn`, `glob`, `axios`,
`mysql2`, `domutils` and `@nestjs/cli>minimatch` above their patched versions.
`mysql2` is a Prisma optional driver we do not use; `domutils` is a webpack/svgo
build transitive. The minimatch override is scoped to the CLI dependency; the
other copies already resolve to patched versions. Moderate findings are tracked
in the weekly audit artifacts and reviewed when a patch is available.

## New advisory process

1. Dependabot opens a pull request or an alert.
2. The weekly audit run surfaces it in the artifacts even when no PR exists.
3. A maintainer checks whether the affected package is on a runtime path or
   only in build tooling.
4. If it is runtime, the PR is blocked until it is patched or overridden.
5. If it is build-only and unpatched, it is added to the accepted-findings
   table with a rationale and a compensating measure.

## Limits

- Dependency review only checks changes in a pull request. A vulnerability in
  an already committed dependency is handled by the weekly audit and the
  accepted-findings table.
- The audit does not scan Rust dependencies. `cargo audit` is a follow-up.
- Secret scanning is covered by SEC-SECRETS, not by this document.
