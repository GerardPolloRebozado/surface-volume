# Timer

Built-in service, no auth. Uses the `schedule` trigger type, so our own scheduler
fires it. Code: [`packages/backend-nestjs/src/apps/timer`](../../../packages/backend-nestjs/src/apps/timer).

## How it fires

- Enabling the workflow calls the trigger's `schedule(inputs)` and stores the
  result on `workflow_triggers` (`cron` + `timezone`, or `interval_sec`) with
  the first `next_run_at`. Invalid inputs make enable fail with `400`.
- The scheduler claims the row when it is due and enqueues a `poll` job, like a
  polling trigger. On claim, the API emits one event in-process and returns no
  plan, so the worker makes no provider call.
- The event id is the scheduled slot (`fired_at`), so a duplicate job for the
  same slot is dropped by the `(trigger_id, external_id)` dedupe.
- Nothing is replayed: enabling schedules the next slot after now, and slots
  missed while the API was down are skipped, not caught up.
- "Run now" on a timer workflow emits the same outputs, with `fired_at` set to
  the current time.

## Every day at — `every_day_at`

- **Type:** schedule
- **Inputs**
  - `time` (string, required): `HH:mm`, 24-hour
  - `days` (select, `list: true`, values `mon` … `sun`): empty means every day.
    Accepts an array or a comma-separated string.
  - `timezone` (select of IANA zones, optional): empty means the account
    timezone at the time the workflow is enabled
- **Outputs:** `fired_at` (ISO 8601, UTC), `day_of_week` (`Monday` … `Sunday`,
  in the trigger's timezone)
- **DST:** the cron runs in the chosen timezone, so 09:00 stays 09:00 local
  time across daylight saving changes.
- **Example:** every weekday at 9:00 → Slack message with today's Google Calendar events.

## Every X minutes — `every_interval`

- **Type:** schedule
- **Inputs**
  - `interval_minutes` (number, required, whole, minimum `5`, default `30`)
- **Outputs:** `fired_at`
- **Timing:** the first run is one interval after enabling; each next run is
  one interval after the previous one ran.
- **Example:** every 30 minutes → check something and notify.
