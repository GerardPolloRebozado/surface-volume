import { ActionError } from '../workflow';
import type {
  ActionDefinition,
  AppDefinition,
  InputField,
  OutputField,
  PollingTrigger,
  RunContext,
  TriggerEvent,
} from '../workflow';
import type {
  CustomConnectorSpec,
  CustomField,
} from './custom-connector.types';

const TEMPLATE = /\{\{\s*([\w.\[\]*]+)\s*\}\}/g;

function getByPath(path: string, root: unknown): unknown {
  const parts = path.replace(/^\$/, '').split('.').filter(Boolean);
  let value: unknown = root;
  for (const part of parts) {
    const key = part.replace(/\[\*\]$/, '');
    if (value === undefined || value === null) return undefined;
    if (part.endsWith('[*]')) {
      const array = (value as Record<string, unknown>)[key];
      if (!Array.isArray(array)) return undefined;
      value = array;
      continue;
    }
    value = (value as Record<string, unknown>)[key];
  }
  return value;
}

function text(value: string, values: Record<string, unknown>): string {
  return value.replace(TEMPLATE, (_match, path: string) => {
    const found = getByPath(path, values);
    return found === undefined || found === null ? '' : String(found);
  });
}

function deep(value: unknown, values: Record<string, unknown>): unknown {
  if (typeof value === 'string') return text(value, values);
  if (Array.isArray(value)) return value.map((item) => deep(item, values));
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, deep(item, values)]),
    );
  }
  return value;
}

function fields(items: CustomField[]): InputField[] {
  return items.map((item) => ({
    key: item.key,
    label: item.label,
    type: item.type,
    required: item.required,
    secret: item.secret,
    helpText: item.helpText,
    default: item.default,
    choices: item.choices
      ? Object.entries(item.choices).map(([value, label]) => ({ value, label }))
      : undefined,
  }));
}

function outputs(items: CustomField[]): OutputField[] {
  return fields(items).map(({ key, label, type }) => ({ key, label, type }));
}

function sample(items: CustomField[]): Record<string, unknown> {
  return Object.fromEntries(items.map((item) => [item.key, '']));
}

function valuesFor(ctx: RunContext): Record<string, unknown> {
  return { ...ctx.inputs, credential: ctx.credential?.credentials ?? {} };
}

function authHeaders(
  spec: CustomConnectorSpec,
  credential: Record<string, unknown>,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(spec.authHeaders ?? {}).map(([key, value]) => [
      key,
      text(value, { credential }),
    ]),
  );
}

function newest(ids: string[]): string | undefined {
  return ids
    .sort((a, b) => {
      try {
        const left = BigInt(a);
        const right = BigInt(b);
        return left < right ? -1 : left > right ? 1 : 0;
      } catch {
        return a < b ? -1 : a > b ? 1 : 0;
      }
    })
    .at(-1);
}

function newer(id: string, cursor: string): boolean {
  try {
    return BigInt(id) > BigInt(cursor);
  } catch {
    return id > cursor;
  }
}

export function compileCustomConnector(
  id: string,
  spec: CustomConnectorSpec,
): AppDefinition {
  const appId = `custom_${id}`;

  const actions: Record<string, ActionDefinition> = {};
  for (const action of spec.actions) {
    actions[action.key] = {
      key: action.key,
      name: action.name,
      description: action.description ?? '',
      inputFields: fields(action.inputs),
      outputFields: outputs(action.outputs),
      sample: sample(action.outputs),
      async run() {
        throw new Error('A custom action is executed by the worker');
      },
      plan(ctx) {
        const values = valuesFor(ctx);
        const headers = authHeaders(
          spec,
          (values.credential ?? {}) as Record<string, unknown>,
        );
        return {
          calls: action.calls.map((call, index) => ({
            id: call.id ?? `${action.key}_${index + 1}`,
            method: call.method,
            url: text(call.url, values),
            headers: {
              ...(call.headers ?? {}),
              ...headers,
            },
            ...(call.body === undefined
              ? {}
              : { body: deep(call.body, values) }),
            outputs: call.outputs ?? {},
            retryable: call.retryable,
          })),
        };
      },
    };
  }

  const triggers: Record<string, PollingTrigger> = {};
  for (const trigger of spec.triggers) {
    const cursorKey = `${appId}:${trigger.key}:cursor`;
    triggers[trigger.key] = {
      key: trigger.key,
      name: trigger.name,
      description: trigger.description ?? '',
      type: 'polling',
      defaultIntervalSec: trigger.intervalSec,
      inputFields: [],
      outputFields: Object.keys(trigger.dataKeys).map((key) => ({
        key,
        label: key,
        type: 'string',
      })),
      sample: Object.fromEntries(
        Object.keys(trigger.dataKeys).map((key) => [key, '']),
      ),
      async plan(ctx) {
        const cursor = await ctx.store.get<string>(cursorKey);
        const credential = (ctx.credential?.credentials ?? {}) as Record<
          string,
          unknown
        >;
        return {
          calls: [
            {
              id: `${trigger.key}_poll`,
              method: 'GET',
              url: text(trigger.url, { cursor: cursor ?? '' }),
              headers: authHeaders(spec, credential),
              outputs: { items: trigger.itemsPath },
            },
          ],
        };
      },
      async map(result, ctx): Promise<TriggerEvent[]> {
        const raw = getByPath(trigger.itemsPath, result);
        const items = Array.isArray(raw) ? raw : [];
        const ids = items
          .map((item) =>
            String((item as Record<string, unknown>)[trigger.idKey] ?? ''),
          )
          .filter(Boolean);
        const latest = newest(ids);
        const previous = await ctx.store.get<string>(cursorKey);
        if (previous === undefined) {
          if (latest) await ctx.store.set(cursorKey, latest);
          return [];
        }
        const events = items.flatMap((item) => {
          const record = item as Record<string, unknown>;
          const itemId = String(record[trigger.idKey] ?? '');
          if (!itemId || !newer(itemId, previous)) return [];
          const data = Object.fromEntries(
            Object.entries(trigger.dataKeys).map(([key, source]) => [
              key,
              record[source] ?? '',
            ]),
          );
          return [
            { id: itemId, data, occurredAt: String(record.created_at ?? '') },
          ];
        });
        if (latest) await ctx.store.set(cursorKey, latest);
        return events;
      },
    };
  }

  const auth =
    spec.auth.type === 'none'
      ? { type: 'none' as const }
      : { type: 'api_key' as const, fields: fields(spec.auth.fields ?? []) };

  return {
    id: appId,
    name: spec.name,
    color: spec.color,
    icon: spec.icon,
    auth,
    verify: async (credentials) => {
      if (!spec.verifyUrl) {
        return {
          externalAccountId: `custom:${id}`,
          displayName: spec.name,
          scopes: [],
        };
      }
      const tokenField =
        spec.auth.tokenField ??
        (spec.auth.fields ?? []).find((field) => field.secret)?.key;
      const token = String(credentials[tokenField ?? ''] ?? '');
      if (!token)
        throw new ActionError('Missing custom connector token', 'auth_expired');
      let response: Response;
      try {
        response = await fetch(
          text(spec.verifyUrl, { credential: credentials }),
          {
            headers: authHeaders(spec, credentials),
          },
        );
      } catch (error) {
        throw new ActionError(
          `Custom connector verification failed: ${(error as Error).message}`,
          'retryable',
        );
      }
      if (!response.ok) {
        throw new ActionError(
          `Custom connector verification returned ${response.status}`,
          'auth_expired',
        );
      }
      const body = (await response.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      return {
        externalAccountId: String(body.id ?? `custom:${id}`),
        displayName: String(body.username ?? body.name ?? spec.name),
        scopes: [],
      };
    },
    triggers,
    actions,
  };
}
