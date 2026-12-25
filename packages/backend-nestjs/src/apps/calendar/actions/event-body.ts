import { optionalText } from '../../shared/inputs';

export { optionalText, requiredText } from '../../shared/inputs';
export { bearerJsonHeaders as jsonHeaders } from '../../shared/http';

export function calendarId(value: unknown): string {
  return optionalText(value) ?? 'primary';
}

export function googleEventWhen(
  value: string,
): { date: string } | { dateTime: string } {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return { date: value };
  return { dateTime: value };
}

export function eventsUrl(calendarId: string): string {
  return `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`;
}
