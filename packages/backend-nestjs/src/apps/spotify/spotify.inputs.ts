import { ActionError } from '../../workflow';

export function listInput(value: unknown, field: string): string[] {
  if (Array.isArray(value)) {
    return value
      .map((item) => textInput(item, field).trim())
      .filter((item) => item.length > 0);
  }
  if (typeof value !== 'string' || value.trim().length === 0) {
    return [];
  }
  const text = value.trim();
  if (text.startsWith('[')) {
    try {
      return listInput(JSON.parse(text) as unknown, field);
    } catch {
      throw new ActionError(`${field} is not a list`, 'fatal');
    }
  }
  return text
    .split(/[\s,]+/)
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

export function textInput(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new ActionError(`Missing ${field}`, 'fatal');
  }
  return value;
}

export function spotifyId(value: string, kind: string): string {
  const fromUri = new RegExp(`^spotify:${kind}:([A-Za-z0-9]+)$`).exec(value);
  const fromUrl = new RegExp(`${kind}/([A-Za-z0-9]+)`).exec(value);
  const id = fromUri?.[1] ?? fromUrl?.[1] ?? value;
  if (!/^[A-Za-z0-9]+$/.test(id)) {
    throw new ActionError(`${value} is not a Spotify ${kind} id`, 'fatal');
  }
  return id;
}
