import type {
  ActionDefinition,
  AppDefinition,
  PollingPlan,
  PollingTrigger,
  TriggerEvent,
} from '../../workflow';
import { planFromInputs } from '../../workflow/action-plan';

export const httpRequest: ActionDefinition = {
  key: 'request',
  name: 'HTTP request',
  description: 'Runs an HTTP call on the worker.',
  inputFields: [
    {
      key: 'method',
      label: 'Method',
      type: 'select',
      required: true,
      choices: [
        { value: 'GET', label: 'GET' },
        { value: 'POST', label: 'POST' },
        { value: 'PUT', label: 'PUT' },
        { value: 'PATCH', label: 'PATCH' },
        { value: 'DELETE', label: 'DELETE' },
      ],
    },
    {
      key: 'url',
      label: 'URL',
      type: 'string',
      required: true,
    },
    {
      key: 'headers',
      label: 'Headers (JSON)',
      type: 'string',
      required: false,
    },
    {
      key: 'body',
      label: 'Body',
      type: 'text',
      required: false,
    },
  ],
  outputFields: [],
  sample: {},
  async run() {
    throw new Error('The HTTP action is executed by the worker');
  },
  async plan(ctx) {
    if (Array.isArray(ctx.inputs.calls)) {
      return planFromInputs(ctx.inputs);
    }
    const method =
      typeof ctx.inputs.method === 'string' && ctx.inputs.method.trim()
        ? ctx.inputs.method.trim()
        : 'GET';
    const url = typeof ctx.inputs.url === 'string' ? ctx.inputs.url.trim() : '';
    let headers: Record<string, string> = {};
    if (typeof ctx.inputs.headers === 'string' && ctx.inputs.headers.trim()) {
      headers = JSON.parse(ctx.inputs.headers) as Record<string, string>;
    } else if (
      ctx.inputs.headers &&
      typeof ctx.inputs.headers === 'object' &&
      !Array.isArray(ctx.inputs.headers)
    ) {
      headers = ctx.inputs.headers as Record<string, string>;
    }
    const body =
      typeof ctx.inputs.body === 'string' && ctx.inputs.body.length > 0
        ? ctx.inputs.body
        : undefined;
    return planFromInputs({
      calls: [{ method, url, headers, body }],
    });
  },
};

export const httpPoll: PollingTrigger = {
  key: 'poll',
  name: 'HTTP poll',
  description:
    'Calls an endpoint on the worker and turns the response into events.',
  type: 'polling',
  defaultIntervalSec: 60,
  inputFields: [],
  outputFields: [],
  sample: {},

  plan(ctx): PollingPlan {
    return planFromInputs(ctx.inputs);
  },

  map(outputs): TriggerEvent[] {
    const rows = Array.isArray(outputs.events)
      ? (outputs.events as Record<string, unknown>[])
      : [];
    return rows.map((row) => ({
      id: String(row.id ?? ''),
      data: (row.data ?? row) as Record<string, unknown>,
    }));
  },
};

export const httpApp: AppDefinition = {
  id: 'http',
  name: 'HTTP',
  auth: { type: 'none' },
  triggers: { [httpPoll.key]: httpPoll },
  actions: { [httpRequest.key]: httpRequest },
};
