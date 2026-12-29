import type { RosterEntry, TripPack } from '@/features/trip-pack/trip-pack';
import { namedGroups } from '@/features/trips/plan-groups-names';

import { NO_BUS } from './roster-groups';

type Roster = Pick<TripPack, 'batches' | 'roster'>;

/** The picker's value for travellers without a coach. The empty id elsewhere means everyone. */
export const NO_BUS_VALUE = 'none';
/** The picker's value for the one group of a trip that has no batches. */
export const EVERYONE_VALUE = 'everyone';

/** One choice in headcount's picker: a coach, the people without one, or the whole trip. */
export interface CoachGroup {
  here: number;
  kind: 'coach' | 'noBus' | 'everyone';
  label: string;
  /** Still to mark. */
  left: number;
  total: number;
  /** The batch id, `none` or `everyone`. Also the headcount route's `batch` parameter. */
  value: string;
}

/**
 * Whether the trip has coaches. A batch can be missing from a list that came down only in part; the
 * people travelling in it still say it is there. Someone who cancelled says nothing: the batch they
 * were in may be long gone.
 */
const hasCoaches = (pack: Roster) => pack.batches.length > 0 || pack.roster.some((entry) => entry.travelling && entry.batchId !== '');

/** Every coach by name. Named over the whole roster, as Today and Trip do, so the numbers agree. */
function coachesOf(pack: Roster) {
  const real = new Set([...pack.batches.map((batch) => batch.id), ...pack.roster.filter((entry) => entry.travelling).map((entry) => entry.batchId)]);
  return namedGroups(pack).filter((group) => real.has(group.id));
}

/** Which group a traveller is counted in. "No bus" is only for people who have none. */
const valueOf = (coaches: boolean, entry: Pick<RosterEntry, 'batchId'>) => (coaches ? entry.batchId || NO_BUS_VALUE : EVERYONE_VALUE);

/**
 * Every coach in the pack's order, then those only its travellers name, then "No bus" when anyone
 * travelling has none; one "Everyone" group when the trip has no batches. Coaches have the names
 * Today and Trip use, so two the office called the same are told apart. Each traveller is in exactly one group, so the groups always
 * add up to the trip.
 */
export function coachGroups(pack: Roster, present: ReadonlySet<string>): CoachGroup[] {
  const coaches = hasCoaches(pack);
  const start = (value: string, kind: CoachGroup['kind'], label: string): CoachGroup => ({ here: 0, kind, label, left: 0, total: 0, value });
  const groups =
    coaches
      ? [...coachesOf(pack).map((group) => start(group.id, 'coach', group.name)), start(NO_BUS_VALUE, 'noBus', NO_BUS)]
      : [start(EVERYONE_VALUE, 'everyone', 'Everyone')];
  const byValue = new Map(groups.map((group) => [group.value, group]));
  for (const entry of pack.roster) {
    const group = entry.travelling ? byValue.get(valueOf(coaches, entry)) : undefined;
    if (!group) continue;
    group.total += 1;
    if (present.has(entry.id)) group.here += 1;
    else group.left += 1;
  }
  return groups.filter((group) => group.kind !== 'noBus' || group.total > 0);
}

/** The travellers of one group, in the pack's order. */
export function peopleIn(pack: Roster, value: string): RosterEntry[] {
  const coaches = hasCoaches(pack);
  return pack.roster.filter((entry) => entry.travelling && valueOf(coaches, entry) === value);
}

/** The whole trip, added up from its groups. */
export function tripSum(groups: readonly CoachGroup[]): Pick<CoachGroup, 'here' | 'left' | 'total'> {
  return groups.reduce((sum, group) => ({ here: sum.here + group.here, left: sum.left + group.left, total: sum.total + group.total }), { here: 0, left: 0, total: 0 });
}

/**
 * The group to open on: the one asked for (the coach tapped on Today), else the first with someone
 * to mark, else the first. The screen keeps the answer: asked again after each tap, it would jump
 * to another coach as soon as this one is done.
 */
export function openingGroup(groups: readonly CoachGroup[], asked?: string | null): CoachGroup | null {
  return groups.find((group) => group.value === asked) ?? groups.find((group) => group.left > 0) ?? groups[0] ?? null;
}

/** Where to go after this group: the other one with the most people to mark, the earlier on a tie. */
export function nextGroup(groups: readonly CoachGroup[], current: string): CoachGroup | null {
  return groups.reduce<CoachGroup | null>((best, group) => (group.value !== current && group.left > (best?.left ?? 0) ? group : best), null);
}
