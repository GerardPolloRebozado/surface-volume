import type { PrismaService } from '../prisma/prisma.service';
import type { ActionPlan } from '../workflow/action-plan';
import { assertSafeBaseUrl } from './egress';

export class UnsafePlanUrlError extends Error {}

const TEMPLATE = /\{\{\s*[\w.\[\]*]+\s*\}\}/g;
const HOST_TEMPLATE = /^[a-z][a-z0-9+.-]*:\/\/[^/]*\{\{/i;

export function assertSafePlanUrl(value: string): string {
  if (HOST_TEMPLATE.test(value)) {
    throw new UnsafePlanUrlError('A plan URL must not put a value in the host');
  }

  const concrete = value.replace(TEMPLATE, 'placeholder');
  try {
    return assertSafeBaseUrl(concrete);
  } catch (error) {
    throw new UnsafePlanUrlError((error as Error).message);
  }
}

export function assertPlanUrls(plan: ActionPlan): void {
  for (const call of plan.calls) assertSafePlanUrl(call.url);
}

function safeTarget(value: string): string {
  try {
    const url = new URL(value.replace(TEMPLATE, 'placeholder'));
    return `${url.host}${url.pathname}`;
  } catch {
    return '<invalid-url>';
  }
}

export interface PlanEgressContext {
  targetType: string;
  targetId: string;
}

export class PlanEgressService {
  constructor(private readonly prisma: PrismaService) {}

  async assertPlan(
    plan: ActionPlan,
    context: PlanEgressContext,
  ): Promise<void> {
    try {
      assertPlanUrls(plan);
    } catch (error) {
      await this.prisma.auditLog.create({
        data: {
          actorType: 'system',
          action: 'security.ssrf.blocked',
          targetType: context.targetType,
          targetId: context.targetId,
          metadata: {
            reason: (error as Error).message,
            targets: plan.calls.map((call) => safeTarget(call.url)),
          },
        },
      });
      throw error;
    }
  }
}
