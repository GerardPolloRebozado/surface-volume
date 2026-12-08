import { WorkerHealthIndicator } from './worker.health';

function indicatorContext() {
  return {
    check: () => ({
      attempt: async (fn: () => Promise<unknown>) => {
        try {
          const result = await fn();
          return { hook_runner: { status: 'up', ...(result as object) } };
        } catch {
          return { hook_runner: { status: 'down' } };
        }
      },
      withTimeout: function () {
        return this;
      },
    }),
  };
}

describe('WorkerHealthIndicator', () => {
  it('reports up when at least one worker is connected', async () => {
    const indicator = new WorkerHealthIndicator(
      indicatorContext() as never,
      { getWorkers: jest.fn().mockResolvedValue([{}]) } as never,
    );

    await expect(indicator.pingCheck()).resolves.toEqual({
      hook_runner: { status: 'up', workers: 1 },
    });
  });

  it('reports down when no worker is connected', async () => {
    const indicator = new WorkerHealthIndicator(
      indicatorContext() as never,
      { getWorkers: jest.fn().mockResolvedValue([]) } as never,
    );

    await expect(indicator.pingCheck()).resolves.toEqual({
      hook_runner: { status: 'down' },
    });
  });
});
