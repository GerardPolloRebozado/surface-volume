import 'reflect-metadata';

jest.mock('@nestjs/swagger', () => ({
  ApiProperty: () => () => undefined,
  ApiPropertyOptional: () => () => undefined,
}));

import type { PollingTrigger } from '../workflow';
import { compileCustomConnector } from './custom-connector.compiler';
import type { CustomConnectorSpec } from './custom-connector.types';
import {
  InvalidCustomConnectorError,
  validateCustomConnectorSpec,
} from './custom-connector.validation';

const spec: CustomConnectorSpec = {
  name: 'Acme CRM',
  auth: {
    type: 'api_key',
    fields: [
      {
        key: 'token',
        label: 'API token',
        type: 'string',
        secret: true,
        required: true,
      },
    ],
    tokenField: 'token',
  },
  authHeaders: { Authorization: 'Bearer {{ credential.token }}' },
  actions: [
    {
      key: 'create_ticket',
      name: 'Create ticket',
      inputs: [
        { key: 'title', label: 'Title', type: 'string', required: true },
      ],
      outputs: [{ key: 'id', label: 'Ticket id', type: 'string' }],
      calls: [
        {
          method: 'POST',
          url: 'https://api.acme.test/tickets',
          body: { title: '{{ title }}' },
          outputs: { id: '$.id' },
        },
      ],
    },
  ],
  triggers: [
    {
      key: 'new_ticket',
      name: 'New ticket',
      intervalSec: 60,
      url: 'https://api.acme.test/tickets?after={{ cursor }}',
      itemsPath: '$.items',
      idKey: 'id',
      dataKeys: { id: 'id', title: 'title' },
    },
  ],
};

function store(initial: Record<string, unknown> = {}) {
  const values = { ...initial };
  return {
    values,
    get: async <T>(key: string) => values[key] as T | undefined,
    set: async (key: string, value: unknown) => {
      values[key] = value;
    },
    delete: async (key: string) => {
      delete values[key];
    },
  };
}

function context(initial: Record<string, unknown> = {}) {
  const memory = store(initial);
  return {
    ctx: {
      inputs: { title: 'Broken printer' },
      credential: { credentials: { token: 'secret-token' } },
      store: memory,
    },
    memory,
  };
}

describe('custom connector validation', () => {
  it('accepts a valid spec', () => {
    expect(validateCustomConnectorSpec(spec)).toBe(spec);
  });

  it('rejects a private URL', () => {
    const bad = structuredClone(spec);
    bad.actions[0].calls[0].url = 'https://127.0.0.1/tickets';
    expect(() => validateCustomConnectorSpec(bad)).toThrow(
      InvalidCustomConnectorError,
    );
  });

  it('rejects a credential reference in a body', () => {
    const bad = structuredClone(spec);
    bad.actions[0].calls[0].body = { token: '{{ credential.token }}' };
    expect(() => validateCustomConnectorSpec(bad)).toThrow(
      'cannot reference a credential',
    );
  });
});

describe('custom connector compiler', () => {
  it('compiles an action plan with injected auth headers', () => {
    const app = compileCustomConnector('connector-1', spec);
    const action = app.actions.create_ticket;
    const plan = action.plan!(context().ctx as never) as {
      calls: {
        url: string;
        headers: Record<string, string>;
        body: unknown;
        outputs: Record<string, string>;
      }[];
    };

    expect(plan.calls[0].url).toBe('https://api.acme.test/tickets');
    expect(plan.calls[0].headers.Authorization).toBe('Bearer secret-token');
    expect(plan.calls[0].body).toEqual({ title: 'Broken printer' });
    expect(plan.calls[0].outputs).toEqual({ id: '$.id' });
  });

  it('compiles a polling trigger that seeds first and emits later', async () => {
    const app = compileCustomConnector('connector-1', spec);
    const trigger = app.triggers.new_ticket as PollingTrigger;
    const cursorKey = 'custom_connector-1:new_ticket:cursor';
    const { ctx, memory } = context();

    const plan = await trigger.plan!(ctx as never);
    expect(plan.calls[0].url).toBe('https://api.acme.test/tickets?after=');
    expect(plan.calls[0].headers.Authorization).toBe('Bearer secret-token');

    const seed = await trigger.map!(
      { items: [{ id: '10', title: 'First' }] },
      ctx as never,
    );
    expect(seed).toEqual([]);
    expect(memory.values[cursorKey]).toBe('10');

    const events = await trigger.map!(
      {
        items: [
          { id: '9', title: 'Old' },
          { id: '11', title: 'Second' },
        ],
      },
      ctx as never,
    );
    expect(events).toHaveLength(1);
    expect(events[0].id).toBe('11');
    expect(events[0].data).toEqual({ id: '11', title: 'Second' });
    expect(memory.values[cursorKey]).toBe('11');
  });
});
