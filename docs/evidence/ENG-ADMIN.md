# ENG-ADMIN — Administration area

## Feature

- Identifier: `ENG-ADMIN`, issue [#155](https://github.com/GerardPolloRebozado/surface-volume/issues/155)
- Claim: support can administer users and services without opening the database or seeing credentials, and every administrative action is audited.
- Decision record: [ADR 0016](../adr/0016-administration-area.md)

## Interface

| Route | Role | Purpose |
|---|---|---|
| `GET /admin/users` | admin | list users |
| `GET /admin/users/:id` | admin | inspect a user's AREA (audited as `admin.user.inspect`) |
| `POST /admin/users/:id/suspend` · `/reactivate` | admin | block or restore sign-in and pause or resume triggers |
| `POST /admin/users/:id/role` | admin | promote or demote |
| `GET /admin/apps` · `POST /admin/apps/:appId/disable` · `/enable` | admin | global app switch |
| `POST /admin/connections/:id/disable` · `/enable` | admin | per-connection administrative disable |
| `GET /admin/audit?limit&before` | admin | paginated audit log |
| `/admin` | web, admin | the admin screen |

## Observed evidence

| Criterion | Evidence |
|---|---|
| Administrator role protects the area; a normal user is refused | `RolesGuard` (`packages/backend-nestjs/src/admin/roles.guard.ts`), spec `roles.guard.spec.ts`; web `middleware.ts` redirects non-admins from `/admin` |
| Disabled user cannot authenticate | `isSuspended` (`src/users/user-access.ts`); `JwtAuth.validate` (`src/auth/jwt-auth.provider.ts`), spec `jwt-auth.provider.spec.ts`; sign-in and refresh checks in `auth.controller.ts` and `token.service.ts` |
| Disabled service and suspended user stop triggering | `AccessPolicy` (`src/admin/access-policy.ts`), spec `access-policy.spec.ts`; applied in `triggers.service.ts`, `hooks.service.ts`, `step-runner.service.ts`, `workflow-crud.service.ts`; scheduler SQL in `schedule.service.ts` |
| Admins inspect AREA without third-party tokens | `AdminService.inspectUser` (`src/admin/admin.service.ts`) returns graph, statuses and error kinds only; spec `admin.service.spec.ts` |
| State-changing actions are audited with actor and time | `AuditService.record` (`src/audit/audit.service.ts`) called inside each admin transaction; `GET /admin/audit` |
| Links to execution records instead of duplicating them | the admin screen links to `/runs` (`packages/web/src/routes/Admin.tsx`) |

## Reproduction

```bash
cd packages/backend-nestjs
DISABLE_CRONS=1 pnpm exec jest src/admin src/auth/jwt-auth.provider src/users
```

Live (with the stack running and `ADMIN_EMAIL` set to an address whose owner verifies it, or signs in with OIDC):

```bash
# 1. sign in as a normal user, then call an admin route: expect 403
curl -s -o /dev/null -w '%{http_code}\n' -H "authorization: Bearer $USER_TOKEN" http://localhost:8080/admin/users
# 2. sign in as the admin, suspend the user, then sign in as that user: expect 401
curl -s -X POST -H "authorization: Bearer $ADMIN_TOKEN" http://localhost:8080/admin/users/$USER_ID/suspend
# 3. inspect the user's AREA: no credential fields in the response
curl -s -H "authorization: Bearer $ADMIN_TOKEN" http://localhost:8080/admin/users/$USER_ID
# 4. read the audit trail
curl -s -H "authorization: Bearer $ADMIN_TOKEN" 'http://localhost:8080/admin/audit?limit=20'
```

## Limits

- Live reproduction above has not been recorded yet; the unit tests cover the rules, not a running stack.
- Mobile (KMP) has no admin screen. This is stated in ADR 0016.
- Free-text error messages in the inspection view are clipped, not scrubbed. See ADR 0016, consequences.
- The migration `20261208000000_add_admin_area` was written by hand and has not yet been applied to a database.
