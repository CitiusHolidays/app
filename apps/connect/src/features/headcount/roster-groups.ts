import type { RosterEntry, TripPack } from '@/features/trip-pack/trip-pack';

import type { HeadcountStop } from './headcount';

/** One bus at the current stop: who is marked here out of who is travelling in it. */
export interface BusTally {
  /** The batch id; '' for travellers the office has not put on a bus. */
  id: string;
  label: string;
  here: number;
  total: number;
}

/** Shown for travellers without a bus. */
export const NO_BUS = 'No bus';

/**
 * Each bus's count, in the pack's bus order, with travellers who have no bus last. Only people who
 * are travelling count; a bus with nobody travelling is left out.
 */
export function busTallies(pack: Pick<TripPack, 'batches' | 'roster'>, present: ReadonlySet<string>, batchId?: string | null): BusTally[] {
  const tallies = new Map<string, BusTally>(pack.batches.map((batch) => [batch.id, { here: 0, id: batch.id, label: batch.label, total: 0 }]));
  for (const entry of pack.roster) {
    if (!entry.travelling || (batchId && entry.batchId !== batchId)) continue;
    const id = tallies.has(entry.batchId) ? entry.batchId : '';
    const tally = tallies.get(id) ?? { here: 0, id, label: entry.batchLabel || NO_BUS, total: 0 };
    tally.total += 1;
    if (present.has(entry.id)) tally.here += 1;
    tallies.set(id, tally);
  }
  return [...tallies.values()].filter((tally) => tally.total > 0);
}

/** "B01 6/8 · B02 3/6": the per-bus line under the count. */
export function tallyLine(tallies: readonly BusTally[]) {
  return tallies.map((tally) => `${tally.label} ${tally.here}/${tally.total}`).join(' · ');
}

/**
 * A bus's status meter (board pick 22): three segments like a signal meter. None lit: nobody is
 * marked. One: some. Two: half or more. Three: everyone, which is also the only "all" tone.
 */
export interface Meter {
  lit: 0 | 1 | 2 | 3;
  tone: 'none' | 'some' | 'all';
}

export function busMeter(here: number, total: number): Meter {
  if (total <= 0 || here <= 0) return { lit: 0, tone: 'none' };
  if (here >= total) return { lit: 3, tone: 'all' };
  return { lit: here * 2 >= total ? 2 : 1, tone: 'some' };
}

/** An item of the headcount list: a bus caption, or one traveller in that bus's card. */
export type RosterItem =
  | { key: string; kind: 'bus'; meter: Meter; tally: BusTally }
  | { entry: RosterEntry; first: boolean; key: string; kind: 'person'; last: boolean };

/**
 * The list the screen draws: the travellers shown (already filtered, in the pack's bus order), each
 * bus opened by its caption, with `first` and `last` marking where each bus's card starts and ends.
 * Without `grouped`, or when nobody is on a named bus, it is one card with no captions.
 */
export function rosterItems(people: readonly RosterEntry[], tallies: readonly BusTally[], grouped: boolean): RosterItem[] {
  const byId = new Map(tallies.map((tally) => [tally.id, tally]));
  const captions = grouped && people.some((entry) => byId.has(entry.batchId) && entry.batchId !== '');
  const items: RosterItem[] = [];
  people.forEach((entry, index) => {
    const bus = byId.has(entry.batchId) ? entry.batchId : '';
    const previous = people[index - 1];
    const next = people[index + 1];
    const sameBus = (other: RosterEntry | undefined) => other !== undefined && (byId.has(other.batchId) ? other.batchId : '') === bus;
    const opens = !captions ? index === 0 : !sameBus(previous);
    const closes = !captions ? index === people.length - 1 : !sameBus(next);
    if (captions && opens) {
      const tally = byId.get(bus) ?? { here: 0, id: bus, label: entry.batchLabel || NO_BUS, total: 0 };
      items.push({ key: `bus:${bus}`, kind: 'bus', meter: busMeter(tally.here, tally.total), tally });
    }
    items.push({ entry, first: opens, key: entry.id, kind: 'person', last: closes });
  });
  return items;
}

/**
 * One traveller over today's last `size` stops, oldest first: '1' marked here, '0' not, '·' for a
 * stop the day has not had. A short string, so a row can take it as one plain prop.
 */
export function stopTrail(stops: readonly Pick<HeadcountStop, 'present'>[], travellerId: string, size = 3) {
  const recent = stops.slice(-size).map((stop) => (stop.present.includes(travellerId) ? '1' : '0'));
  return '·'.repeat(size - recent.length) + recent.join('');
}
