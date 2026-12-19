import { Injectable } from '@nestjs/common';
import type { Mailable } from '@nestjs/mail';

export interface SuspensionMailData {
  reason: string;
}

@Injectable()
export class SuspensionMail implements Mailable<SuspensionMailData> {
  render({ reason }: SuspensionMailData) {
    return {
      subject: 'Your account has been suspended',
      text: [
        'An administrator has suspended your account.',
        '',
        `Reason: ${reason}`,
        '',
        'While the account is suspended you cannot sign in, and your workflow triggers are paused.',
        'To ask for a review, contact the administrator of this service.',
      ].join('\n'),
    };
  }
}
