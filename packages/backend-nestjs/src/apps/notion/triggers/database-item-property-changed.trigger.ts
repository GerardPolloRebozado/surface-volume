import { ActionError } from '../../../workflow';
import type {
  PollingTrigger,
  RunContext,
  TriggerEvent,
} from '../../../workflow';
import { getAccessToken, queryDataSource } from '../notion.client';
import type { NotionPage } from '../notion.client';
import { databaseChoices, propertyChoices } from '../notion.choices';
import {
  databaseId,
  nowToMinute,
  resolveDataSource,
  resolveProperty,
} from '../notion.datasource';
import {
  propertyChangeOutputFields,
  propertyChangeSample,
} from '../notion.outputs';
import {
  findProperty,
  propertyValue,
  toPropertyChangeEvent,
  type NormalizedValue,
} from '../notion.parse';

export const STATE_KEY = 'state';
export const SNAPSHOT_MAX_PAGES = 20;
export const MAX_PAGES = 5;

/** A stored value: the text, or the item list for multi-valued properties. */
type StoredValue = string | string[];

export interface PropertyChangeState {
  /** `<database_id>:<property input>`; a mismatch means the inputs changed. */
  watching: string;
  propertyId: string;
  /** When watching started; unknown rows created since then are new rows. */
  baseline: string;
  /** Newest last_edited_time seen; the next query starts on or after it. */
  time: string;
  values: Record<string, StoredValue>;
}

function propertyInput(ctx: RunContext): string {
  const value = ctx.inputs?.property;
  if (typeof value !== 'string' || value.trim() === '') {
    throw new ActionError('property is required', 'fatal');
  }
  return value.trim();
}

function toStored(value: NormalizedValue): StoredValue {
  return value.list ?? value.text;
}

function storedText(value: StoredValue): string {
  return Array.isArray(value) ? value.join(', ') : value;
}

function sameValue(a: StoredValue, b: StoredValue): boolean {
  return (
    storedText(a) === storedText(b) && Array.isArray(a) === Array.isArray(b)
  );
}

/** Empty target: any change. Lists: the target was added. Else: equals it. */
function matchesTarget(
  target: string,
  prev: StoredValue,
  next: StoredValue,
): boolean {
  if (target === '') return true;
  const want = target.toLowerCase();
  if (Array.isArray(next)) {
    const had = (Array.isArray(prev) ? prev : []).some(
      (item) => item.toLowerCase() === want,
    );
    return !had && next.some((item) => item.toLowerCase() === want);
  }
  return next.trim().toLowerCase() === want;
}

async function requireProperty(
  token: string,
  dataSourceId: string,
  input: string,
) {
  const prop = await resolveProperty(token, dataSourceId, input);
  if (!prop) {
    throw new ActionError(
      `Notion property "${input}" not found in the database`,
      'fatal',
    );
  }
  return prop;
}

export const databaseItemPropertyChanged: PollingTrigger = {
  key: 'database_item_property_changed',
  name: 'Database item property changed',
  description:
    'Fires when a property of a row in a Notion database changes, optionally to a given value (e.g. Status becomes Done).',
  type: 'polling',
  defaultIntervalSec: 120,
  inputFields: [
    {
      key: 'database_id',
      label: 'Database',
      type: 'select',
      required: true,
      dynamicChoices: databaseChoices,
      altersDynamicFields: true,
      helpText: 'Only databases shared with the integration are listed.',
    },
    {
      key: 'property',
      label: 'Property',
      type: 'select',
      required: true,
      dynamicChoices: propertyChoices,
      helpText: 'The property id, or its name.',
    },
    {
      key: 'value',
      label: 'Becomes',
      type: 'string',
      helpText:
        'Only fire when the property changes to this value (case-insensitive). For multi-select, people or relation: when this item is added. Leave empty for any change.',
    },
  ],
  outputFields: propertyChangeOutputFields,
  sample: propertyChangeSample,

  async poll(ctx: RunContext): Promise<TriggerEvent[]> {
    const token = getAccessToken(ctx);
    const dbId = databaseId(ctx);
    const input = propertyInput(ctx);
    const target = String(ctx.inputs?.value ?? '').trim();
    const dataSourceId = await resolveDataSource(ctx, token, dbId);
    const watching = `${dbId}:${input}`;
    const state = await ctx.store.get<PropertyChangeState>(STATE_KEY);

    if (state?.watching !== watching) {
      const prop = await requireProperty(token, dataSourceId, input);
      const now = nowToMinute();
      const { pages } = await queryDataSource(token, dataSourceId, {
        maxPages: SNAPSHOT_MAX_PAGES,
      });
      const values: Record<string, StoredValue> = {};
      for (const page of pages) {
        values[page.id] = toStored(
          propertyValue(findProperty(page, prop.id)?.prop),
        );
      }
      await ctx.store.set(STATE_KEY, {
        watching,
        propertyId: prop.id,
        baseline: now,
        time: now,
        values,
      } satisfies PropertyChangeState);
      return [];
    }

    const { pages } = await queryDataSource(token, dataSourceId, {
      filter: {
        timestamp: 'last_edited_time',
        last_edited_time: { on_or_after: state.time },
      },
      sorts: [{ timestamp: 'last_edited_time', direction: 'ascending' }],
      maxPages: MAX_PAGES,
    });

    if (pages.some((page) => !findProperty(page, state.propertyId))) {
      // Deleted (or the stored id went stale): fail loudly instead of
      // treating every row as changed to "".
      await requireProperty(token, dataSourceId, state.propertyId);
    }

    const events: TriggerEvent[] = [];
    let time = state.time;
    for (const page of pages) {
      const found = findProperty(page, state.propertyId);
      if (!found) continue;
      const next = toStored(propertyValue(found.prop));
      const known = Object.hasOwn(state.values, page.id);
      const isNewRow = !known && page.created_time >= state.baseline;
      const prev: StoredValue | undefined = known
        ? state.values[page.id]
        : isNewRow
          ? Array.isArray(next)
            ? []
            : ''
          : undefined;

      if (
        prev !== undefined &&
        !sameValue(prev, next) &&
        matchesTarget(target, prev, next)
      ) {
        events.push(
          toPropertyChangeEvent(
            page,
            found.name,
            storedText(prev),
            storedText(next),
          ),
        );
      }
      state.values[page.id] = next;
      const edited = editedTime(page);
      if (edited > time) time = edited;
    }

    state.time = time;
    await ctx.store.set(STATE_KEY, state);
    return events;
  },
};

function editedTime(page: NotionPage): string {
  return page.last_edited_time ?? page.created_time;
}
