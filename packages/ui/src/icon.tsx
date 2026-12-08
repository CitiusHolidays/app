import { type AndroidSymbol, type SFSymbol, SymbolView } from "expo-symbols";

import { useAppTheme } from "./primitives";

/**
 * One icon's names: an SF Symbol for iOS, a Material Symbol for Android and web. Checked against
 * expo-symbols' lists, so a misspelt name fails to compile.
 */
export interface IconNames {
  ios: SFSymbol;
  md: AndroidSymbol;
}

/** One icon in two systems: an SF Symbol on iOS, a Material Symbol on Android and web. */
export function Icon({ color, ios, md, size = 20 }: IconNames & { color?: string; size?: number }) {
  const theme = useAppTheme();
  return <SymbolView name={{ android: md, ios, web: md }} size={size} tintColor={color ?? theme.color.ink} weight="medium" />;
}
