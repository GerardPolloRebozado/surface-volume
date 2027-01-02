export const INVALID = '(invalid)';

export interface Prediction {
  expected: string;
  predicted: string;
}

export interface ClassMetrics {
  category: string;
  precision: number;
  recall: number;
  f1: number;
  support: number;
}

export interface Metrics {
  total: number;
  correct: number;
  invalid: number;
  accuracy: number;
  macroF1: number;
  perClass: ClassMetrics[];
  confusion: Record<string, Record<string, number>>;
}

function ratio(numerator: number, denominator: number): number {
  return denominator === 0 ? 0 : numerator / denominator;
}

export function computeMetrics(
  categories: string[],
  predictions: Prediction[],
): Metrics {
  const columns = [...categories, INVALID];
  const confusion: Record<string, Record<string, number>> = Object.fromEntries(
    categories.map((expected) => [
      expected,
      Object.fromEntries(columns.map((predicted) => [predicted, 0])),
    ]),
  );
  let correct = 0;
  let invalid = 0;
  for (const { expected, predicted } of predictions) {
    if (!categories.includes(expected)) {
      throw new Error(`"${expected}" is not one of the categories`);
    }
    const column = categories.includes(predicted) ? predicted : INVALID;
    confusion[expected][column] += 1;
    if (column === INVALID) invalid += 1;
    if (column === expected) correct += 1;
  }
  const perClass = categories.map((category): ClassMetrics => {
    const truePositives = confusion[category][category];
    const predictedAs = categories.reduce(
      (sum, expected) => sum + confusion[expected][category],
      0,
    );
    const support = columns.reduce(
      (sum, predicted) => sum + confusion[category][predicted],
      0,
    );
    const precision = ratio(truePositives, predictedAs);
    const recall = ratio(truePositives, support);
    return {
      category,
      precision,
      recall,
      f1: ratio(2 * precision * recall, precision + recall),
      support,
    };
  });
  return {
    total: predictions.length,
    correct,
    invalid,
    accuracy: ratio(correct, predictions.length),
    macroF1: ratio(
      perClass.reduce((sum, item) => sum + item.f1, 0),
      perClass.length,
    ),
    perClass,
    confusion,
  };
}
