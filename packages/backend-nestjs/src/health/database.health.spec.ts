import { DatabaseHealthIndicator } from './database.health';

function indicatorContext() {
  return {
    check: () => ({
      attempt: async (fn: () => Promise<unknown>) => {
        try {
          await fn();
          return { database: { status: 'up' } };
        } catch {
          return { database: { status: 'down' } };
        }
      },
      withTimeout: function () {
        return this;
      },
    }),
  };
}

describe('DatabaseHealthIndicator', () => {
  it('reports database up when the probe query succeeds', async () => {
    const indicator = new DatabaseHealthIndicator(
      indicatorContext() as never,
      {
        $queryRaw: jest.fn().mockResolvedValue([1]),
      } as never,
    );

    await expect(indicator.pingCheck()).resolves.toEqual({
      database: { status: 'up' },
    });
  });

  it('reports database down without leaking the driver error', async () => {
    const indicator = new DatabaseHealthIndicator(
      indicatorContext() as never,
      {
        $queryRaw: jest
          .fn()
          .mockRejectedValue(new Error('postgres://user:password@db:5432/app')),
      } as never,
    );

    await expect(indicator.pingCheck()).resolves.toEqual({
      database: { status: 'down' },
    });
  });
});
