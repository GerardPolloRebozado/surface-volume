import {
  RECORD_FORMAT,
  type EvalAnswer,
  type EvalRecord,
  type EvalSide,
} from './evaluate';
import { computeMetrics, INVALID, type Metrics } from './metrics';

export interface SideScore {
  passes: Metrics[];
  pooled: Metrics;
}

export interface RecordScore {
  control: SideScore;
  live?: SideScore;
}

export class EvalRecordError extends Error {}

function scoreSide(record: EvalRecord, side: EvalSide): SideScore {
  const expected = new Map(
    record.cases.map((item) => [item.id, item.expected]),
  );
  const pairs = (answers: EvalAnswer[]) =>
    answers.map((answer) => {
      const label = expected.get(answer.caseId);
      if (label === undefined) {
        throw new EvalRecordError(`Answer for unknown case "${answer.caseId}"`);
      }
      return { expected: label, predicted: answer.category };
    });
  return {
    passes: side.passes.map((answers) =>
      computeMetrics(record.categories, pairs(answers)),
    ),
    pooled: computeMetrics(record.categories, side.passes.flatMap(pairs)),
  };
}

export function scoreRecord(record: EvalRecord): RecordScore {
  return {
    control: scoreSide(record, record.control),
    ...(record.live ? { live: scoreSide(record, record.live) } : {}),
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSide(value: unknown): value is EvalSide {
  return (
    isObject(value) &&
    isObject(value.target) &&
    typeof value.target.provider === 'string' &&
    typeof value.target.model === 'string' &&
    Array.isArray(value.passes) &&
    value.passes.length > 0 &&
    value.passes.every(
      (pass) =>
        Array.isArray(pass) &&
        pass.every(
          (answer) =>
            isObject(answer) &&
            typeof answer.caseId === 'string' &&
            typeof answer.category === 'string',
        ),
    )
  );
}

export function parseRecord(source: string): EvalRecord {
  let raw: unknown;
  try {
    raw = JSON.parse(source);
  } catch {
    throw new EvalRecordError('The record is not valid JSON');
  }
  if (!isObject(raw) || raw.format !== RECORD_FORMAT) {
    throw new EvalRecordError(
      `The record is not in the ${RECORD_FORMAT} format`,
    );
  }
  const valid =
    typeof raw.date === 'string' &&
    isObject(raw.dataset) &&
    isObject(raw.dataset.labels) &&
    Array.isArray(raw.categories) &&
    Array.isArray(raw.cases) &&
    isObject(raw.promptVersion) &&
    isSide(raw.control) &&
    (raw.live === undefined || isSide(raw.live));
  if (!valid) throw new EvalRecordError('The record is incomplete');
  return raw as unknown as EvalRecord;
}

const fixed = (value: number) => value.toFixed(3);
const percent = (value: number) => `${(value * 100).toFixed(1)}%`;

function table(rows: string[][]): string[] {
  return rows.map((row) => `| ${row.join(' | ')} |`);
}

function spread(passes: Metrics[]): string {
  const values = passes.map((item) => item.macroF1);
  if (values.length === 1) return fixed(values[0]);
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  return `${fixed(Math.min(...values))} / ${fixed(mean)} / ${fixed(Math.max(...values))}`;
}

function summaryRow(side: EvalSide, score: SideScore): string[] {
  const { pooled } = score;
  return [
    `${side.target.provider} — \`${side.target.model}\``,
    String(score.passes.length),
    spread(score.passes),
    `${pooled.correct}/${pooled.total} (${percent(pooled.accuracy)})`,
    String(pooled.invalid),
  ];
}

function perClass(
  title: string,
  categories: string[],
  score: SideScore,
  passes: number,
): string[] {
  const columns = [...categories, INVALID];
  return [
    `### ${title}`,
    '',
    ...table([
      ['category', 'support', 'precision', 'recall', 'F1'],
      ['---', '---:', '---:', '---:', '---:'],
      ...score.pooled.perClass.map((item) => [
        item.category,
        String(item.support),
        fixed(item.precision),
        fixed(item.recall),
        fixed(item.f1),
      ]),
    ]),
    '',
    `Confusion matrix (rows: label, columns: answer${passes > 1 ? `, summed over ${passes} passes` : ''}):`,
    '',
    ...table([
      ['label \\ answer', ...columns],
      ['---', ...columns.map(() => '---:')],
      ...categories.map((label) => [
        label,
        ...columns.map((answer) =>
          String(score.pooled.confusion[label][answer]),
        ),
      ]),
    ]),
    '',
  ];
}

function shown(answer: EvalAnswer | undefined, expected: string): string {
  if (!answer) return '—';
  if (answer.error) return `**${INVALID}** ✗`;
  return answer.category === expected
    ? answer.category
    : `**${answer.category || INVALID}** ✗`;
}

export function formatReport(record: EvalRecord): string {
  const score = scoreRecord(record);
  const { labels } = record.dataset;
  const live = record.live;
  const title = live
    ? `${live.target.provider} ${live.target.model}`
    : 'deterministic control only';
  const lines = [
    `# AI evaluation: ${record.promptVersion.id} — ${title}`,
    '',
    `- Date: ${record.date}`,
    `- Use case: \`ai.classify\` routing support messages into ${record.categories.map((item) => `\`${item}\``).join(', ')}`,
    live
      ? `- Model evaluated: **${live.target.provider} \`${live.target.model}\`**, ${live.passes.length} pass(es)`
      : '- Model evaluated: none (no `--provider`); deterministic control only',
    `- Control: ${record.control.target.provider} \`${record.control.target.model}\`, same cases, same prompt`,
    `- Prompt: ${record.promptVersion.id} (${record.promptVersion.date}): ${record.promptVersion.changelog}`,
    `- Dataset: \`${record.dataset.path}\` (${record.cases.length} cases, sha256 \`${record.dataset.sha256.slice(0, 16)}\`)`,
    `- Labels: by ${labels.labelledBy} on ${labels.date}. ${labels.method}`,
    '- Metric: **macro-F1**, the mean of the per-category F1 scores. An error or an answer outside the categories counts as wrong.',
    '',
    '## Summary',
    '',
    ...table([
      [
        'implementation',
        'passes',
        'macro-F1 (min / mean / max)',
        'accuracy (all passes)',
        'invalid',
      ],
      ['---', '---:', '---:', '---:', '---:'],
      ...(live && score.live ? [summaryRow(live, score.live)] : []),
      summaryRow(record.control, score.control),
    ]),
    '',
    '## Per category',
    '',
    ...(live && score.live
      ? perClass(
          live.target.model,
          record.categories,
          score.live,
          live.passes.length,
        )
      : []),
    ...perClass('Deterministic control', record.categories, score.control, 1),
    '## Per case',
    '',
    ...table([
      [
        'case',
        'label',
        ...(live ? live.passes.map((_, index) => `live #${index + 1}`) : []),
        'control',
        'text',
      ],
      [
        '---',
        '---',
        ...(live ? live.passes.map(() => '---') : []),
        '---',
        '---',
      ],
      ...record.cases.map((item) => {
        const find = (answers: EvalAnswer[]) =>
          answers.find((answer) => answer.caseId === item.id);
        return [
          item.id,
          item.doubt ? `${item.expected} (doubt)` : item.expected,
          ...(live
            ? live.passes.map((answers) => shown(find(answers), item.expected))
            : []),
          shown(find(record.control.passes[0]), item.expected),
          item.text.replace(/\|/g, '\\|'),
        ];
      }),
    ]),
    '',
  ];
  const errors = live
    ? live.passes.flatMap((answers, pass) =>
        answers
          .filter((answer) => answer.error)
          .map(
            (answer) =>
              `- live #${pass + 1}, ${answer.caseId}: ${answer.error}`,
          ),
      )
    : [];
  if (errors.length > 0) lines.push('## Errors', '', ...errors, '');
  return lines.join('\n');
}
