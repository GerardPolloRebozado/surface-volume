import { AuthProvidersHealthIndicator } from './auth-providers.health';

function indicatorContext() {
  return {
    check: () => ({
      attempt: async (fn: () => Promise<unknown>) => {
        try {
          const result = await fn();
          return { auth_providers: { status: 'up', ...(result as object) } };
        } catch {
          return { auth_providers: { status: 'down' } };
        }
      },
      withTimeout: function () {
        return this;
      },
    }),
  };
}

describe('AuthProvidersHealthIndicator', () => {
  it('reports configured providers without secrets', async () => {
    const indicator = new AuthProvidersHealthIndicator(
      indicatorContext() as never,
      {
        findAll: jest.fn().mockResolvedValue([
          {
            id: 'google',
            name: 'Google',
            issuer: 'https://accounts.google.com',
            clientSecret: 'secret',
          },
        ]),
        findAllIncludingDisabled: jest.fn(),
      } as never,
    );

    await expect(indicator.pingCheck()).resolves.toEqual({
      auth_providers: {
        status: 'up',
        configured: 1,
        providers: [
          { id: 'google', name: 'Google', issuerHost: 'accounts.google.com' },
        ],
        googleOAuthConfigured: false,
      },
    });
  });

  it('reports zero providers when none are configured', async () => {
    const indicator = new AuthProvidersHealthIndicator(
      indicatorContext() as never,
      {
        findAll: jest.fn().mockResolvedValue([]),
        findAllIncludingDisabled: jest.fn(),
      } as never,
    );

    await expect(indicator.pingCheck()).resolves.toEqual({
      auth_providers: {
        status: 'up',
        configured: 0,
        providers: [],
        googleOAuthConfigured: false,
      },
    });
  });
});
