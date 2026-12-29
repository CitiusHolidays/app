import { type AppTheme, staffThemes } from '@citius/ui';
import { contrast } from '@citius/ui/src/contrast-for-tests';
import { act, screen } from '@testing-library/react-native';
import { Dimensions, StyleSheet } from 'react-native';

import { renderWithTheme } from '@/test/render';

import { NativeAccessoryContent } from './native-accessory';
import type { AccessoryWords } from './today-accessory';

let mockPlacement = 'regular';
const mockWords: AccessoryWords = {
  figure: '97/126 here',
  note: { before: true, text: 'Offline' },
  orb: 'offline',
  spoken: '10:15 for K01. Offline · 97/126 here',
  title: { named: true, rest: 'for K01', short: 'for 1 coach', time: '10:15' },
};
jest.mock('expo-router', () => ({ router: {}, usePathname: () => '/' }));
jest.mock('expo-router/native-tabs', () => ({ NativeTabs: { BottomAccessory: { usePlacement: () => mockPlacement } } }));
jest.mock('./today-accessory', () => ({ ...jest.requireActual('./today-accessory'), useAccessoryWords: () => mockWords }));
jest.mock('./trips-context', () => ({ useTrips: () => ({}) }));
jest.mock('@/features/gate/session', () => ({ useStaffSession: () => ({}) }));
jest.mock('@/features/field-sync/field-sync-context', () => ({ useFieldSync: () => ({ items: [] }) }));
jest.mock('@/features/expenses/outbox-context', () => ({ useOutbox: () => ({ items: [] }) }));

type Node = { children?: readonly (Node | string)[]; props: Record<string, unknown> };
interface Look { backgroundColor?: string; borderRadius?: number; color?: string; flex?: number; opacity?: number }
const lookOf = (node: Node) => (StyleSheet.flatten(node.props.style as never) ?? {}) as Look;

/** Every word drawn, with its colour and the nearest ground under it; null is the system's glass. */
function wordsOn(node: Node, ground: string | null = null, ink?: string): { ground: string | null; ink?: string; words: string }[] {
  const look = lookOf(node);
  if (look.opacity === 0) return [];
  const under = look.backgroundColor ?? ground;
  const own = look.color ?? ink;
  return (node.children ?? []).flatMap((child) => (typeof child === 'string' ? (child.trim() ? [{ ground: under, ink: own, words: child }] : []) : wordsOn(child, under, own)));
}

const phone = Dimensions.get('window');
const textSize = (fontScale: number) => act(async () => Dimensions.set({ screen: { ...phone, fontScale }, window: { ...phone, fontScale } }));
afterAll(() => textSize(phone.fontScale));

const themes: [string, AppTheme][] = [['day', staffThemes.light], ['night', staffThemes.dark]];
describe.each(themes)('the bar iOS 26 draws on its glass, by %s', (_name, theme) => {
  it.each(['regular', 'inline'])('holds every word at 4.5:1 on its own solid ground, edge to edge (%s)', async (placement) => {
    mockPlacement = placement;
    await textSize(1);
    await renderWithTheme(<NativeAccessoryContent />, theme);
    const slot = screen.getByTestId('accessory-slot') as unknown as Node;
    // As tall and as wide as what the system gives, in its round shape, and nothing shows through.
    expect(lookOf(slot)).toMatchObject({ backgroundColor: theme.color.bar, borderRadius: theme.radius.pill, flex: 1 });
    expect(theme.color.bar).toMatch(/^#[0-9a-f]{6}$/i);
    const drawn = wordsOn(slot);
    expect(drawn.map(({ words }) => words)).toEqual(expect.arrayContaining(['10:15', 'for K01', 'Offline']));
    for (const { ground, ink, words } of drawn) {
      expect({ ground, words }).toMatchObject({ ground: expect.any(String) });
      expect(contrast(ink!, ground!)).toBeGreaterThanOrEqual(4.5);
    }
    // The orb keeps its own navy square, so it never lies on the glass either.
    expect(lookOf(screen.getByTestId('bar-picture') as unknown as Node).backgroundColor).toBe(theme.color.panel);
  });
});
