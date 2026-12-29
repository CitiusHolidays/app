import type { TripSummary } from '@citius/backend/customer';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { Dimensions, Platform, View } from 'react-native';

import { renderWithTheme } from '@/test/render';
import { all, type Box, type Drawn, finger, holds, layOut, type Placed, type Point, taker, wordsOf } from '@/test/touch';

import { PastRow } from './past-row';
import { JourneyRail } from './rail';
import { windowSizes } from './sizes';

jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://example.com' }));
jest.mock('expo-image', () => {
  const { View: Box } = jest.requireActual('react-native');
  return { Image: ({ style, ...props }: { style?: object }) => <Box {...props} style={style} /> };
});
jest.mock('@/components/destination-cover', () => ({ DestinationCover: () => null }));
jest.mock('@/i18n/i18n', () => {
  const i18n = jest.requireActual('@/i18n/create-i18n').createI18n(jest.requireActual('@/i18n/languages').languageFor('en'));
  return { useI18n: () => i18n };
});

const nativeMethods = jest.requireActual('@react-native/jest-preset/jest/MockNativeMethods').default as { measureInWindow: jest.Mock };
const reanimated = jest.requireMock<{ useAnimatedScrollHandler: (read: (event: unknown) => void) => unknown }>('react-native-reanimated');
const now = new Date(2026, 11, 11, 10).getTime();
const trip = (tripId: string, destination: string, travelStartDate: string, travelEndDate: string): TripSummary => ({
  cover: { path: `/${tripId}.webp`, placeholder: 'x' },
  destination,
  groupCode: null,
  groupName: 'Synthetic group',
  jobCode: 'JC-1',
  minorCount: 0,
  phase: travelEndDate < '2026-12-11' ? 'past' : 'upcoming',
  role: 'traveller',
  travelEndDate,
  travelStartDate,
  travellerName: null,
  tripId,
});
// One under way with its days, a name on two lines, and a short one: every kind of words.
const KASHMIR = trip('first', 'Kashmir', '2026-12-09', '2026-12-16');
const AMALFI = trip('middle', 'Amalfi Coast, Positano and Santorini', '2026-12-23', '2026-12-30');
const VIETNAM = trip('last', 'Vietnam', '2027-02-14', '2027-02-21');
const JAPAN = trip('next', 'Japan', '2026-12-23', '2026-12-31');
const BALI = trip('past', 'Bali', '2026-07-24', '2026-07-28');

const PHONES = [
  { height: 640, width: 320 },
  { height: 780, width: 360 },
  { height: 874, width: 402 },
  { height: 932, width: 430 },
];
const TEXTS = { largest: 3.1, normal: 1 };
/** Points on the grid are this far apart, with one more on every edge. */
const STEP = 24;
const DISTANCES = [1, 2, 5, 10];
const DIRECTIONS: Point[] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, y]) => [x! / Math.hypot(x!, y!), y! / Math.hypot(x!, y!)]);
/** How far a finger goes before the row slides with it, in points. */
const SLIDE = 20;

/** A grid over a box, its edges included (just inside: the far edge itself belongs to what is next to it). */
function grid([left, top, width, height]: Box, screenWidth: number, step: number): Point[] {
  const line = (from: number, to: number) => {
    const last = to - 0.5;
    const points = [];
    for (let at = from + 0.5; at < last; at += step) points.push(at);
    return [...points, last];
  };
  const [from, to] = [Math.max(left, 0), Math.min(left + width, screenWidth)];
  if (to - from < 1) return [];
  return line(from, to).flatMap((x) => line(top, top + height).map((y): Point => [x, y]));
}

const onOpen = jest.fn<void, [string]>();
const device = { screen: Dimensions.get('screen'), window: Dimensions.get('window') };
const nodeAt = (root: Placed, testID: string) => all(root).find(({ drawn }) => drawn.props.testID === testID)!;
/** Where the lines of a text stand, without the clear room a title keeps around them on iPhone. */
const lines = ({ box: [left, top, width, height], style }: Placed): Box => {
  const room = (side: string) => (style[`padding${side}`] as number | undefined) ?? 0;
  return [left + room('Left'), top + room('Top'), width - room('Left') - room('Right'), height - room('Top') - room('Bottom')];
};
/** The part of a box below `from`. */
const below = ([left, top, width, height]: Box, from: number): Box => [left, Math.max(top, from), width, top + height - Math.max(top, from)];
/** What is drawn of a trip's words: its name, the state it is in, its days, its dates and the plane. */
const drawnWords = (words: Placed) =>
  all(words)
    // The plane is a picture cut to its own shape by the box around it.
    .filter(({ children, drawn, parent, style }) => parent?.style.overflow !== 'hidden' && (drawn.type === 'Text' || children.length === 0 || drawn.props.testID === 'day-windows' || style.overflow === 'hidden'))
    .map(lines);

/** The small name of the next trip at the screen's edge, with the words under it, if it is drawn: its own box, and its texts', the first of which begins above it. */
function smallName(root: Placed, { destination, tripId }: TripSummary): { boxes: Box[]; tripId: string; words: string[] } | null {
  const large = new Set(all(nodeAt(root, `words-${tripId}`)));
  const name = all(root).find((view) => view.drawn.type === 'Text' && !large.has(view) && wordsOf(view.drawn) === destination && !within(view, 'words-'));
  return name?.parent ? { boxes: [name.parent.box, ...name.parent.children.map(({ box }) => box)], tripId, words: name.parent.children.map((text) => wordsOf(text.drawn)) } : null;
}

/** Whether a view is somewhere in one whose test ID starts with `start`. */
const within = ({ parent }: Placed, start: string): boolean => parent !== null && (String(parent.drawn.props.testID).startsWith(start) || within(parent, start));

interface Scene {
  /** Where each of its trips can be seen: the boxes a person would tap. `step`: how far apart its points are. */
  areas: { boxes: Box[]; step?: number; tripId: string }[];
  /** How far the finger moves. */
  distances?: number[];
  name: string;
  /** The next trip's small name, which lies over the front trip's place: its points are the next trip's. */
  over?: { boxes: Box[]; tripId: string } | null;
  root: Placed;
  width: number;
}

async function draw(element: React.ReactElement, { height, width }: { height: number; width: number }, fontScale: number) {
  await act(async () => Dimensions.set({ screen: { ...device.screen, fontScale, height, width }, window: { ...device.window, fontScale, height, width } }));
  return renderWithTheme(<View style={{ width }} testID="phone">{element}</View>);
}

function drawnNow(): Drawn {
  const find = (node: Drawn): Drawn | undefined => (node.props.testID === 'phone' ? node : node.children?.flatMap((child) => (typeof child === 'string' ? [] : (find(child) ?? [])))[0]);
  return find(screen.toJSON() as unknown as Drawn)!;
}

/** Draws a row of trips with the one at `front` at the front, its pictures on screen, ready to be tapped. */
async function row(trips: TripSummary[], front: number, phone: { height: number; width: number }, fontScale: number) {
  await draw(<JourneyRail now={now} onOpen={({ trip: opened }) => onOpen(opened.tripId)} onPressIn={() => undefined} trips={trips} />, phone, fontScale);
  const { pitch } = windowSizes({ ...phone, large: fontScale > 2 });
  await fireEvent.scroll(screen.getByTestId('rail-list'), { nativeEvent: { contentOffset: { x: front * pitch, y: 0 } } });
  for (const picture of screen.queryAllByTestId('window-large', { includeHiddenElements: true })) await fireEvent(picture, 'display');
  return { drawn: drawnNow(), pitch };
}

/** All that is the front trip's: its window, its words, and the place around them. */
function frontArea(root: Placed, { tripId }: TripSummary) {
  const button = nodeAt(root, `window-${tripId}`).box;
  const words = nodeAt(root, `words-${tripId}`);
  const foot = button[1] + button[3];
  // The clear room over a name's capitals lies on the foot of its window, and takes the touch there.
  const room = below(button, Math.min(...all(words).filter(({ drawn: { type } }) => type === 'Text').map(({ box }) => box[1])));
  // All of the words' own place too, the clear ground between and beside them.
  const place: Box = [button[0], foot, button[2], words.box[1] + words.box[3] - foot];
  return { boxes: [button, room, place, ...drawnWords(words).map((box) => below(box, foot))], tripId };
}

const windowArea = (root: Placed, { tripId }: TripSummary) => ({ boxes: [nodeAt(root, `window-${tripId}`).box], tripId });

/** Presses with every small move from every point, and slides from every point, and says what went wrong. */
function run({ areas, distances = DISTANCES, name, over, root, width }: Scene) {
  const wrong: string[] = [];
  let points = 0;
  let taps = 0;
  let slides = 0;
  const opened = () => {
    const ids = onOpen.mock.calls.map(([id]) => id).join();
    onOpen.mockClear();
    return ids;
  };
  for (const { boxes, step = STEP, tripId: under } of areas) {
    for (const from of boxes.flatMap((box) => grid(box, width, step))) {
      const tripId = over?.boxes.some((box) => holds(box, from)) ? over.tripId : under;
      points += 1;
      const [x, y] = from;
      const button = taker(root, from);
      const spot = `${name}, ${tripId} at ${Math.round(x)},${Math.round(y)}`;
      let lost = 0;
      for (const distance of distances) {
        for (const [dx, dy] of DIRECTIONS) {
          taps += 1;
          if (button) finger(button, [from, [x + (dx * distance) / 2, y + (dy * distance) / 2], [x + dx * distance, y + dy * distance]]);
          if (opened() !== tripId) lost += 1;
        }
      }
      if (lost) wrong.push(`${spot}: ${button ? '' : 'nothing takes the touch, '}${lost} of ${distances.length * DIRECTIONS.length} taps lost`);
      for (const side of [-1, 1]) {
        slides += 1;
        if (button) finger(button, [from, [x + side * 5, y], [x + side * (SLIDE + 1), y + 2]], { slides: true });
        const slid = opened();
        if (slid) wrong.push(`${spot}: a slide opened ${slid}`);
      }
    }
  }
  return { points, slides, taps, wrong };
}

function phoneRules() {
  beforeAll(() => {
    jest.useFakeTimers({ now });
    nativeMethods.measureInWindow.mockImplementation((done: (...sides: number[]) => void) => done(0, 0, 1, 1));
    jest.spyOn(reanimated, 'useAnimatedScrollHandler').mockImplementation((read) => ({ nativeEvent }: { nativeEvent: unknown }) => read(nativeEvent));
  });
  afterAll(() => {
    nativeMethods.measureInWindow.mockReset();
    jest.restoreAllMocks();
    jest.useRealTimers();
    Dimensions.set(device);
  });
}

describe('a tap with an ordinary, moving finger opens the trip under it, from every point', () => {
  phoneRules();

  const SCENES = [
    { front: 0, name: 'first window', trips: [KASHMIR, AMALFI, VIETNAM] },
    { front: 1, name: 'middle window', trips: [KASHMIR, AMALFI, VIETNAM] },
    { front: 2, name: 'last window', trips: [KASHMIR, AMALFI, VIETNAM] },
    { front: 0, name: 'lone window', trips: [AMALFI] },
    { front: 0, name: 'past row', trips: null },
  ];

  const total = { points: 0, slides: 0, taps: 0 };
  it.each(PHONES.flatMap((phone) => (['normal', 'largest'] as const).map((text) => [phone.width, text, phone] as const)))('%i wide, %s text', async (width, text, phone) => {
    const wrong: string[] = [];
    let lost = 0;
    let points = 0;
    for (const { front, name, trips } of SCENES) {
      const fontScale = TEXTS[text];
      let scene: Scene;
      if (trips) {
        const { drawn, pitch } = await row(trips, front, phone, fontScale);
        const [root] = layOut([{ drawn, fontScale, scrolled: front * pitch, width }]) as [Placed];
        const next = trips[front + 1];
        // The next window opens its own trip too, from what shows of it at the screen's edge.
        scene = { areas: [frontArea(root, trips[front]!), ...(next ? [windowArea(root, next)] : [])], name, over: next && smallName(root, next), root, width };
      } else {
        await draw(<PastRow now={now} onOpen={({ tripId }) => onOpen(tripId)} onPressIn={() => undefined} trip={BALI} />, phone, fontScale);
        const [root] = layOut([{ drawn: drawnNow(), fontScale, width }]) as [Placed];
        const button = all(root).find(({ drawn }) => drawn.props.accessibilityRole === 'button')!;
        scene = { areas: [{ boxes: [button.box], tripId: BALI.tripId }], name, root, width };
      }
      onOpen.mockClear();
      let result!: ReturnType<typeof run>;
      await act(async () => {
        result = run(scene);
        jest.clearAllTimers();
      });
      points += result.points;
      total.points += result.points;
      total.taps += result.taps;
      total.slides += result.slides;
      lost += result.wrong.length;
      wrong.push(...result.wrong.slice(0, 5));
      await screen.unmount();
    }
    expect(points).toBeGreaterThan(500);
    // The first few of each scene, under how many there are in all.
    if (lost) wrong.unshift(`${lost} of ${points} points`);
    expect(wrong).toEqual([]);
  }, 30_000);

  it('is asked of a full grid', () => {
    expect(total.points).toBeGreaterThan(16_000);
    expect(total).toMatchObject({ slides: total.points * 2, taps: total.points * DISTANCES.length * DIRECTIONS.length });
  });
});

describe.each(['ios', 'android'] as const)('the small name of the next trip opens that trip, and never the front one (%s)', (system) => {
  phoneRules();
  const own = Platform.OS;
  beforeAll(() => {
    Platform.OS = system;
  });
  afterAll(() => {
    Platform.OS = own;
  });

  const FRONTS = [
    { front: KASHMIR, lines: 'one line' },
    { front: AMALFI, lines: 'two lines' },
  ];
  // The narrow phone is a tall one: a short one has no small name.
  const TALL = [{ height: 720, width: 320 }, ...PHONES.filter(({ width }) => width === 360 || width === 402)];
  /** The largest text that still has a small name on every one of these. */
  const STILL_NAMED = 1.3;
  const CASES = TALL.flatMap((phone) => FRONTS.flatMap(({ front, lines: kind }) => [1, STILL_NAMED].map((fontScale) => [phone.width, kind, fontScale, front, phone] as const)));

  it.each(CASES)('%i wide, beside a name on %s, text %f', async (width, kind, fontScale, front, phone) => {
    const { drawn } = await row([front, JAPAN, VIETNAM], 0, phone, fontScale);
    const [root] = layOut([{ drawn, fontScale, pixels: 3, width }]) as [Placed];
    const over = smallName(root, JAPAN)!;
    expect(over.words).toEqual(['Japan', '12\u00a0days to go']);
    onOpen.mockClear();
    let small!: ReturnType<typeof run>;
    let around!: ReturnType<typeof run>;
    await act(async () => {
      small = run({ areas: [{ boxes: over.boxes, step: 4, tripId: JAPAN.tripId }], distances: [0, ...DISTANCES], name: 'small name', root, width });
      // All else is as it was: the front trip's words, right up to the small name, and the next window.
      around = run({ areas: [{ ...frontArea(root, front), step: 12 }, windowArea(root, JAPAN)], distances: [0, 10], name: kind, over, root, width });
      jest.clearAllTimers();
    });
    expect(small.points).toBeGreaterThan(200);
    expect({ wrong: small.wrong.length, first: small.wrong.slice(0, 3) }).toEqual({ first: [], wrong: 0 });
    expect({ wrong: around.wrong.length, first: around.wrong.slice(0, 3) }).toEqual({ first: [], wrong: 0 });
    await screen.unmount();
  }, 30_000);

  it.each([
    ['the largest text', { height: 874, width: 402 }, TEXTS.largest],
    ['a short phone', { height: 640, width: 320 }, TEXTS.normal],
  ])('is not drawn with %s', async (_name, phone, fontScale) => {
    const { drawn } = await row([AMALFI, JAPAN], 0, phone, fontScale);
    const [root] = layOut([{ drawn, fontScale, width: phone.width }]) as [Placed];
    expect(smallName(root, JAPAN)).toBeNull();
  });
});
