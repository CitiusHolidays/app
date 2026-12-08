import { act, fireEvent, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { renderWithTheme, withTheme } from '@/test/render';

import { CountBlock } from './count-block';
import type { BusTally } from './roster-groups';

const UPDATED = new Date(2026, 11, 8, 6, 2).getTime();

/** Two buses, as on a Jaipur trip: 160 and 140 travelling. */
const buses = (first: number, second: number): BusTally[] => [
  { here: first, id: 'b1', label: 'B01', total: 160 },
  { here: second, id: 'b2', label: 'B02', total: 140 },
];

const answerOf = (tallies: readonly BusTally[]) => {
  const here = tallies.reduce((sum, tally) => sum + tally.here, 0);
  const total = tallies.reduce((sum, tally) => sum + tally.total, 0);
  return here === total ? `All ${total} here` : `${here} of ${total} here`;
};

const headcount = (tallies: readonly BusTally[]) => (
  <CountBlock answer={answerOf(tallies)} holdRoom live tallies={tallies} updatedAt={tallies.some((tally) => tally.here > 0) ? UPDATED : undefined} />
);

/** All the characters a text draws, its nested spans' included. */
function textOf(node: { readonly children: readonly unknown[] }): string {
  return node.children.map((child) => (typeof child === 'string' ? child : textOf(child as typeof node))).join('');
}

const hidden = { includeHiddenElements: true } as const;
const style = (node: { props: { style?: unknown } }) => StyleSheet.flatten(node.props.style as never) ?? {};

/** A held (unseen) text of the answer's room, laid out as a phone would. */
async function lay(text: string, layout: { height: number; y: number }) {
  const node = screen.getAllByText(text, hidden).find((each) => style(each).color === 'transparent');
  if (!node) throw new Error(`no held "${text}"`);
  await fireEvent(node, 'layout', { nativeEvent: { layout: { ...layout, width: 100, x: 0 } } });
}

const answerStyle = () => StyleSheet.flatten(screen.getByTestId('count-answer').props.style);

/** The room the bus line holds, and the line drawn over it (none before the first mark with one bus). */
function metaLines() {
  const room = screen.getByTestId('count-meta-room', hidden);
  const shown = screen.queryAllByTestId('count-meta', hidden);
  // Drawn over the room, so it takes none of its own.
  for (const line of shown) expect(style(line).position).toBe('absolute');
  return { room: textOf(room), roomColor: style(room).color, shown: shown.map(textOf) };
}

/**
 * Whether `line` takes no more room than `room`: word for word, the same characters with figures
 * left out. The figures are tabular, so each word is no wider than the room's, and the line wraps
 * at the same places or fewer.
 */
function fitsIn(line: string, room: string) {
  const words = line.split(' ');
  const roomWords = room.split(' ');
  return (
    words.length <= roomWords.length &&
    words.every((word, index) => {
      const held = roomWords[index] ?? '';
      return word.replace(/\d/g, '') === held.replace(/\d/g, '') && word.length <= held.length;
    })
  );
}

describe('the count block', () => {
  it.each([
    ['9 → 10 on one bus', [9, 99], [10, 99]],
    ['99 → 100 on the other', [10, 99], [10, 100]],
    ['the first mark', [0, 0], [1, 0]],
  ])('holds the bus line at its widest on Headcount, so %s moves nothing under it', async (_, before, after) => {
    const view = await renderWithTheme(headcount(buses(before[0] ?? 0, before[1] ?? 0)));
    const first = metaLines();
    await act(async () => view.rerender(withTheme(headcount(buses(after[0] ?? 0, after[1] ?? 0)))));
    const next = metaLines();

    // The room is the line with every bus full and a time, the same before and after, and unseen.
    expect(first.room).toBe(next.room);
    expect(first.room.replace(/\d{2}:\d{2}/, '00:00')).toBe('B01 160/160 · B02 140/140 · Updated 00:00');
    expect(first.roomColor).toBe('transparent');
    // The line drawn over it never needs more room than it.
    for (const { room, shown } of [first, next]) {
      for (const line of shown) expect(fitsIn(line, room)).toBe(true);
    }
    expect(next.shown).toEqual([`B01 ${after[0]}/160 · B02 ${after[1]}/140 · Updated 06:02`]);
    expect(first.shown).toEqual(before[0] || before[1] ? [`B01 ${before[0]}/160 · B02 ${before[1]}/140 · Updated 06:02`] : ['B01 0/160 · B02 0/140']);
  });

  it('holds the answer at its widest on Headcount, so a count gaining a figure keeps its words where they are', async () => {
    const single = (here: number): BusTally[] => [{ here, id: 'b1', label: 'B01', total: 300 }];
    const view = await renderWithTheme(headcount(single(99)));
    const room = () => screen.getByTestId('count-answer-room', hidden);
    const before = textOf(room());
    await act(async () => view.rerender(withTheme(headcount(single(100)))));
    // Its two widest states, every time: as many figures as the total with its words, and "All".
    expect(textOf(room())).toBe(before);
    expect(before).toBe('000of 300 hereAll300 here');
    expect(screen.getByTestId('count-answer').props.style).toEqual(expect.arrayContaining([expect.objectContaining({ position: 'absolute' })]));
    await act(async () => view.rerender(withTheme(headcount(single(300)))));
    expect(textOf(room())).toBe(before);
    expect(screen.getByLabelText('All 300 here')).toBeOnTheScreen();
  });

  it('puts the words under the number when the widest answer would, and beside it when it would not', async () => {
    await renderWithTheme(headcount([{ here: 99, id: 'b1', label: 'B01', total: 300 }]));

    // Large text: the widest count's words start under its number.
    await lay('000', { height: 72, y: 0 });
    await lay('of 300 here', { height: 37, y: 78 });
    expect(answerStyle().flexDirection).toBeUndefined();

    // Default text: on the number's line, baseline-aligned.
    await lay('of 300 here', { height: 24, y: 19 });
    expect(answerStyle().flexDirection).toBe('row');
  });

  it('follows the "All" state\'s own layout once everyone is here', async () => {
    const one = (here: number): BusTally[] => [{ here, id: 'b1', label: 'B01', total: 300 }];
    const view = await renderWithTheme(headcount(one(299)));
    // The count's words would go under it, but "All 300 here" with its seal fits on one line.
    await lay('000', { height: 72, y: 0 });
    await lay('of 300 here', { height: 37, y: 78 });
    await lay('All', { height: 72, y: 0 });
    await lay('300 here', { height: 37, y: 20 });
    expect(answerStyle().flexDirection).toBeUndefined();
    await act(async () => view.rerender(withTheme(headcount(one(300)))));
    expect(answerStyle().flexDirection).toBe('row');
  });

  it('draws Today’s card as before: no held room, the line as it reads', async () => {
    await renderWithTheme(<CountBlock answer="109 of 300 here" tallies={buses(10, 99)} updatedAt={UPDATED} />);
    expect(screen.queryByTestId('count-meta-room', hidden)).toBeNull();
    expect(screen.queryByTestId('count-answer-room', hidden)).toBeNull();
    expect(screen.getByText('B01 10/160 · B02 99/140 · Updated 06:02')).toBeOnTheScreen();
  });
});
