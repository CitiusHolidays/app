/**
 * How the names on a plan are compared with the names in the list of places. The build of that list
 * (`scripts/places`) uses these too, so both sides of a comparison are always made the same way.
 */

/** "Hawa Mahal," → ["hawa", "mahal"]: small plain letters, no marks. */
export function plainWords(text: string): string[] {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’`ʻ]/g, '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/** The name with nothing but its letters: "Kinkaku-ji" and "Kinkakuji" are one. */
export function plainName(text: string) {
  return plainWords(text).join('');
}

const SAME_SOUND: readonly (readonly [RegExp, string])[] = [
  [/ph/g, 'f'],
  [/ck|q/g, 'k'],
  [/c(?!h)/g, 'k'],
  [/x/g, 'ks'],
  [/z/g, 's'],
  [/w/g, 'v'],
  [/y/g, 'i'],
];

/**
 * How a name sounds, roughly: its first letter, then its consonants. "Pahalgam", "Pehalgam" and "Phalgam" have the
 * same key, so a misspelt name finds the few it could be; `misspelt` then says whether it is one of them.
 */
export function placeKey(text: string) {
  let word = plainName(text);
  // "Phalgam" is Pahalgam, but "Phuket" and "Fuket" are one too: only inside the word is "ph" an f.
  word = word.replace(/^ph/, 'p');
  for (const [sound, letter] of SAME_SOUND) word = word.replace(sound, letter);
  const first = /^[aeiou]/.test(word) ? 'a' : word.slice(0, 1);
  return (first + word.slice(1).replace(/[aeiouh]/g, '')).replace(/(.)\1+/g, '$1');
}

/** How many letters differ, a swapped pair counting as one; more than `most` is only said to be more. */
export function lettersApart(a: string, b: string, most: number) {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let before: number[] = [];
  let row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const change = a[i - 1] === b[j - 1] ? 0 : 1;
      let least = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + change);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) least = Math.min(least, before[j - 2]! + 1);
      next.push(least);
    }
    before = row;
    row = next;
  }
  return Math.min(row[b.length]!, most + 1);
}

/** Whether `written` is `name` with a slip or two: one in a name of six letters or more, two from nine; or one letter for two. */
export function misspelt(written: string, name: string) {
  const single = (text: string) => text.replace(/(.)\1+/g, '$1');
  // A letter not doubled, or doubled, at any length: "Munar", "Thekady".
  if (written.length > 3 && single(written) === single(name)) return true;
  const length = Math.min(written.length, name.length);
  const most = length >= 9 ? 2 : length >= 6 ? 1 : 0;
  return most > 0 && lettersApart(written, name, most) <= most;
}

/**
 * The sorts of place a word can say, each with its own bit: a place has all that fit it, and a word on the plan has to
 * fit the place it is written beside ("Penang Hill" is no island, "Bosphorus cruise" no bridge).
 */
const SORT_WORDS: readonly string[] = [
  /* water */ 'backwaters bay canal harbor harbour jheel kund lagoon lake marina pier reservoir river sagar spring tal tank tso',
  /* beach */ 'beach coast cove',
  /* falls */ 'falls waterfall waterfalls',
  /* bridge */ 'bridge jhula',
  /* hill */ 'hill hills highlands lookout mount mountain mountains peak ridge summit viewpoint volcano caldera',
  /* pass */ 'pass',
  /* valley */ 'canyon gorge valley',
  /* island */ 'island islands islet isle',
  /* worship */ 'ashram gompa gurdwara ji jingu jinja kovil mandir math monastery pagoda pura sahib shrine stupa taisha temple temples vihara wat',
  /* church */ 'abbey basilica cathedral chapel church',
  /* mosque */ 'dargah masjid mausoleum mosque tomb',
  /* fort */ 'castle chateau citadel fort fortress mahal palace',
  /* museum */ 'gallery museum museums',
  /* green */ 'aquarium bagh forest garden gardens park reserve sanctuary zoo',
  /* cave */ 'cave caves',
  /* market */ 'bazaar bazar mall market souk souq',
  /* street */ 'crossing plaza quarter road square street',
  /* tower */ 'building minar minaret skyscraper tower towers',
  /* gate */ 'arch gate ghat',
  /* monument */ 'fountain memorial monument ruins statue',
  /* station */ 'airport jetty port station terminal',
  /* show */ 'theatre theater',
];
const SORT_BITS = new Map(SORT_WORDS.flatMap((words, bit) => words.split(' ').map((word) => [word, 2 ** bit] as const)));

/** The sort a word says, as a bit; 0 for any other word. */
export const sortOf = (word: string) => SORT_BITS.get(word) ?? 0;
const sorts = (...words: string[]) => words.reduce((all, word) => all | sortOf(word), 0);
/** Sights commonly called without the word for what they are, at the very place: Pashupatinath, Mehrangarh, Shalimar. */
export const OWN_NAMED = sorts('temple', 'church', 'mosque', 'fort', 'garden', 'cave');
/** Sights whose name without that word is another thing: the Bosphorus is not its bridge, Penang not its hill. */
export const NAMED_AFTER = sorts('lake', 'beach', 'falls', 'bridge', 'hill', 'pass', 'valley', 'island', 'market', 'street', 'tower', 'gate', 'station');
export const ISLAND = sorts('island');
/** Things whose middle is no place anyone goes to. */
export const WIDE = sorts('lake', 'island');

/** Words that say what a place is, and no more: "Fushimi Inari" is the shrine, "Mehrangarh" the fort. */
export const KIND_WORDS: ReadonlySet<string> = new Set([...SORT_BITS.keys(), 'bastion', 'opera', 'point', 'ropeway', 'terrace', 'terraces', 'town', 'village', 'wall']);

/** Whether `text` says `part` already, in any script. */
export function says(text: string, part: string) {
  const plain = plainName(part);
  return plain ? plainName(text).includes(plain) : text.normalize('NFC').toLowerCase().includes(part.normalize('NFC').toLowerCase());
}
export const join = (text: string, part: string) => (part && !says(text, part) ? `${text}, ${part}` : text);
