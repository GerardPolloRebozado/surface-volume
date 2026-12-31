# ADR 0027 — Verification mail is sent through Gmail SMTP

- Status: **Accepted**
- Date: 2026-12-30
- Related: issue #259

## Context

Verification mail was logged, or handed to Mailpit. Neither path delivers a
message to the address the user typed. Epitech requires a real inbox delivery.
Buying a domain is unnecessary: Gmail SMTP can send as an existing Gmail
account.

## Decision

- `POST /auth/sign-up` sends the confirmation link through `@nestjs/mail`.
- When `GMAIL_USER` and `GMAIL_APP_PASSWORD` are set, `MailModule` uses
  `SmtpTransport` against `smtp.gmail.com:587`.
- The From address is `MAIL_FROM` when set, otherwise `GMAIL_USER`.
- Tests and local runs without those variables keep `LogMailTransport`.
- `GET /verify-email` consumes the mailed token.

## Alternatives rejected

- **Mailpit.** Useful on one machine, never reaches a real inbox.
- **A product workflow that sends as a connected Gmail account.** That needs
  the runner, an admin connection and OAuth consent. The PM asked for SMTP
  credentials in `.env`.

## Consequences

- The Gmail account needs 2-Step Verification and an app password.
- Gmail rejects a From address that is not the authenticated account.
- An empty `GMAIL_USER` / `GMAIL_APP_PASSWORD` pair logs the link instead of
  sending it.
