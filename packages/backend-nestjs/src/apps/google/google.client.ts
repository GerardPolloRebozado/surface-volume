import { ActionError } from '../../workflow';
import type { RunContext } from '../../workflow';

export function requireAccessToken(
  credentials: Record<string, unknown> | undefined,
  service: string,
): string {
  const token = credentials?.accessToken;
  if (typeof token !== 'string' || token.length === 0) {
    throw new ActionError(`Missing ${service} access token`, 'auth_expired');
  }
  return token;
}

export function getAccessToken(ctx: RunContext, service: string): string {
  return requireAccessToken(ctx.credential?.credentials, service);
}

export class GoogleApiError extends ActionError {
  constructor(
    message: string,
    kind: ActionError['kind'],
    public status: number,
    retryAfterMs?: number,
  ) {
    super(message, kind, retryAfterMs);
  }
}

/** GETs a Google API URL and maps failures to {@link ActionError} kinds. */
export async function googleGet<T>(
  service: string,
  url: string,
  token: string,
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    });
  } catch (err) {
    throw new ActionError(
      `${service} request failed: ${(err as Error).message}`,
      'retryable',
    );
  }
  if (res.ok) {
    return (await res.json()) as T;
  }
  const detail = await res.text().catch(() => '');
  const message = `${service} API ${res.status}: ${detail}`.trim();
  if (res.status === 401) {
    throw new GoogleApiError(message, 'auth_expired', res.status);
  }
  if (res.status === 429) {
    const retryAfter = Number(res.headers.get('retry-after'));
    throw new GoogleApiError(
      message,
      'rate_limited',
      res.status,
      Number.isFinite(retryAfter) && retryAfter > 0
        ? retryAfter * 1000
        : undefined,
    );
  }
  if (res.status >= 500) {
    throw new GoogleApiError(message, 'retryable', res.status);
  }
  throw new GoogleApiError(message, 'fatal', res.status);
}

export interface PageResult<T> {
  items: T[];
  complete: boolean;
}

export async function collectPages<T>(
  maxPages: number,
  fetchPage: (
    pageToken: string | undefined,
  ) => Promise<{ items?: T[]; nextPageToken?: string }>,
): Promise<PageResult<T>> {
  const items: T[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < maxPages; page++) {
    const body = await fetchPage(pageToken);
    items.push(...(body.items ?? []));
    pageToken = body.nextPageToken;
    if (!pageToken) return { items, complete: true };
  }
  return { items, complete: false };
}
