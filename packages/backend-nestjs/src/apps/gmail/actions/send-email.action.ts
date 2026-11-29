import {
  ActionError,
  type ActionDefinition,
  type RunContext,
} from '../../../workflow';
import type { ActionPlan } from '../../../workflow/action-plan';
import { getAccessToken } from '../gmail.client';

export const GMAIL_SEND_SCOPE = 'https://www.googleapis.com/auth/gmail.send';

const SEND_URL = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';

/**
 * Gmail `send_email`.
 *
 * The worker runs `plan`: one POST of a base64url RFC 2822 message. The send
 * is not idempotent, so that call is not retried.
 */
export const sendEmailAction: ActionDefinition = {
  key: 'send_email',
  name: 'Send an email',
  description: 'Sends one email from the connected account.',
  inputFields: [
    { key: 'to', label: 'To', type: 'string', required: true },
    { key: 'subject', label: 'Subject', type: 'string', required: true },
    { key: 'body', label: 'Body', type: 'text', required: true },
  ],
  outputFields: [
    { key: 'message_id', label: 'Message ID', type: 'string' },
    { key: 'thread_id', label: 'Thread ID', type: 'string' },
  ],
  sample: { message_id: '18f2ca77e1', thread_id: '18f2c9a1b0' },

  plan(ctx): ActionPlan {
    const token = getAccessToken(ctx);
    const message = readMessage(ctx);
    return {
      calls: [
        {
          id: 'send',
          method: 'POST',
          url: SEND_URL,
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: { raw: rawMessage(message) },
          retryable: false,
          outputs: {
            message_id: '$.id',
            thread_id: '$.threadId',
          },
        },
      ],
    };
  },

  async run() {
    throw new Error('The Gmail action is executed by the worker');
  },
};

function readMessage(ctx: RunContext): {
  to: string;
  subject: string;
  body: string;
} {
  return {
    to: headerValue(textField(ctx.inputs?.to, 'to'), 'to'),
    subject: headerValue(textField(ctx.inputs?.subject, 'subject'), 'subject'),
    body: textField(ctx.inputs?.body, 'body'),
  };
}

function textField(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new ActionError(`Missing ${field}`, 'fatal');
  }
  return value;
}

function headerValue(value: string, field: string): string {
  if (value.includes('\r') || value.includes('\n')) {
    throw new ActionError(`${field} contains a line break`, 'fatal');
  }
  return value;
}

/** One RFC 2822 message, base64url-encoded, which is the `raw` body Gmail expects. */
function rawMessage(input: {
  to: string;
  subject: string;
  body: string;
}): string {
  const message = [
    `To: ${input.to}`,
    `Subject: ${encodeSubject(input.subject)}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    '',
    input.body,
  ].join('\r\n');
  return Buffer.from(message, 'utf8').toString('base64url');
}

function encodeSubject(subject: string): string {
  if (/^[\u0020-\u007e]*$/.test(subject)) {
    return subject;
  }
  return `=?UTF-8?B?${Buffer.from(subject, 'utf8').toString('base64')}?=`;
}
