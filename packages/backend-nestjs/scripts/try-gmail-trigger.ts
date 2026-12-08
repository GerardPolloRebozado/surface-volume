/**
 * Runs a Gmail trigger once against a real inbox, keeping its state between runs.
 * See src/apps/gmail/README.md for the full walkthrough.
 *
 *   npm run try:gmail -- search "subject:area-test"
 *   npm run try:gmail -- starred
 *   npm run try:gmail -- search "subject:area-test" --test   # preview, no state change
 *   npm run try:gmail -- starred --reset                      # forget saved state
 */
import { newEmailMatchingSearch } from '../src/apps/gmail/triggers/new-email-matching-search.trigger';
import { newStarredEmail } from '../src/apps/gmail/triggers/new-starred-email.trigger';
import type { PollingTrigger } from '../src/workflow';
import { probeContext, probeState, runProbe } from './trigger-probe';

const TRIGGERS: Record<string, PollingTrigger> = {
  search: newEmailMatchingSearch,
  starred: newStarredEmail,
};

function usage(message?: string): never {
  if (message) console.error(`${message}\n`);
  console.error(
    [
      'Usage:',
      '  npm run try:gmail -- search "<gmail query>" [--test] [--reset]',
      '  npm run try:gmail -- starred [--test] [--reset]',
      '',
      'Needs GMAIL_TOKEN set to an access token with the gmail.readonly scope.',
    ].join('\n'),
  );
  process.exit(1);
}

async function main() {
  const args = process.argv.slice(2);
  const flags = new Set(args.filter((a) => a.startsWith('--')));
  const [name, query = ''] = args.filter((a) => !a.startsWith('--'));
  const trigger = TRIGGERS[name];
  if (!trigger)
    usage(`Unknown trigger "${name ?? ''}". Use "search" or "starred".`);
  if (name === 'search' && !query.trim())
    usage('The search trigger needs a Gmail query.');

  const state = probeState('.gmail-trigger-state', trigger.key);
  if (flags.has('--reset')) {
    state.reset();
    console.log(`Forgot saved state for ${trigger.key}.`);
    return;
  }

  const token = process.env.GMAIL_TOKEN;
  if (!token) usage('GMAIL_TOKEN is not set.');

  const ctx = probeContext('gmail', token, { query }, state.store);

  const preview = flags.has('--test');
  const firstRun = !preview && Object.keys(state.values).length === 0;
  const events = preview ? await trigger.test!(ctx) : await trigger.poll(ctx);

  if (!preview) state.save();

  if (firstRun) {
    console.log(
      'First run: saved the current emails as a starting point. Nothing fires yet.',
    );
    console.log('Now send/star an email and run the same command again.');
    return;
  }
  console.log(
    `${events.length} ${preview ? 'matching email(s) (preview)' : 'new event(s)'}`,
  );
  for (const e of events) {
    const data = {
      ...e.data,
      body_text: String(e.data.body_text).slice(0, 200),
    };
    console.log(JSON.stringify(data, null, 2));
  }
}

runProbe(
  main,
  'Your token is missing or expired: get a new one (see src/apps/gmail/README.md).',
);
