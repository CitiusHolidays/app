import { lineCount } from '@/components/journeys/name-width';

/** What a cut may leave hanging before its dots. */
const HANGING = /[\s.,;:·–-]+$/u;

/**
 * `text` in at most `lines` lines of `room` ems: all of it, or as many whole words as fit and three dots. The phone's
 * own cut stops anywhere ("Tokyo. Shi…"). `wider` is how much wider than the title face the text's letters are.
 */
export function fitWords(text: string, lines: number, room: number, wider = 1) {
  const fits = (words: string) => (lineCount(words, room / wider) ?? Number.POSITIVE_INFINITY) <= lines;
  const all = text.trim().replace(/\s+/g, ' ');
  if (fits(all)) return all;
  const words = all.split(' ');
  for (let count = words.length - 1; count > 1; count -= 1) {
    const cut = `${words.slice(0, count).join(' ').replace(HANGING, '')}…`;
    if (fits(cut)) return cut;
  }
  return `${words[0]!.replace(HANGING, '')}${words.length > 1 ? '…' : ''}`;
}
