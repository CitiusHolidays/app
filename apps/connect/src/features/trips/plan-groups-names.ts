import type { StaffTripPlan } from '@citius/backend';

import type { TripPack } from '@/features/trip-pack/trip-pack';

/** Who follows which day plan, and what each group of travellers is called. */

/** What the plan rules read. `plans` is missing from an older server and from packs saved before it. */
export type PlanPack = Pick<TripPack, 'batches' | 'contacts' | 'plans' | 'reportingNotes' | 'roster' | 'schedule' | 'travelEndDate' | 'travelStartDate'>;

/** The key of travellers with no bus, the value headcount's `batch` parameter uses for them. */
export const NO_BUS_KEY = 'none';
/** The id of the choice that shows the whole trip's plan. Every other choice's id is its Travel Batch. */
export const TRIP_CHOICE = 'trip';

export interface Group {
  id: string;
  name: string;
}

/** Travellers named together: some groups, and people with no bus when they need naming. */
export interface Who {
  groups: readonly Group[];
  noBus: boolean;
}

/**
 * A group's own travel dates against today. Without dates that can be read, and for people with no
 * bus, both days count.
 */
export interface Travels {
  /** "Starts 13 Dec" or "Ended 10 Dec", on a day the group does not travel; else null. */
  away: string | null;
  today: boolean;
  tomorrow: boolean;
}

/** One plan somebody follows, and who. `plan` is null when none is published for them. */
export interface PlanEntry extends Who {
  id: string;
  plan: StaffTripPlan | null;
}

const fold = (name: string) => name.trim().toLowerCase();

/**
 * Every group on the trip under the name headcount and the roster use. A name that says nothing
 * ("Batch"), or that two groups share, becomes "Coach 1", "Coach 2" in the roster's order.
 */
export function namedGroups(pack: Pick<PlanPack, 'batches' | 'roster'>): Group[] {
  const labels = new Map(pack.batches.map((batch) => [batch.id, batch.label.trim()]));
  // A group can be missing from a batch list that came down only in part; its travellers still name it.
  for (const entry of pack.roster) {
    if (entry.batchId && !labels.has(entry.batchId)) labels.set(entry.batchId, entry.batchLabel.trim());
  }
  const uses = new Map<string, number>();
  for (const label of labels.values()) uses.set(fold(label), (uses.get(fold(label)) ?? 0) + 1);
  const clear = (label: string) => fold(label) !== '' && fold(label) !== 'batch' && uses.get(fold(label)) === 1;
  let number = 0;
  const nextNumber = () => {
    do number += 1;
    while (uses.has(`coach ${number}`));
    return `Coach ${number}`;
  };
  return [...labels].map(([id, label]) => ({ id, name: clear(label) ? label : nextNumber() }));
}

/** The groups somebody travels in, and whether anyone travels with no bus. */
export function travellingGroups(pack: Pick<PlanPack, 'batches' | 'roster'>): Who {
  const travelling = pack.roster.filter((entry) => entry.travelling);
  const people = travelling.length > 0 ? travelling : pack.roster;
  const ids = new Set(people.map((entry) => entry.batchId));
  const groups = namedGroups(pack);
  return { groups: people.length > 0 ? groups.filter((group) => ids.has(group.id)) : groups, noBus: ids.has('') };
}

/**
 * One entry per plan somebody follows: the trip's first, then each group's own. A group without its
 * own plan follows the trip's, and so do people with no bus; they are named only when no group does.
 * Plans are matched by Travel Batch, never by code, and never compared by version.
 */
export function planEntries(pack: PlanPack, who: Who): PlanEntry[] {
  const plans = pack.plans ?? [];
  const tripPlan = plans.find((plan) => plan.travelBatchId === null) ?? null;
  const own = who.groups.flatMap((group) => {
    const plan = plans.find((candidate) => candidate.travelBatchId === group.id);
    return plan ? [{ groups: [group], id: group.id, noBus: false, plan }] : [];
  });
  const onTrip = who.groups.filter((group) => !own.some((entry) => entry.id === group.id));
  if (own.length > 0 && onTrip.length === 0 && !who.noBus) return own;
  return [{ groups: onTrip, id: TRIP_CHOICE, noBus: onTrip.length === 0 && who.noBus, plan: tripPlan }, ...own];
}

/** Whether `next` is the name right after `name`: "K03" after "K02". */
function follows(name: string, next: string) {
  const match = /^(.*?)(\d+)$/.exec(name);
  return match !== null && next === `${match[1]}${String(Number(match[2]) + 1).padStart(match[2]!.length, '0')}`;
}

/** "K01, K03 to K08": three or more in a row are a range. */
export function nameList(names: readonly string[]) {
  const parts: string[] = [];
  for (let from = 0; from < names.length; ) {
    let to = from;
    while (to + 1 < names.length && follows(names[to]!, names[to + 1]!)) to += 1;
    parts.push(to - from > 1 ? `${names[from]} to ${names[to]}` : names.slice(from, to + 1).join(', '));
    from = to + 1;
  }
  return parts.join(', ');
}

/** Beside a time: always names, never a number. "K01 and K03", "K01, K03 to K08", "people with no bus". */
export function whoNames({ groups, noBus }: Who) {
  const names = groups.map((group) => group.name);
  if (!noBus) return names.length < 3 ? names.join(' and ') : nameList(names);
  return names.length > 0 ? `${nameList(names)} and people with no bus` : 'people with no bus';
}

/** The same people as a number, for a bar too narrow for their names. */
export function whoCount({ groups, noBus }: Who) {
  const count = groups.length + (noBus ? 1 : 0);
  const word = noBus ? 'group' : 'coach';
  return `${count} ${count === 1 ? word : noBus ? 'groups' : 'coaches'}`;
}

/** On the picker's button: up to two names, else how many coaches. */
export function whoButton(who: Who) {
  if (who.noBus && who.groups.length === 0) return 'No bus';
  return who.groups.length < 3 ? whoNames(who) : whoCount(who);
}
