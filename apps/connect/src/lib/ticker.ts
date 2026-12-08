import { rollsUp } from './motion';

/** One character of a count ticker and how it arrives. */
export interface TickerChar {
  char: string;
  /** Stable while the character at this place stays the same, so only changed places animate. */
  key: string;
  /** null: the character did not change and stays still. */
  roll: 'up' | 'down' | null;
}

/**
 * A count changing like iOS's numeric text (board pick 36): places are matched from the right, a
 * place whose digit is the same stays still, and each changed place rolls the same way, up when the
 * count grows and down when it shrinks. "9" to "10": the ones roll 9 → 0 and a new tens arrives,
 * both rolling up. A word ("All") is one place of its own.
 */
export function tickerChars(previous: string, next: string): TickerChar[] {
  const direction = previous === next ? null : rollsUp(previous, next) ? 'up' : 'down';
  if (!/^\d+$/.test(next)) {
    return [{ char: next, key: `w:${next}`, roll: previous === next ? null : direction }];
  }
  const before = /^\d+$/.test(previous) ? previous : '';
  const chars = next.split('');
  return chars.map((char, index) => {
    const place = chars.length - 1 - index;
    const old = before[before.length - 1 - place];
    return { char, key: `${place}:${char}`, roll: old === char ? null : direction };
  });
}
