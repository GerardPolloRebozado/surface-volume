import type { RunContext } from '../../workflow';
import { getAccessToken, listCalendars } from './calendar.client';

type Choice = { value: string; label: string };

export async function calendarChoices(ctx: RunContext): Promise<Choice[]> {
  const calendars = await listCalendars(getAccessToken(ctx));
  return [
    { value: 'primary', label: 'Primary calendar' },
    ...calendars
      .filter((calendar) => !calendar.primary)
      .map((calendar) => ({
        value: calendar.id,
        label: calendar.summaryOverride ?? calendar.summary ?? calendar.id,
      })),
  ];
}
