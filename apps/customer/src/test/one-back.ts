import { act, fireEvent, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import type { ReactElement } from 'react';
import { Dimensions } from 'react-native';

import { renderWithTheme, themed } from './render';
import { all, type Drawn, finger, layOut, type Placed, type Point, taker } from './touch';

const reanimated = jest.requireMock<{ useAnimatedScrollHandler: (handlers: Handlers) => unknown }>('react-native-reanimated');
type Read = (event: unknown) => void;
type Handlers = Read | { onScroll: Read };

const device = { screen: Dimensions.get('screen'), window: Dimensions.get('window') };
/** Every phone a page is checked on: 360 and 402 wide, at the usual text size and iPhone's largest, with a short and a long name for the place. */
export const PHONES = [360, 402].flatMap((width) => [1, 3.1].flatMap((fontScale) => ['Goa', 'Thiruvananthapuram and Kanyakumari'].map((place) => ({ fontScale, place, width }))));
/** A phone this wide with its text at this size; with none, the test's own window again. */
export async function phoneAt(fontScale?: number, width = 390) {
  const size = { fontScale, height: width === 360 ? 780 : 874, scale: 3, width };
  await act(async () => Dimensions.set(fontScale === undefined ? device : { screen: { ...device.screen, ...size, fontScale }, window: { ...device.window, ...size, fontScale } }));
}

/** The page's scroll handler hears `fireEvent.scroll`; call it before the page is drawn. */
export function hearScroll() {
  jest.spyOn(reanimated, 'useAnimatedScrollHandler').mockImplementation(
    (handlers) =>
      ({ nativeEvent }: { nativeEvent: unknown }) =>
        (typeof handlers === 'function' ? handlers : handlers.onScroll)(nativeEvent)
  );
}

type Host = ReturnType<typeof screen.getByText>;
/** The view around `words` that is `wanted`. */
function around(words: string, wanted: (view: Host) => boolean) {
  let view: Host | null = screen.getAllByText(words, { includeHiddenElements: true })[0]!;
  while (view && !wanted(view)) view = view.parent;
  if (!view) throw new Error(`Nothing such around "${words}"`);
  return view;
}

/** Scrolls the page `words` is in. */
export async function scrollPage(words: string, y: number) {
  const page = around(words, ({ props, type }) => type === 'RCTScrollView' && !props.horizontal);
  await act(async () => fireEvent.scroll(page, { nativeEvent: { contentOffset: { x: 0, y } } }));
}

const up = (view: Placed | null, wanted: (view: Placed) => boolean): Placed | null => (!view || wanted(view) ? view : up(view.parent, wanted));
const from = (view: Placed): Placed[] => (view.parent ? [view, ...from(view.parent)] : [view]);
const moved = ({ style }: Placed) => ((style.transform ?? []) as { translateY?: number }[]).reduce((sum, { translateY = 0 }) => sum + translateY, 0);
/** The fonts have no sign for a line's end, and where words break is nothing to do with Back. */
const oneLine = (drawn: Drawn): Drawn => ({ ...drawn, children: drawn.children?.map((child) => (typeof child === 'string' ? child.replaceAll('\n', ' ') : oneLine(child))) ?? null });
const isBack = ({ drawn: { props } }: Placed) => props.accessibilityLabel === 'Back';

/** The screen as it is now, for `layOut`. */
function drawnNow() {
  const { fontScale, height, width } = Dimensions.get('window');
  return { drawn: { children: [screen.toJSON() as unknown as Drawn].flat().map(oneLine), props: { style: { height, width } }, type: 'View' }, fontScale, width };
}

/** Tells every view that asks for its place where the phone would lay it out. */
export async function tellPlaces() {
  const [root] = layOut([drawnNow()]) as [Placed];
  await act(async () => {
    for (const { box, drawn, parent } of all(root)) {
      const layout = { height: box[3], width: box[2], x: box[0] - (parent?.box[0] ?? 0), y: box[1] - (parent?.box[1] ?? 0) };
      (drawn.props.onLayout as ((event: unknown) => void) | undefined)?.({ nativeEvent: { layout } });
    }
  });
}

const middle = ({ box: [left, top, wide, tall] }: Placed): Point => [left + wide / 2, top + tall / 2];

/** Every Back in the window with the page scrolled to `y`: what of each is seen, which one a finger in the middle of it lands on, and those a screen reader finds. */
function findBacks(root: Placed, y: number) {
  const { height } = Dimensions.get('window');
  const pages = all(root).filter(({ drawn }) => drawn.type === 'RCTScrollView' && !drawn.props.horizontal);
  const shift = (view: Placed, by: number) => {
    const down = by + moved(view);
    view.box = [view.box[0], view.box[1] + down, view.box[2], view.box[3]];
    for (const child of view.children) shift(child, down + (pages.includes(view) ? -y : 0));
    // What is drawn over the rest is touched first.
    view.children.sort((a, b) => (a.style.zIndex ?? 0) - (b.style.zIndex ?? 0));
  };
  shift(root, 0);
  const backs = all(root).filter((view) => isBack(view) && middle(view)[1] > 0 && middle(view)[1] < height);
  const clear = (view: Placed) => from(view).reduce((sum, { style }) => sum * ((style.opacity as number | undefined) ?? 1), 1);
  const seen = backs.filter((view) => clear(view) > 0);
  // One that is wholly clear is not there to a finger or a screen reader (iPhone).
  const said = seen.filter((view) => from(view).every(({ drawn: { props } }) => !props.accessibilityElementsHidden && props.importantForAccessibility !== 'no-hide-descendants'));
  const touched = [...new Set(backs.map((view) => up(taker(root, middle(view)), isBack)).filter((view) => view !== null)).values()].filter((view) => seen.includes(view));
  const places = new Set([...seen, ...said, ...touched].map(({ box }) => box.map(Math.round).join()));
  return { found: { places: places.size, said: said.length, seen: seen.map((view) => Math.round(clear(view) * 100)), touched: touched.length }, touched };
}

/** One Back, wholly there, seen, spoken and touched in one place. */
export const ONE_BACK = { places: 1, said: 1, seen: [100], touched: 1 };

/** The Backs there are now, and how often a press on the one a finger finds goes back. */
export async function pressBack(y = 0) {
  const { found, touched } = findBacks(layOut([drawnNow()])[0]!, y);
  jest.mocked(router.back).mockClear();
  if (touched[0]) await act(async () => finger(touched[0]!, [middle(touched[0]!)]));
  return { ...found, went: jest.mocked(router.back).mock.calls.length };
}

/**
 * Draws a page and scrolls it from its top to `to`, 10 points at a time, by the words `words` on
 * it. What is not one Back, each with where that was; and that a press goes back at both ends.
 */
export async function stepThrough(page: () => ReactElement, words: string, to: number) {
  hearScroll();
  const view = await renderWithTheme(page());
  await tellPlaces();
  await tellPlaces();
  const steps: { drawn: ReturnType<typeof drawnNow>; y: number }[] = [];
  const at = async (y: number) => {
    await scrollPage(words, y);
    // The styles that follow the scroll are read as it is drawn.
    await view.rerender(themed(page()));
  };
  for (let y = 0; y <= to; y += 10) {
    await at(y);
    steps.push({ drawn: drawnNow(), y });
  }
  const placed = layOut(steps.map(({ drawn }) => drawn));
  const wrong = steps.map(({ y }, index) => ({ ...findBacks(placed[index]!, y).found, y })).filter(({ y: _y, ...found }) => JSON.stringify(found) !== JSON.stringify(ONE_BACK));
  const end = await pressBack(to);
  await at(0);
  return { ends: [(await pressBack(0)).went, end.went], wrong };
}
/** Nothing wrong at any step, and Back goes back at the top and at the end. */
export const ALWAYS_ONE_BACK = { ends: [1, 1], wrong: [] };
