# SEC-DEPS — Dependency scanning

## Feature

- Identifier: `SEC-DEPS`.
- Claim: a pull request cannot merge if it introduces a dependency at `high`
  or `critical` severity, existing findings below that threshold are tracked
  here, and a weekly audit surfaces newly disclosed advisories even without
  a pull request.

## Attack scenario

A change adds or bumps a package with a known high-severity vulnerability
(for example a denial-of-service flaw in a YAML parser reachable from
user-supplied workflow definitions). Without a gate, the vulnerable version
ships silently in the backend or web bundle. With the controls, the
dependency-review check fails the PR and posts a summary before merge, and
the scheduled audit surfaces advisories disclosed against already-committed
versions.

## Reproduction

```bash
# Local equivalent of the CI audit job (workspace lockfile):
pnpm --filter backend-nestjs audit --audit-level high
pnpm --filter surface-web audit --audit-level high

# PR gate: check the Dependency review job on any pull request,
# e.g. https://github.com/GerardPolloRebozado/surface-volume/pull/<PR>/checks
```

To reproduce the block, open a throwaway branch that adds a known-vulnerable
package version, push it as a pull request, and watch the Dependency review
job fail with the advisory listed. Do not merge such a branch.

## Observed evidence

Local workspace audit on 2026-12-31 (`pnpm audit --json` at the repository
root): 15 advisories — 1 high (js-yaml uncontrolled resource consumption,
GHSA-2xrw-5p2q-h55j), 11 moderate and 3 low. The high finding is in the
existing lockfile, not introduced by a recent PR, so it is handled by the
new-advisory process below rather than the PR gate; the Dependency review
and Dependency audit jobs were green on the open PRs at the last CI runs
before this advisory was published.

## Protection

- `.github/workflows/magic_action.yml` runs `actions/dependency-review-action`
  with `fail-on-severity: high` on every pull request. It blocks newly
  introduced high or critical findings and posts a summary on the PR.
- The same workflow runs `pnpm audit --audit-level high` for the backend and
  web packages on every run (plain steps, so the job fails on a high finding
  in the committed lockfile). JSON reports are uploaded as the
  `backend-audit` and `web-audit` workflow artifacts.
- A weekly scheduled run repeats the audit so a newly disclosed advisory is
  surfaced even without a pull request.

## Verification

```bash
pnpm --filter backend-nestjs audit --audit-level high
pnpm --filter surface-web audit --audit-level high
```

The latest dependency-review result is on the pull request checks page. The
`backend-audit` and `web-audit` artifacts are attached to every workflow run.
The full Dependabot alerts list is available in the repository Security tab.

## New advisory process

1. Dependabot opens a pull request or an alert.
2. The weekly audit run surfaces it in the artifacts even when no PR exists.
3. A maintainer checks whether the affected package is on a runtime path or
   only in build tooling.
4. If it is runtime, the PR is blocked until it is patched or overridden.
5. If it is build-only and unpatched, it is added to the accepted-findings
   table with a rationale and a compensating measure.

## Accepted findings

No high or critical findings are accepted as permanent exceptions — a high
finding is patched or overridden. The overrides in `pnpm-workspace.yaml` pin
`effect`, `picomatch`, `cross-spawn`, `glob`, `axios`, `mysql2`, `domutils`
and `@nestjs/cli>minimatch` above their patched versions. `mysql2` is a
Prisma optional driver we do not use; `domutils` is a webpack/svgo build
transitive. The minimatch override is scoped to the CLI dependency; the
other copies already resolve to patched versions. Moderate findings are
tracked in the weekly audit artifacts and reviewed when a patch is available.

## Limits

- Dependency review only checks changes in a pull request. A vulnerability in
  an already committed dependency is handled by the weekly audit and the
  accepted-findings process above, not blocked retroactively.
- The audit does not scan Rust dependencies. `cargo audit` is a follow-up.
- Secret scanning is covered by SEC-SECRETS, not by this document.
