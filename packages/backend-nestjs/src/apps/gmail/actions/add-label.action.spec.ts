import type { RunContext } from '../../../workflow';
import type { ActionPlan } from '../../../workflow/action-plan';
import { findAction } from '../../index';
import { gmailApp } from '../gmail.app';
import { GMAIL_MODIFY_SCOPE, addLabelAction } from './add-label.action';

const context: RunContext = {
  inputs: { message_id: '18f2ca77e1', label: 'Processed' },
  credential: {
    id: 'conn',
    userId: 'user',
    appId: 'gmail',
    displayName: 'Ada',
    status: 'active',
    credentials: { accessToken: 'secret-token' },
  },
  store: {
    get: async () => undefined,
    set: async () => undefined,
    delete: async () => undefined,
  },
};

function json(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => null },
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

describe('gmail add_label action', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('is registered and asks connect for gmail.modify', () => {
    expect(findAction('gmail', 'add_label')?.key).toBe('add_label');
    expect(gmailApp.auth.type).toBe('oauth2');
    if (gmailApp.auth.type === 'oauth2') {
      expect(gmailApp.auth.scopes).toContain(GMAIL_MODIFY_SCOPE);
    }
  });

  it('plans a modify call when the label already exists', async () => {
    global.fetch = jest.fn(async () =>
      json({ labels: [{ id: 'Label_9', name: 'Processed' }] }),
    ) as typeof fetch;

    const plan = (await addLabelAction.plan!(context)) as ActionPlan;

    expect(plan.calls).toHaveLength(1);
    expect(plan.calls[0].method).toBe('POST');
    expect(plan.calls[0].url).toBe(
      'https://gmail.googleapis.com/gmail/v1/users/me/messages/18f2ca77e1/modify',
    );
    expect(plan.calls[0].headers?.Authorization).toBe('Bearer secret-token');
    expect(plan.calls[0].body).toEqual({ addLabelIds: ['Label_9'] });
    expect(plan.calls[0].outputs).toEqual({ message_id: '$.id' });
    expect(JSON.stringify(plan.calls[0].body)).not.toContain('secret-token');
  });

  it('creates the label first when the name is missing', async () => {
    global.fetch = jest.fn(async () =>
      json({ labels: [{ id: 'Label_1', name: 'Other' }] }),
    ) as typeof fetch;

    const plan = (await addLabelAction.plan!(context)) as ActionPlan;

    expect(plan.calls).toHaveLength(2);
    expect(plan.calls[0].url).toBe(
      'https://gmail.googleapis.com/gmail/v1/users/me/labels',
    );
    expect(plan.calls[0].body).toEqual({
      name: 'Processed',
      labelListVisibility: 'labelShow',
      messageListVisibility: 'show',
    });
    expect(plan.calls[0].outputs).toEqual({ label_id: '$.id' });
    expect(plan.calls[1].body).toEqual({ addLabelIds: ['{{label_id}}'] });
    expect(plan.calls[1].outputs).toEqual({ message_id: '$.id' });
  });

  it('refuses to plan when the connection has no token', async () => {
    const fetchMock = jest.fn();
    global.fetch = fetchMock as typeof fetch;
    await expect(
      addLabelAction.plan!({ ...context, credential: undefined }),
    ).rejects.toMatchObject({ kind: 'auth_expired' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses a blank message id', async () => {
    await expect(
      addLabelAction.plan!({
        ...context,
        inputs: { message_id: '  ', label: 'Processed' },
      }),
    ).rejects.toMatchObject({ kind: 'fatal' });
  });
});
