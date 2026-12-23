import { useWindowDimensions } from "react-native";

/** The phone width the layouts were drawn at; a narrower phone has less room for the same text. */
const DRAWN_WIDTH = 390;

/**
 * From here the text is too large for side-by-side layouts: rows stack, so each word keeps a line
 * wide enough for it instead of breaking mid-word. 1.6 is iOS's first accessibility size (AX1,
 * 1.65) and Android's 1.8 and 2.0 at the drawn width; on a narrower phone it comes sooner (Android
 * at 1.3 on a 316 dp screen), since the same words have less room.
 */
export const LARGE_TEXT_SCALE = 1.6;

/** Whether text at this font scale, on a window this wide, counts as large (see `LARGE_TEXT_SCALE`). */
export function isLargeText(fontScale: number, windowWidth: number) {
  return fontScale * (DRAWN_WIDTH / Math.min(windowWidth, DRAWN_WIDTH)) >= LARGE_TEXT_SCALE;
}

/** Whether the phone's text is large for its width: layouts stack rather than sit side by side. */
export function useLargeText() {
  const { fontScale, width } = useWindowDimensions();
  return isLargeText(fontScale, width);
}

/**
 * The size a role's text draws at for this font scale: Dynamic Type scales it, up to the role's
 * own cap (`maxFontSizeMultiplier`).
 */
export function textScale(fontScale: number, maxFontSizeMultiplier?: number) {
  return maxFontSizeMultiplier ? Math.min(fontScale, maxFontSizeMultiplier) : fontScale;
}

/**
 * The most room a word of a button's label can take, in ems: its letters counted at the widest of
 * their kind in either type set's semibold, and anything else (another script) as a capital.
 */
function wordWidth(word: string) {
  return Array.from(word).reduce((sum, letter) => sum + (/[fijlrtI]/.test(letter) ? 0.4 : /[mwMW%]/.test(letter) ? 1.02 : /[a-z]/.test(letter) ? 0.63 : 0.78), 0);
}

/** What a line may end on: a space, a hyphen (a soft one too), a dash or a slash. Anything else is the middle of a word. */
const LINE_END = /[\s\u00AD\u2010\u2013\u2014/-]$/;

const breaks = (line: string, next: string) => line !== "" && !LINE_END.test(line) && !/^\s/.test(next);

/**
 * How much smaller text must be drawn so that no word of it is broken, from the lines the phone laid
 * it out in: 1 when every word is whole, 0.8 when the widest broken word ("Raghunath / an") needs a
 * fifth more than its line. A broken word starts its line, so that line's own width is the room.
 */
export function wholeWordShrink(lines: readonly { text: string; width: number }[]) {
  let shrink = 1;
  for (let first = 0; first < lines.length - 1; first += 1) {
    let last = first;
    let word = lines[first]!.width;
    while (last < lines.length - 1 && breaks(lines[last]!.text, lines[last + 1]!.text)) {
      last += 1;
      const { text, width } = lines[last]!;
      // The last piece may share its line with the next word: its part of the width, by letters.
      word += (width * (text.split(/\s/, 1)[0]!.length || 1)) / Math.max(1, text.trimEnd().length);
    }
    if (last === first) continue;
    shrink = Math.min(shrink, lines[first]!.width / word);
    first = last - 1;
  }
  // A hair less, since a phone lays text out on whole pixels.
  return shrink === 1 ? 1 : shrink * 0.99;
}

/**
 * The largest text size at which every word of `label` still fits one line `room` points wide, never
 * under the text's own size. Past it the phone breaks inside a word ("Take headcoun / t").
 */
export function wholeWordScale(label: string, room: number, fontSize: number) {
  return Math.max(1, room / (Math.max(...label.split(/\s+/).map(wordWidth)) * fontSize));
}
