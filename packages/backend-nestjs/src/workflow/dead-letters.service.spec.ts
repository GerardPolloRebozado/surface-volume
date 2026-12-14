jest.mock('@nestjs/config', () => ({ ConfigService: class {} }));
jest.mock('@nestjs/bullmq', () => ({ InjectQueue: () => () => undefined }));

jest.mock('@nestjs/common', () => {
  class HttpError extends Error {
    constructor(
      public readonly status: number,
      body?: unknown,
    ) {
      super(typeof body === 'string' ? body : JSON.stringify(body ?? {}));
    }
  }
  return {
    Injectable: () => () => undefined,
    BadRequestException: class extends HttpError {
      constructor(body?: unknown) {
        super(400, body);
      }
    },
    ConflictException: class extends HttpError {
      constructor(body?: unknown) {
        super(409, body);
      }
    },
    NotFoundException: class extends HttpError {
      constructor() {
        super(404);
      }
    },
  };
});

import { DeadLettersService } from './dead-letters.service';

const letter = {
  id: 'dl-1',
  stepId: 'step-1',
  runId: 'run-1',
  workflowId: 'wf-1',
  userId: 'user-1',
  nodeId: 'a1',
  generation: 1,
  attempts: 3,
  errorKind: 'retryable',
  errorMessage: 'provider returned 500',
  inputs: { status: 'hello' },
  status: 'dead',
  deadLetteredAt: new Date('2026-12-14T10:00:00.000Z'),
  replayedAt: null,
  replayRunId: null,
  step: {
    id: 'step-1',
    nodeType: 'action',
    seq: 1,
    iteration: 0,
    idempotencyScope: 'scope-1',
  },
  run: { id: 'run-1', versionId: 'v-1', triggerEventId: null },
  workflow: { name: 'Post a status', latestVersionId: 'v-1' },
};

const succeeded = {
  nodeId: 'trigger',
  nodeType: 'trigger',
  seq: 0,
  iteration: 0,
  status: 'succeeded',
  inputs: {},
  outputs: { content: 'mention' },
  branchTaken: null,
  conditionEval: null,
  attempts: 1,
  startedAt: new Date(),
  finishedAt: new Date(),
};

function makeService() {
  const prisma = {
    deadLetter: {
      findFirst: jest.fn().mockResolvedValue(letter),
      findMany: jest.fn().mockResolvedValue([letter]),
      update: jest.fn().mockResolvedValue({}),
    },
    workflowVersion: {
      findFirst: jest.fn().mockResolvedValue({
        id: 'v-1',
        definition: { nodes: [{ id: 'a1' }] },
      }),
    },
    workflowRun: {
      create: jest.fn().mockResolvedValue({ id: 'replay-run' }),
    },
    runStep: {
      findMany: jest.fn().mockResolvedValue([succeeded]),
      create: jest
        .fn()
        .mockImplementation(({ data }) =>
          Promise.resolve({ ...data, id: `${data.nodeId}-new` }),
        ),
    },
    $transaction: jest.fn((callback: (tx: unknown) => unknown) =>
      Promise.resolve(callback(prisma)),
    ),
  };
  const queue = { enqueueStep: jest.fn().mockResolvedValue(undefined) };
  return {
    service: new DeadLettersService(prisma as never, queue as never),
    prisma,
    queue,
  };
}

describe('dead letters', () => {
  it('lists only the caller’s letters, optionally by workflow', async () => {
    const { service, prisma } = makeService();
    const entries = await service.list('user-1', 'wf-1');
    expect(entries[0]?.workflowName).toBe('Post a status');
    expect(prisma.deadLetter.findMany).toHaveBeenCalledWith({
      where: { userId: 'user-1', workflowId: 'wf-1' },
      include: { workflow: { select: { name: true } } },
      orderBy: { deadLetteredAt: 'desc' },
      take: 100,
    });
  });

  it('replays in a retry run that reuses succeeded steps and the idempotency scope', async () => {
    const { service, prisma, queue } = makeService();
    const result = await service.replay('user-1', 'dl-1');

    expect(prisma.workflowRun.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        workflowId: 'wf-1',
        versionId: 'v-1',
        userId: 'user-1',
        mode: 'retry',
        retryOfRunId: 'run-1',
        status: 'queued',
      }),
    });
    const created = prisma.runStep.create.mock.calls.map(
      (call) => call[0].data,
    );
    expect(created).toHaveLength(2);
    expect(created[0]).toMatchObject({
      nodeId: 'trigger',
      status: 'succeeded',
      outputs: { content: 'mention' },
    });
    expect(created[1]).toMatchObject({
      nodeId: 'a1',
      status: 'pending',
      inputs: { status: 'hello' },
      idempotencyScope: 'scope-1',
    });
    expect(prisma.deadLetter.update).toHaveBeenCalledWith({
      where: { id: 'dl-1' },
      data: expect.objectContaining({
        status: 'replaying',
        replayRunId: 'replay-run',
      }),
    });
    expect(queue.enqueueStep).toHaveBeenCalledWith({
      stepId: 'a1-new',
      attempt: 1,
    });
    expect(result).toEqual({
      runId: 'replay-run',
      stepId: 'a1-new',
      deadLetterId: 'dl-1',
    });
  });

  it('accepts a pinned version of the same workflow and drops credential keys from the stored inputs', async () => {
    const { service, prisma } = makeService();
    prisma.deadLetter.findFirst.mockResolvedValue({
      ...letter,
      inputs: { url: 'https://example.com/ok', credentialId: 'secret' },
    });
    await service.replay('user-1', 'dl-1', { versionId: 'v-2' });
    expect(prisma.workflowVersion.findFirst).toHaveBeenCalledWith({
      where: { id: 'v-2', workflowId: 'wf-1' },
      select: { id: true, definition: true },
    });
    const replayStep = prisma.runStep.create.mock.calls[1][0].data;
    expect(replayStep.inputs).toEqual({ url: 'https://example.com/ok' });
    expect(JSON.stringify(replayStep)).not.toContain('secret');
  });

  it('replays against the latest saved version by default, so a fix in the builder applies', async () => {
    const { service, prisma } = makeService();
    prisma.deadLetter.findFirst.mockResolvedValue({
      ...letter,
      workflow: { name: 'Post a status', latestVersionId: 'v-fixed' },
    });
    await service.replay('user-1', 'dl-1');
    expect(prisma.workflowVersion.findFirst).toHaveBeenCalledWith({
      where: { id: 'v-fixed', workflowId: 'wf-1' },
      select: { id: true, definition: true },
    });
    expect(prisma.workflowRun.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ versionId: 'v-fixed' }),
    });
  });

  it('refuses a version that no longer contains the failed node', async () => {
    const { service, prisma, queue } = makeService();
    prisma.workflowVersion.findFirst.mockResolvedValue({
      id: 'v-2',
      definition: { nodes: [{ id: 'other' }] },
    });
    await expect(service.replay('user-1', 'dl-1')).rejects.toMatchObject({
      status: 400,
    });
    expect(prisma.workflowRun.create).not.toHaveBeenCalled();
    expect(queue.enqueueStep).not.toHaveBeenCalled();
  });

  it('refuses a version from another workflow', async () => {
    const { service, prisma, queue } = makeService();
    prisma.workflowVersion.findFirst.mockResolvedValue(null);
    await expect(
      service.replay('user-1', 'dl-1', { versionId: 'other-version' }),
    ).rejects.toMatchObject({ status: 400 });
    expect(prisma.workflowRun.create).not.toHaveBeenCalled();
    expect(queue.enqueueStep).not.toHaveBeenCalled();
  });

  it('refuses a second replay of the same letter', async () => {
    const { service, prisma } = makeService();
    prisma.deadLetter.findFirst.mockResolvedValue({
      ...letter,
      status: 'replaying',
    });
    await expect(service.replay('user-1', 'dl-1')).rejects.toMatchObject({
      status: 409,
    });
    expect(prisma.workflowRun.create).not.toHaveBeenCalled();
  });
});
