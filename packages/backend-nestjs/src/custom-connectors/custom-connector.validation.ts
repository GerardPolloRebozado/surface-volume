import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { assertSafePlanUrl } from '../connections/plan-egress';
import { CustomConnectorSpecDto } from './custom-connector.dto';
import type { CustomConnectorSpec } from './custom-connector.types';

export class InvalidCustomConnectorError extends Error {}

const TEMPLATE = /\{\{\s*[\w.\[\]*]+\s*\}\}/g;

function assertNoCredential(value: unknown, where: string): void {
  if (JSON.stringify(value ?? '').includes('credential.')) {
    throw new InvalidCustomConnectorError(
      `${where} cannot reference a credential`,
    );
  }
}

function assertPath(value: string, where: string): void {
  if (!value.startsWith('$.')) {
    throw new InvalidCustomConnectorError(`${where} must start with $.`);
  }
}

function assertUrl(url: string, where: string): void {
  const concrete = url.replace(TEMPLATE, 'placeholder');
  try {
    assertSafePlanUrl(concrete);
  } catch (error) {
    throw new InvalidCustomConnectorError(
      `${where}: ${(error as Error).message}`,
    );
  }
}

export function validateCustomConnectorSpec(
  value: unknown,
): CustomConnectorSpec {
  const dto = plainToInstance(CustomConnectorSpecDto, value, {
    enableImplicitConversion: false,
  });
  const errors = validateSync(dto, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  if (errors.length > 0) {
    const messages = errors.flatMap((item) =>
      Object.values(item.constraints ?? {}),
    );
    throw new InvalidCustomConnectorError(
      messages.join('; ') || 'invalid spec',
    );
  }

  const spec = value as CustomConnectorSpec;
  if (spec.actions.length === 0 && spec.triggers.length === 0) {
    throw new InvalidCustomConnectorError(
      'at least one action or trigger is required',
    );
  }

  for (const group of [spec.actions, spec.triggers]) {
    const keys = group.map((item) => item.key);
    if (new Set(keys).size !== keys.length) {
      throw new InvalidCustomConnectorError(
        'action and trigger keys must be unique',
      );
    }
  }

  if (spec.auth.type === 'api_key') {
    const fields = spec.auth.fields ?? [];
    const tokenField =
      spec.auth.tokenField ?? fields.find((field) => field.secret)?.key;
    if (!tokenField || !fields.some((field) => field.key === tokenField)) {
      throw new InvalidCustomConnectorError('api_key auth needs a token field');
    }
  }

  if (spec.verifyUrl) assertUrl(spec.verifyUrl, 'verifyUrl');

  for (const action of spec.actions) {
    for (const call of action.calls) {
      assertUrl(call.url, `${action.key}.url`);
      assertNoCredential(call.url, `${action.key}.url`);
      assertNoCredential(call.body, `${action.key}.body`);
      for (const path of Object.values(call.outputs ?? {})) {
        assertPath(path, `${action.key}.outputs`);
      }
    }
  }

  for (const trigger of spec.triggers) {
    assertUrl(trigger.url, `${trigger.key}.url`);
    assertNoCredential(trigger.url, `${trigger.key}.url`);
    assertPath(trigger.itemsPath, `${trigger.key}.itemsPath`);
    if (!Object.keys(trigger.dataKeys).includes(trigger.idKey)) {
      throw new InvalidCustomConnectorError(
        `${trigger.key} must map its id key`,
      );
    }
  }

  return spec;
}
