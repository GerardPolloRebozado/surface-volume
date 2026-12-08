import { UserStatus } from '../generated/prisma/client.js';
import { isSuspended, suspensionMessage } from './user-access.js';

describe('isSuspended', () => {
  it('is true only for suspended users', () => {
    expect(isSuspended({ status: UserStatus.suspended })).toBe(true);
    expect(isSuspended({ status: UserStatus.active })).toBe(false);
    expect(isSuspended({ status: UserStatus.pending })).toBe(false);
  });
});

describe('suspensionMessage', () => {
  it('shows the reason the administrator gave', () => {
    expect(suspensionMessage({ suspensionReason: 'Spam in workflows' })).toBe(
      'This account is suspended. Reason: Spam in workflows',
    );
  });

  it('falls back to a plain message when no reason is stored', () => {
    expect(suspensionMessage({ suspensionReason: null })).toBe(
      'This account is suspended.',
    );
  });
});
