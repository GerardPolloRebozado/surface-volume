import {
  ActionError,
  type ActionDefinition,
  type RunContext,
} from '../../../workflow';
import type { ActionPlan, PlanCall } from '../../../workflow/action-plan';
import { googleGet } from '../../google/google.client';
import { GMAIL_SERVICE, getAccessToken } from '../gmail.client';

export const GMAIL_MODIFY_SCOPE =
  'https://www.googleapis.com/auth/gmail.modify';

const LABELS_URL = 'https://gmail.googleapis.com/gmail/v1/users/me/labels';

interface GmailLabel {
  id: string;
  name: string;
}

export const addLabelAction: ActionDefinition = {
  key: 'add_label',
  name: 'Add a label',
  description: 'Adds one label to an existing message. It does not send mail.',
  inputFields: [
    {
      key: 'message_id',
      label: 'Message ID',
      type: 'string',
      required: true,
      helpText: 'Gmail message id, usually mapped from a Gmail trigger.',
    },
    {
      key: 'label',
      label: 'Label',
      type: 'string',
      required: true,
      helpText: 'Label name. It is created when it does not exist yet.',
    },
  ],
  outputFields: [
    { key: 'message_id', label: 'Message ID', type: 'string' },
    { key: 'label_id', label: 'Label ID', type: 'string' },
  ],
  sample: { message_id: '18f2ca77e1', label_id: 'Label_1' },

  async plan(ctx): Promise<ActionPlan> {
    const token = getAccessToken(ctx);
    const messageId = messageValue(ctx.inputs?.message_id);
    const label = labelValue(ctx.inputs?.label);
    const existing = await findLabel(token, label);
    const headers = jsonHeaders(token);
    if (!existing) {
      return {
        calls: [
          {
            id: 'create_label',
            method: 'POST',
            url: LABELS_URL,
            headers,
            body: {
              name: label,
              labelListVisibility: 'labelShow',
              messageListVisibility: 'show',
            },
            outputs: { label_id: '$.id' },
          },
          modifyCall(messageId, '{{label_id}}', headers),
        ],
      };
    }
    return { calls: [modifyCall(messageId, existing.id, headers)] };
  },

  async run() {
    throw new Error('The Gmail action is executed by the worker');
  },
};

function modifyCall(
  messageId: string,
  labelId: string,
  headers: Record<string, string>,
): PlanCall {
  return {
    id: 'modify',
    method: 'POST',
    url: `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}/modify`,
    headers,
    body: { addLabelIds: [labelId] },
    outputs: { message_id: '$.id' },
  };
}

async function findLabel(
  token: string,
  name: string,
): Promise<GmailLabel | undefined> {
  const body = await googleGet<{ labels?: GmailLabel[] }>(
    GMAIL_SERVICE,
    LABELS_URL,
    token,
  );
  return (body.labels ?? []).find((label) => label.name === name);
}

function jsonHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
}

function messageValue(value: unknown): string {
  return requiredText(value, 'message_id');
}

function labelValue(value: unknown): string {
  const label = requiredText(value, 'label');
  if (label.length > 225) {
    throw new ActionError('label is too long', 'fatal');
  }
  return label;
}

function requiredText(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new ActionError(`Missing ${field}`, 'fatal');
  }
  return value.trim();
}
