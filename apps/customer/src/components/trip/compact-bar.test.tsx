import { customerTheme } from '@citius/ui';
import { fireEvent, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { StyleSheet, type ViewStyle } from 'react-native';
import { makeMutable } from 'react-native-reanimated';

import { RoundBackButton } from '@/components/round-button';
import { renderWithTheme, themed } from '@/test/render';

import { CompactBar, PinnedBack } from './compact-bar';

jest.mock('expo-router', () => ({ router: { back: jest.fn(), canGoBack: () => true } }));
jest.mock('@/i18n/i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
jest.mock('@citius/ui/src/haptics', () => ({ haptic: jest.fn() }));

const TOP = 676;
/** The header's words start here; Back's foot is 47 + 8 + 48 down the screen. */
const WORDS = 480;
const SIZE = customerTheme.minTarget;
const FOOT = 47 + 8 + SIZE;

type Node = ReturnType<typeof screen.getByTestId>;
const styleOf = (node: Node) => (StyleSheet.flatten(node.props.style) ?? {}) as ViewStyle & { transform?: { translateY?: number }[] };
const under = (node: Node): Node[] => [node, ...node.children.flatMap((child) => (typeof child === 'string' ? [] : under(child)))];

/** How clearly a view is seen, how far down it stands, and whether a finger and a screen reader find it: a wholly clear one neither does (iPhone). */
function there(from: Node) {
  let [opacity, down, touched, said] = [1, 0, true, true];
  for (let node: Node | null = from; node; node = node.parent) {
    const style = styleOf(node);
    opacity *= (style.opacity as number | undefined) ?? 1;
    down += ((style.top as number | undefined) ?? 0) + (style.transform?.[0]?.translateY ?? 0);
    if (node.props.pointerEvents === 'none') touched = false;
    if (node.props.accessibilityElementsHidden || node.props.importantForAccessibility === 'no-hide-descendants') said = false;
  }
  return { down, opacity, said: said && opacity > 0, touched: touched && opacity > 0 };
}

const page = (y: number, onSheet: boolean, bar: boolean) => {
  const parts = { onSheet, scrollY: makeMutable(y), sheetTop: makeMutable(TOP) };
  return (
    <>
      <PinnedBack bar={bar} {...parts} wordsTop={makeMutable(WORDS)} />
      {bar ? <CompactBar title="Kashmir" {...parts} /> : null}
    </>
  );
};

/** The Back on the screen: the looks that show, and what of it is touched and said. */
function backs() {
  const all = under(screen.getByTestId('pinned-back', { includeHiddenElements: true }));
  // A look is its disc: the round, bordered face an arrow lies on.
  const looks = all.filter((node) => styleOf(node).borderWidth === 1 && styleOf(node).width === SIZE).map((node) => ({ ...there(node), fill: styleOf(node).backgroundColor }));
  const buttons = all.filter((node) => node.props.accessibilityRole === 'button').map(there);
  return {
    disc: there(screen.getByTestId('back-disc', { includeHiddenElements: true })).opacity,
    down: [...new Set([...looks, ...buttons].map(({ down }) => down))],
    said: buttons.filter(({ said }) => said).length,
    seen: looks.filter(({ opacity }) => opacity > 0).map(({ fill, opacity }) => ({ fill, opacity })),
    touched: buttons.filter(({ touched }) => touched).length,
  };
}

async function at(y: number, bar = true) {
  const view = await renderWithTheme(page(y, y >= TOP, bar));
  const found = backs();
  await view.unmount();
  return found;
}

const { glass, raised } = customerTheme.color;

describe('the way back on the trip page', () => {
  // The page says that the sheet is under the bar only once it is, and a little late: whichever it says, at every point, there is one Back.
  it.each([
    ['down', false],
    ['down', true],
    ['up', false],
    ['up', true],
  ] as const)('is one Back, seen, touched and said as one, at every point on the way %s (sheet said to be under the bar: %s)', async (way, onSheet) => {
    const points = Array.from({ length: 121 }, (_, index) => TOP - 80 + index);
    const view = await renderWithTheme(page(way === 'down' ? 0 : TOP + 60, onSheet, true));
    const wrong = [];
    for (const y of way === 'down' ? points : points.toReversed()) {
      await view.rerender(themed(page(y, onSheet, true)));
      const { down, said, seen, touched } = backs();
      const fill = y >= TOP - 24 ? raised : glass;
      if (said !== 1 || touched !== 1 || down.length !== 1 || JSON.stringify(seen) !== JSON.stringify([{ fill, opacity: 1 }])) wrong.push({ down, said, seen, touched, y });
    }
    expect(wrong).toEqual([]);
  });

  it('is there from the top of the page to well under the bar, going up only the 4 points to the bar', async () => {
    for (let y = 0; y <= TOP + 60; y += 12) {
      const { down, said, seen, touched } = await at(y);
      expect({ said, seen: seen.map(({ opacity }) => opacity), touched, y }).toEqual({ said: 1, seen: [1], touched: 1, y });
      expect(down).toHaveLength(1);
      expect(down[0]).toBeLessThanOrEqual(47 + 8);
      expect(down[0]).toBeGreaterThanOrEqual(47 + 4);
    }
  });

  it('goes back when it is pressed, also while the bar comes in', async () => {
    for (const y of [0, TOP - 24, TOP - 1, TOP]) {
      const view = await renderWithTheme(page(y, y >= TOP, true));
      jest.mocked(router.back).mockClear();
      await fireEvent.press(screen.getByRole('button', { name: 'common.back' }), { currentTarget: undefined });
      expect({ went: jest.mocked(router.back).mock.calls.length, y }).toEqual({ went: 1, y });
      await view.unmount();
    }
  });

  it('is glass over the photo alone, and on a solid disc before any of the words is under it', async () => {
    expect((await at(0)).disc).toBe(0);
    expect((await at(WORDS - FOOT - 24)).disc).toBe(0);
    for (let y = WORDS - FOOT; y < TOP - 24; y += 12) expect({ disc: (await at(y)).disc, y }).toEqual({ disc: 1, y });
  });

  it('stays when there is no bar to come, as while the trip is still on its way', async () => {
    expect(await at(TOP + 60, false)).toMatchObject({ said: 1, seen: [{ fill: glass, opacity: 1 }], touched: 1 });
  });

  it('draws the arrow of the round Back on every other page, over the photo and on the bar', async () => {
    const arrows = () => under(screen.root!).flatMap((node) => ('name' in node.props || 'tintColor' in node.props ? [JSON.stringify([node.type, node.props.name, node.props.size, node.props.tintColor])] : []));
    const alone = [];
    for (const onPaper of [false, true]) {
      const view = await renderWithTheme(<RoundBackButton onPaper={onPaper} />);
      alone.push(...arrows());
      await view.unmount();
    }
    await renderWithTheme(page(TOP, true, true));
    expect(alone).toHaveLength(2);
    expect(arrows()).toEqual(alone);
  });
});
