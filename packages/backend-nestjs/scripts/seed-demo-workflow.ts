/**
 * Seeds the final defence demo workflow through the public API.
 *
 *   pnpm --filter backend-nestjs run seed:demo
 *
 * Env:
 *   API_URL=http://localhost:8080
 *   DEMO_EMAIL=demo@example.com            Optional; generated when unset
 *   DEMO_PASSWORD=demo-password-123        Password for the demo account
 *   DEMO_CLEAN=1                           Delete the demo user at the end
 *
 * Needs the API and runner running. All four reactions use the deterministic
 * offline AI model, so no provider credentials or network access are needed.
 */
const API = (process.env.API_URL ?? 'http://localhost:8080').replace(/\/$/, '');
const EMAIL = process.env.DEMO_EMAIL ?? `demo-${Date.now()}@example.com`;
const USERNAME = `demo${Date.now()}`;
const PASSWORD = process.env.DEMO_PASSWORD ?? 'demo-password-123';

async function call<T>(path: string, token?: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(init.headers ?? {}),
    },
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${init.method ?? 'GET'} ${path} -> ${response.status}: ${text}`);
  return text ? (JSON.parse(text) as T) : (undefined as T);
}

const nodes: Array<Record<string, unknown>> = [
    {
      id: 'classify_1',
      name: 'Classify the report',
      type: 'action',
      appId: 'ai',
      actionKey: 'classify',
      inputs: {
        text: 'Bug: the builder crashes at {{ trigger.fired_at }} when a second node is dropped.',
        categories: 'bug, question, praise, spam',
        instructions:
          'Sort the message into one category. Signal words:\n- bug: crashes, broken, error\n- question: how, why\n- praise: thanks, great\n- spam: promotion, offer',
      },
    },
    {
      id: 'filter',
      name: 'Only confident results',
      type: 'filter',
      conditions: [[{ left: 'classify_1.confidence', op: 'gt', right: '0.5' }]],
    },
    {
      id: 'extract_2',
      name: 'Extract the summary',
      type: 'action',
      appId: 'ai',
      actionKey: 'extract',
      inputs: {
        text: 'category: {{ classify_1.category }}\nsummary: builder crash\nseverity: high',
        fields: '[{"key":"category","type":"string"},{"key":"summary","type":"string"},{"key":"severity","type":"string"}]',
      },
    },
    {
      id: 'classify_3',
      name: 'Confirm the severity',
      type: 'action',
      appId: 'ai',
      actionKey: 'classify',
      inputs: {
        text: 'Severity {{ extract_2.severity }} for {{ extract_2.category }} reported at {{ trigger.fired_at }}.',
        categories: 'low, high',
        instructions: 'Signal words:\n- low: minor, cosmetic\n- high: crash, high',
      },
    },
    {
      id: 'extract_4',
      name: 'Publish the final record',
      type: 'action',
      appId: 'ai',
      actionKey: 'extract',
      inputs: {
        text: 'outcome: {{ classify_3.category }}\norigin: {{ classify_1.reason }}\nsummary: {{ extract_2.summary }}',
        fields: '[{"key":"outcome","type":"string"},{"key":"origin","type":"string"},{"key":"summary","type":"string"}]',
      },
    },
];

const definition = {
  trigger: {
    id: 'trigger',
    appId: 'timer',
    triggerKey: 'every_interval',
    inputs: { interval_minutes: 5 },
  },
  nodes,
  links: [
    { id: 'l1', from: 'trigger', to: 'classify_1' },
    { id: 'l2', from: 'classify_1', to: 'filter' },
    { id: 'l3', from: 'filter', to: 'extract_2' },
    { id: 'l4', from: 'extract_2', to: 'classify_3' },
    { id: 'l5', from: 'classify_3', to: 'extract_4' },
  ],
};

async function main() {
  await call('/auth/sign-up', undefined, {
    method: 'POST',
    body: JSON.stringify({ username: USERNAME, email: EMAIL, password: PASSWORD }),
  });
  const auth = await call<{ accessToken: string }>('/auth/sign-in', undefined, {
    method: 'POST',
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  const token = auth.accessToken;

  const connection = await call<{ id: string }>('/connections', token, {
    method: 'POST',
    body: JSON.stringify({
      appId: 'ai',
      credentials: { provider: 'deterministic', apiKey: 'offline-demo-key' },
    }),
  });
  for (const node of definition.nodes) {
    if (node.type === 'action') node.credentialId = connection.id;
  }

  const workflow = await call<{ id: string }>('/workflows', token, {
    method: 'POST',
    body: JSON.stringify({
      name: 'Final demo - four reactions and condition',
      description: 'Deterministic AREA: timer trigger, condition and four reactions with data passing.',
    }),
  });
  await call(`/workflows/${workflow.id}`, token, {
    method: 'PUT',
    body: JSON.stringify({
      name: 'Final demo - four reactions and condition',
      description: 'Deterministic AREA: timer trigger, condition and four reactions with data passing.',
      definition,
    }),
  });
  await call(`/workflows/${workflow.id}/enable`, token, { method: 'POST' });
  const { runId } = await call<{ runId: string }>(`/workflows/${workflow.id}/run`, token, {
    method: 'POST',
  });

  for (let i = 0; i < 60; i += 1) {
    const run = await call<{
      status: string;
      errorKind: string | null;
      errorMessage: string | null;
      steps: Array<{ nodeId: string; status: string; outputs: unknown }>;
    }>(`/runs/${runId}`, token);
    if (['succeeded', 'failed', 'cancelled'].includes(run.status)) {
      console.log(`demo user: ${EMAIL} / ${PASSWORD}`);
      console.log(`workflow: ${workflow.id}`);
      console.log(`run: ${runId} status=${run.status}`);
      if (run.errorMessage) console.log(`error: ${run.errorKind} ${run.errorMessage}`);
      for (const step of run.steps) {
        console.log(`  step ${step.nodeId}: ${step.status}`);
        if (step.nodeId === 'extract_4' && step.outputs) {
          console.log(`  final outputs: ${JSON.stringify(step.outputs)}`);
        }
      }
      if (run.status !== 'succeeded') process.exitCode = 1;
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error('run did not finish within 30s');
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
