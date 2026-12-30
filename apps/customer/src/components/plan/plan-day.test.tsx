import { customerTheme, ThemeProvider } from '@citius/ui';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Dimensions, StyleSheet } from 'react-native';

import { dayPlan, type PlanRow, type PlanStep, type PlanStop } from '@/features/plan/day-plan';

import { DayPlanList } from './day-plan-list';

/**
 * Which day the bar over the plan names, on every day of trips of every length. Jest lays nothing out, so the list here is
 * a stand-in that scrolls as FlashList 2.3 does on a phone: it opens on its first row, goes no further than its content,
 * is sent to a row no further than its rows reach, and says how long it is, where it stands and which rows are in sight.
 */
const reanimated = jest.requireMock<{ useAnimatedScrollHandler: (read: (event: unknown) => void) => unknown }>('react-native-reanimated');
beforeEach(() => jest.spyOn(reanimated, 'useAnimatedScrollHandler').mockImplementation((read) => read));
afterEach(() => jest.restoreAllMocks());

const mockPhone = { from: 0, list: null as any, sent: null as number | null, to: 0 };
jest.mock('@/components/journeys/animated-list', () => {
  const { View } = jest.requireActual('react-native');
  const { useImperativeHandle } = jest.requireActual('react');
  return {
    AnimatedFlashList: (props: any) => {
      mockPhone.list = props;
      useImperativeHandle(props.ref, () => ({ scrollToIndex: ({ index }: { index: number }) => void (mockPhone.sent = index) }));
      return props.data.slice(mockPhone.from, mockPhone.to).map((item: PlanRow, at: number) => <View key={item.key}>{props.renderItem({ index: mockPhone.from + at, item })}</View>);
    },
  };
});
jest.mock('./day-bar', () => {
  const { Text, View } = jest.requireActual('react-native');
  return {
    DayBar: ({ day, onNext, panel }: any) => (
      <View>
        <Text testID="bar">{day?.dayLabel}</Text>
        <Text onPress={onNext} testID="next" />
        {panel}
      </View>
    ),
  };
});
jest.mock('./stop-card', () => {
  const { Text } = jest.requireActual('react-native');
  return { StopCard: ({ onShow, row }: any) => <Text onPress={() => onShow(row)} testID={`stop ${row}`} /> };
});
jest.mock('./stop-pager', () => {
  const { Text } = jest.requireActual('react-native');
  return { StopPager: ({ day }: any) => <Text testID="cards">{`Day ${day + 1}`}</Text> };
});
jest.mock('expo-router', () => ({ useLocalSearchParams: () => ({}) }));
jest.mock('@/features/map/map-built', () => ({ MAP_BUILT: false }));
jest.mock('@/features/map/use-trip-map', () => ({}));
jest.mock('@/features/trips/card-text', () => ({ dayAndDate: () => '' }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 34, left: 0, right: 0, top: 0 }) }));
jest.mock('@/i18n/i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));

/** Numbers that are the same in every run. */
function dice(seed: number) {
  let at = seed;
  return (sides: number) => {
    at = (at * 1_103_515_245 + 12_345) % 2_147_483_648;
    return Math.floor((at / 2_147_483_648) * sides);
  };
}

const stopOf = (key: string, hour: number): PlanStop => ({ end: null, key, mapQuery: null, meetingPoint: null, minutes: hour * 60, note: null, place: key, stay: false, time: `${hour}:00` });
const START = new Date(2026, 11, 1).getTime();
function tripOf(counts: readonly number[], today: number) {
  const steps = counts.map((count, day): PlanStep => ({
    date: START + day * 86_400_000,
    dayLabel: `Day ${day + 1}`,
    key: `day-${day}`,
    state: day < today ? 'done' : day === today ? 'current' : 'upcoming',
    stops: Array.from({ length: count }, (_, stop) => stopOf(`${day}-${stop}`, 8 + stop)),
    text: '',
    title: null,
  }));
  return dayPlan(steps, { destination: 'Bali', minutes: 10 * 60, phase: 'ongoing' });
}

/** One phone with one plan on it. */
async function phoneWith(plan: ReturnType<typeof tripOf>, { heights, high, title }: { heights: readonly number[]; high: number; title: number }) {
  const { rows } = plan;
  let offset = 0;
  let told = 0;
  let tail = 0;
  let most = 0;
  let room = high;
  const padding = (side: 'paddingBottom' | 'paddingTop') => Number(StyleSheet.flatten(mockPhone.list.contentContainerStyle)[side] ?? 0);
  const heightOf = (row: number) => heights[row]! + (row === rows.length - 1 ? tail : 0);
  const topOf = (row: number) => padding('paddingTop') + title + rows.slice(0, row).reduce((sum, _, index) => sum + heightOf(index), 0);
  const length = () => topOf(rows.length) + padding('paddingBottom');
  const say = async () => {
    await act(async () => mockPhone.list.onContentSizeChange(402, length()));
    if (offset === told) return;
    told = offset;
    await act(async () => mockPhone.list.onScroll({ contentOffset: { x: 0, y: offset }, contentSize: { height: length(), width: 402 }, layoutMeasurement: { height: room, width: 402 } }));
  };
  /** Goes to `where` once the rows there are drawn and measured, as each pass of the list does. */
  const goTo = async (where: () => number, rerender: () => Promise<unknown>) => {
    for (let pass = 0; pass < 4; pass += 1) {
      const inSight = rows.flatMap((_, row) => (topOf(row) < offset + room && topOf(row) + heightOf(row) > offset ? [row] : []));
      mockPhone.from = pass === 0 && inSight.length === 0 ? 0 : (inSight[0] ?? 0);
      mockPhone.to = (inSight.at(-1) ?? 0) + 1;
      await rerender();
      await act(async () => {
        mockPhone.list.onLayout?.({ nativeEvent: { layout: { height: room } } });
        for (let row = mockPhone.from; row < mockPhone.to; row += 1) screen.queryByTestId(`last-day ${row}`)?.props.onLayout({ nativeEvent: { layout: { height: heights[row] } } });
      });
      const under = screen.queryByTestId('plan-tail');
      if (under) tail = Number(StyleSheet.flatten(under.props.style).height);
      most = Math.max(most, tail);
      offset = Math.min(Math.max(0, length() - room), where());
      await say();
    }
    const viewableItems = rows.flatMap((item, index) => {
      const [top, tall] = [topOf(index) - offset, heightOf(index)];
      const seen = Math.min(top + tall, room) - Math.max(top, 0);
      return seen > 0 && (seen === tall || seen / tall >= 0.01) ? [{ index, isViewable: true, item }] : [];
    });
    if (viewableItems.length) await act(async () => mockPhone.list.onViewableItemsChanged({ viewableItems }));
    return viewableItems;
  };
  const page = () => (
    <ThemeProvider theme={customerTheme}>
      <DayPlanList header={<></>} plan={plan} />
    </ThemeProvider>
  );
  mockPhone.from = 0;
  mockPhone.to = 0;
  const { rerender, unmount } = await render(page());
  const again = () => rerender(page());
  // The rows from the one it opens on are drawn first, wherever that will be.
  offset = plan.open === null ? 0 : topOf(plan.open);
  return {
    /** By hand: a little up, and as far down as it goes. */
    end: async () => {
      const from = offset;
      await goTo(() => from - 40, again);
      return goTo(() => Infinity, again);
    },
    /** The bar over the list grows, or shrinks, by `by`: nothing is scrolled, but a list with nothing more under it is held at its end. */
    barGrows: (by: number) => {
      room -= by;
      const from = offset;
      return goTo(() => from, again);
    },
    /** The most empty room there ever was under the last row. */
    most: () => most,
    named: () => screen.getByTestId('bar').props.children as string,
    open: () => goTo(() => (plan.open === null ? 0 : topOf(plan.open)), again),
    /** Where the list goes when it is sent to a row: `scrollToIndex` with the app's own 12 points, and FlashList's own end. */
    sentTo: (row: number) => goTo(() => Math.min(topOf(row) + 12, Math.max(0, topOf(rows.length) - room)), again),
    /** Empty room at the very end, under the last row. */
    tail: () => tail,
    unmount,
  };
}

const jestWindow = Dimensions.get('window');
afterAll(() => act(async () => Dimensions.set({ screen: jestWindow, window: jestWindow })));

describe.each([
  ['the usual text', 1],
  ['the largest text', 3.1],
])('the day over the plan, with %s', (_text, scale) => {
  // What is left under the bar and the map on a small, a usual and a tall phone.
  it.each([
    ['small', 640, 250],
    ['usual', 874, 430],
    ['tall', 956, 700],
  ])('is today as the plan opens, the last day at its end, and the day of a tapped stop, on a %s phone', async (_phone, height, high) => {
    const window = { fontScale: scale, height, scale: 3, width: 402 };
    await act(async () => Dimensions.set({ screen: window, window }));
    const roll = dice(high * 7 + scale * 10);
    const met = { bare: 0, lastTwo: 0, next: 0, short: 0, tapped: 0 };
    const wrong: string[] = [];
    let least = Infinity;
    let most = 0;
    for (let length = 1; length <= 20; length += 1) {
      for (let today = 0; today < length; today += 1) {
        const counts = Array.from({ length }, () => roll(9));
        const plan = tripOf(counts, today);
        const heights = plan.rows.map((row) => Math.round((row.kind === 'day' ? 36 + roll(30) : 72 + roll(70)) * scale));
        const phone = await phoneWith(plan, { heights, high, title: Math.round(120 * scale) });
        const say = (what: string, day: number) => {
          if (phone.named() !== `Day ${day + 1}`) wrong.push(`${what}: ${phone.named()} for Day ${day + 1} of ${counts.join()}, today ${today + 1}`);
        };
        const seen = await phone.open();
        say('opened', today);
        if (counts.at(-1) === 0) met.bare += 1;
        if (today >= length - 2) met.lastTwo += 1;
        if (plan.rows.reduce((sum, row, index) => (row.kind !== 'text' && row.day === length - 1 ? sum + heights[index]! : sum), 0) < high) met.short += 1;
        const stop = seen.findLast(({ item }) => item.kind === 'stop');
        if (stop && stop.item.kind === 'stop') {
          await fireEvent.press(screen.getByTestId(`stop ${stop.index}`));
          say('tapped', stop.item.day);
          // A small phone at the largest text has no room for the cards.
          const cards = screen.queryByTestId('cards');
          expect(cards === null).toBe(scale > 2 && height < 780);
          if (cards && cards.props.children !== `Day ${stop.item.day + 1}`) wrong.push('the cards of another day');
          met.tapped += 1;
        }
        if (plan.next) {
          await fireEvent.press(screen.getByTestId('next'));
          const item = plan.rows[mockPhone.sent!]!;
          await phone.sentTo(mockPhone.sent!);
          if (item.kind === 'stop') say('sent to the next stop', item.day);
          met.next += 1;
        }
        await phone.end();
        say('at the end', length - 1);
        for (const by of [24, -48]) {
          await phone.barGrows(by);
          say(`at the end, the bar ${by} higher`, length - 1);
        }
        most = Math.max(most, phone.most());
        least = Math.min(least, phone.tail());
        await phone.unmount();
      }
    }
    expect(wrong).toEqual([]);
    // The room there is under any list, clear of the phone's own bar.
    expect(least).toBeGreaterThanOrEqual(34 + 32);
    // And never more than half a screen.
    expect(most).toBeLessThanOrEqual(height / 2);
    expect(met.lastTwo).toBe(39);
    expect(met.bare).toBeGreaterThan(5);
    expect(met.short).toBeGreaterThan(5);
    expect(met.next).toBeGreaterThan(100);
    expect(met.tapped).toBeGreaterThan(100);
  }, 120_000);
});

it.each([0, 1])('is the day it opened on, day %s of two, when the whole plan is on the screen, whatever is told first', async (today) => {
  const window = { fontScale: 1, height: 956, scale: 3, width: 402 };
  await act(async () => Dimensions.set({ screen: window, window }));
  const plan = tripOf([1, 1], today);
  for (const rowsFirst of [false, true]) {
    const phone = await phoneWith(plan, { heights: plan.rows.map(() => 50), high: 900, title: 100 });
    if (rowsFirst) await act(async () => mockPhone.list.onViewableItemsChanged({ viewableItems: plan.rows.map((item, index) => ({ index, isViewable: true, item })) }));
    await phone.open();
    expect(phone.named()).toBe(`Day ${today + 1}`);
    await phone.unmount();
  }
});
