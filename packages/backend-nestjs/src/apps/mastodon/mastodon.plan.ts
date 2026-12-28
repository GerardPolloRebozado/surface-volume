import type { ActionPlan } from '../../workflow/action-plan';
import type { RunContext } from '../../workflow';
import { contextCredential, idempotencyKey, request } from './mastodon.client';

export function stringValue(value: unknown): string {
  return value === undefined || value === null ? '' : String(value);
}

type MastodonMethod = 'POST' | 'PATCH' | 'DELETE';

export function mastodonPlan(
  ctx: Pick<RunContext, 'credential' | 'runId' | 'nodeId' | 'idempotencyKey'>,
  call: {
    id: string;
    method: MastodonMethod;
    path: string;
    body?: Record<string, unknown>;
    outputs: Record<string, string>;
  },
): ActionPlan {
  const credential = contextCredential(ctx as RunContext);
  return {
    calls: [
      {
        id: call.id,
        method: call.method,
        url: `${credential.instanceUrl}${call.path}`,
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${credential.accessToken}`,
          'Idempotency-Key': idempotencyKey(ctx),
        },
        body: call.body,
        outputs: call.outputs,
      },
    ],
  };
}

export function mastodonRun(
  ctx: Pick<RunContext, 'credential' | 'runId' | 'nodeId' | 'idempotencyKey'>,
  path: string,
  method: MastodonMethod,
  body?: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const credential = contextCredential(ctx as RunContext);
  return request<Record<string, unknown>>(credential, path, {
    method,
    body: body ? JSON.stringify(body) : undefined,
    headers: { 'Idempotency-Key': idempotencyKey(ctx) },
  });
}
