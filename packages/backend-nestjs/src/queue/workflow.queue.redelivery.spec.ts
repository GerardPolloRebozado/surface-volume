jest.mock('@nestjs/bullmq', () => ({ InjectQueue: () => () => undefined }));
jest.mock('@nestjs/common', () => ({ Injectable: () => () => undefined }));

import type { Queue } from 'bullmq';
import { WorkflowQueue } from './workflow.queue';

function fakeQueue(
  existing: { isFailed: () => Promise<boolean>; retry: jest.Mock } | null,
) {
  return {
    getJob: jest.fn().mockResolvedValue(existing ?? undefined),
    add: jest.fn().mockResolvedValue({ id: 'new' }),
  };
}

describe('WorkflowQueue.enqueueStep', () => {
  it('adds a job when none exists for the step attempt', async () => {
    const queue = fakeQueue(null);
    await new WorkflowQueue(queue as unknown as Queue).enqueueStep({
      stepId: 'step-1',
      attempt: 1,
    });
    expect(queue.add).toHaveBeenCalledWith(
      'run-step',
      expect.objectContaining({ stepId: 'step-1', attempt: 1 }),
      expect.objectContaining({ jobId: 'step:step-1:1' }),
    );
  });

  it('redelivers a failed job so a pending step is not stranded', async () => {
    const retry = jest.fn().mockResolvedValue(undefined);
    const queue = fakeQueue({ isFailed: () => Promise.resolve(true), retry });
    await new WorkflowQueue(queue as unknown as Queue).enqueueStep({
      stepId: 'step-1',
      attempt: 1,
    });
    expect(retry).toHaveBeenCalledWith('failed', {
      resetAttemptsMade: true,
      resetAttemptsStarted: true,
    });
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('leaves a waiting or active job alone', async () => {
    const retry = jest.fn();
    const queue = fakeQueue({ isFailed: () => Promise.resolve(false), retry });
    await new WorkflowQueue(queue as unknown as Queue).enqueueStep({
      stepId: 'step-1',
      attempt: 1,
    });
    expect(retry).not.toHaveBeenCalled();
    expect(queue.add).not.toHaveBeenCalled();
  });
});
