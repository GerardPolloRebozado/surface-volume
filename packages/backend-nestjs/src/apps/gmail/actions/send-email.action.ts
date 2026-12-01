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

const ASCII = /^[\u0009\u0020-\u007e]*$/;
/** RFC 2047: an encoded-word is at most 75 characters, so the base64 payload is at most 45 bytes. */
const ENCODED_WORD_BYTES = 45;

/** One RFC 2822 message, base64url-encoded, which is the `raw` body Gmail expects. */
function rawMessage(input: {
  to: string;
  subject: string;
  body: string;
}): string {
  const encodedBody = encodeBody(input.body);
  const message = [
    `To: ${encodeTo(input.to)}`,
    `Subject: ${encodeSubject(input.subject)}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    ...encodedBody.headers,
    '',
    encodedBody.text,
  ].join('\r\n');
  return Buffer.from(message, 'utf8').toString('base64url');
}

function encodeTo(value: string): string {
  if (ASCII.test(value)) return value;
  return value
    .split(',')
    .map((part) => encodeMailbox(part.trim()))
    .join(', ');
}

function encodeMailbox(value: string): string {
  const match = value.match(/^(.*)<([^<>]+)>$/);
  if (!match) return ASCII.test(value) ? value : encodeWords(value);
  let name = match[1].trim();
  if (name.startsWith('"') && name.endsWith('"')) name = name.slice(1, -1);
  const address = match[2].trim();
  if (name.length === 0) return `<${address}>`;
  const encoded = ASCII.test(name) ? name : encodeWords(name);
  return `${encoded} <${address}>`;
}

function encodeSubject(subject: string): string {
  return ASCII.test(subject) ? subject : encodeWords(subject);
}

/** RFC 2047 encoded-words. Each word stays within 75 characters and on a character boundary. */
function encodeWords(value: string): string {
  const bytes = Buffer.from(value, 'utf8');
  const words: string[] = [];
  let start = 0;
  while (start < bytes.length) {
    let end = Math.min(start + ENCODED_WORD_BYTES, bytes.length);
    while (end > start && (bytes[end] & 0xc0) === 0x80) end -= 1;
    if (end === start) end = Math.min(start + 1, bytes.length);
    words.push(`=?UTF-8?B?${bytes.subarray(start, end).toString('base64')}?=`);
    start = end;
  }
  return words.join('\r\n ');
}

function encodeBody(body: string): { headers: string[]; text: string } {
  const normalized = body
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\n/g, '\r\n');
  const lines = normalized.split('\r\n');
  const eightBit = lines.some((line) => !ASCII.test(line) || line.length > 998);
  if (!eightBit) return { headers: [], text: normalized };
  const encoded = Buffer.from(normalized, 'utf8')
    .toString('base64')
    .replace(/.{76}/g, '$&\r\n');
  return { headers: ['Content-Transfer-Encoding: base64'], text: encoded };
}
