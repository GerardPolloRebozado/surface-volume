import type { RunContext } from '../../workflow';
import { MemoryStore } from '../apps.testing-spec';

export function googleCtx(
  appId: string,
  inputs: Record<string, unknown>,
  store = new MemoryStore(),
): RunContext {
  return {
    inputs,
    store,
    credential: {
      id: 'c1',
      userId: 'u1',
      appId,
      displayName: 'me@example.com',
      credentials: { accessToken: 'tok' },
      status: 'active',
    },
  };
}

export function scriptedFetch(responses: Response[]) {
  const urls: URL[] = [];
  const fetchMock = jest.fn(async (input: string | URL) => {
    urls.push(new URL(String(input)));
    const next = responses.shift();
    if (!next) throw new Error(`unexpected request ${String(input)}`);
    return next;
  });
  return { fetchMock, urls };
}
