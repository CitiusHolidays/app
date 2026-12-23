export { useOneLine } from '@citius/ui';

/**
 * For a destination in a title role: a name of one word ("Thiruvananthapuram") shrinks to its line
 * instead of breaking inside the word. A name of several words wraps between them as before.
 */
export function wholeWord(name: string) {
  return /\s/.test(name.trim()) ? undefined : { adjustsFontSizeToFit: true, minimumFontScale: 0.5, numberOfLines: 1 };
}
