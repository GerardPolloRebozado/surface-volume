# ADR 0036 — Verification mail is sent through Gmail SMTP

- Status: **Accepted**
- Date: 2026-12-30
- Related: [ADR 0018](0018-compose-deployment.md), issue #259
- Supersedes: ADR 0026 (SMTP and Mailpit), which landed on `main`

## Context

On `dev`, sign-up already sends a verification mail through `@nestjs/mail`.
`SMTP_URL` selected `SmtpTransport`; an empty value fell back to
`LogMailTransport` and printed the link in the API log. That path never
delivered a message to the address the user typed.

On `main`, ADR 0026 added Mailpit and `MAIL_FROM`.
Mailpit catches mail on one machine and never reaches a real inbox. Epitech
requires a real delivery. Buying a domain is unnecessary: Gmail SMTP can send
as an existing Gmail account.

## Decision

- `POST /auth/sign-up` sends the confirmation link through `@nestjs/mail`.
- `SMTP_URL` is removed from `dev`: `.env.example`,
  `packages/backend-nestjs/.env.example`, `docs/agents/commands.md` and
  `MailModule`.
- When `GMAIL_USER` and `GMAIL_APP_PASSWORD` are set, `MailModule` uses
  `SmtpTransport` against `smtp.gmail.com:587`.
- The From address is `MAIL_FROM` when set, otherwise `GMAIL_USER`.
- Tests and local runs without those variables keep `LogMailTransport`.
- `GET /verify-email` consumes the mailed token.
- The app password stays in the environment. It is never written to a log, a
  job payload or `RunStep.inputs`.

## Alternatives rejected

- **Keeping `SMTP_URL`.** A generic SMTP URL still needs a provider, and an
  empty value only logs the link.
- **Mailpit.** Useful on one machine, never reaches a real inbox.
- **A product workflow that sends as a connected Gmail account.** That needs
  the runner, an admin connection and OAuth consent. The requested setup is a
  Gmail account and an app password in `.env`.

## Consequences

- The Gmail account needs 2-Step Verification and an app password.
- Gmail rejects a From address that is not the authenticated account.
- An empty `GMAIL_USER` / `GMAIL_APP_PASSWORD` pair logs the link instead of
  sending it.
- Setting only one of the two variables stops the API at startup.
- Merging this branch to `main` must also drop Mailpit, `SMTP_URL` and
  ADR 0026's Mailpit Compose service. Those files are on `main` only.
