/**
 * Runs a Google Calendar trigger once against a real account, keeping its
 * state between runs.
 *
 *   npm run try:calendar -- --calendars          # list calendar IDs to pick from
 *   npm run try:calendar -- [calendar_id]        # new_event (first run = baseline)
 *   npm run try:calendar -- [calendar_id] --soon [--minutes 15] [--search text]
 *                                                # event_starting_soon
 *   add --test to preview without state, --reset to forget saved state.
 */
import { eventStartingSoon } from '../src/apps/calendar/triggers/event-starting-soon.trigger';
import { newEvent } from '../src/apps/calendar/triggers/new-event.trigger';
import { probeContext, probeState, runProbe } from './trigger-probe';

function usage(message?: string): never {
  if (message) console.error(`${message}\n`);
  console.error(
    [
      'Usage:',
      '  npm run try:calendar -- --calendars',
      '  npm run try:calendar -- [calendar_id] [--test] [--reset]',
      '  npm run try:calendar -- [calendar_id] --soon [--minutes 15] [--search text] [--test] [--reset]',
      '',
      'Needs CALENDAR_TOKEN set to an access token with the calendar.readonly scope.',
    ].join('\n'),
  );
  process.exit(1);
}

async function main() {
  const args = process.argv.slice(2);
  const takeOption = (name: string) => {
    const i = args.indexOf(name);
    return i >= 0 ? args.splice(i, 2)[1] : undefined;
  };
  const minutes = Number(takeOption('--minutes') ?? 15);
  const search = takeOption('--search') ?? '';
  const flags = new Set(args.filter((a) => a.startsWith('--')));
  const calendarId = args.find((a) => !a.startsWith('--')) ?? 'primary';
  const trigger = flags.has('--soon') ? eventStartingSoon : newEvent;
  const state = probeState(
    '.calendar-trigger-state',
    `${trigger.key}-${encodeURIComponent(calendarId)}`,
  );

  if (flags.has('--reset')) {
    state.reset();
    console.log(
      `Forgot saved ${trigger.key} state for calendar ${calendarId}.`,
    );
    return;
  }

  const token = process.env.CALENDAR_TOKEN;
  if (!token) usage('CALENDAR_TOKEN is not set.');
  const ctx = probeContext(
    'calendar',
    token,
    { calendar_id: calendarId, minutes_before: minutes, search },
    state.store,
  );

  if (flags.has('--calendars')) {
    const choices = await trigger.inputFields[0].dynamicChoices!(ctx);
    for (const c of choices) console.log(`${c.value}\t${c.label}`);
    return;
  }

  const preview = flags.has('--test');
  const firstRun = !preview && Object.keys(state.values).length === 0;
  const events = preview ? await trigger.test!(ctx) : await trigger.poll!(ctx);
  if (!preview) state.save();

  if (firstRun) {
    console.log('First run: saved a starting point. Nothing fires yet.');
    console.log(
      trigger === newEvent
        ? 'Now create an event (or get invited to one) and run again.'
        : `Now run again within ${minutes} minute(s) of an event's start.`,
    );
    return;
  }
  console.log(
    `${events.length} ${preview ? 'upcoming event(s) (preview)' : 'event(s) fired'}`,
  );
  for (const e of events) console.log(JSON.stringify(e.data, null, 2));
}

runProbe(main, 'Your token is missing or expired: get a new one.');
