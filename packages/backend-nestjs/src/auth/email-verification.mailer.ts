import { Injectable } from '@nestjs/common';
import {
  AuthenticationRegistry,
  EmailVerificationHandler,
  type EmailVerificationLink,
} from '@nestjs/authentication';
import { Mailer, type Mailable } from '@nestjs/mail';
import { UsersService } from '../users/users.service';
import { normalizeLocale, type ServerLocale } from '../i18n/server-messages';

const SUBJECTS: Record<ServerLocale, string> = {
  en: 'Confirm your email address',
  fr: 'Confirmez votre adresse e-mail',
  ca: 'Confirmeu la vostra adreça electrònica',
  es: 'Confirma tu dirección de correo',
};

@Injectable()
export class VerifyEmailMail implements Mailable<
  EmailVerificationLink & { locale?: string }
> {
  render({
    url,
    locale: rawLocale,
  }: EmailVerificationLink & { locale?: string }) {
    const locale = normalizeLocale(rawLocale) ?? 'en';
    return {
      subject: SUBJECTS[locale],
      template: locale === 'en' ? 'verify-email' : `verify-email.${locale}`,
      context: { url },
    };
  }
}

@Injectable()
export class EmailVerificationMailer extends EmailVerificationHandler {
  constructor(
    private readonly usersRepository: UsersService,
    private readonly mailer: Mailer,
    registry: AuthenticationRegistry,
  ) {
    super();
    registry.registerHandler('emailVerification', this);
  }

  async send(link: EmailVerificationLink) {
    const user = await this.usersRepository
      .findByEmail(link.email)
      .catch(() => null);
    const locale = normalizeLocale(user?.locale) ?? 'en';
    await this.mailer.send(VerifyEmailMail, {
      to: link.email,
      data: { ...link, locale },
    });
  }

  // Runs when the link is used. It verifies nothing if the address changed since.
  markVerified(userId: string, email: string) {
    return this.usersRepository.markEmailVerified(userId, email);
  }
}
