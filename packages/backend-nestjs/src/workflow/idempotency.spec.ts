import type { ActionPlan } from './action-plan';
import {
  allEffectsRecorded,
  idempotencyKey,
  receiptOutputs,
  storedEffects,
  withIdempotencyHeaders,
} from './idempotency';

const plan = (): ActionPlan => ({
  calls: [
    { id: 'read', method: 'GET', url: 'https://example.com/a' },
    {
      id: 'send',
      method: 'POST',
      url: 'https://example.com/b',
      headers: { Authorization: 'Bearer secret' },
    },
  ],
});

describe('plan idempotency', () => {
  it('derives one stable key per scope and call', () => {
    expect(idempotencyKey('step-1', 'send')).toBe(
      idempotencyKey('step-1', 'send'),
    );
    expect(idempotencyKey('step-1', 'send')).not.toBe(
      idempotencyKey('step-2', 'send'),
    );
    expect(idempotencyKey('step-1', 'send')).not.toBe(
      idempotencyKey('step-1', 'other'),
    );
  });

  it('adds a key only to side-effecting calls', () => {
    const { plan: prepared, effects } = withIdempotencyHeaders(
      plan(),
      'step-1',
    );
    expect(prepared.calls[0].headers).toBeUndefined();
    expect(prepared.calls[1].headers).toMatchObject({
      Authorization: 'Bearer secret',
      'Idempotency-Key': idempotencyKey('step-1', 'send'),
    });
    expect(effects).toEqual([
      { callId: 'send', key: idempotencyKey('step-1', 'send') },
    ]);
  });

  it('does not overwrite a connector-supplied key', () => {
    const custom = plan();
    custom.calls[1].headers = { 'idempotency-key': 'provider-key' };
    const { plan: prepared, effects } = withIdempotencyHeaders(
      custom,
      'step-1',
    );
    expect(prepared.calls[1].headers).toEqual({
      'idempotency-key': 'provider-key',
    });
    expect(effects).toEqual([{ callId: 'send', key: 'provider-key' }]);
  });

  it('recognises recorded effects and reuses their outputs', () => {
    const effects = storedEffects([{ callId: 'send', key: 'key-1' }, 'junk']);
    expect(effects).toEqual([{ callId: 'send', key: 'key-1' }]);
    expect(allEffectsRecorded(effects, [])).toBe(false);
    expect(
      allEffectsRecorded(effects, [
        { callId: 'send', key: 'key-1', outputs: { id: '123' } },
      ]),
    ).toBe(true);
    expect(allEffectsRecorded([], [])).toBe(false);
    expect(
      receiptOutputs([
        { callId: 'send', key: 'key-1', outputs: { id: '123' } },
      ]),
    ).toEqual({ id: '123' });
  });
});
