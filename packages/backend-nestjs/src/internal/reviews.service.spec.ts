import { ReviewsService } from './reviews.service';

function makeTask(overrides: Record<string, unknown> = {}) {
  const task = {
    id: 'task-1',
    runId: 'run-1',
    stepId: 'step-1',
    assigneeId: 'user-1',
    status: 'pending',
    proposedOutput: { value: 'started' },
    finalOutput: null,
    comment: null,
    createdAt: new Date(),
    decidedAt: null,
    expiresAt: new Date(Date.now() + 60_000),
    run: {
      id: 'run-1',
      workflowId: 'wf-1',
      status: 'waiting',
      userId: 'user-1',
    },
    step: { id: 'step-1', nodeId: 'review-1' },
    ...overrides,
  };
  return task;
}

function setup(task: Record<string, unknown> | null) {
  const updateMany = jest.fn(
    async ({ data }: { data: Record<string, unknown> }) => {
      if (task) Object.assign(task, data);
      return { count: 1 };
    },
  );
  const prisma = {
    reviewTask: {
      findFirst: jest.fn(async () => task),
      findMany: jest.fn(async () =>
        task && task.status === 'pending' ? [task] : [],
      ),
      updateMany,
    },
  };
  const completeReviewStep = jest.fn(async () => ({
    status: 'succeeded',
    runStatus: 'succeeded',
    continuations: 1,
  }));
  const service = new ReviewsService(
    prisma as never,
    { completeReviewStep } as never,
  );
  return { service, prisma, updateMany, completeReviewStep };
}

describe('ReviewsService', () => {
  it('approves with the proposed value and resumes the step', async () => {
    const { service, updateMany, completeReviewStep } = setup(makeTask());
    const decided = await service.decide('user-1', 'task-1', {
      action: 'approve',
    });

    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'task-1', status: 'pending' },
        data: expect.objectContaining({ status: 'approved' }),
      }),
    );
    expect(completeReviewStep).toHaveBeenCalledWith('task-1', {
      status: 'succeeded',
      outputs: { value: 'started', status: 'approved', reviewId: 'task-1' },
    });
    expect(decided.status).toBe('approved');
  });

  it('resumes with the edited value on edit', async () => {
    const { service, completeReviewStep } = setup(makeTask());
    await service.decide('user-1', 'task-1', {
      action: 'edit',
      value: 'edited by hand',
      comment: 'fixed the typo',
    });

    expect(completeReviewStep).toHaveBeenCalledWith('task-1', {
      status: 'succeeded',
      outputs: {
        value: 'edited by hand',
        status: 'approved',
        reviewId: 'task-1',
      },
    });
  });

  it('requires a value for edit decisions', async () => {
    const { service } = setup(makeTask());
    await expect(
      service.decide('user-1', 'task-1', { action: 'edit' }),
    ).rejects.toThrow('Edited value is required');
  });

  it('rejects by finishing the step as failed with a rejected status output', async () => {
    const { service, completeReviewStep } = setup(makeTask());
    await service.decide('user-1', 'task-1', { action: 'reject' });

    expect(completeReviewStep).toHaveBeenCalledWith('task-1', {
      status: 'failed',
      outputs: { value: 'started', status: 'rejected', reviewId: 'task-1' },
      errorKind: 'fatal',
      errorMessage: 'Review rejected',
    });
  });

  it('refuses a second decision and other users’ tasks', async () => {
    const decided = setup(makeTask({ status: 'approved' }));
    await expect(
      decided.service.decide('user-1', 'task-1', { action: 'approve' }),
    ).rejects.toThrow('Review already decided');

    const missing = setup(null);
    await expect(
      missing.service.decide('user-1', 'task-1', { action: 'approve' }),
    ).rejects.toThrow('Review not found');
  });

  it('expires pending tasks past their deadline', async () => {
    const task = makeTask({ expiresAt: new Date(Date.now() - 1000) });
    const { service, completeReviewStep } = setup(task);

    const expired = await service.expirePending(new Date());

    expect(expired).toBe(1);
    expect(task.status).toBe('expired');
    expect(completeReviewStep).toHaveBeenCalledWith('task-1', {
      status: 'failed',
      outputs: { value: 'started', status: 'expired', reviewId: 'task-1' },
      errorKind: 'fatal',
      errorMessage: 'Review timed out',
    });
  });
});
