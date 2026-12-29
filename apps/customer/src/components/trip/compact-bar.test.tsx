import { customerTheme } from '@citius/ui';
import { screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { makeMutable } from 'react-native-reanimated';

import { renderWithTheme } from '@/test/render';

import { CompactBar, PinnedBack } from './compact-bar';

jest.mock('expo-router', () => ({ router: {} }));
jest.mock('@/i18n/i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));

const TOP = 676;
/** The header's words start here; Back's foot is 47 + 8 + 48 down the screen. */
const WORDS = 480;
const FOOT = 47 + 8 + customerTheme.minTarget;

/** Every Back on the screen with the page scrolled this far: how clearly it is seen, where, and what of it is touched and said. */
async function at(y: number, bar = true) {
  const parts = { onSheet: y >= TOP, scrollY: makeMutable(y), sheetTop: makeMutable(TOP) };
  const view = await renderWithTheme(
    <>
      <PinnedBack bar={bar} {...parts} wordsTop={makeMutable(WORDS)} />
      {bar ? <CompactBar title="Kashmir" {...parts} /> : null}
    </>
  );
  type Node = ReturnType<typeof screen.getByTestId>;
  const above = (from: Node) => {
    let [opacity, down, touched] = [1, 0, true];
    for (let node: Node | null = from; node; node = node.parent) {
      const style = (StyleSheet.flatten(node.props.style) ?? {}) as { opacity?: number; top?: number; transform?: { translateY?: number }[] };
      opacity *= style.opacity ?? 1;
      down += (style.top ?? 0) + (style.transform?.[0]?.translateY ?? 0);
      if (node.props.pointerEvents === 'none') touched = false;
    }
    return { down, opacity, touched };
  };
  const backs = screen.getAllByRole('button', { hidden: true }).map(above);
  const disc = above(screen.getByTestId('back-disc', { includeHiddenElements: true })).opacity;
  const said = screen.queryAllByRole('button', { name: 'common.back' }).length;
  await view.unmount();
  return { backs, disc, said };
}

describe('the way back on the trip page', () => {
  it('is one Back, wholly there, wherever the page is scrolled to: one arrow seen, one touched, one said, in one place', async () => {
    for (let y = 0; y <= TOP + 60; y += 4) {
      const { backs, said } = await at(y);
      const seen = backs.filter(({ opacity }) => opacity > 0);
      expect({ seen: seen.map(({ opacity }) => opacity), y }).toEqual({ seen: [1], y });
      expect(backs.filter(({ touched }) => touched)).toHaveLength(1);
      expect(said).toBe(1);
      // Both looks stand on the same spot, which only goes up the 4 points to the bar's own.
      expect(new Set(backs.map(({ down }) => down)).size).toBe(1);
      expect(seen[0]!.down).toBeLessThanOrEqual(47 + 8);
      expect(seen[0]!.down).toBeGreaterThanOrEqual(47 + 4);
    }
  });

  it('is glass over the photo alone, and on a solid disc before any of the words is under it', async () => {
    expect((await at(0)).disc).toBe(0);
    expect((await at(WORDS - FOOT - 24)).disc).toBe(0);
    for (let y = WORDS - FOOT; y < TOP - 24; y += 12) expect({ disc: (await at(y)).disc, y }).toEqual({ disc: 1, y });
  });

  it('stays when there is no bar to come, as while the trip is still on its way', async () => {
    expect((await at(TOP + 60, false)).backs).toMatchObject([{ opacity: 1, touched: true }]);
  });
});
