import { ExecutorService } from './executor.service';
import type { RunContext } from './context.types';
import type { ActionNode } from './workflow.types';

const node: ActionNode = {
  id: 'step-1',
  type: 'action',
  appId: 'http',
  actionKey: 'request',
  inputs: {},
};

const context: RunContext = { inputs: {}, store: {} as never };

const inputs = (url: string) => ({
  calls: [{ id: 'call', method: 'GET', url }],
});

describe('ExecutorService plan egress', () => {
  const original = process.env.ALLOW_PRIVATE_EGRESS;

  beforeEach(() => {
    delete process.env.ALLOW_PRIVATE_EGRESS;
  });

  afterAll(() => {
    if (original === undefined) delete process.env.ALLOW_PRIVATE_EGRESS;
    else process.env.ALLOW_PRIVATE_EGRESS = original;
  });

  it('returns a safe plan', async () => {
    const assertPlan = jest.fn().mockResolvedValue(undefined);
    const service = new ExecutorService({ assertPlan } as never);

    const result = await service.runAction(
      node,
      inputs('https://example.com/a'),
      context,
    );

    expect(result.status).toBe('planned');
    expect(assertPlan).toHaveBeenCalledWith(
      expect.objectContaining({
        calls: expect.arrayContaining([
          expect.objectContaining({ url: 'https://example.com/a' }),
        ]),
      }),
      { targetType: 'run_step', targetId: 'step-1' },
    );
  });

  it('refuses a plan with a private URL', async () => {
    const assertPlan = jest.fn().mockRejectedValue(new Error('blocked host'));
    const service = new ExecutorService({ assertPlan } as never);

    const result = await service.runAction(
      node,
      inputs('https://169.254.169.254/latest'),
      context,
    );

    expect(result).toEqual({
      status: 'failed',
      outputs: {},
      errorKind: 'fatal',
      errorMessage: 'blocked host',
    });
  });
});
