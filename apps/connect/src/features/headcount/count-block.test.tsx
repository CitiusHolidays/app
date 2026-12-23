import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { baselineDrop, typeSteps } from '@citius/ui';
import { Dimensions, StyleSheet } from 'react-native';

import { renderWithTheme, withTheme } from '@/test/render';
import { unseenBy } from '@/test/unseen';
import { connectThemes } from '@/lib/theme';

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

/**
 * A held (unseen) part of the answer's room, laid out as a phone would: its words by their text, or
 * its figures by their first glyph (the layout reaches the ticker that holds them).
 */
async function lay(text: string, layout: { height: number; y: number }) {
  const node = screen.getAllByText(text, hidden).find((each) => unseenBy(each));
  if (!node) throw new Error(`no held "${text}"`);
  // Layout does not bubble: fire it on the view that listens (the words, or the ticker round a glyph).
  let target: typeof node | null = node;
  while (target && typeof target.props.onLayout !== 'function') target = target.parent;
  if (!target) throw new Error(`nothing listens for the layout of held "${text}"`);
  await fireEvent(target, 'layout', { nativeEvent: { layout: { ...layout, width: 100, x: 0 } } });
}

/** One text per glyph, as `Ticker` draws a value: each figure with the style it is drawn in. */
function glyphsIn(testID: string) {
  return within(screen.getByTestId(testID, hidden))
    .queryAllByText(/^\S$/, hidden)
    .map((node) => ({ char: textOf(node), style: style(node) }));
}

/** A text's look without its colour, which plays no part in the room it takes. */
const shape = ({ color: _, ...rest }: Record<string, unknown>) => rest;

const answerStyle = () => StyleSheet.flatten(screen.getByTestId('count-answer').props.style);

/** The room the bus line holds, and the line drawn over it (none before the first mark with one bus). */
function metaLines() {
  const room = screen.getByTestId('count-meta-room', hidden);
  const shown = screen.queryAllByTestId('count-meta', hidden);
  // Drawn over the room, so it takes none of its own.
  for (const line of shown) expect(style(line).position).toBe('absolute');
  return { room: textOf(room), roomUnseen: unseenBy(room) !== null, shown: shown.map(textOf) };
}

/**
 * Whether `line` takes no more room than `room`: word for word, the same characters with figures
 * left out. The figures are tabular, so each word is no wider than the room's, and the line wraps
 * at the same places or fewer.
 */
function fitsIn(line: string, room: string) {
  if (line === '') return true;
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

    // The room is the same before and after, unseen, and the line drawn at its widest (every bus
    // full, at a time) takes it all.
    expect(first.room).toBe(next.room);
    expect(first.roomUnseen).toBe(true);
    expect(`B01 160/160 · B02 140/140 · Updated 06:02`.replace(/\d/g, '0')).toBe(first.room.replace(/\d/g, '0'));
    // The line drawn over it never needs more room than it.
    for (const { room, shown } of [first, next]) {
      for (const line of shown) expect(fitsIn(line, room)).toBe(true);
    }
    expect(next.shown).toEqual([`B01 ${after[0]}/160 · B02 ${after[1]}/140 · Updated 06:02`]);
    expect(first.shown).toEqual(before[0] || before[1] ? [`B01 ${before[0]}/160 · B02 ${before[1]}/140 · Updated 06:02`] : ['B01 0/160 · B02 0/140']);
  });

  it('holds the answer at its widest on Headcount, so a count gaining a figure keeps its words where they are', async () => {
    const single = (here: number): BusTally[] => [{ here, id: 'b1', label: 'B01', total: 300 }];
    const room = () => textOf(screen.getByTestId('count-answer-room', hidden));
    const drawn = () => textOf(screen.getByTestId('count-answer'));

    // The room is the drawn answer's two widest states, each as it is first drawn (a change rolls
    // the old figures out, so read neither mid-roll): the widest count short of everyone, its
    // figures as 0s, and "All" with its words.
    await renderWithTheme(headcount(single(299)));
    const widest = drawn().replace(/^\d+/, (figures) => '0'.repeat(figures.length));
    const view = await renderWithTheme(headcount(single(300)));
    expect(screen.getByLabelText('All 300 here')).toBeOnTheScreen();
    const held = room();
    expect(held).toBe(widest + drawn());

    // The same room at every count, drawn over it rather than beside it.
    for (const here of [0, 9, 10, 99, 100, 299, 300]) {
      await act(async () => view.rerender(withTheme(headcount(single(here)))));
      expect(room()).toBe(held);
      expect(screen.getByTestId('count-answer').props.style).toEqual(expect.arrayContaining([expect.objectContaining({ position: 'absolute' })]));
    }
  });

  it.each([10, 100, 1000])(
    'holds room for the total itself when the roster came down only in part, as it reads "%i of %i here", never "All"',
    async (total) => {
      // A partial roster (`headcountAnswer`): everyone loaded marked is still a count.
      await renderWithTheme(
        <CountBlock answer={`${total} of ${total} here`} holdRoom live tallies={[{ here: total, id: 'b1', label: 'B01', total }]} updatedAt={UPDATED} />
      );
      const heldFigures = glyphsIn('count-answer-room').filter((glyph) => /\d/.test(glyph.char));
      const drawnFigures = glyphsIn('count-answer').filter((glyph) => /\d/.test(glyph.char));
      expect(drawnFigures).toHaveLength(String(total).length);
      expect(heldFigures.length).toBeGreaterThanOrEqual(drawnFigures.length);
    }
  );

  it('draws the held figures as the count draws them, one tabular glyph at a time, so they take the same width', async () => {
    const view = await renderWithTheme(headcount([{ here: 299, id: 'b1', label: 'B01', total: 300 }]));
    const held = glyphsIn('count-answer-room');
    const counted = glyphsIn('count-answer');
    // One text per glyph in both: tracking and kerning between glyphs apply to neither.
    expect(held.map((glyph) => glyph.char)).toEqual(['0', '0', '0', 'A', 'l', 'l']);
    expect(counted.map((glyph) => glyph.char)).toEqual(['2', '9', '9']);
    for (const glyph of held) expect(shape(glyph.style)).toEqual(shape(counted[0]!.style));
    await act(async () => view.rerender(withTheme(headcount([{ here: 300, id: 'b1', label: 'B01', total: 300 }]))));
    expect(shape(glyphsIn('count-answer')[0]!.style)).toEqual(shape(held[3]!.style));
    expect(held[0]!.style.fontVariant).toEqual(['tabular-nums']);
  });

  it('keeps every figure the room is measured from tabular, held and drawn alike', async () => {
    await renderWithTheme(headcount(buses(10, 99)));
    const words = (text: string) => screen.getAllByText(text, hidden).map(style);
    const figures = [
      ...glyphsIn('count-answer-room').map((glyph) => glyph.style),
      ...glyphsIn('count-answer').map((glyph) => glyph.style),
      ...words('of 300 here'),
      ...words('300 here'),
      style(screen.getByTestId('count-meta-room', hidden)),
      style(screen.getByTestId('count-meta')),
    ];
    // Held: "000" and "All" by glyph, "of 300 here", "300 here", the bus line's room. Drawn: "109"
    // by glyph, "of 300 here", the bus line.
    expect(figures).toHaveLength(6 + 3 + 2 + 1 + 1 + 1);
    for (const each of figures) expect(each.fontVariant).toEqual(['tabular-nums']);
  });

  it.each([
    ['at 0', [0, 0]],
    ['part way', [10, 99]],
    ['at All', [160, 140]],
  ])('hides every held copy %s with its container at opacity 0, out of reach and unread, never with a clear text colour', async (_, [first, second]) => {
    // Android takes a `transparent` text colour as no colour and draws the copy in black over the
    // real count ("All" over "000 of 300 here"). Opacity on a view is drawn as set on both platforms.
    await renderWithTheme(headcount(buses(first ?? 0, second ?? 0)));
    const held = [screen.getByTestId('count-answer-room', hidden), screen.getByTestId('count-meta-room', hidden)];
    for (const copy of held) {
      const container = unseenBy(copy);
      expect(container).not.toBeNull();
      expect(container!.props).toMatchObject({ accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants', pointerEvents: 'none' });
    }
    // Nothing in the card relies on its colour to stay unseen, held or drawn.
    const texts = screen.getAllByText(/[\s\S]*/, hidden);
    expect(texts.length).toBeGreaterThan(0);
    for (const text of texts) expect(style(text).color).not.toBe('transparent');
    // What is drawn is not inside the held room.
    for (const drawn of [screen.getByTestId('count-answer'), ...screen.queryAllByTestId('count-meta')]) expect(unseenBy(drawn)).toBeNull();
  });

  it('puts the words under the number when the widest answer would, and beside it when it would not', async () => {
    await renderWithTheme(headcount([{ here: 99, id: 'b1', label: 'B01', total: 300 }]));

    // Large text: the widest count's words start under its number.
    await lay('0', { height: 72, y: 0 });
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
    await lay('0', { height: 72, y: 0 });
    await lay('of 300 here', { height: 37, y: 78 });
    await lay('A', { height: 72, y: 0 });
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

  describe('the band on the poster (mockup A)', () => {
    const window = Dimensions.get('window');
    const atScale = (fontScale: number) => act(async () => Dimensions.set({ screen: { ...window, fontScale }, window: { ...window, fontScale } }));
    afterEach(async () => {
      await act(async () => Dimensions.set({ screen: window, window }));
    });

    it('sets the figure in the serif and the words on its baseline', async () => {
      await atScale(1);
      await renderWithTheme(<CountBlock answer="14 of 300 here" night tallies={buses(9, 5)} />);
      const glyph = screen.getAllByText('1', hidden)[0]!;
      expect(style(glyph)).toMatchObject(typeSteps.bandCount);
      expect(style(glyph).fontFamily).toBe(connectThemes.light.font.display.postScriptName);
      // Laid out foot to foot, the words are raised by the gap between the two baselines.
      const drop = (face: 'display' | 'sans', size: number, line: number) => baselineDrop(face, size, line);
      const body = connectThemes.light.type.secondary;
      expect(style(screen.getByTestId('count-words', hidden)).paddingBottom).toBe(Math.round(drop('display', typeSteps.bandCount.fontSize, typeSteps.bandCount.lineHeight) - drop('sans', body.fontSize, body.lineHeight)));
    });

    it("puts each bus's count under its own run of ticks, and drops them from the line under the bar", async () => {
      await atScale(1);
      await renderWithTheme(<CountBlock answer="14 of 300 here" night tallies={buses(9, 5)} updatedAt={UPDATED} />);
      await fireEvent(screen.getByLabelText('14 of 300 here'), 'layout', { nativeEvent: { layout: { height: 120, width: 326 } } });
      await fireEvent(screen.getByLabelText('14 of 300 marked here', hidden), 'layout', { nativeEvent: { layout: { height: 24, width: 326 } } });
      expect(screen.getByText('B01 · 9 of 160', hidden)).toBeOnTheScreen();
      expect(screen.getByText('Updated 06:02', hidden)).toBeOnTheScreen();
    });

    it('keeps the counts in one line at large text, where words under a run would not fit', async () => {
      await atScale(2);
      await renderWithTheme(<CountBlock answer="14 of 300 here" night tallies={buses(9, 5)} updatedAt={UPDATED} />);
      await fireEvent(screen.getByLabelText('14 of 300 here'), 'layout', { nativeEvent: { layout: { height: 120, width: 326 } } });
      expect(screen.queryByTestId('tick-captions', hidden)).toBeNull();
      expect(screen.getByText('B01 9/160 · B02 5/140 · Updated 06:02', hidden)).toBeOnTheScreen();
    });
  });
});
