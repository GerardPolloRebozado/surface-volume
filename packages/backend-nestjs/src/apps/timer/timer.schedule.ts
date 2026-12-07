import { TriggerInputError } from '../../workflow';
import type {
  InputField,
  OutputField,
  TriggerEvent,
  TriggerSchedule,
} from '../../workflow';

export const MIN_INTERVAL_MINUTES = 5;

export const WEEKDAYS = [
  { value: 'mon', label: 'Monday', cron: 1 },
  { value: 'tue', label: 'Tuesday', cron: 2 },
  { value: 'wed', label: 'Wednesday', cron: 3 },
  { value: 'thu', label: 'Thursday', cron: 4 },
  { value: 'fri', label: 'Friday', cron: 5 },
  { value: 'sat', label: 'Saturday', cron: 6 },
  { value: 'sun', label: 'Sunday', cron: 0 },
] as const;

export const timezoneField: InputField = {
  key: 'timezone',
  label: 'Timezone',
  type: 'select',
  required: false,
  helpText: 'Leave empty to use the timezone set on your account.',
  choices: ['UTC', ...Intl.supportedValuesOf('timeZone')]
    .filter((zone, index, zones) => zones.indexOf(zone) === index)
    .map((zone) => ({ value: zone, label: zone })),
};

export const firedAtOutput: OutputField = {
  key: 'fired_at',
  label: 'Scheduled time',
  type: 'datetime',
};

export function readTimezone(value: unknown, fallback: string): string {
  const zone = typeof value === 'string' && value.trim() ? value.trim() : '';
  const candidate = zone || fallback;
  if (!isTimezone(candidate)) {
    throw new TriggerInputError(`Unknown timezone "${candidate}"`);
  }
  return candidate;
}

export function readTime(value: unknown): { hour: number; minute: number } {
  const match =
    typeof value === 'string'
      ? /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(value.trim())
      : null;
  if (!match) {
    throw new TriggerInputError('time must be HH:mm, for example 09:00');
  }
  return { hour: Number(match[1]), minute: Number(match[2]) };
}

export function readDays(value: unknown): number[] {
  const raw = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(',')
      : [];
  const keys = raw
    .filter((day): day is string => typeof day === 'string')
    .map((day) => day.trim().toLowerCase())
    .filter((day) => day !== '');
  if (keys.length === 0) return WEEKDAYS.map((day) => day.cron);

  const days = keys.map((key) => {
    const day = WEEKDAYS.find((weekday) => weekday.value === key);
    if (!day) throw new TriggerInputError(`Unknown day "${key}"`);
    return day.cron;
  });
  return [...new Set(days)].sort((a, b) => a - b);
}

export function readIntervalMinutes(value: unknown): number {
  const minutes = typeof value === 'string' ? Number(value) : value;
  if (
    typeof minutes !== 'number' ||
    !Number.isInteger(minutes) ||
    minutes < MIN_INTERVAL_MINUTES
  ) {
    throw new TriggerInputError(
      `interval_minutes must be a whole number of at least ${MIN_INTERVAL_MINUTES}`,
    );
  }
  return minutes;
}

export function dailyCron(
  time: { hour: number; minute: number },
  days: number[],
): string {
  const dayField = days.length === WEEKDAYS.length ? '*' : days.join(',');
  return `${time.minute} ${time.hour} * * ${dayField}`;
}

export function weekdayIn(date: Date, timezone: string): string {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    timeZone: timezone,
  }).format(date);
}

export function scheduledEvent(
  firedAt: Date,
  data: Record<string, unknown>,
): TriggerEvent {
  const iso = firedAt.toISOString();
  return { id: iso, occurredAt: iso, data: { fired_at: iso, ...data } };
}

export function timezoneOf(schedule: TriggerSchedule): string {
  return schedule.timezone ?? 'UTC';
}

function isTimezone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}
