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
  databaseChoices,
  propertyChoices,
} from '../src/apps/notion/notion.choices';
import { databaseItemPropertyChanged } from '../src/apps/notion/triggers/database-item-property-changed.trigger';
import { newDatabaseItem } from '../src/apps/notion/triggers/new-database-item.trigger';
import type { PollingTrigger } from '../src/workflow';
import { probeContext, probeState, runProbe } from './trigger-probe';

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

  const state = probeState(
    '.notion-trigger-state',
    `${watch ? 'changed-' : ''}${databaseId ?? 'none'}`,
  );
  const ctx = probeContext(
    'notion',
    token ?? '',
    { database_id: databaseId, property, value },
    state.store,
  );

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
    state.reset();
    console.log(`Forgot saved state in ${state.file}.`);
    return;
  }

  if (watch && !property) usage('--watch needs a property id or name.');
  const trigger: PollingTrigger = watch
    ? databaseItemPropertyChanged
    : newDatabaseItem;
  const stateKey = watch ? 'state' : 'cursor';
  const before = JSON.stringify(state.values[stateKey] ?? null);
  const firstRun = state.values[stateKey] === undefined;
  const events = await trigger.poll(ctx);
  state.save();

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

runProbe(
  main,
  'Token missing/invalid, or the database is not shared with the integration.',
);
