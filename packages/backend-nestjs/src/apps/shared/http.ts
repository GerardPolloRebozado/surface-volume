import { ActionError } from '../../workflow';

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

export function bearerAcceptHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/json',
  };
}

export function bearerJsonHeaders(token: string): Record<string, string> {
  return {
    ...bearerAcceptHeaders(token),
    'Content-Type': 'application/json',
  };
}

export function retryAfterMs(response: Response): number | undefined {
  const retryAfter = Number(response.headers.get('retry-after'));
  if (Number.isFinite(retryAfter) && retryAfter > 0) return retryAfter * 1000;
  const reset = Number(response.headers.get('ratelimit-reset'));
  if (Number.isFinite(reset) && reset > 0) {
    const wait = reset * 1000 - Date.now();
    return wait > 0 ? wait : undefined;
  }
  return undefined;
}
