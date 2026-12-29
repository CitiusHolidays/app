import { type SyncItem, syncSummary } from '@/features/field-sync/queue';
import type { RosterEntry } from '@/features/trip-pack/trip-pack';
import { DAY_MONTH, parseDay } from '@/lib/dates';

import type { SyncWords } from './count-words';
import { type HeadcountState, headcountAnswer, summarize } from './headcount';

/** What the office did with a count it has, in words: it kept another phone's, or left people out. */
export function officeNotes(items: SyncItem[]): string[] {
  const landed = syncSummary(items);
  if (landed.kind !== 'synced') return [];
  const { ignored, newerOnServer } = landed;
  return [
    ...(newerOnServer ? ['The office already had a later update from another phone, so it kept that one.'] : []),
    ...(ignored > 0
      ? [`${ignored} marked ${ignored === 1 ? 'traveller is' : 'travellers are'} not in your group on the office list, so the office did not count them. Refresh the trip pack.`]
      : []),
  ];
}

export interface OfficeLine {
  action: 'why' | 'refresh' | 'earlier' | 'note' | null;
  words: Pick<SyncWords, 'kind' | 'short' | 'text'>;
}

/**
 * The one line about the office's copy. Today's count speaks first. A refused stop of an earlier day
 * takes the line once today's has nothing to do or wait for, and a note on a count the office has is
 * only a button beside it.
 */
export function officeLine({ earlier, notes, words }: { earlier: boolean; notes: boolean; words: SyncWords }): OfficeLine {
  const settled = words.kind === 'synced' || words.kind === 'none';
  if (settled && earlier) return { action: 'earlier', words: { kind: 'refused', short: 'Not synced', text: 'Earlier stop not synced' } };
  return { action: words.action ?? (settled && notes ? 'note' : null), words };
}

/** "Start of day, 5 Nov" or "2 stops from earlier days": refused stops that are not today's. */
export function earlierRefusedTitle(items: readonly SyncItem[]) {
  const [first] = items;
  if (items.length !== 1 || first?.kind !== 'headcountStop') return `${items.length} stops from earlier days`;
  const day = parseDay(first.args.day);
  return day ? `${first.args.label}, ${DAY_MONTH.format(day)}` : first.args.label;
}

/** Each of today's refused stops with its count: "Gondola base: 97 of 126 here." */
export function refusedLines(items: readonly SyncItem[], state: HeadcountState, roster: RosterEntry[], complete: boolean) {
  const refused = new Set(items.flatMap((item) => (item.kind === 'headcountStop' && item.status === 'needsAttention' ? [item.args.clientStopId] : [])));
  return state.stops
    .filter((stop) => refused.has(stop.id))
    .map((stop) => `${stop.label}: ${headcountAnswer(summarize({ ...state, stops: [stop] }, roster), { complete })}.`);
}
