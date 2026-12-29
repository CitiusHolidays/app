import { customerDarkTheme, customerTheme, motion } from '@citius/ui';
import { act, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';

import { RailSkeleton } from '@/components/journeys/skeletons';
import { DeletionStepSkeleton, InviteSkeleton, PlanSkeleton, TripHeroSkeleton, TripSheetSkeleton } from '@/components/skeletons';
import { ChecklistSkeleton } from '@/features/checklist/skeleton';
import { FeedbackSkeleton } from '@/features/feedback/skeleton';
import { ThreadSkeleton, UpdatesSkeleton } from '@/components/updates/thread';

import { AboutSkeleton, PlaceNameSkeleton } from '@/features/destination/about-skeleton';

import { renderWithTheme } from './render';

jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://www.citiusholidays.com' }));
/** The name's bar lies on the header's navy or its photo. */
function OnNavy() {
  return (
    <View style={{ backgroundColor: customerTheme.color.panel }}>
      <PlaceNameSkeleton />
    </View>
  );
}

/** Every loading screen of the app, and the file its bars are in. */
const SCREENS: { draw: () => ReactElement; file: string; screen: string }[] = [
  { draw: () => <RailSkeleton label="Loading" />, file: 'components/journeys/skeletons.tsx', screen: 'Journeys' },
  { draw: () => <TripHeroSkeleton back={null} />, file: 'components/skeletons.tsx', screen: 'trip, header' },
  { draw: () => <TripSheetSkeleton label="Loading" ongoing />, file: 'components/skeletons.tsx', screen: 'trip, sheet' },
  { draw: () => <PlanSkeleton label="Loading" />, file: 'components/skeletons.tsx', screen: 'day plan' },
  { draw: () => <InviteSkeleton label="Loading" />, file: 'components/skeletons.tsx', screen: 'invite' },
  { draw: () => <DeletionStepSkeleton label="Loading" />, file: 'components/skeletons.tsx', screen: 'delete account' },
  { draw: () => <UpdatesSkeleton label="Loading" />, file: 'components/updates/thread.tsx', screen: 'Updates' },
  { draw: () => <ThreadSkeleton label="Loading" />, file: 'components/updates/thread.tsx', screen: 'a trip\'s updates' },
  { draw: () => <ChecklistSkeleton label="Loading" />, file: 'features/checklist/skeleton.tsx', screen: 'checklist' },
  { draw: () => <FeedbackSkeleton back={null} label="Loading" trip={undefined} />, file: 'features/feedback/skeleton.tsx', screen: 'feedback' },
  { draw: () => <AboutSkeleton label="Loading" />, file: 'features/destination/about-skeleton.tsx', screen: 'about the place' },
  { draw: () => <OnNavy />, file: 'features/destination/about-skeleton.tsx', screen: 'about the place, header' },
];

/**
 * The smallest difference between a bar and what it lies on, as a contrast ratio. The faintest bar
 * the owner approved is the pale fill on paper, 1.136 (R5-states, Journeys loading): anything
 * under this is fainter than a bar was ever meant to be, and a panel's own colour is 1.
 */
const LEAST_DIFFERENCE = 1.13;

const { readdirSync, readFileSync } = jest.requireActual<{
  readdirSync: (path: string, options: { withFileTypes: true }) => { isDirectory: () => boolean; name: string }[];
  readFileSync: (path: string, encoding: 'utf8') => string;
}>('node:fs');
// Jest runs from the app's folder.
const SRC = `${process.cwd()}/src`;
const DRAWS_A_BAR = /\b(Skeleton(Block|Button|Circle|Line|Paragraph|Pill|Section)|Placeholder(Bar|Rows))\b|useShowAfter\(true\)/;

/** WCAG contrast of two opaque colours, each [red, green, blue]. */
function contrast(a: number[], b: number[]) {
  const light = (rgb: number[]) => {
    const [r, g, b] = rgb.map((value) => (value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4)) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05;
  };
  return Math.max(light(a), light(b)) / Math.min(light(a), light(b));
}

/** `colour` (#rrggbb or rgba()) drawn at `opacity` over an opaque ground. */
function laidOver(colour: string, opacity: number, ground: number[]) {
  const hex = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(colour);
  const [r, g, b, a] = hex ? [...hex.slice(1).map((pair) => Number.parseInt(pair, 16)), 1] : (colour.match(/[\d.]+/g) ?? []).map(Number);
  if (a === undefined) throw new Error(`Not a colour this test reads: ${colour}`);
  return [r!, g!, b!].map((value, index) => Math.round(value * a * opacity + ground[index]! * (1 - a * opacity)));
}

interface Drawn {
  children: (Drawn | string)[] | null;
  props: Record<string, unknown>;
}
interface Patch {
  colour: string;
  opacity: number;
  /** What the patch looks like, and the nearest coloured view it lies on, both opaque. */
  seen: number[];
  under: number[];
}

/** Every coloured view on the screen, in drawing order. */
function patches(): Patch[] {
  const found: Patch[] = [];
  const visit = (node: Drawn | string, under: number[]) => {
    if (typeof node === 'string') return;
    const { backgroundColor: colour, opacity = 1 } = (StyleSheet.flatten(node.props.style as never) ?? {}) as { backgroundColor?: string; opacity?: number };
    let ground = under;
    if (colour) {
      ground = laidOver(colour, opacity, under);
      found.push({ colour, opacity, seen: ground, under });
    }
    node.children?.forEach((child) => visit(child, ground));
  };
  const tree = screen.toJSON() as Drawn | Drawn[] | null;
  if (!tree) throw new Error('Nothing is drawn on the screen');
  for (const node of [tree].flat()) visit(node, [0, 0, 0]);
  return found;
}

/**
 * The loading bars on the screen. A bar is a coloured view that stays clear for its first 300 ms
 * (`useShowAfter`), which every bar does and no panel does, so a bar of any colour is found.
 */
async function loadingBars() {
  const waiting = patches();
  await act(() => jest.advanceTimersByTime(motion.showAfter));
  const shown = patches();
  expect(shown).toHaveLength(waiting.length);
  return shown.filter((_patch, index) => waiting[index]!.opacity === 0);
}

const hex = (rgb: number[]) => `#${rgb.map((value) => value.toString(16).padStart(2, '0')).join('')}`;

/** Every source file that draws a loading bar. */
function filesWithBars(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return filesWithBars(path);
    if (!entry.name.endsWith('.tsx') || entry.name.endsWith('.test.tsx')) return [];
    return DRAWS_A_BAR.test(readFileSync(path, 'utf8')) ? [path.slice(SRC.length + 1)] : [];
  });
}

beforeEach(() => {
  jest.useFakeTimers();
  // Reduced motion holds a breathing bar at its full strength, the colour it is meant to have.
  jest.spyOn(jest.requireMock('react-native-reanimated'), 'useReducedMotion').mockReturnValue(true);
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe.each([customerTheme, customerDarkTheme])('loading bars, $name', (theme) => {
  it.each(SCREENS)('show on what they lie on: $screen', async ({ draw }) => {
    await renderWithTheme(<View style={{ backgroundColor: theme.color.paper }}>{draw()}</View>, theme);
    const bars = await loadingBars();
    expect(bars.length).toBeGreaterThan(0);
    const lost = bars.filter(({ seen, under }) => contrast(seen, under) < LEAST_DIFFERENCE);
    expect(lost.map(({ seen, under }) => `bar ${hex(seen)} on ${hex(under)}: ${contrast(seen, under).toFixed(2)}`)).toEqual([]);
  });
});

describe.each([customerTheme, customerDarkTheme])('a loading screen with a panel of its own, $name', (theme) => {
  it.each([
    ['the Journeys card', () => <RailSkeleton label="Loading" />],
    ["the trip's header", () => <TripHeroSkeleton back={null} />],
  ])('shows it on the page: %s', async (_name, draw) => {
    await renderWithTheme(<View style={{ backgroundColor: theme.color.paper }}>{draw()}</View>, theme);
    const [, panel] = patches();
    expect(contrast(panel!.seen, panel!.under)).toBeGreaterThanOrEqual(LEAST_DIFFERENCE);
  });
});

it('covers every file that draws a loading bar', () => {
  expect(filesWithBars(SRC).sort()).toEqual([...new Set(SCREENS.map(({ file }) => file))].sort());
});
