import { type AppTheme, ThemeProvider } from '@citius/ui';
import { render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { connectThemes } from '@/lib/theme';

import { contrast, hex, laidOver } from './contrast';

const metrics = { frame: { height: 844, width: 390, x: 0, y: 0 }, insets: { bottom: 34, left: 0, right: 0, top: 47 } };

/** The element inside the providers every screen needs; also for `rerender`. */
export function withTheme(element: ReactElement, theme: AppTheme = connectThemes.light) {
  return (
    <SafeAreaProvider initialMetrics={metrics}>
      <ThemeProvider theme={theme}>{element}</ThemeProvider>
    </SafeAreaProvider>
  );
}

export async function renderWithTheme(element: ReactElement, theme?: AppTheme) {
  return render(withTheme(element, theme));
}

/** The light theme's colours that the dark one does not share: none of them belongs on a dark screen. */
const LIGHT_ONLY = new Set(
  Object.values(connectThemes.light.color)
    .map((colour) => colour.toLowerCase())
    .filter((colour) => !Object.values(connectThemes.dark.color).some((dark) => dark.toLowerCase() === colour))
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
 * the screen draws from the dark tokens alone. Reads styles, icon colours, gradients and the
 * refresh spinner alike: any string prop that names a light-only colour counts.
 */
export function lightColoursDrawn(): string[] {
  const found: string[] = [];
  const visit = (node: Drawn | string) => {
    if (typeof node === 'string') return;
    for (const [key, value] of Object.entries(node.props)) {
      if (key === 'children') continue;
      // Styles are read whole; other props only as a colour or a list of them (refs and handlers are skipped).
      if (key === 'style') coloursOf(StyleSheet.flatten(value as never), found, `${node.type}.style`);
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

export const darkTheme = connectThemes.dark;

interface Look {
  backgroundColor?: string;
  bottom?: number;
  color?: string;
  fontSize?: number;
  fontWeight?: string;
  left?: number;
  opacity?: number;
  position?: string;
  right?: number;
  top?: number;
}

/** `colour` seen through `opacity`, over `under`. */
const seen = (colour: number[], opacity: number, under: number[]) => colour.map((value, index) => Math.round(value * opacity + under[index]! * (1 - opacity)));

/** What a field shows in words, with its colour: the value typed, else the placeholder. */
function fieldWords({ placeholder, placeholderTextColor, value }: Record<string, unknown>, ink: string | undefined) {
  if (typeof value === 'string' && value) return { ink, words: value };
  return { ink: typeof placeholderTextColor === 'string' ? placeholderTextColor : undefined, words: typeof placeholder === 'string' ? placeholder : '' };
}

/**
 * Every text on the screen now that is too faint on what it lies on, as "<words>: <colour> on
 * <ground>, <contrast>": under 4.5:1, or 3:1 for text of 24 points and up. The ground is the
 * nearest coloured view, or a layer that fills the box behind the words (the night poster, and a
 * cover, whose photo is measured as the navy it loads on). A view's opacity fades all it holds, and
 * a field counts with its value, or its placeholder while empty. What is disabled does not count:
 * it may be faint (WCAG 1.4.3).
 */
export function faintWords(theme: AppTheme): string[] {
  const found: string[] = [];
  const measure = (words: string, ink: string | undefined, size: number, ground: number[], shown: (colour: number[]) => number[]) => {
    if (!ink || !words.trim()) return;
    const [text, behind] = [shown(laidOver(ink, 1, ground)), shown(ground)];
    const ratio = contrast(text, behind);
    if (ratio < (size >= 24 ? 3 : 4.5)) found.push(`${words}: ${hex(text)} on ${hex(behind)}, ${ratio.toFixed(2)}`);
  };
  /** `shown` turns a colour drawn at this level into the one on the screen, through every fade above. */
  const visit = (node: Drawn, under: number[], ink: string | undefined, size: number, above: (colour: number[]) => number[]) => {
    const look = (StyleSheet.flatten(node.props.style as never) ?? {}) as Look;
    const opacity = look.opacity ?? 1;
    if (opacity === 0 || (node.props.accessibilityState as { disabled?: boolean } | undefined)?.disabled) return;
    const shown = opacity === 1 ? above : (colour: number[]) => above(seen(colour, opacity, under));
    const colour = look.backgroundColor;
    let ground = colour && colour !== 'transparent' ? laidOver(colour, 1, under) : under;
    const own = look.color ?? ink;
    const ownSize = look.fontSize ?? size;
    if (node.type === 'TextInput') {
      const field = fieldWords(node.props, own);
      measure(field.words, field.ink, ownSize, ground, shown);
    }
    for (const child of node.children ?? []) {
      if (typeof child !== 'string') {
        visit(child, ground, own, ownSize, shown);
        const layer = (StyleSheet.flatten(child.props.style as never) ?? {}) as Look;
        const fills = layer.position === 'absolute' && [layer.top, layer.right, layer.bottom, layer.left].every((edge) => edge === 0);
        if (fills && layer.opacity !== 0 && layer.backgroundColor && layer.backgroundColor !== 'transparent') ground = laidOver(layer.backgroundColor, layer.opacity ?? 1, ground);
      } else measure(child, own, ownSize, ground, shown);
    }
  };
  const tree = screen.toJSON() as Drawn | Drawn[] | null;
  if (!tree) throw new Error('faintWords: nothing is drawn on the screen');
  for (const node of [tree].flat()) visit(node, laidOver(theme.color.paper, 1, [0, 0, 0]), undefined, 0, (colour) => colour);
  return found;
}
