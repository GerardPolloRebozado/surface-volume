import { createHash } from 'node:crypto';
import type { ActionPlan, PlanCall } from './action-plan';

export const IDEMPOTENCY_HEADER = 'Idempotency-Key';

const SIDE_EFFECT_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export interface EffectKey {
  callId: string;
  key: string;
}

export interface EffectReceiptView {
  callId: string;
  key: string;
  outputs: Record<string, unknown>;
}

export function idempotencyKey(scope: string, callId: string): string {
  const digest = createHash('sha256')
    .update(`${scope}\u0000${callId}`)
    .digest('hex')
    .slice(0, 32);
  return `sv_${digest}`;
}

export function isSideEffectCall(call: PlanCall): boolean {
  return SIDE_EFFECT_METHODS.has(call.method.toUpperCase());
}

export function withIdempotencyHeaders(
  plan: ActionPlan,
  scope: string,
): { plan: ActionPlan; effects: EffectKey[] } {
  const effects: EffectKey[] = [];
  const calls = plan.calls.map((call): PlanCall => {
    if (!isSideEffectCall(call)) return call;
    const headers = { ...(call.headers ?? {}) };
    const existing = Object.keys(headers).find(
      (name) => name.toLowerCase() === IDEMPOTENCY_HEADER.toLowerCase(),
    );
    if (existing) {
      effects.push({ callId: call.id, key: headers[existing] });
      return { ...call, headers };
    }
    const key = idempotencyKey(scope, call.id);
    headers[IDEMPOTENCY_HEADER] = key;
    effects.push({ callId: call.id, key });
    return { ...call, headers };
  });
  return { plan: { calls }, effects };
}

export function storedEffects(value: unknown): EffectKey[] {
  if (!Array.isArray(value)) return [];
  const effects: EffectKey[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const { callId, key } = item as Record<string, unknown>;
    if (typeof callId === 'string' && typeof key === 'string') {
      effects.push({ callId, key });
    }
  }
  return effects;
}

export function allEffectsRecorded(
  effects: EffectKey[],
  recorded: EffectReceiptView[],
): boolean {
  if (effects.length === 0) return false;
  const keys = new Set(recorded.map((item) => item.key));
  return effects.every((effect) => keys.has(effect.key));
}

export function receiptOutputs(
  receipts: EffectReceiptView[],
): Record<string, unknown> {
  const outputs: Record<string, unknown> = {};
  for (const receipt of receipts) {
    Object.assign(outputs, receipt.outputs);
  }
  return outputs;
}
