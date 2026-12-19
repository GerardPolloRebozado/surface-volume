import {
  CredentialDecryptError,
  CredentialKeyringError,
} from '../connections/connection-crypto.service';
import { TriggersService } from './triggers.service';

const keyringMessage =
  'No decryption key is configured for key version 1; restore it in CONNECTION_KEYS_PREVIOUS';

function setup(error: Error) {
  const trigger = {
    id: 'trigger-1',
    workflowId: 'workflow-1',
    versionId: 'version-1',
    appId: 'gmail',
    triggerKey: 'new_starred_email',
    connectionId: 'connection-1',
    inputs: {},
    enabled: true,
    cron: null,
    intervalSec: 60,
    timezone: null,
    consecutiveFailures: 0,
    workflow: { userId: 'user-1' },
  };
  const prisma = {
    workflowTrigger: {
      findUnique: jest.fn().mockResolvedValue(trigger),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      update: jest.fn().mockResolvedValue(trigger),
    },
  };
  const access = { block: jest.fn().mockResolvedValue(null) };
  const contexts = { build: jest.fn().mockRejectedValue(error) };
  const queue = { enqueuePoll: jest.fn() };
  const service = new TriggersService(
    access as never,
    prisma as never,
    contexts as never,
    {} as never,
    queue as never,
    {} as never,
  );
  return { service, prisma, access, contexts, queue };
}

describe('TriggersService with an unreadable credential', () => {
  const cases = [
    ['a missing key', new CredentialKeyringError(keyringMessage)],
    [
      'a tampered blob',
      new CredentialDecryptError(
        'Stored credentials failed the integrity check; verify the configured keys before reconnecting the account',
      ),
    ],
  ] as const;

  it.each(cases)(
    'backs off for %s without disabling the trigger',
    async (_, error) => {
      const { service, prisma, access, contexts, queue } = setup(error);

      const result = await service.claim('trigger-1', new Date().toISOString());

      expect(result).toEqual({ events: 0, nextRunAt: expect.any(String) });
      expect(access.block).toHaveBeenCalled();
      expect(contexts.build).toHaveBeenCalled();
      expect(prisma.workflowTrigger.update).toHaveBeenCalledWith({
        where: { id: 'trigger-1' },
        data: expect.objectContaining({
          consecutiveFailures: { increment: 1 },
          lastError: error.message,
          leaseUntil: null,
          leaseOwner: null,
        }),
      });
      expect(prisma.workflowTrigger.update).not.toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ enabled: false }),
        }),
      );
      expect(queue.enqueuePoll).toHaveBeenCalled();
    },
  );
});
