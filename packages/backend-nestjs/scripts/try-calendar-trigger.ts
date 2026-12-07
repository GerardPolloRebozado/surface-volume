/**
 * Runs the Google Calendar new_event trigger once against a real account,
 * keeping its state between runs.
 *
 *   npm run try:calendar -- --calendars          # list calendar IDs to pick from
 *   npm run try:calendar -- [calendar_id]        # poll (first run = baseline)
 *   npm run try:calendar -- [calendar_id] --test # preview, no state change
 *   npm run try:calendar -- [calendar_id] --reset
 */
import { newEvent } from '../src/apps/calendar/triggers/new-event.trigger';
import { probeContext, probeState, runProbe } from './trigger-probe';

function usage(message?: string): never {
  if (message) console.error(`${message}\n`);
  console.error(
    [
      'Usage:',
      '  npm run try:calendar -- --calendars',
      '  npm run try:calendar -- [calendar_id] [--test] [--reset]',
      '',
      'Needs CALENDAR_TOKEN set to an access token with the calendar.readonly scope.',
    ].join('\n'),
  );
  process.exit(1);
}

async function main() {
  const args = process.argv.slice(2);
  const flags = new Set(args.filter((a) => a.startsWith('--')));
  const calendarId = args.find((a) => !a.startsWith('--')) ?? 'primary';
  const state = probeState(
    '.calendar-trigger-state',
    `${newEvent.key}-${encodeURIComponent(calendarId)}`,
  );

  if (flags.has('--reset')) {
    state.reset();
    console.log(`Forgot saved state for calendar ${calendarId}.`);
    return;
  }

  const token = process.env.CALENDAR_TOKEN;
  if (!token) usage('CALENDAR_TOKEN is not set.');
  const ctx = probeContext(
    'calendar',
    token,
    { calendar_id: calendarId },
    state.store,
  );

  if (flags.has('--calendars')) {
    const choices = await newEvent.inputFields[0].dynamicChoices!(ctx);
    for (const c of choices) console.log(`${c.value}\t${c.label}`);
    return;
  }

  const preview = flags.has('--test');
  const firstRun = !preview && Object.keys(state.values).length === 0;
  const events = preview
    ? await newEvent.test!(ctx)
    : await newEvent.poll!(ctx);
  if (!preview) state.save();

  if (firstRun) {
    console.log('First run: saved a starting point. Nothing fires yet.');
    console.log('Now create an event (or get invited to one) and run again.');
    return;
  }
  console.log(
    `${events.length} ${preview ? 'upcoming event(s) (preview)' : 'new event(s)'}`,
  );
  for (const e of events) console.log(JSON.stringify(e.data, null, 2));
}

runProbe(main, 'Your token is missing or expired: get a new one.');
