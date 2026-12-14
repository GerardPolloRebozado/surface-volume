import { UserStatus } from '../generated/prisma/client.js';

export function isSuspended(user: { status: UserStatus }): boolean {
  return user.status === UserStatus.suspended;
}

export function suspensionMessage(user: {
  suspensionReason: string | null;
}): string {
  return user.suspensionReason
    ? `This account is suspended. Reason: ${user.suspensionReason}`
    : 'This account is suspended.';
}
