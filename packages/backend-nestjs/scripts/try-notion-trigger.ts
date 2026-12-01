/**
 * Runs the Notion triggers once against a real workspace, keeping their state
 * between runs (like try-gmail-trigger.ts).
 *
 *   npm run try:notion -- --list                         # shared databases
 *   npm run try:notion -- --props <database_id>          # its properties
 *   npm run try:notion -- <database_id>                  # new_database_item
 *   npm run try:notion -- --watch <database_id> <property> [value]
 *                                                        # database_item_property_changed
 *   add --reset to either trigger command to forget its saved state.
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
import {
  databaseChoices,
  propertyChoices,
} from '../src/apps/notion/notion.choices';
import { databaseItemPropertyChanged } from '../src/apps/notion/triggers/database-item-property-changed.trigger';
import { newDatabaseItem } from '../src/apps/notion/triggers/new-database-item.trigger';
import type {
  KeyValueStore,
  PollingTrigger,
  RunContext,
} from '../src/workflow';

const STATE_DIR = join(__dirname, '..', '.notion-trigger-state');

function usage(message?: string): never {
  if (message) console.error(`${message}\n`);
  console.error(
    [
      'Usage:',
      '  npm run try:notion -- --list',
      '  npm run try:notion -- --props <database_id>',
      '  npm run try:notion -- <database_id> [--reset]',
      '  npm run try:notion -- --watch <database_id> <property> [value] [--reset]',
      '',
      'Needs NOTION_TOKEN set to a Notion integration token.',
    ].join('\n'),
  );
  process.exit(1);
}

async function main() {
  const args = process.argv.slice(2);
  const flags = new Set(args.filter((a) => a.startsWith('--')));
  const [databaseId, property, value = ''] = args.filter(
    (a) => !a.startsWith('--'),
  );
  const watch = flags.has('--watch');

  const token = process.env.NOTION_TOKEN;
  if (!token && !flags.has('--reset')) usage('NOTION_TOKEN is not set.');

  const stateFile = join(
    STATE_DIR,
    `${watch ? 'changed-' : ''}${databaseId ?? 'none'}.json`,
  );
  const state: Record<string, unknown> = existsSync(stateFile)
    ? JSON.parse(readFileSync(stateFile, 'utf8'))
    : {};
  const store: KeyValueStore = {
    get: async <T>(key: string) => state[key] as T | undefined,
    set: async (key, v) => void (state[key] = v),
    delete: async (key) => void delete state[key],
  };
  const ctx: RunContext = {
    inputs: { database_id: databaseId, property, value },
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

  if (flags.has('--props')) {
    for (const c of await propertyChoices(ctx)) {
      console.log(`${c.value.padEnd(12)}  ${c.label}`);
    }
    return;
  }

  if (flags.has('--reset')) {
    rmSync(stateFile, { force: true });
    console.log(`Forgot saved state in ${stateFile}.`);
    return;
  }

  if (watch && !property) usage('--watch needs a property id or name.');
  const trigger: PollingTrigger = watch
    ? databaseItemPropertyChanged
    : newDatabaseItem;
  const stateKey = watch ? 'state' : 'cursor';
  const before = JSON.stringify(state[stateKey] ?? null);
  const firstRun = state[stateKey] === undefined;
  const events = await trigger.poll(ctx);
  mkdirSync(STATE_DIR, { recursive: true });
  writeFileSync(stateFile, JSON.stringify(state, null, 2));

  const rebaselined =
    watch &&
    !firstRun &&
    (JSON.parse(before) as { watching?: string }).watching !==
      `${databaseId}:${property}`;
  if (firstRun || rebaselined) {
    console.log(
      watch
        ? 'Baseline: recorded the current value of every row. Nothing fires yet.'
        : 'First run: saved "now" as the starting point. Nothing fires yet.',
    );
    console.log(
      watch
        ? 'Change the property on a row and run the same command again.'
        : 'Add a row to the database and run the same command again.',
    );
    return;
  }
  console.log(`${events.length} new event(s)`);
  for (const e of events) console.log(JSON.stringify(e.data, null, 2));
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
