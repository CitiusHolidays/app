import { type AppTheme, customerDarkTheme, customerTheme, ThemeProvider } from '@citius/ui';
import { render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

const metrics = { frame: { height: 844, width: 390, x: 0, y: 0 }, insets: { bottom: 34, left: 0, right: 0, top: 47 } };

/** The element inside the providers every screen needs; also for `rerender`. */
export function themed(element: ReactElement, theme: AppTheme = customerTheme) {
  return (
    <SafeAreaProvider initialMetrics={metrics}>
      <ThemeProvider theme={theme}>{element}</ThemeProvider>
    </SafeAreaProvider>
  );
}

export async function renderWithTheme(element: ReactElement, theme?: AppTheme) {
  return render(themed(element, theme));
}

/** The light theme's colours that the dark one does not share: none of them belongs on a dark screen. */
const LIGHT_ONLY = new Set(
  Object.values(customerTheme.color)
    .map((colour) => colour.toLowerCase())
    .filter((colour) => !Object.values(customerDarkTheme.color).some((dark) => dark.toLowerCase() === colour))
);

interface Drawn {
  props: Record<string, unknown>;
  type: string;
  children: (Drawn | string)[] | null;
}

/** Collects light-only colours from one prop: a string, a list of them (a gradient), or a flat style. */
function coloursOf(value: unknown, found: string[], where: string, depth = 0) {
  if (typeof value === 'string') {
    if (LIGHT_ONLY.has(value.toLowerCase())) found.push(`${where}: ${value}`);
  } else if (Array.isArray(value)) {
    if (depth < 3) value.forEach((item, index) => coloursOf(item, found, `${where}[${index}]`, depth + 1));
  } else if (value && typeof value === 'object' && depth < 3 && !('$$typeof' in value)) {
    for (const [key, item] of Object.entries(value)) coloursOf(item, found, `${where}.${key}`, depth + 1);
  }
}

/**
 * Every light-only colour drawn on the screen now, as "<element>.<prop>: <colour>". Empty when
 * the screen draws from the dark tokens alone. Reads styles, icon tints, gradients and the refresh
 * spinner alike: any string prop, or list of them, that names a light-only colour counts.
 */
export function lightColoursDrawn(): string[] {
  const found: string[] = [];
  const visit = (node: Drawn | string) => {
    if (typeof node === 'string') return;
    for (const [key, value] of Object.entries(node.props)) {
      if (key === 'children') continue;
      // Styles are read whole; other props only as a colour or a list of them (refs and handlers are skipped).
      if (key === 'style' || key === 'contentContainerStyle') coloursOf(StyleSheet.flatten(value as never), found, `${node.type}.${key}`);
      else if (typeof value === 'string' || Array.isArray(value)) coloursOf(value, found, `${node.type}.${key}`, 2);
    }
    node.children?.forEach(visit);
  };
  const tree = screen.toJSON() as Drawn | Drawn[] | null;
  // Nothing drawn would pass vacuously.
  if (!tree) throw new Error('lightColoursDrawn: nothing is drawn on the screen');
  if (Array.isArray(tree)) tree.forEach(visit);
  else visit(tree);
  return found;
}

export { customerDarkTheme as darkTheme };
