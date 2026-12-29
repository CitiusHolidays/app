import { PageTitle, space, Text } from '@citius/ui';
import { act, screen } from '@testing-library/react-native';
import { Dimensions, StyleSheet, View } from 'react-native';

import { layOut } from './lay-out';
import { renderWithTheme } from './render';

/**
 * How far a page's title and the piece beside it (a sync pill, a reference) may reach: never past the
 * page, side by side while both fit on one row, else the piece under the title. Laid out by the phone's
 * own layout engine.
 */

const PILL = 'Offline · 12 waiting';
const LONG = 'Offline since yesterday evening · 12 marks and 3 receipts waiting for the office';
const window = Dimensions.get('window');
afterEach(() => act(async () => Dimensions.set({ screen: window, window })));

/** Where the title's words, the piece, and the two views that hold the piece stand, on a page this wide. */
async function placed(title: string, says: string, page: number, fontScale = 1, pieceWidth?: number) {
  const size = { ...window, fontScale, width: page + 40 };
  await act(async () => Dimensions.set({ screen: size, window: size }));
  const view = await renderWithTheme(
    <PageTitle
      title={title}
      trailing={
        <View style={{ paddingHorizontal: 12, width: pieceWidth }} testID="piece">
          <Text variant="label">{says}</Text>
        </View>
      }
    />
  );
  const heading = () => screen.getByRole('header', { name: title });
  const boxes = await layOut(() => heading().parent!, { fontScale, width: page });
  const sides = (element: unknown) => {
    const [x, y, width, height] = boxes.find((each) => each.element === element)!.box;
    return { bottom: y + height, left: x, right: x + width, top: y };
  };
  const piece = screen.getByTestId('piece');
  const found = { holders: [piece.parent, piece.parent!.parent].map(sides), piece: sides(piece), words: sides(heading()) };
  await view.unmount();
  return found;
}

/** Yoga keeps lengths as 32-bit floats. */
const near = (value: number) => value + 0.01;

describe('a page’s title and the piece beside it', () => {
  it('share a row while both fit, the piece at the page’s end', async () => {
    for (const page of [320, 362, 900]) {
      const { piece, words } = await placed('Inbox', PILL, page);
      expect(words.left).toBe(0);
      expect(piece.right).toBeCloseTo(page, 1);
      expect(piece.left - words.right).toBeCloseTo(space.md, 1);
      expect(piece.top).toBeLessThan(words.bottom);
    }
  });

  it.each([280, 320, 362])('stand one under the other when a row is too short for both, neither past a page %d wide', async (page) => {
    for (const title of ['Inbox', 'Announcements for every coach on this trip']) {
      const { piece, words } = await placed(title, LONG, page);
      expect(piece.top - words.bottom).toBeCloseTo(space.sm, 0);
      expect([words.left, piece.left]).toEqual([0, 0]);
      expect(Math.max(words.right, piece.right)).toBeLessThanOrEqual(near(page));
    }
  });

  it.each([1.6, 2, 3.571])('stand one under the other at text size %d, even with room, the title as wide as the page', async (fontScale) => {
    for (const [page, says] of [[900, PILL], [362, LONG], [280, LONG]] as const) {
      const { piece, words } = await placed('Inbox', says, page, fontScale);
      expect([words.left, words.right, piece.left]).toEqual([0, page, 0]);
      expect(piece.top - words.bottom).toBeCloseTo(space.sm, 0);
      expect(piece.right).toBeLessThanOrEqual(near(page));
    }
  });

  it.each([1, 2])('holds a piece that will not get narrower to the page’s width, at text size %d', async (fontScale) => {
    const { holders } = await placed('Inbox', PILL, 320, fontScale, 500);
    for (const { left, right } of holders) expect([left, right]).toEqual([0, 320]);
  });

  // The layout engine never measures a part of a row wider than the row, so no page shows these: they are held by name.
  it('names the page’s width as the most for the words and for the piece, and lets the words shrink', async () => {
    await act(async () => Dimensions.set({ screen: { ...window, fontScale: 1 }, window: { ...window, fontScale: 1 } }));
    await renderWithTheme(<PageTitle title="Inbox" trailing={<View testID="piece" />} />);
    expect(StyleSheet.flatten(screen.getByRole('header', { name: 'Inbox' }).props.style)).toMatchObject({ flexShrink: 1, maxWidth: '100%' });
    expect(StyleSheet.flatten(screen.getByTestId('piece').parent!.parent!.props.style)).toMatchObject({ maxWidth: '100%' });
  });
});
