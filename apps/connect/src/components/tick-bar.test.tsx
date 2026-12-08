import { motion, staffTheme } from '@citius/ui';
import { fireEvent, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import * as Reanimated from 'react-native-reanimated';

import { renderWithTheme, withTheme } from '@/test/render';

import { TickBar } from './tick-bar';

/** One node from the rendered tree. */
type Node = ReturnType<typeof screen.getByLabelText>;
type Style = Record<string, unknown>;

const style = (node: Node) => StyleSheet.flatten(node.props.style) as Style;
const group = (marked: number) => [{ marked, total: 3 }];

/** Renders a bar of three, lays it out 300 pt wide, then marks the last traveller. */
async function completeOnScreen() {
  const view = await renderWithTheme(<TickBar groups={group(2)} />);
  await fireEvent(screen.getByLabelText('2 of 3 marked here'), 'layout', { nativeEvent: { layout: { height: 34, width: 300 } } });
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
    await fireEvent(screen.getByLabelText('3 of 3 marked here'), 'layout', { nativeEvent: { layout: { height: 34, width: 300 } } });
    expect(screen.queryByTestId('tick-sheen', { includeHiddenElements: true })).toBeNull();
  });

  it('has no sheen under reduced motion; the ticks still turn success', async () => {
    const reduced = jest.spyOn(Reanimated, 'useReducedMotion').mockReturnValue(true);
    await completeOnScreen();
    expect(screen.queryByTestId('tick-sheen', { includeHiddenElements: true })).toBeNull();
    const [line] = screen.getByLabelText('3 of 3 marked here').children as Node[];
    expect((line?.children as Node[]).map((tick) => style(tick).backgroundColor)).toEqual(Array(3).fill(staffTheme.color.success));
    reduced.mockRestore();
  });

  it('changes a tick at once on the headcount, and over 150 ms where ticking is occasional (R8, F13)', async () => {
    const ticks = () => (screen.getByLabelText(/^1 of 3/).children[0] as Node).children as Node[];
    const view = await renderWithTheme(<TickBar groups={group(1)} />);
    await fireEvent(screen.getByLabelText('1 of 3 marked here'), 'layout', { nativeEvent: { layout: { height: 34, width: 300 } } });
    expect(style(ticks()[0] as Node).transitionDuration).toBeUndefined();
    await view.rerender(withTheme(<TickBar animate groups={group(1)} label="have seen it" />));
    expect(screen.getByLabelText('1 of 3 have seen it')).toBeOnTheScreen();
    expect(style(ticks()[0] as Node)).toMatchObject({ transitionDuration: motion.quick, transitionProperty: 'backgroundColor' });
  });
});
