import { assertRunnable, validateDefinition } from './definition';

const valid = {
  trigger: {
    id: 'trigger',
    appId: 'mastodon',
    triggerKey: 'new_notification',
    credentialId: 'connection-1',
    inputs: {},
  },
  nodes: [
    {
      id: 'reply',
      type: 'action',
      appId: 'mastodon',
      actionKey: 'post_status',
      credentialId: 'connection-1',
      inputs: { status: 'hello' },
    },
  ],
  links: [{ id: 'link-1', from: 'trigger', to: 'reply' }],
};

describe('workflow definitions', () => {
  it('accepts a connected graph', () => {
    const definition = validateDefinition(valid);
    expect(definition.nodes).toHaveLength(1);
    expect(() => assertRunnable(definition)).not.toThrow();
  });

  it('rejects links to unknown nodes', () => {
    expect(() =>
      validateDefinition({
        ...valid,
        links: [{ id: 'link-1', from: 'trigger', to: 'missing' }],
      }),
    ).toThrow(/link/);
  });

  it('rejects duplicate node ids', () => {
    expect(() =>
      validateDefinition({
        ...valid,
        nodes: [valid.nodes[0], { ...valid.nodes[0] }],
      }),
    ).toThrow(/unique id/);
  });

  it('rejects unreachable nodes and uninstalled triggers', () => {
    expect(() =>
      assertRunnable(
        validateDefinition({
          ...valid,
          trigger: { ...valid.trigger, triggerKey: 'unknown' },
        }),
      ),
    ).toThrow(/not installed/);
    expect(() =>
      assertRunnable(
        validateDefinition({
          ...valid,
          links: [],
        }),
      ),
    ).toThrow(/not connected/);
  });
});

describe('nested conditions', () => {
  const action = (id: string) => ({
    id,
    type: 'action',
    appId: 'mastodon',
    actionKey: 'post_status',
    credentialId: 'connection-1',
    inputs: { status: 'hello' },
  });
  const filter = (id: string) => ({
    id,
    type: 'filter',
    conditions: [[{ left: 'trigger.type', op: 'eq', right: 'mention' }]],
  });
  const branch = (id: string) => ({
    id,
    type: 'branch',
    paths: [
      {
        name: 'yes',
        conditions: [[{ left: 'trigger.type', op: 'eq', right: 'mention' }]],
      },
      {
        name: 'no',
        conditions: [[{ left: 'trigger.type', op: 'neq', right: 'mention' }]],
      },
    ],
  });
  const base = (nodes: unknown[], links: unknown[]) => ({
    trigger: valid.trigger,
    nodes,
    links,
  });

  it('accepts chained flat conditions outside branch paths', () => {
    const definition = validateDefinition(
      base(
        [filter('f1'), branch('b1'), action('yes-node'), action('no-node')],
        [
          { id: 'l1', from: 'trigger', to: 'f1' },
          { id: 'l2', from: 'f1', to: 'b1' },
          { id: 'l3', from: 'b1', to: 'yes-node', fromPath: 'yes' },
          { id: 'l4', from: 'b1', to: 'no-node', fromPath: 'no' },
        ],
      ),
    );
    expect(definition.nodes).toHaveLength(4);
  });

  it('rejects a filter inside a branch path', () => {
    expect(() =>
      validateDefinition(
        base(
          [branch('b1'), filter('f2'), action('end')],
          [
            { id: 'l1', from: 'trigger', to: 'b1' },
            { id: 'l2', from: 'b1', to: 'f2', fromPath: 'yes' },
            { id: 'l3', from: 'f2', to: 'end' },
          ],
        ),
      ),
    ).toThrow(/nested inside branch b1/);
  });

  it('rejects a branch nested deeper inside a branch path', () => {
    expect(() =>
      validateDefinition(
        base(
          [branch('b1'), action('mid'), branch('b2'), action('end')],
          [
            { id: 'l1', from: 'trigger', to: 'b1' },
            { id: 'l2', from: 'b1', to: 'mid', fromPath: 'yes' },
            { id: 'l3', from: 'mid', to: 'b2' },
            { id: 'l4', from: 'b2', to: 'end', fromPath: 'yes' },
            { id: 'l5', from: 'b2', to: 'end', fromPath: 'no' },
          ],
        ),
      ),
    ).toThrow(/Node b2 is a condition nested inside branch b1/);
  });
});

describe('review nodes', () => {
  const reviewChain = (downstreamText: string) => ({
    trigger: valid.trigger,
    nodes: [
      {
        id: 'review-1',
        type: 'review',
        inputs: { value: '{{ trigger.type }}' },
      },
      {
        id: 'reply',
        type: 'action',
        appId: 'mastodon',
        actionKey: 'post_status',
        credentialId: 'connection-1',
        inputs: { status: downstreamText },
      },
    ],
    links: [
      { id: 'l1', from: 'trigger', to: 'review-1' },
      { id: 'l2', from: 'review-1', to: 'reply' },
    ],
  });

  it('accepts a downstream reference to the reviewed value', () => {
    expect(() =>
      validateDefinition(reviewChain('{{ review-1.value }}')),
    ).not.toThrow();
  });

  it('rejects undeclared keys on the review node output', () => {
    expect(() =>
      validateDefinition(reviewChain('{{ review-1.nope }}')),
    ).toThrow(/review-1\.nope/);
  });
});

describe('declared ordinary keys', () => {
  const chain = {
    trigger: valid.trigger,
    nodes: [
      { ...valid.nodes[0], id: 'first' },
      {
        ...valid.nodes[0],
        id: 'second',
        inputs: { status: '{{ first.id }}' },
      },
    ],
    links: [
      { id: 'link-1', from: 'trigger', to: 'first' },
      { id: 'link-2', from: 'first', to: 'second' },
    ],
  };

  it('accepts declared trigger and action outputs', () => {
    expect(() =>
      validateDefinition({
        ...chain,
        nodes: [
          {
            ...chain.nodes[0],
            inputs: { status: '{{ trigger.notificationId }}' },
          },
          chain.nodes[1],
        ],
      }),
    ).not.toThrow();
  });

  it('rejects undeclared keys on ordinary actions', () => {
    expect(() =>
      validateDefinition({
        ...chain,
        nodes: [
          chain.nodes[0],
          { ...chain.nodes[1], inputs: { status: '{{ first.total }}' } },
        ],
      }),
    ).toThrow(/first.total/);
    expect(() =>
      validateDefinition({
        ...chain,
        nodes: [
          { ...chain.nodes[0], inputs: { status: '{{ trigger.nope }}' } },
          chain.nodes[1],
        ],
      }),
    ).toThrow(/trigger.nope/);
  });

  it('rejects unknown and earlier-unavailable nodes', () => {
    expect(() =>
      validateDefinition({
        ...chain,
        nodes: [
          chain.nodes[0],
          { ...chain.nodes[1], inputs: { status: '{{ missing.id }}' } },
        ],
      }),
    ).toThrow(/unknown step missing/);
    expect(() =>
      validateDefinition({
        ...chain,
        nodes: [
          { ...chain.nodes[0], inputs: { status: '{{ second.id }}' } },
          chain.nodes[1],
        ],
      }),
    ).toThrow(/not available before first/);
  });
});

describe('retry configuration', () => {
  const withOnError = (onError: unknown) => ({
    ...valid,
    nodes: [{ ...valid.nodes[0], onError }],
  });

  it('accepts a bounded retry policy with growing delays', () => {
    const definition = validateDefinition(
      withOnError({
        strategy: 'retry',
        maxRetries: 4,
        baseDelayMs: 250,
        maxDelayMs: 5000,
        multiplier: 3,
      }),
    );
    expect(definition.nodes[0]).toMatchObject({
      onError: { strategy: 'retry', maxRetries: 4 },
    });
  });

  it('rejects unknown strategies and out-of-range settings', () => {
    expect(() =>
      validateDefinition(withOnError({ strategy: 'forever' })),
    ).toThrow(/strategy/);
    expect(() =>
      validateDefinition(withOnError({ strategy: 'retry', maxRetries: 50 })),
    ).toThrow(/maxRetries/);
    expect(() =>
      validateDefinition(
        withOnError({ strategy: 'retry', baseDelayMs: 'soon' }),
      ),
    ).toThrow(/must be a number/);
    expect(() =>
      validateDefinition(
        withOnError({
          strategy: 'retry',
          baseDelayMs: 5000,
          maxDelayMs: 1000,
        }),
      ),
    ).toThrow(/maxDelayMs/);
    expect(() =>
      validateDefinition(withOnError({ strategy: 'retry', retryOn: ['5xx'] })),
    ).toThrow(/unknown onError option/);
  });
});

describe('declared AI keys', () => {
  const aiDefinition = (consumer: Record<string, unknown>) => ({
    trigger: valid.trigger,
    nodes: [
      {
        id: 'extract_1',
        type: 'action',
        appId: 'ai',
        actionKey: 'extract',
        credentialId: 'connection-ai',
        inputs: {
          text: '{{ trigger.statusContent }}',
          fields: '[{"key":"invoiceNumber"},{"key":"amount","type":"number"}]',
        },
      },
      { id: 'use', ...consumer },
    ],
    links: [
      { id: 'link-1', from: 'trigger', to: 'extract_1' },
      { id: 'link-2', from: 'extract_1', to: 'use' },
    ],
  });

  const postStatus = (status: string) => ({
    type: 'action',
    appId: 'mastodon',
    actionKey: 'post_status',
    credentialId: 'connection-1',
    inputs: { status },
  });

  it('accepts references to declared keys and to meta', () => {
    expect(() =>
      validateDefinition(
        aiDefinition(
          postStatus(
            'Invoice {{ extract_1.invoiceNumber }} for {{ extract_1.amount }} ({{ extract_1.meta.cached }})',
          ),
        ),
      ),
    ).not.toThrow();
  });

  it('refuses an undeclared key in action inputs', () => {
    expect(() =>
      validateDefinition(aiDefinition(postStatus('{{ extract_1.total }}'))),
    ).toThrow(
      'Node extract_1 publishes invoiceNumber, amount, meta; "extract_1.total" used by use is not declared',
    );
  });

  it('refuses an undeclared key in filter, branch and loop paths', () => {
    expect(() =>
      validateDefinition(
        aiDefinition({
          type: 'filter',
          conditions: [[{ left: 'extract_1.total', op: 'exists' }]],
        }),
      ),
    ).toThrow(/extract_1.total/);
    expect(() =>
      validateDefinition(
        aiDefinition({
          type: 'branch',
          paths: [
            {
              name: 'big',
              conditions: [
                [
                  {
                    left: 'extract_1.amount',
                    op: 'gt',
                    right: '{{ extract_1.limit }}',
                  },
                ],
              ],
            },
          ],
        }),
      ),
    ).toThrow(/extract_1.limit/);
    expect(() =>
      validateDefinition(
        aiDefinition({ type: 'loop', items: 'extract_1.rows' }),
      ),
    ).toThrow(/extract_1.rows/);
  });

  it('checks the fixed keys of classify', () => {
    const definition = aiDefinition(postStatus('{{ classify_1.label }}'));
    definition.nodes[0] = {
      id: 'classify_1',
      type: 'action',
      appId: 'ai',
      actionKey: 'classify',
      credentialId: 'connection-ai',
      inputs: { text: 'x', categories: 'bug, question' } as never,
    };
    definition.links[0].to = 'classify_1';
    definition.links[1].from = 'classify_1';
    expect(() => validateDefinition(definition)).toThrow(
      'Node classify_1 publishes category, confidence, reason, meta; "classify_1.label" used by use is not declared',
    );
  });

  it('refuses a malformed declaration', () => {
    const definition = aiDefinition(postStatus('hi'));
    (definition.nodes[0] as { inputs: Record<string, unknown> }).inputs.fields =
      '[{"key":"meta"}]';
    expect(() => validateDefinition(definition)).toThrow(
      /Node extract_1 declares invalid outputs: "meta" is reserved/,
    );
  });

  it('checks workflows without AI nodes too', () => {
    expect(() =>
      validateDefinition({
        ...valid,
        nodes: [
          { ...valid.nodes[0], inputs: { status: '{{ reply.anything }}' } },
        ],
      }),
    ).toThrow(/reply.anything/);
  });
});
