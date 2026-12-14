import { readAiConfig } from '../ai.config';
import { buildRequest, type AiTask } from '../ai.request';
import { classifyTask } from '../actions/classify';
import { extractTask } from '../actions/extract';
import { DeterministicModel } from './deterministic.model';

const config = readAiConfig({});

function call(task: AiTask) {
  return { task, request: buildRequest(task, config), timeoutMs: 1000 };
}

describe('DeterministicModel', () => {
  const model = new DeterministicModel();

  it('classifies by category word and repeats itself exactly', async () => {
    const task = classifyTask({
      text: 'Login fails with a bug since yesterday',
      categories: 'question, bug, praise',
    });
    const first = await model.complete(call(task));
    const second = await model.complete(call(task));
    expect(first.output).toEqual({
      category: 'bug',
      confidence: 0.9,
      reason: 'The text mentions "bug".',
    });
    expect(second).toEqual(first);
  });

  it('falls back to a hash-chosen category that is stable', async () => {
    const task = classifyTask({
      text: 'Nothing relevant here',
      categories: 'question, bug, praise',
    });
    const first = await model.complete(call(task));
    expect(['question', 'bug', 'praise']).toContain(first.output.category);
    expect(first.output.confidence).toBe(0.5);
    expect(await model.complete(call(task))).toEqual(first);
  });

  it('extracts labelled values with their declared types', async () => {
    const task = extractTask({
      text: 'Invoice number: INV-2041\nAmount: €129.50\nPaid: yes\nTags: urgent, eu',
      fields:
        '[{"key":"invoiceNumber"},{"key":"amount","type":"number"},{"key":"paid","type":"boolean"},{"key":"tags","type":"list"},{"key":"dueDate"}]',
    });
    const response = await model.complete(call(task));
    expect(response.output).toEqual({
      invoiceNumber: 'INV-2041',
      amount: 129.5,
      paid: true,
      tags: ['urgent', 'eu'],
      dueDate: '',
    });
    expect(response.inputTokens).toBeGreaterThan(0);
  });

  it('never touches the network', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch');
    await model.complete(
      call(classifyTask({ text: 'a bug', categories: 'bug, question' })),
    );
    await model.verify();
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});
