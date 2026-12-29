/**
 * How wide a place's name draws in the title face, worked out from the letters' own widths, so its
 * size is right from the first frame rather than after it has been laid out once.
 */

/** Letters by their width in Halant, in hundredths of an em. A letter not listed takes the most a common one does. */
const WIDTHS: Record<number, string> = {
  22: '’\'',
  26: ' jJ,:',
  29: 'ilIí.',
  35: 'rtf1',
  38: '()/',
  42: 's7',
  46: 'aãácçze23éè69',
  50: 'gvy45SF',
  52: 'boqxT08óôELPdkp',
  55: 'unñúüZ-–hBY',
  58: 'ARCDV',
  62: 'XKGH',
  66: 'NOQU&',
  75: 'w',
  83: 'mM',
  87: 'W',
};
const HINDI = 66;
const OTHER = 66;

const byLetter = new Map(Object.entries(WIDTHS).flatMap(([width, letters]) => [...letters].map((letter) => [letter, Number(width)] as const)));

function letterWidth(letter: string) {
  const known = byLetter.get(letter);
  if (known !== undefined) return known;
  // Marks over and under a letter take no room of their own.
  if (/\p{Mn}/u.test(letter)) return 0;
  if (/\p{Mc}/u.test(letter)) return 28;
  return /\p{Script=Devanagari}/u.test(letter) ? HINDI : OTHER;
}

/** What the title face's own fitting of one letter to the next, and our tracking, take off a line, with a hundredth to spare. */
const FITTED = 0.967;

/** The width of `words` on one line, in ems. */
export function lineWidth(words: string) {
  return ([...words].reduce((sum, letter) => sum + letterWidth(letter), 0) / 100) * FITTED;
}

/** How many lines `name` takes in `room` ems, words kept whole, or null when a word is wider than the room. */
export function lineCount(name: string, room: number) {
  let lines = 1;
  let line = '';
  for (const word of name.trim().split(/\s+/)) {
    if (lineWidth(word) > room) return null;
    const longer = line ? `${line} ${word}` : word;
    if (lineWidth(longer) <= room) line = longer;
    else {
      lines += 1;
      line = word;
    }
  }
  return lines;
}
