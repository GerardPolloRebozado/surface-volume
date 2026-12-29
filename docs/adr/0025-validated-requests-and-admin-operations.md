# ADR 0025 — Validated requests and administrator-only operations

- Status: **Accepted**
- Date: 2026-12-29
- Deciders: the team

## Context

#219 made the OpenAPI test compare the served document with what the API
actually does. That comparison surfaced behaviour that disagreed with the
document, or with the security model:

- Request DTOs carried `class-validator` rules, but no `ValidationPipe` was
  registered, so none of them ran. A malformed body reached the services.
- `POST/GET/PUT/DELETE /auth/oidc/providers[/:id]` only required a signed-in
  user, and the responses contained `clientSecret`. Any account could read the
  secrets or point sign-in at an identity provider it controls.
- `POST /gdpr/retention` purges execution records for every user, and any
  signed-in user could trigger it.
- `GET /runs`, `GET /runs/:id` and `GET /workflows/:id/runs` returned whole
  Prisma rows, including scheduler internals (`leaseUntil`, `effectKeys`,
  `idempotencyScope`).
- An invalid custom-connector spec or a duplicate slug answered `500`.
- `GET /ping`, described as a health check, required a token.

## Decision

- A global `ValidationPipe` (`src/common/request-validation.ts`, registered as
  `APP_PIPE`) validates every class-typed `@Body()` and `@Query()`. It runs with
  `forbidUnknownValues: false` and without `whitelist`, so it enforces the rules
  a DTO declares and nothing else; a DTO without rules is not rejected and no
  property is stripped. A failure is `400` with `ErrorResponseDto`, whose
  `message` may be an array. Routes that validate input document it with
  `@ApiInvalidRequest()`; the OpenAPI test fails when one does not.
- OIDC provider management and `POST /gdpr/retention` require the `admin` role
  (`RolesGuard`). Provider responses expose `hasClientSecret` instead of the
  secret, and real `createdAt`/`updatedAt` (null for a provider configured
  through the environment). The public `GET /auth/oidc/providers` used by the
  sign-in screens is unchanged.
- Run endpoints select the contract fields (`WorkflowRun`, `RunStep` in
  `packages/contract/types.ts`) and nothing else.
- An invalid custom-connector spec is `400`; a slug the owner already uses is
  `409`.
- `GET /ping` is public.
- The OIDC browser callback accepts a missing `code`/`state`: the provider may
  answer with `?error=` only, and the callback redirects to sign-in with the
  error instead of answering JSON.

## Consequences

- A client that sent a body the DTO rejects now gets `400` instead of a
  service-level error. Both clients were checked: the web and mobile builders
  fall back to the "untitled" name when the field is cleared.
- The web reads error bodies with `src/lib/api-error.ts` (string or array
  `message`, or `reason`).
- Nothing in either client used the provider management routes or retention.
- A new DTO rule takes effect immediately; test it like any behaviour change.
