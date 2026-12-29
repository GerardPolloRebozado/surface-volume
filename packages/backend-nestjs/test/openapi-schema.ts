import type { OpenAPIObject } from '@nestjs/swagger';

export type Schema = NonNullable<
  NonNullable<OpenAPIObject['components']>['schemas']
>[string];
type SchemaObject = Exclude<Schema, { $ref: string }>;

const COMPONENT_PREFIX = '#/components/schemas/';

export function resolveSchema(
  document: OpenAPIObject,
  schema: Schema,
): SchemaObject {
  if (!('$ref' in schema)) return schema;
  const name = schema.$ref.slice(COMPONENT_PREFIX.length);
  const target = document.components?.schemas?.[name];
  if (!schema.$ref.startsWith(COMPONENT_PREFIX) || !target) {
    throw new Error(`unresolved $ref ${schema.$ref}`);
  }
  return resolveSchema(document, target);
}

export function collectRefs(node: unknown, found: string[] = []): string[] {
  if (Array.isArray(node)) {
    node.forEach((item) => collectRefs(item, found));
  } else if (node && typeof node === 'object') {
    for (const [key, value] of Object.entries(node)) {
      if (key === '$ref' && typeof value === 'string') found.push(value);
      else collectRefs(value, found);
    }
  }
  return found;
}

export function isConcreteSchema(
  document: OpenAPIObject,
  schema: Schema,
): boolean {
  const resolved = resolveSchema(document, schema);
  const variants = resolved.allOf ?? resolved.oneOf ?? resolved.anyOf;
  if (variants) {
    return variants.every((variant) => isConcreteSchema(document, variant));
  }
  if (resolved.enum) return true;
  if (resolved.type === 'array') {
    return !!resolved.items && isConcreteSchema(document, resolved.items);
  }
  if (resolved.type === 'object' || (!resolved.type && resolved.properties)) {
    return (
      Object.keys(resolved.properties ?? {}).length > 0 ||
      resolved.additionalProperties !== undefined
    );
  }
  return typeof resolved.type === 'string';
}

export function schemaErrors(
  document: OpenAPIObject,
  schema: Schema,
  value: unknown,
  at = '$',
): string[] {
  const resolved = resolveSchema(document, schema);

  if (value === null) {
    return resolved.nullable ? [] : [`${at} is null but not nullable`];
  }
  if (resolved.allOf) {
    return resolved.allOf.flatMap((part) =>
      schemaErrors(document, part, value, at),
    );
  }
  const alternatives = resolved.oneOf ?? resolved.anyOf;
  if (alternatives) {
    const results = alternatives.map((part) =>
      schemaErrors(document, part, value, at),
    );
    return results.some((errors) => errors.length === 0)
      ? []
      : [`${at} matches no alternative: ${results.flat().join('; ')}`];
  }
  if (resolved.enum && !resolved.enum.includes(value)) {
    return [`${at} is ${JSON.stringify(value)}, not one of the enum values`];
  }

  switch (resolved.type) {
    case 'string':
      return typeof value === 'string' ? [] : [`${at} is not a string`];
    case 'boolean':
      return typeof value === 'boolean' ? [] : [`${at} is not a boolean`];
    case 'integer':
      return Number.isInteger(value) ? [] : [`${at} is not an integer`];
    case 'number':
      return typeof value === 'number' ? [] : [`${at} is not a number`];
    case 'array':
      if (!Array.isArray(value)) return [`${at} is not an array`];
      return resolved.items
        ? value.flatMap((item, index) =>
            schemaErrors(document, resolved.items, item, `${at}[${index}]`),
          )
        : [];
    case 'object':
      return objectErrors(document, resolved, value, at);
    default:
      return resolved.properties
        ? objectErrors(document, resolved, value, at)
        : [];
  }
}

function objectErrors(
  document: OpenAPIObject,
  schema: SchemaObject,
  value: unknown,
  at: string,
): string[] {
  if (typeof value !== 'object' || Array.isArray(value)) {
    return [`${at} is not an object`];
  }
  const record = value as Record<string, unknown>;
  const properties = schema.properties ?? {};
  const errors = (schema.required ?? [])
    .filter((key) => !(key in record))
    .map((key) => `${at}.${key} is required but missing`);

  for (const [key, child] of Object.entries(record)) {
    if (child === undefined) continue;
    const property = properties[key];
    if (property) {
      errors.push(...schemaErrors(document, property, child, `${at}.${key}`));
    } else if (typeof schema.additionalProperties === 'object') {
      errors.push(
        ...schemaErrors(
          document,
          schema.additionalProperties,
          child,
          `${at}.${key}`,
        ),
      );
    } else if (
      schema.additionalProperties !== true &&
      Object.keys(properties).length > 0
    ) {
      errors.push(`${at}.${key} is returned but not documented`);
    }
  }
  return errors;
}
