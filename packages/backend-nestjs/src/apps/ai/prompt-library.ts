import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ActionError } from '../../workflow/actions.types';
import type { AiTask, AiTaskKind } from './ai.request';
import { toJsonSchema } from './ai.shape';

export interface PromptVersion {
  id: string;
  task: AiTaskKind;
  version: number;
  date: string;
  changelog: string;
  system: string;
  prompt: string;
  schemaFallback: string;
}

export interface RenderedPrompt {
  promptVersion: string;
  system: string;
  prompt: string;
  schemaInstruction: string;
}

export class PromptFileError extends Error {}

const TASKS: readonly AiTaskKind[] = ['classify', 'extract'];
const FRONT_MATTER_KEYS = ['id', 'task', 'date', 'changelog'] as const;
const SECTIONS = ['system', 'prompt', 'schema fallback'] as const;
const OPTIONAL_PLACEHOLDER = 'instructions';
const PLACEHOLDERS: Record<
  'system' | 'prompt' | 'schema fallback',
  Record<AiTaskKind, readonly string[]>
> = {
  system: { classify: [], extract: [] },
  prompt: {
    classify: ['categories', 'instructions', 'text'],
    extract: ['fields', 'instructions', 'text'],
  },
  'schema fallback': { classify: ['schema'], extract: ['schema'] },
};
const PLACEHOLDER = /\{\{\s*([a-zA-Z]+)\s*\}\}/g;
const VERSION_FILE = /^v([1-9][0-9]*)\.md$/;
const VERSION_ID = /^(classify|extract)@([1-9][0-9]*)$/;

export function defaultPromptsDir(): string {
  return resolve(__dirname, '../../../prompts');
}

function isTask(value: string): value is AiTaskKind {
  return (TASKS as readonly string[]).includes(value);
}

function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}

function placeholdersIn(text: string): string[] {
  return [...text.matchAll(PLACEHOLDER)].map((match) => match[1]);
}

export function parsePromptFile(
  source: string,
  file: string,
  expected: { task: AiTaskKind; version: number },
): PromptVersion {
  const fail = (reason: string): never => {
    throw new PromptFileError(`${file}: ${reason}`);
  };
  const text = source.replace(/\r\n/g, '\n');
  const head = /^---\n([\s\S]*?)\n---\n/.exec(text);
  if (!head) fail('missing the front matter block between --- lines');
  const meta: Record<string, string> = {};
  for (const line of head![1].split('\n')) {
    const entry = /^([a-z]+):\s*(.*)$/.exec(line);
    if (!entry) fail(`unreadable front matter line "${line}"`);
    const [, key, value] = entry!;
    if (!(FRONT_MATTER_KEYS as readonly string[]).includes(key)) {
      fail(`unknown front matter key "${key}"`);
    }
    meta[key] = value.trim();
  }
  for (const key of FRONT_MATTER_KEYS) {
    if (!meta[key]) fail(`front matter needs "${key}"`);
  }
  const id = `${expected.task}@${expected.version}`;
  if (meta.id !== id) fail(`id is "${meta.id}" but the path says "${id}"`);
  if (meta.task !== expected.task) {
    fail(`task is "${meta.task}" but the folder is "${expected.task}"`);
  }
  if (!isRealDate(meta.date)) fail(`date "${meta.date}" is not YYYY-MM-DD`);

  const body = text.slice(head![0].length);
  const parts = body.split(/^## (.+)\n/m);
  if (parts[0].trim() !== '') fail('text before the first ## section');
  const sections: Record<string, string> = {};
  for (let index = 1; index < parts.length; index += 2) {
    const name = parts[index].trim();
    if (!(SECTIONS as readonly string[]).includes(name)) {
      fail(`unknown section "## ${name}"`);
    }
    if (name in sections) fail(`section "## ${name}" appears twice`);
    sections[name] = parts[index + 1].replace(/\n+$/, '');
  }
  for (const name of SECTIONS) {
    if (!sections[name]?.trim()) fail(`section "## ${name}" is missing`);
    const allowed = PLACEHOLDERS[name][expected.task];
    for (const placeholder of placeholdersIn(sections[name])) {
      if (!allowed.includes(placeholder)) {
        fail(`unknown placeholder {{${placeholder}}} in "## ${name}"`);
      }
    }
  }
  if (!placeholdersIn(sections.prompt).includes('text')) {
    fail('the prompt must contain {{text}}');
  }
  if (!placeholdersIn(sections['schema fallback']).includes('schema')) {
    fail('the schema fallback must contain {{schema}}');
  }

  return {
    id,
    task: expected.task,
    version: expected.version,
    date: meta.date,
    changelog: meta.changelog,
    system: sections.system,
    prompt: sections.prompt,
    schemaFallback: sections['schema fallback'],
  };
}

function fill(template: string, values: Record<string, string>): string {
  return template
    .split('\n')
    .filter(
      (line) =>
        values[OPTIONAL_PLACEHOLDER] !== '' ||
        !placeholdersIn(line).includes(OPTIONAL_PLACEHOLDER),
    )
    .map((line) =>
      line.replace(PLACEHOLDER, (_match, name: string) => values[name] ?? ''),
    )
    .join('\n');
}

function valuesFor(task: AiTask): Record<string, string> {
  const categories =
    task.fields.find((field) => field.key === 'category')?.choices ?? [];
  return {
    categories: categories.join(', '),
    fields: task.fields
      .map(
        (field) =>
          `- ${field.key} (${field.type})${field.description ? `: ${field.description}` : ''}`,
      )
      .join('\n'),
    instructions: task.instructions,
    text: task.text,
    schema: JSON.stringify(toJsonSchema(task.fields)),
  };
}

export function renderPrompt(
  version: PromptVersion,
  task: AiTask,
): RenderedPrompt {
  const values = valuesFor(task);
  return {
    promptVersion: version.id,
    system: fill(version.system, values),
    prompt: fill(version.prompt, values),
    schemaInstruction: fill(version.schemaFallback, values),
  };
}

interface Cached<T> {
  source: string;
  value: T;
}

export class PromptLibrary {
  private readonly cache = new Map<string, Cached<unknown>>();

  constructor(readonly dir: string = defaultPromptsDir()) {}

  private read<T>(file: string, parse: (source: string) => T): T {
    let source: string;
    try {
      source = readFileSync(file, 'utf8');
    } catch {
      throw new PromptFileError(`${file}: not found`);
    }
    const hit = this.cache.get(file);
    if (hit && hit.source === source) return hit.value as T;
    const value = parse(source);
    this.cache.set(file, { source, value });
    return value;
  }

  private fileOf(task: AiTaskKind, version: number): string {
    return join(this.dir, task, `v${version}.md`);
  }

  ids(task: AiTaskKind): string[] {
    let names: string[];
    try {
      names = readdirSync(join(this.dir, task));
    } catch {
      return [];
    }
    return names
      .map((name) => VERSION_FILE.exec(name))
      .filter((match): match is RegExpExecArray => match !== null)
      .map((match) => Number(match[1]))
      .sort((a, b) => a - b)
      .map((version) => `${task}@${version}`);
  }

  active(task: AiTaskKind): string {
    const file = join(this.dir, 'active.json');
    const pointers = this.read(file, (source) => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(source);
      } catch {
        throw new PromptFileError(`${file}: not valid JSON`);
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new PromptFileError(`${file}: must be an object of task → id`);
      }
      return parsed as Record<string, unknown>;
    });
    const id = pointers[task];
    if (typeof id !== 'string' || id.trim() === '') {
      throw new PromptFileError(`${file}: no active version for "${task}"`);
    }
    return id.trim();
  }

  get(id: string): PromptVersion {
    const match = VERSION_ID.exec(id.trim());
    if (!match || !isTask(match[1])) {
      throw new PromptFileError(
        `"${id}" is not a prompt version id; expected task@n, e.g. classify@1`,
      );
    }
    const task = match[1];
    const version = Number(match[2]);
    const file = this.fileOf(task, version);
    if (!this.ids(task).includes(`${task}@${version}`)) {
      throw new PromptFileError(
        `Unknown prompt version ${id}; available: ${this.ids(task).join(', ') || 'none'}`,
      );
    }
    return this.read(file, (source) =>
      parsePromptFile(source, file, { task, version }),
    );
  }

  resolve(task: AiTaskKind, requested?: string): PromptVersion {
    const id = requested?.trim() || this.active(task);
    let version: PromptVersion;
    try {
      version = this.get(id);
    } catch (error) {
      throw new ActionError((error as Error).message, 'fatal');
    }
    if (version.task !== task) {
      throw new ActionError(
        `Prompt version ${id} is for ${version.task}, not ${task}`,
        'fatal',
      );
    }
    return version;
  }

  render(task: AiTask): RenderedPrompt {
    return renderPrompt(this.resolve(task.kind, task.promptVersion), task);
  }

  checkActive(): void {
    for (const task of TASKS) this.get(this.active(task));
  }
}
