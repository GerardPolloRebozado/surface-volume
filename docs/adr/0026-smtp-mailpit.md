# ADR 0026 — Configurable SMTP sender and Mailpit for local mail

- Status: **Accepted**
- Date: 2026-12-29
- Related: [ADR 0018](0018-compose-deployment.md), issue #259

## Context

Sign-up sends a verification email through `@nestjs/mail`. The From header was
hardcoded to `Accounts <accounts@example.com>`. `SMTP_URL` already selected
`SmtpTransport`, and an empty value fell back to `LogMailTransport`. Local
development had no catcher, so the only way to read a verification link was the
API log.

## Decision

- `MAIL_FROM` sets the sender. Unset keeps the previous default.
- `SMTP_URL` still chooses SMTP. Empty keeps `LogMailTransport`.
- Local Compose runs Mailpit (`axllent/mailpit:v1.35.1`) in
  `deploy/datastores`, next to Postgres and Redis. The UI is on port 8025 and
  SMTP on 1025.
- The app stack defaults `SMTP_URL` to `smtp://mailpit:1025`. A host-run API
  uses `smtp://localhost:1025` when Mailpit is up.
- `@nestjs/mail` requires STARTTLS except on localhost. Mailpit speaks plain
  SMTP, so connections to `mailpit`, `localhost`, `127.0.0.1` and `::1` use
  opportunistic STARTTLS.
- The mailed link is `GET /verify-email?token=…`. That route now verifies the
  address, same as `POST /auth/email/verify`.

## Alternatives rejected

- **MailHog or Maildev.** Mailpit is the current maintained catcher, with a
  small image and a simple HTTP API.
- **Logging only.** Fine for a first boot, but it does not show the From header
  or a clickable message.
- **A real SMTP provider in local Compose.** That needs credentials and sends
  mail off the machine.

## Consequences

- Local sign-up mail is visible at http://localhost:8025.
- Production still needs its own `SMTP_URL` and `MAIL_FROM`. Cloud Run does not
  get Mailpit.
- Tests and CI keep `LogMailTransport` when `SMTP_URL` is unset.
