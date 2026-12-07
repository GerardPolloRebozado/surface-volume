import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export type AccessBlockCode =
  | 'user_suspended'
  | 'app_disabled'
  | 'connection_disabled';

export interface AccessBlock {
  code: AccessBlockCode;
  message: string;
}

export interface AccessSubject {
  userId: string;
  appId?: string;
  connectionId?: string | null;
}

const MESSAGES: Record<AccessBlockCode, string> = {
  user_suspended: 'Blocked by administrator: account suspended',
  app_disabled: 'Blocked by administrator: app disabled',
  connection_disabled: 'Blocked by administrator: connection disabled',
};

@Injectable()
export class AccessPolicy {
  constructor(private readonly prisma: PrismaService) {}

  async block(subject: AccessSubject): Promise<AccessBlock | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: subject.userId },
      select: { status: true },
    });
    if (user?.status === 'suspended') {
      return blockOf('user_suspended');
    }

    if (subject.appId) {
      const disabled = await this.prisma.disabledApp.findUnique({
        where: { appId: subject.appId },
        select: { appId: true },
      });
      if (disabled) {
        return blockOf('app_disabled');
      }
    }

    if (subject.connectionId) {
      const connection = await this.prisma.connection.findUnique({
        where: { id: subject.connectionId },
        select: { disabledByAdminAt: true },
      });
      if (connection?.disabledByAdminAt) {
        return blockOf('connection_disabled');
      }
    }

    return null;
  }
}

function blockOf(code: AccessBlockCode): AccessBlock {
  return { code, message: MESSAGES[code] };
}
