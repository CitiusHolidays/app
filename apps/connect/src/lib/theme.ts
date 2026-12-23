import { type AppTheme, staffThemes, type ThemePair, typeScale, typeSet } from '@citius/ui';

const scale = typeScale(typeSet, { body: [17, 24], labelLine: 18, row: [17, 21] });

/**
 * Connect's text sizes, the approved ones: lead 17/24 (`body`: a message, a value), a name in a row
 * or a bar 17/21 (`rowTitle`), body 15/21 (`secondary`, and `bodyStrong` for what can be pressed),
 * small 13/18 (`label`, `meta`). Everything else is the shared staff theme.
 */
const type = { ...scale, bodyStrong: { ...scale.secondary, fontFamily: scale.bodyStrong.fontFamily, fontWeight: scale.bodyStrong.fontWeight } };

export const connectThemes: ThemePair = {
  dark: { ...staffThemes.dark, type },
  light: { ...staffThemes.light, type },
};

/** `theme` for a bar of a fixed height, where body text only ever has one line: 15/19. */
export function barTheme(theme: AppTheme): AppTheme {
  return { ...theme, type: { ...theme.type, secondary: { ...theme.type.secondary, lineHeight: 19 } } };
}
