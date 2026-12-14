import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import type { KeyValueStore, RunContext } from '../src/workflow';

export interface ProbeState {
  file: string;
  values: Record<string, unknown>;
  store: KeyValueStore;
  save(): void;
  reset(): void;
}

export function probeState(stateDir: string, name: string): ProbeState {
  const file = join(__dirname, '..', stateDir, `${name}.json`);
  const values: Record<string, unknown> = existsSync(file)
    ? JSON.parse(readFileSync(file, 'utf8'))
    : {};
  return {
    file,
    values,
    store: {
      get: async <T>(key: string) => values[key] as T | undefined,
      set: async (key, value) => void (values[key] = value),
      delete: async (key) => void delete values[key],
    },
    save() {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, JSON.stringify(values, null, 2));
    },
    reset() {
      rmSync(file, { force: true });
    },
  };
}

export function probeContext(
  appId: string,
  accessToken: string,
  inputs: Record<string, unknown>,
  store: KeyValueStore,
): RunContext {
  return {
    inputs,
    store,
    credential: {
      id: 'manual',
      userId: 'manual',
      appId,
      displayName: 'manual test',
      credentials: { accessToken },
      status: 'active',
    },
  };
}

export function runProbe(main: () => Promise<void>, authHint: string): void {
  main().catch((err: { kind?: string; message?: string }) => {
    console.error(`Error [${err.kind ?? 'unknown'}]: ${err.message}`);
    if (err.kind === 'auth_expired') console.error(authHint);
    process.exit(1);
  });
}
