import { motion } from '@citius/ui';
import { fireEvent, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import * as Reanimated from 'react-native-reanimated';

import { renderWithTheme, withTheme } from '@/test/render';
import { connectThemes } from '@/lib/theme';

import { TickBar } from './tick-bar';

/** One node from the rendered tree. */
type Node = ReturnType<typeof screen.getByLabelText>;
type Style = Record<string, unknown>;

const style = (node: Node) => StyleSheet.flatten(node.props.style) as Style;
const group = (marked: number) => [{ marked, total: 3 }];
/** Every tick's fill in the bar labelled `label`: bar → run → track → fill. */
const fills = (label: string) =>
  (screen.getByLabelText(label).children as Node[]).flatMap((run) => (run.children as Node[]).flatMap((track) => (track.children as Node[]) ?? []));

/** Renders a bar of three, lays it out 300 pt wide, then marks the last traveller. */
async function completeOnScreen() {
  const view = await renderWithTheme(<TickBar groups={group(2)} />);
  await fireEvent(screen.getByLabelText('2 of 3 marked here'), 'layout', { nativeEvent: { layout: { height: 24, width: 300 } } });
  await view.rerender(withTheme(<TickBar groups={group(3)} />));
}

describe('TickBar', () => {
  it('sweeps one sheen from t=80, sideways only, so the moment ends by 600 ms (CH1, I23)', async () => {
    await completeOnScreen();
    const sheen = style(screen.getByTestId('tick-sheen', { includeHiddenElements: true }));
    expect(sheen.animationDelay).toBe(motion.sheenAt);
    expect(sheen.animationDuration).toBe(motion.sheen);
    expect(motion.sheenAt + motion.sheen).toBeLessThanOrEqual(600);
    const keyframes = sheen.animationName as Record<'from' | 'to', Style>;
    expect(Object.keys(keyframes.from)).toEqual(['transform']);
    expect(keyframes.to).toEqual({ transform: [{ translateX: 300 }] });
  });

  it('leaves a count that opens complete still', async () => {
    await renderWithTheme(<TickBar groups={group(3)} />);
    await fireEvent(screen.getByLabelText('3 of 3 marked here'), 'layout', { nativeEvent: { layout: { height: 24, width: 300 } } });
    expect(screen.queryByTestId('tick-sheen', { includeHiddenElements: true })).toBeNull();
  });

  it('has no sheen under reduced motion; the ticks still turn success', async () => {
    const reduced = jest.spyOn(Reanimated, 'useReducedMotion').mockReturnValue(true);
    await completeOnScreen();
    expect(screen.queryByTestId('tick-sheen', { includeHiddenElements: true })).toBeNull();
    expect(fills('3 of 3 marked here').map((fill) => style(fill).backgroundColor)).toEqual(Array(3).fill(connectThemes.light.color.success));
    reduced.mockRestore();
  });

  it('fills a tick at once on the headcount, and over 150 ms where ticking is occasional (R8, F13)', async () => {
    const view = await renderWithTheme(<TickBar groups={group(1)} />);
    await fireEvent(screen.getByLabelText('1 of 3 marked here'), 'layout', { nativeEvent: { layout: { height: 24, width: 300 } } });
    expect(style(fills('1 of 3 marked here')[0]!).transitionDuration).toBeUndefined();
    await view.rerender(withTheme(<TickBar animate groups={group(1)} label="have seen it" />));
    const [first, second] = fills('1 of 3 have seen it');
    // The fill, out of flow and childless, grows; an empty tick keeps its fill at nothing, ready to grow.
    expect(style(first!)).toMatchObject({ height: '100%', transitionDuration: motion.quick, transitionProperty: 'height' });
    expect(style(second!)).toMatchObject({ height: '0%' });
  });

  it('draws 300 travellers as 30 tall ticks, each filled from the bottom by its share marked (mockup A)', async () => {
    await renderWithTheme(<TickBar groups={[{ marked: 14, total: 160 }, { marked: 0, total: 140 }]} night />);
    await fireEvent(screen.getByLabelText('14 of 300 marked here'), 'layout', { nativeEvent: { layout: { height: 24, width: 326 } } });
    const runs = screen.getByLabelText('14 of 300 marked here').children as Node[];
    expect(runs).toHaveLength(2);
    expect(runs.map((run) => (run.children as Node[]).length)).toEqual([16, 14]);
    const heights = fills('14 of 300 marked here').map((fill) => style(fill).height);
    expect(heights).toEqual(['100%', '40%']);
    // On the poster: white fill on the faint white track.
    expect(style(fills('14 of 300 marked here')[0]!).backgroundColor).toBe(connectThemes.light.color.onNavy);
    expect(style((runs[0]!.children as Node[])[0]!).backgroundColor).toBe(connectThemes.light.color.onNavyOff);
  });

  it("puts each bus's count under its own run when asked and they fit", async () => {
    await renderWithTheme(<TickBar captions={['B01 · 14 of 160', 'B02 · 0 of 140']} groups={[{ marked: 14, total: 160 }, { marked: 0, total: 140 }]} />);
    expect(screen.queryByTestId('tick-captions', { includeHiddenElements: true })).toBeNull();
    await fireEvent(screen.getByLabelText('14 of 300 marked here'), 'layout', { nativeEvent: { layout: { height: 24, width: 326 } } });
    const captions = screen.getByTestId('tick-captions', { includeHiddenElements: true }).children as Node[];
    expect(captions.map((caption) => style(caption).textAlign)).toEqual(['left', 'right']);
    expect(screen.getByText('B02 · 0 of 140', { includeHiddenElements: true })).toBeOnTheScreen();
  });
});
