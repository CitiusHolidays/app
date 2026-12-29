import type { RosterEntry, TripPack } from '@/features/trip-pack/trip-pack';

import { coachGroups, peopleIn } from './coach-groups';
import { type HeldRows, placedHere } from './marked-fold';

export interface FoundPerson {
  entry: RosterEntry;
  here: boolean;
  /** "K03, to mark"; null on a trip without batches, where there is no coach to name. */
  where: string | null;
}

const APOSTROPHES = /['’‘ʼ`´]/g;
const BETWEEN_WORDS = /[\s.,;:/\\()[\]{}<>"“”«»&+_*!?#|~@·•…'’‘ʼ`´‐‑–—-]+/;
/** Latin letters that are not a plain letter with an accent, as people type them. */
const PLAIN_LETTERS: Record<string, string> = { æ: 'ae', ð: 'd', đ: 'd', ħ: 'h', ı: 'i', ł: 'l', ø: 'o', œ: 'oe', ß: 'ss', þ: 'th' };

/**
 * The words of a name as they are compared: lower case, split at spaces and marks, in plain Latin
 * letters. Only Latin accents go: in Hindi the marks are vowels.
 */
function wordsOf(text: string) {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[æðđħıłøœßþ]/g, (letter) => PLAIN_LETTERS[letter] ?? letter)
    .split(BETWEEN_WORDS)
    .filter(Boolean);
}

/** Words written as one. Two numbers stay apart, so "1 2" is never 12. */
const joined = (words: readonly string[]) => words.reduce((run, word) => (/\d$/.test(run) && /^\d/.test(word) ? `${run} ${word}` : run + word), '');

/** The words with an apostrophe read both ways, as in "D’Costa": a space, and nothing. */
const readings = (text: string) => (text.search(APOSTROPHES) < 0 ? [wordsOf(text)] : [wordsOf(text), wordsOf(text.replace(APOSTROPHES, ''))]);

/** Initials in a row as one word: "sk" in "S.K. Rao". */
function initialsOf(words: readonly string[]) {
  const together = words.map((word) => (/^\D$/.test(word) ? word : ' ')).join('');
  return together.split(' ').filter((initials) => initials.length > 1);
}

/** A name made ready to compare. */
interface ReadyName {
  /** From each of its words on, as one: "skrao", "krao", "rao". */
  runs: readonly string[];
  /** Its own words, and its initials as one: "s", "k", "rao", "sk". */
  words: readonly string[];
}

/** Kept, since every letter typed asks again. */
const ready = new WeakMap<RosterEntry, ReadyName>();
function readyName(entry: RosterEntry): ReadyName {
  const known = ready.get(entry);
  if (known) return known;
  const [words = [], asOne = []] = readings(entry.name);
  const made = { runs: words.map((_, index) => joined(words.slice(index))), words: [...words, ...asOne, ...initialsOf(words)] };
  ready.set(entry, made);
  return made;
}

/** True when every typed word starts a word of the name itself, in any order. `typed` is each way to read it. */
const hasWords = (entry: RosterEntry, typed: readonly (readonly string[])[]) =>
  typed.some((reading) => reading.length > 0 && reading.every((part) => readyName(entry).words.some((word) => word.startsWith(part))));

/**
 * True when the typed words, some of them perhaps written as one, each start at some word of the
 * name, in any order and whether the name joins or splits them: "sk rao", "s k rao" and "rao sk"
 * all find "S.K. Rao" and "SK Rao". One more letter only ever narrows this.
 */
function matches(entry: RosterEntry, typed: readonly string[]) {
  const names = readyName(entry).runs;
  /** Whether the typed words from each place on can all be found; nothing is left to find at the end. */
  const found = [...typed.map(() => false), true];
  for (let from = typed.length - 1; from >= 0; from -= 1) {
    for (let to = from + 1; to <= typed.length && !found[from]; to += 1) {
      const part = joined(typed.slice(from, to));
      // Once a run is not in the name, neither is a longer one.
      if (!names.some((name) => name.startsWith(part))) break;
      found[from] = found[to] === true;
    }
  }
  return found[0] === true;
}

const byName = (left: RosterEntry, right: RosterEntry) =>
  left.name.localeCompare(right.name, undefined, { sensitivity: 'base' }) || (left.id < right.id ? -1 : 1);

/**
 * Everyone travelling on the trip whose name matches, in every coach. First those who have every
 * typed word in their name, then those found only by joining or splitting it: "raman" is Raman Iyer
 * before Rama Nair, since a tap on the first row marks that person as here. Inside each part, people
 * still to mark come first, then those here, by name; so someone here who has the word does stand
 * above someone to mark who has not. A row just tapped (`held`) keeps its place until it folds.
 */
export function findPeople(pack: Pick<TripPack, 'batches' | 'roster'>, query: string, present: ReadonlySet<string>, held: HeldRows = new Map()): FoundPerson[] {
  const typed = wordsOf(query);
  if (typed.length === 0) return [];
  const read = readings(query);
  return coachGroups(pack, present)
    .flatMap((group) =>
      peopleIn(pack, group.value)
        .filter((entry) => matches(entry, typed))
        .map((entry): { found: FoundPerson; place: number } => {
          const here = present.has(entry.id);
          const place = (hasWords(entry, read) ? 0 : 2) + Number(placedHere(entry.id, present, held));
          return { found: { entry, here, where: group.kind === 'everyone' ? null : `${group.label}, ${here ? 'here' : 'to mark'}` }, place };
        })
    )
    .sort((left, right) => left.place - right.place || byName(left.found.entry, right.found.entry))
    .map(({ found }) => found);
}

/** "Raman Iyer is not travelling.", or how many are not; null for nobody. */
function notTravelling(query: string, people: readonly RosterEntry[]) {
  const [first] = people;
  if (!first) return null;
  return people.length === 1 ? `${first.name} is not travelling.` : `${people.length} people called ${tidy(query)} are not travelling.`;
}

const tidy = (query: string) => query.trim().replace(/\s+/g, ' ');

/**
 * What to say over the people found, when none of them has the typed words in their name and
 * someone who has is not travelling. Null when there is nothing to say.
 */
export function cancelledWords(query: string, pack: Pick<TripPack, 'roster'>) {
  const read = readings(query);
  const called = pack.roster.filter((entry) => hasWords(entry, read));
  const text = called.some((entry) => entry.travelling) ? null : notTravelling(query, called);
  return text === null ? null : { text, title: 'Not travelling' };
}

/**
 * The words when `findPeople` finds nobody. "Nobody on this trip is called" is said only when it is
 * true: not over a roster that did not fully load, and not about someone who is on the trip's list
 * but no longer travelling.
 */
export function noMatchWords(query: string, pack: Pick<TripPack, 'complete' | 'roster'>) {
  const name = tidy(query);
  const typed = wordsOf(query);
  const gone = pack.roster.filter((entry) => !entry.travelling && typed.length > 0 && matches(entry, typed));
  const say = (text: string) => ({ text, title: 'No match' });
  if (!pack.complete) return say(`Not every traveller could be loaded, so ${name} may be missing here.`);
  return say(cancelledWords(query, pack)?.text ?? notTravelling(query, gone) ?? `Nobody on this trip is called ${name}.`);
}
