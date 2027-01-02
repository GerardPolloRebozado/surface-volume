import { computeMetrics, INVALID } from './metrics';

describe('computeMetrics', () => {
  it('matches a hand-computed confusion matrix', () => {
    const metrics = computeMetrics(
      ['a', 'b'],
      [
        { expected: 'a', predicted: 'a' },
        { expected: 'a', predicted: 'a' },
        { expected: 'a', predicted: 'b' },
        { expected: 'b', predicted: 'b' },
        { expected: 'b', predicted: 'x' },
      ],
    );
    expect(metrics.confusion).toEqual({
      a: { a: 2, b: 1, [INVALID]: 0 },
      b: { a: 0, b: 1, [INVALID]: 1 },
    });
    expect(metrics.perClass).toEqual([
      { category: 'a', precision: 1, recall: 2 / 3, f1: 0.8, support: 3 },
      { category: 'b', precision: 0.5, recall: 0.5, f1: 0.5, support: 2 },
    ]);
    expect(metrics.macroF1).toBeCloseTo(0.65, 10);
    expect(metrics.accuracy).toBe(3 / 5);
    expect(metrics.correct).toBe(3);
    expect(metrics.invalid).toBe(1);
  });

  it('scores a majority-class answerer low even when its accuracy is high', () => {
    const predictions = [
      ...Array.from({ length: 9 }, () => ({ expected: 'a', predicted: 'a' })),
      { expected: 'b', predicted: 'a' },
    ];
    const metrics = computeMetrics(['a', 'b'], predictions);
    expect(metrics.accuracy).toBe(0.9);
    expect(metrics.macroF1).toBeCloseTo((2 * 0.9) / 1.9 / 2, 10);
    expect(metrics.macroF1).toBeLessThan(0.5);
  });

  it('counts an empty or off-label answer as wrong, never as a category', () => {
    const metrics = computeMetrics(
      ['a', 'b'],
      [
        { expected: 'a', predicted: '' },
        { expected: 'b', predicted: 'B' },
      ],
    );
    expect(metrics.correct).toBe(0);
    expect(metrics.invalid).toBe(2);
    expect(metrics.macroF1).toBe(0);
  });

  it('refuses a label that is not a category', () => {
    expect(() =>
      computeMetrics(['a'], [{ expected: 'z', predicted: 'a' }]),
    ).toThrow('"z" is not one of the categories');
  });
});
