import { type AppTheme, heightsOf, space, typeSet } from '@citius/ui';

/**
 * The title face at a size between its roles, `scale` times as large on screen. One line keeps the
 * face's own height, pulled back to the line it should take: iOS sets a shorter line from its
 * foot up, so the same name would stand 8 points higher there than on Android.
 */
export function nameStyle(theme: AppTheme, size: number, scale: number, lines: 1 | 2 = 1) {
  const own = theme.type.hero.lineHeight / theme.type.hero.fontSize;
  const { ascent, descent } = heightsOf('display');
  const taken = lines === 2 ? Math.max(size * own, size + space.xs) : size * own;
  const lineHeight = lines === 2 ? taken : Math.max(taken, size * (ascent + descent));
  const pull = ((taken - lineHeight) / 2) * scale;
  return { fontSize: size, letterSpacing: typeSet.tracking.title * size, lineHeight, marginBottom: pull, marginTop: pull };
}
