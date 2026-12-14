import {
  checkOutput,
  parseCategories,
  parseDeclaredFields,
  ShapeError,
  toJsonSchema,
  toOutputFields,
} from './ai.shape';

describe('AI declared shapes', () => {
  it('reads fields from the JSON string the builder saves', () => {
    expect(
      parseDeclaredFields(
        '[{"key":"amount","type":"number","description":"Total"},{"key":"tags","type":"list"}]',
      ),
    ).toEqual([
      { key: 'amount', type: 'number', description: 'Total' },
      { key: 'tags', type: 'list', description: undefined },
    ]);
  });

  it('rejects reserved, duplicate, badly named and badly typed fields', () => {
    expect(() => parseDeclaredFields([{ key: 'meta' }])).toThrow(/reserved/);
    expect(() => parseDeclaredFields([{ key: 'a' }, { key: 'a' }])).toThrow(
      /unique/,
    );
    expect(() => parseDeclaredFields([{ key: 'Total' }])).toThrow(/lowercase/);
    expect(() => parseDeclaredFields([{ key: 'total', type: 'date' }])).toThrow(
      /use string, number, boolean or list/,
    );
    expect(() => parseDeclaredFields('{{ trigger.fields }}')).toThrow(
      ShapeError,
    );
  });

  it('accepts categories as JSON or as a comma-separated list', () => {
    expect(parseCategories('["bug","question"]')).toEqual(['bug', 'question']);
    expect(parseCategories('bug, question ,spam')).toEqual([
      'bug',
      'question',
      'spam',
    ]);
    expect(() => parseCategories('bug, bug')).toThrow(/unique/);
  });

  it('builds a closed JSON schema with every declared key required', () => {
    expect(
      toJsonSchema([
        { key: 'category', type: 'string', choices: ['a', 'b'] },
        { key: 'tags', type: 'list' },
      ]),
    ).toEqual({
      type: 'object',
      properties: {
        category: { type: 'string', enum: ['a', 'b'] },
        tags: { type: 'array', items: { type: 'string' } },
      },
      required: ['category', 'tags'],
      additionalProperties: false,
    });
  });

  it('keeps only declared keys and refuses a wrong type', () => {
    const fields = parseDeclaredFields([{ key: 'amount', type: 'number' }]);
    expect(checkOutput(fields, { amount: 12, extra: 'x' })).toEqual({
      amount: 12,
    });
    expect(() => checkOutput(fields, { amount: '12' })).toThrow(
      'Model output did not match the declared shape: amount must be a number',
    );
    expect(() =>
      checkOutput([{ key: 'category', type: 'string', choices: ['a'] }], {
        category: 'z',
      }),
    ).toThrow(/category must be one of a/);
  });

  it('publishes the declared keys plus meta', () => {
    expect(
      toOutputFields([{ key: 'amount', type: 'number' }]).map((f) => f.key),
    ).toEqual(['amount', 'meta']);
  });
});
