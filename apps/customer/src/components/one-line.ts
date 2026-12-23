import { customerTheme, useAppTheme } from '@citius/ui';

/** The tighter lines for text that only ever takes one line: a lead at 17/21, body at 15/19. */
const LINE = { body: 19, lead: 21 } as const;

/**
 * The line height for a `bodyStrong` (`lead`) or `secondary` (`body`) text held to one line. In an
 * Indic script it keeps the role's own taller line, so the marks above and below are not cut.
 */
export function useOneLine(kind: keyof typeof LINE) {
  return useAppTheme().font === customerTheme.font ? { lineHeight: LINE[kind] } : undefined;
}

/**
 * For a destination in a title role: a name of one word ("Thiruvananthapuram") shrinks to its line
 * instead of breaking inside the word. A name of several words wraps between them as before.
 */
export function wholeWord(name: string) {
  return /\s/.test(name.trim()) ? undefined : { adjustsFontSizeToFit: true, minimumFontScale: 0.5, numberOfLines: 1 };
}
