/**
 * Runs the Notion new_database_item trigger once against a real workspace,
 * keeping its state between runs (like try-gmail-trigger.ts).
 *
 *   npm run try:notion -- --list              # databases shared with the integration
 *   npm run try:notion -- <database_id>       # poll once
 *   npm run try:notion -- <database_id> --reset
 *
 * Needs NOTION_TOKEN: an internal integration secret (ntn_...) or an OAuth access token.
 */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { databaseChoices } from '../src/apps/notion/notion.choices';
import { newDatabaseItem } from '../src/apps/notion/triggers/new-database-item.trigger';
import type { KeyValueStore, RunContext } from '../src/workflow';

const STATE_DIR = join(__dirname, '..', '.notion-trigger-state');

function usage(message?: string): never {
  if (message) console.error(`${message}\n`);
  console.error(
    [
      'Usage:',
      '  npm run try:notion -- --list',
      '  npm run try:notion -- <database_id> [--reset]',
      '',
      'Needs NOTION_TOKEN set to a Notion integration token.',
    ].join('\n'),
  );
  process.exit(1);
}

async function main() {
  const args = process.argv.slice(2);
  const flags = new Set(args.filter((a) => a.startsWith('--')));
  const [databaseId] = args.filter((a) => !a.startsWith('--'));

  const token = process.env.NOTION_TOKEN;
  if (!token && !flags.has('--reset')) usage('NOTION_TOKEN is not set.');

  const stateFile = join(STATE_DIR, `${databaseId ?? 'none'}.json`);
  const state: Record<string, unknown> = existsSync(stateFile)
    ? JSON.parse(readFileSync(stateFile, 'utf8'))
    : {};
  const store: KeyValueStore = {
    get: async <T>(key: string) => state[key] as T | undefined,
    set: async (key, value) => void (state[key] = value),
    delete: async (key) => void delete state[key],
  };
  const ctx: RunContext = {
    inputs: { database_id: databaseId },
    store,
    credential: {
      id: 'manual',
      userId: 'manual',
      appId: 'notion',
      displayName: 'manual test',
      credentials: { accessToken: token ?? '' },
      status: 'active',
    },
  };

  if (flags.has('--list')) {
    const choices = await databaseChoices(ctx);
    if (choices.length === 0) {
      console.log(
        'No databases shared with this integration. In Notion: database ••• → Connections → add your integration.',
      );
    }
    for (const c of choices) console.log(`${c.value}  ${c.label}`);
    return;
  }

  if (!databaseId) usage('Give a database id (see --list).');

  if (flags.has('--reset')) {
    rmSync(stateFile, { force: true });
    console.log(`Forgot saved state for database ${databaseId}.`);
    return;
  }

  const firstRun = state.cursor === undefined;
  const events = await newDatabaseItem.poll(ctx);
  mkdirSync(STATE_DIR, { recursive: true });
  writeFileSync(stateFile, JSON.stringify(state, null, 2));

  if (firstRun) {
    console.log(
      'First run: saved "now" as the starting point. Nothing fires yet.',
    );
    console.log('Add a row to the database and run the same command again.');
    return;
  }
  console.log(`${events.length} new event(s)`);
  for (const e of events) console.log(JSON.stringify(e.data, null, 2));
  console.log(`cursor: ${JSON.stringify(state.cursor)}`);
}

main().catch((err: { kind?: string; message?: string }) => {
  console.error(`Error [${err.kind ?? 'unknown'}]: ${err.message}`);
  if (err.kind === 'auth_expired') {
    console.error(
      'Token missing/invalid, or the database is not shared with the integration.',
    );
  }
  process.exit(1);
});
