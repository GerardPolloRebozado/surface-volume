import type { ConfigService } from '@nestjs/config';
import {
  CredentialDecryptError,
  CredentialKeyringError,
} from '../connections/connection-crypto.service';
import type { AccessPolicy } from '../admin/access-policy';
import type { ConnectionsService } from '../connections/connections.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { WorkflowQueue } from '../queue/workflow.queue';
import type { ExecutorService } from '../workflow/executor.service';
import type { RunContextService } from '../workflow/run-context';
import type { RunsService } from '../workflow/runs.service';
import { StepRunnerService, type RunOutcome } from './step-runner.service';

const integrityMessage =
  'Stored credentials failed the integrity check; verify the configured keys before reconnecting the account';
const keyringMessage =
  'No decryption key is configured for key version 1; restore it in CONNECTION_KEYS_PREVIOUS';

function setup(error: Error) {
  const prisma = {
    runStep: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'step-1',
        runId: 'run-1',
        nodeId: 'post',
        seq: 1,
        iteration: 0,
        attempts: 0,
        inputs: {},
        status: 'pending',
        run: {
          id: 'run-1',
          versionId: 'version-1',
          workflowId: 'workflow-1',
          userId: 'user-1',
          status: 'running',
        },
      }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      findMany: jest.fn().mockResolvedValue([]),
    },
    workflowVersion: {
      findUniqueOrThrow: jest.fn().mockResolvedValue({
        definition: {
          trigger: { id: 'trigger' },
          nodes: [
            {
              id: 'post',
              type: 'action',
              appId: 'mastodon',
              actionKey: 'post_status',
              credentialId: 'connection-1',
              inputs: {},
            },
          ],
          links: [{ id: 'l1', from: 'trigger', to: 'post' }],
        },
      }),
    },
  };
  const contexts = { build: jest.fn().mockRejectedValue(error) };
  const executor = { runAction: jest.fn() };
  const access = { block: jest.fn().mockResolvedValue(null) };
  const connections = { markCredentialRejected: jest.fn() };
  const service = new StepRunnerService(
    access as unknown as AccessPolicy,
    prisma as unknown as PrismaService,
    contexts as unknown as RunContextService,
    executor as unknown as ExecutorService,
    {} as WorkflowQueue,
    {} as RunsService,
    connections as unknown as ConnectionsService,
    { get: () => undefined } as unknown as ConfigService,
  );
  const outcome: RunOutcome = {
    status: 'failed',
    runStatus: 'failed',
    continuations: 0,
  };
  const finish = jest
    .spyOn(
      service as unknown as {
        finish: (...args: unknown[]) => Promise<RunOutcome>;
      },
      'finish',
    )
    .mockResolvedValue(outcome);
  return { service, executor, connections, finish, outcome };
}

async function expectFatalWithoutRejection(
  error: Error,
  message: string,
): Promise<void> {
  const { service, executor, connections, finish, outcome } = setup(error);

  await expect(service.claim('step-1', 1)).resolves.toBe(outcome);

  expect(executor.runAction).not.toHaveBeenCalled();
  expect(connections.markCredentialRejected).not.toHaveBeenCalled();
  expect(finish).toHaveBeenCalledWith(
    expect.objectContaining({
      step: expect.objectContaining({ id: 'step-1' }),
    }),
    {
      status: 'failed',
      outputs: {},
      errorKind: 'fatal',
      errorMessage: message,
    },
    1,
  );
}

describe('StepRunnerService.claim with an unreadable credential', () => {
  it('fails the step as fatal for a tampered blob without rejecting the connection', async () => {
    await expectFatalWithoutRejection(
      new CredentialDecryptError(integrityMessage),
      integrityMessage,
    );
  });

  it('fails the step as fatal for a missing key without rejecting the connection', async () => {
    await expectFatalWithoutRejection(
      new CredentialKeyringError(keyringMessage),
      keyringMessage,
    );
  });
});
