import {
  PlanEgressService,
  assertPlanUrls,
  assertSafePlanUrl,
} from './plan-egress';
import type { ActionPlan } from '../workflow/action-plan';

const plan = (url: string): ActionPlan => ({
  calls: [{ id: 'call', method: 'GET', url }],
});

describe('plan URL validation', () => {
  const original = process.env.ALLOW_PRIVATE_EGRESS;

  beforeEach(() => {
    delete process.env.ALLOW_PRIVATE_EGRESS;
  });

  afterAll(() => {
    if (original === undefined) delete process.env.ALLOW_PRIVATE_EGRESS;
    else process.env.ALLOW_PRIVATE_EGRESS = original;
  });

  it('accepts a public https URL', () => {
    expect(assertSafePlanUrl('https://mastodon.social/api/v1/statuses')).toBe(
      'https://mastodon.social/api/v1/statuses',
    );
  });

  it.each([
    'https://127.0.0.1/admin',
    'https://10.0.0.1/internal',
    'https://172.16.0.1/internal',
    'https://192.168.1.1/internal',
    'https://0.0.0.0/internal',
    'https://169.254.169.254/latest/meta-data',
    'https://[::1]/admin',
    'https://[fd00::1]/admin',
    'https://localhost:8080/admin',
    'https://service.local/admin',
    'http://mastodon.social/api',
  ])('rejects %s', (url) => {
    expect(() => assertPlanUrls(plan(url))).toThrow();
  });

  it('rejects a template in the host', () => {
    expect(() =>
      assertPlanUrls(plan('https://{{ trigger.host }}/admin')),
    ).toThrow('must not put a value in the host');
  });

  it('accepts a template in the path', () => {
    expect(() =>
      assertPlanUrls(plan('https://example.com/items/{{ trigger.id }}')),
    ).not.toThrow();
  });

  it('validates every call in a plan', () => {
    expect(() =>
      assertPlanUrls({
        calls: [
          { id: 'ok', method: 'GET', url: 'https://example.com/a' },
          { id: 'bad', method: 'GET', url: 'https://127.0.0.1/b' },
        ],
      }),
    ).toThrow();
  });
});

describe('PlanEgressService', () => {
  const original = process.env.ALLOW_PRIVATE_EGRESS;

  beforeEach(() => {
    delete process.env.ALLOW_PRIVATE_EGRESS;
  });

  afterAll(() => {
    if (original === undefined) delete process.env.ALLOW_PRIVATE_EGRESS;
    else process.env.ALLOW_PRIVATE_EGRESS = original;
  });

  it('records a rejected plan before throwing', async () => {
    const create = jest.fn().mockResolvedValue({});
    const service = new PlanEgressService({ auditLog: { create } } as never);

    await expect(
      service.assertPlan(plan('https://127.0.0.1/admin'), {
        targetType: 'run_step',
        targetId: 'step-1',
      }),
    ).rejects.toThrow();

    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'security.ssrf.blocked',
        targetType: 'run_step',
        targetId: 'step-1',
      }),
    });
  });

  it('does not record an allowed plan', async () => {
    const create = jest.fn().mockResolvedValue({});
    const service = new PlanEgressService({ auditLog: { create } } as never);

    await service.assertPlan(plan('https://example.com/a'), {
      targetType: 'workflow_trigger',
      targetId: 'trigger-1',
    });

    expect(create).not.toHaveBeenCalled();
  });
});
