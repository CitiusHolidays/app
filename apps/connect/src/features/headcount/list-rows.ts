import type { RosterEntry, TripPack } from '@/features/trip-pack/trip-pack';

import { type CoachGroup, peopleIn } from './coach-groups';
import { type GroupDone, groupDone, markedLink } from './count-words';
import { cancelledWords, findPeople, noMatchWords } from './find-people';
import { LINK_HEIGHT, ROW_LEAST, rowHeight } from './headcount-layout';
import { type FoldList, foldRows, type HeldRows } from './marked-fold';

/** One row of the list: a person, or the words and links round them. */
export type ListRow =
  | { entry: RosterEntry; key: string; kind: 'person'; where: string | null }
  | { key: string; kind: 'back' | 'marked'; text: string }
  /** `quiet`: the bar speaks these words already. */
  | { done: GroupDone; key: string; kind: 'done'; quiet?: boolean }
  | { key: string; kind: 'noMatch'; text: string; title: string };

/** What the list draws from. */
export interface ListView {
  current: CoachGroup;
  groups: readonly CoachGroup[];
  held: HeldRows;
  list: FoldList;
  online: boolean;
  /** Who was here as this list was opened. The order is settled then, so no row moves for a mark. */
  opened: ReadonlySet<string>;
  pack: Pick<TripPack, 'batches' | 'complete' | 'roster'>;
  present: ReadonlySet<string>;
  query: string;
  /** A screen reader is on: marked rows stay, so what comes next is said under them. */
  reading?: boolean;
  stop: string;
}

const person = (entry: RosterEntry, where: string | null = null): ListRow => ({ entry, key: entry.id, kind: 'person', where });

function searchRows({ held, pack, present, query }: ListView): ListRow[] {
  if (query.trim() === '') return [];
  const found = findPeople(pack, query, present, held);
  if (found.length > 0) {
    const cancelled = cancelledWords(query, pack);
    const people = found.map(({ entry, where }) => person(entry, where));
    return cancelled ? [{ key: 'noMatch', kind: 'noMatch', ...cancelled }, ...people] : people;
  }
  return [{ key: 'noMatch', kind: 'noMatch', ...noMatchWords(query, pack) }];
}

/**
 * The people of a list with each child right under the first adult it travels with. A child whose
 * adult is not `listed` stays in its place by name.
 */
export function childrenUnder(people: readonly RosterEntry[], listed: (person: RosterEntry) => boolean): RosterEntry[] {
  const adults = new Set(people.filter((entry) => entry.isMinor !== true && listed(entry)).map((entry) => entry.id));
  const under = new Map<string, RosterEntry[]>();
  const placed = new Set<string>();
  for (const entry of people) {
    const adult = entry.isMinor === true && listed(entry) ? entry.guardians?.find((guardian) => adults.has(guardian.id)) : undefined;
    if (!adult) continue;
    placed.add(entry.id);
    under.set(adult.id, [...(under.get(adult.id) ?? []), entry]);
  }
  if (placed.size === 0) return [...people];
  return people.flatMap((entry) => (placed.has(entry.id) ? [] : [entry, ...(under.get(entry.id) ?? [])]));
}

/** The rows of the open list: people to mark, those already here, or a name search. */
export function listRows(view: ListView): ListRow[] {
  const { current, groups, held, list, online, opened, pack, present, reading = false, stop } = view;
  if (list === 'search') return searchRows(view);
  const inOrder = childrenUnder(peopleIn(pack, current.value), (entry) => opened.has(entry.id) === (list === 'marked'));
  const people = foldRows(inOrder, present, held, list);
  if (list === 'marked') return [{ key: 'back', kind: 'back', text: current.left > 0 ? `${current.left} to mark` : 'Back' }, ...people.map((entry) => person(entry))];
  if (people.length === 0 || (reading && current.left === 0)) {
    const done = groupDone({ complete: pack.complete, current: current.value, groups, online, stop });
    return [...people.map((entry) => person(entry)), ...(done ? [{ done, key: 'done', kind: 'done', ...(reading ? { quiet: true } : null) } as const] : [])];
  }
  const link = markedLink(current.here - people.filter((entry) => present.has(entry.id)).length, pack.complete);
  return [...people.map((entry) => person(entry)), ...(link ? [{ key: 'marked', kind: 'marked', text: link } as const] : [])];
}

const countPeople = (rows: readonly ListRow[]) => rows.filter((row) => row.kind === 'person').length;

/** A few people to mark share the height beside the coach; every other list keeps the least. */
export const personHeight = (rows: readonly ListRow[], list: FoldList, viewport: number) => (list === 'left' ? rowHeight(viewport, countPeople(rows)) : ROW_LEAST);

/** A row's height before it is laid out. */
export const heightOf = (row: ListRow, people: number) => (row.kind === 'person' ? people : LINK_HEIGHT);
