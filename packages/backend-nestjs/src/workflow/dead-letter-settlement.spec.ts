import {
  settleReplayedLetter,
  type DeadLetterWriter,
} from './dead-letter-settlement';

describe('settleReplayedLetter', () => {
  it('marks the letter being replayed by this run and node as replayed', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const tx = { deadLetter: { updateMany } } as unknown as DeadLetterWriter;

    await expect(settleReplayedLetter(tx, 'replay-run', 'a1')).resolves.toBe(1);
    expect(updateMany).toHaveBeenCalledWith({
      where: { replayRunId: 'replay-run', nodeId: 'a1', status: 'replaying' },
      data: { status: 'replayed' },
    });
  });

  it('is a no-op for a run that is not a replay', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 0 });
    const tx = { deadLetter: { updateMany } } as unknown as DeadLetterWriter;

    await expect(settleReplayedLetter(tx, 'normal-run', 'a1')).resolves.toBe(0);
  });
});
