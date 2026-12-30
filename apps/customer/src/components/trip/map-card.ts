import { space, textScale, type TypeRole } from '@citius/ui';

import { lineWidth } from '@/components/journeys/name-width';

import { fitWords } from './fit-words';

/**
 * How the cards on the map set their words (the trip's day cards, the plan's stop cards). The map
 * holds its place while the page or the list moves under it, so its words stop growing at 1.4x; the
 * plan's list has them at full size.
 */
export const CARD_MAX_SCALE = 1.4;

/** The least a title goes under its normal size to keep a long word whole. */
const LEAST = 0.8;
/** What the widths of `lineWidth` can be short by (2.2% at most over thirty long names), and a pixel's rounding. */
const HAIR = 0.97;

/** How a card is set round a title of three lines, so that it is no higher than with two. */
const CLOSE = { gap: space.xs, paddingVertical: space.md } as const;

/**
 * The third line of a card's title, at the usual text sizes: for one that two cannot hold, on a card of `height` whose words
 * under it, `below` high, leave the room. The card is then set closer. Null: it has its two lines, and the phone cuts them.
 */
export function thirdLine(words: string, title: ReturnType<typeof cardTitle>, { below, fontScale, height, room, type }: { below: number; fontScale: number; height: number; room: number; type: Pick<TypeRole, 'lineHeight'> }) {
  const scale = textScale(fontScale, title.maxFontSizeMultiplier);
  const all = words.trim().replace(/\s+/g, ' ');
  if (fitWords(all, 2, (room / (title.style.fontSize * scale)) * HAIR) === all) return null;
  const tall = 3 * type.lineHeight * scale + (below ? CLOSE.gap + below : 0) + 2 * CLOSE.paddingVertical;
  return Math.ceil(tall) <= height ? CLOSE : null;
}

/**
 * A card's title: two lines, or three at a large text size, where two hold too few words. It grows
 * with the phone's text up to `most`, and only while its longest word fits the card's `room`; a word
 * too long for that at its normal size ("Thiruvananthapuram" on a narrow phone) takes the title a
 * little under it, rather than breaking inside.
 *
 * Kept to its own box: titles are drawn unclipped for the marks around their letters (`Text`), and a
 * line past the last one was seen over the date under it.
 */
export function cardTitle(words: string, { large, most = CARD_MAX_SCALE, room, type }: { large: boolean; most?: number; room: number; type: Pick<TypeRole, 'fontSize'> }) {
  const longest = Math.max(...words.trim().split(/\s+/).map(lineWidth)) * type.fontSize;
  const fits = longest > 0 ? (room / longest) * HAIR : most;
  // Its normal size, or a little under it.
  const least = Math.min(1, Math.max(LEAST, fits));
  return {
    maxFontSizeMultiplier: Math.max(1, Math.min(most, fits)),
    numberOfLines: large ? 3 : 2,
    style: { fontSize: type.fontSize * least, overflow: 'hidden' },
  } as const;
}
