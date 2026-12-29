import type { TravellerRow } from '@citius/backend';

import { changesAtOffice, type SyncItem, syncedLabel, syncSummary } from '@/features/field-sync/queue';

import { type CoachGroup, nextGroup, tripSum } from './coach-groups';
import { type HeadcountMark, headcountAnswer } from './headcount';

/** Under a coach in the picker. Over a roster that did not fully load it never says "all here". */
export function groupWords(group: Pick<CoachGroup, 'left' | 'total'>, complete: boolean) {
  if (group.total === 0) return complete ? 'nobody travelling' : '0 to mark';
  return group.left > 0 || !complete ? `${group.left} to mark` : 'all here';
}

/** "on K02", "with no bus", "on the trip". */
const onGroup = (group: Pick<CoachGroup, 'kind' | 'label'>) => (group.kind === 'coach' ? `on ${group.label}` : group.kind === 'noBus' ? 'with no bus' : 'on the trip');

/** Under the big number beside the names: "of 42 on K02". */
export const ofGroup = (group: Pick<CoachGroup, 'kind' | 'label' | 'total'>) => `of ${group.total} ${onGroup(group)}`;

/** The link to the marked list, for the `count` people here whose rows have gone. */
export function markedLink(count: number, complete: boolean): string | null {
  if (count <= 0) return null;
  const are = count === 1 ? 'is' : 'are';
  return complete ? `The other ${count} ${are} here` : `${count} ${are} marked here`;
}

/** What takes the names' place when nobody in the group is left to mark. */
export interface GroupDone {
  /** The one button; null when it would be Refresh and there is no connection. */
  action: { kind: 'go'; label: string; value: string } | { kind: 'newStop'; label: string } | { kind: 'refresh'; label: string } | null;
  /** The link to the marked list; null when nobody is in it. */
  marked: string | null;
  text: string;
  title: string;
}

/** Null while the group still has someone to mark. */
export function groupDone({
  complete,
  current,
  groups,
  online,
  stop,
}: {
  complete: boolean;
  current: string;
  groups: readonly CoachGroup[];
  online: boolean;
  stop: string;
}): GroupDone | null {
  const group = groups.find((candidate) => candidate.value === current);
  if (!group || group.left > 0) return null;
  const on = onGroup(group);
  const seeMarked = group.here > 0 ? `See the ${group.here} marked` : null;
  if (!complete) {
    return {
      action: online ? { kind: 'refresh', label: 'Refresh' } : null,
      marked: seeMarked,
      text: `Not every traveller could be loaded, so someone may be missing here. Refresh ${online ? '' : 'once you are online, '}before relying on this count.`,
      title: `${group.here} marked ${on}`,
    };
  }
  const trip = tripSum(groups);
  const next = nextGroup(groups, current);
  const title = group.total === 0 ? `Nobody ${on} is travelling` : `Everyone ${on} is here`;
  if (next) {
    return {
      action: { kind: 'go', label: `Mark ${next.label}`, value: next.value },
      marked: seeMarked,
      text: `${next.left} still to mark ${onGroup(next)}.`,
      title,
    };
  }
  return {
    action: { kind: 'newStop', label: 'New stop' },
    marked: group.here > 0 ? `See the ${group.here} ${on}` : null,
    text: trip.total === 0 ? 'There is no one to count.' : `All ${trip.total} at ${stop}.`,
    title: trip.total === 0 ? title : 'Everyone is here',
  };
}

/** What a mark that filled a coach finished. Null when the count says it already (all are here), or it may not be so. */
export function filledWords(group: CoachGroup, groups: readonly CoachGroup[], complete: boolean): string | null {
  return complete && tripSum(groups).left > 0 ? `Everyone ${onGroup(group)} is here` : null;
}

/** The bar at the foot while a mark can be undone: who, and the trip's count. */
export function undoWords(name: string, here: boolean, groups: readonly CoachGroup[], complete: boolean) {
  const trip = tripSum(groups);
  const answer = headcountAnswer({ expected: trip.total, present: trip.here }, { complete });
  return { text: trip.left > 0 ? `${answer}, ${trip.left} to mark` : answer, title: `${name} ${here ? 'is here' : 'not here'}` };
}

/** The bar after a tap on a name that had only just moved under the finger. */
export const REFUSED_WORDS = { text: 'Tap the name again.', title: 'The list just moved, so nobody was marked' };

/**
 * How many travellers will change at the office once these stops are sent. Someone marked and taken
 * back before the office could see it is no change; whatever it may have seen counts.
 *
 * When the phone cannot tell what the office has (`changesAtOffice`), every mark later than the
 * state that last landed counts, taken back or not. A stop saved before that was kept only knows when it landed, which misses marks made during the
 * send; it is still queued, so it never counts as fewer than one.
 */
export function unsentMarks(items: readonly SyncItem[], marks: Iterable<HeadcountMark>): number {
  const byStop = new Map<string, HeadcountMark[]>();
  for (const mark of marks) byStop.set(mark.stopId, [...(byStop.get(mark.stopId) ?? []), mark]);
  let count = 0;
  for (const item of items) {
    if (item.kind !== 'headcountStop' || item.status === 'synced') continue;
    const mine = byStop.get(item.args.clientStopId) ?? [];
    const present = new Set(item.args.presentTravellerIds);
    // A tap is in its own row a moment before the stop is queued again.
    for (const mark of mine) {
      if (mark.at <= (item.args.clientUpdatedAt ?? 0)) continue;
      if (mark.here) present.add(mark.travellerId);
      else present.delete(mark.travellerId);
    }
    const changes = changesAtOffice(item, present);
    if (changes !== null) {
      count += changes;
      continue;
    }
    const { landed } = item;
    count += landed
      ? Math.max(1, mine.filter((mark) => mark.at > (landed.clientUpdatedAt ?? landed.at)).length)
      : new Set([...item.args.presentTravellerIds, ...mine.map((mark) => mark.travellerId)]).size;
  }
  return count;
}

/** The one line that says where the office's copy stands. */
export interface SyncWords {
  action: 'why' | 'refresh' | null;
  kind: 'none' | 'refused' | 'partial' | 'offline' | 'waiting' | 'synced';
  /** For the largest text sizes. */
  short: string;
  text: string;
}

/**
 * One line, whatever happens, so no row moves when it changes. A refusal comes first, then what is
 * not with the office yet: offline how many wait, online that some do. A roster that did not fully
 * load comes after those, since Refresh needs a connection. "Synced" is never said while Undo shows:
 * once every mark is sent there is nothing to draw (`none`) until Undo goes.
 */
export function syncWords({
  complete,
  items,
  marks,
  now,
  online,
  undoShown,
}: {
  complete: boolean;
  /** This trip's stops of today, as queued. */
  items: SyncItem[];
  marks: Iterable<HeadcountMark>;
  now: number;
  online: boolean;
  undoShown: boolean;
}): SyncWords {
  const summary = syncSummary(items);
  if (summary.kind === 'problem') return { action: 'why', kind: 'refused', short: 'Not synced', text: 'Not synced to the office' };
  if (!online) {
    const count = unsentMarks(items, marks);
    return count > 0
      ? { action: null, kind: 'offline', short: `Offline · ${count} waiting`, text: `Offline · ${count} waiting, saved on this phone` }
      : { action: null, kind: 'offline', short: 'Offline, marks saved', text: 'Offline. Marks are saved on this phone' };
  }
  if (summary.kind === 'waiting') return { action: null, kind: 'waiting', short: 'Waiting to sync', text: 'Waiting to sync' };
  if (!complete) return { action: 'refresh', kind: 'partial', short: 'Some missing', text: 'Some travellers did not load' };
  if (undoShown || summary.kind === 'none') return { action: null, kind: 'none', short: '', text: '' };
  const label = syncedLabel(summary.at, now);
  return { action: null, kind: 'synced', short: label, text: label };
}

/**
 * "Child, with Asha Rao" under a minor's name. Null for anyone else, and when the office's answer is
 * missing: an older server, a trip saved before the fields, or a minor with no guardian on the trip.
 */
export function childLine({ guardians, isMinor }: Pick<TravellerRow, 'guardians' | 'isMinor'>): string | null {
  const names = (guardians ?? []).map((guardian) => guardian.fullName.trim()).filter(Boolean);
  return isMinor === true && names.length > 0 ? `Child, with ${names.join(' and ')}` : null;
}
