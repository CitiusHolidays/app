import type { RosterEntry, TripPack } from '@/features/trip-pack/trip-pack';
import { APP_LOCALE, CLOCK_OPTIONS } from '@/lib/dates';

const CLOCK = new Intl.DateTimeFormat(APP_LOCALE, CLOCK_OPTIONS);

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
 * The line under the bar: each bus's count when there is more than one ("B01 6/8 · B02 3/6"), unless
 * `buses` is off (the counts sit under their own runs of ticks), then when the stop last changed,
 * once someone is marked.
 */
export function metaLine(tallies: readonly BusTally[], updatedAt?: number, { buses = true }: { buses?: boolean } = {}) {
  const parts = buses && tallies.length > 1 ? [tallyLine(tallies)] : [];
  if (updatedAt !== undefined && tallies.some((tally) => tally.here > 0)) parts.push(`Updated ${CLOCK.format(updatedAt)}`);
  return parts.join(' · ');
}

/**
 * The line at its widest: every bus full, and a time. Its figures are tabular, so any other state
 * of the line is this one with figures left out, and never takes more room.
 */
export function metaRoom(tallies: readonly BusTally[]) {
  const full = tallies.map((tally) => ({ ...tally, here: tally.total }));
  return [...(full.length > 1 ? [tallyLine(full)] : []), `Updated ${CLOCK.format(0)}`].join(' · ');
}

/**
 * The answer at its widest that is not "All": as many figures as the total, every one a 0 (tabular,
 * so the width any count takes). The total itself is drawn as a count, not "All", when the trip's
 * roster came down only in part (`headcountAnswer`: "1000 of 1000 here"), so it is held too.
 */
export function answerRoom(expected: number) {
  return { figures: '0'.repeat(String(Math.max(expected, 0)).length), words: `of ${expected} here` };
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

/**
 * A bus caption's count in words, beside its meter: "All 150 here", "75 of 150 here". Without a
 * meter (today's count not read yet) it says how many travel, so it never shows a false 0.
 */
export function captionCount(tally: Pick<BusTally, 'here' | 'total'>, meter: Meter | null) {
  if (tally.total <= 0) return 'Nobody travelling';
  if (!meter) return `${tally.total} travelling`;
  return meter.tone === 'all' ? `All ${tally.total} here` : `${tally.here} of ${tally.total} here`;
}

/**
 * A bus's caption on the Trip tab's roster, one line (mockup A): "B01 · 160 travellers · 9 here",
 * "… · all here" once everyone is, and without a meter (today's count not read yet) only how many
 * travel, so it never shows a false 0.
 */
export function rosterCaption(tally: Pick<BusTally, 'here' | 'label' | 'total'>, meter: Meter | null) {
  if (tally.total <= 0) return `${tally.label} · Nobody travelling`;
  const travellers = `${tally.label} · ${tally.total} ${tally.total === 1 ? 'traveller' : 'travellers'}`;
  if (!meter) return travellers;
  return `${travellers} · ${meter.tone === 'all' ? 'all' : tally.here} here`;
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
