import type { Prisma } from '../generated/prisma/client';

export type DeadLetterWriter = Pick<Prisma.TransactionClient, 'deadLetter'>;

export async function settleReplayedLetter(
  tx: DeadLetterWriter,
  replayRunId: string,
  nodeId: string,
): Promise<number> {
  const { count } = await tx.deadLetter.updateMany({
    where: { replayRunId, nodeId, status: 'replaying' },
    data: { status: 'replayed' },
  });
  return count;
}
