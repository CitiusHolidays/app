import { router, Stack, Tabs, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { act, renderRouter, screen } from 'expo-router/testing-library';
import { useCallback } from 'react';
import { Text } from 'react-native';

import { useWayBack } from '@/components/trip/use-trip-scroll';
import { picturesDrawn } from '@/test/flight';

import { clearFlight, flightMotion, flightStore, journeysBack, journeysHidden, journeysLeft, layerKey, layerTakes, makeWay, openThrough } from './flight';

// As in `app-shell.test.tsx`: the router's own helpers would swap in Reanimated's mock, which throws here.
jest.mock('expo-router/build/testing-library/mocks', () => ({}));
/** Tells the router of a link, as the phone does. */
const mockLink: { open: (link: { url: string }) => void } = { open: () => undefined };
jest.mock('expo-linking', () => ({
  ...jest.requireActual('expo-linking'),
  addEventListener: (_what: string, open: typeof mockLink.open) => {
    mockLink.open = open;
    return { remove: () => undefined };
  },
  createURL: (path: string) => `citius://${path}`,
  resolveScheme: () => 'citius',
}));
// A timed change takes its time here, by the test's own clock: the suite's stand-in is at its end at once, so no fade would ever be seen.
jest.mock('react-native-reanimated', () => {
  const makeMutable = (initial: unknown) => {
    let value = initial;
    let timing: { from: number; ms: number; since: number; to: number } | null = null;
    return {
      get: () => {
        if (!timing) return value;
        const part = Math.min(1, (Date.now() - timing.since) / timing.ms);
        return part === 1 ? timing.to : timing.from + (timing.to - timing.from) * part;
      },
      set(next: unknown) {
        const timed = next as { ms?: number; timed?: true; to?: number } | null;
        timing = timed && typeof timed === 'object' && timed.timed ? { from: this.get() as number, ms: timed.ms!, since: Date.now(), to: timed.to! } : null;
        if (!timing) value = next;
      },
    };
  };
  return {
    __esModule: true,
    makeMutable,
    useAnimatedScrollHandler: () => () => undefined,
    useAnimatedStyle: (style: () => object) => style(),
    useDerivedValue: (derive: () => unknown) => ({ get: derive }),
    useSharedValue: (initial: unknown) => jest.requireActual('react').useState(() => makeMutable(initial))[0],
    withTiming: (to: number, { duration }: { duration: number }) => ({ ms: duration, timed: true, to }),
  };
});

function Journeys() {
  useFocusEffect(
    useCallback(() => {
      journeysBack('ios');
      return journeysLeft;
    }, [])
  );
  return <Text>journeys</Text>;
}
function Trip() {
  const { id } = useLocalSearchParams<{ id: string }>();
  useWayBack(id);
  return <Text>{`trip ${id}`}</Text>;
}
const routes = {
  '(tabs)/_layout': () => (
    <Tabs screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="updates" />
      <Tabs.Screen name="me" />
    </Tabs>
  ),
  '(tabs)/index': Journeys,
  '(tabs)/me': () => <Text>me</Text>,
  '(tabs)/updates': () => <Text>updates</Text>,
  _layout: () => <Stack />,
  'trip/[id]/index': Trip,
};
const FRAME = 1000 / 60;
const { away, flying, goal, progress, shown, wall } = flightMotion;
const go = (to: () => void) => act(async () => to());
const path = () => (screen as unknown as { getPathname: () => string }).getPathname();
const pass = async (ms: number) => {
  for (let part = 0; part < ms; part += FRAME) await act(async () => jest.advanceTimersByTime(FRAME));
};
const openWindow = (id: string) => {
  const flight = { cardPixelWidth: 1, trip: { cover: null, tripId: id }, tripId: id } as never;
  return go(() => {
    openThrough(flight, () => router.push(`/trip/${id}`));
    picturesDrawn(layerKey(flight));
  });
};
/** Whether a finger gets through to Journeys and its tabs. */
const free = () => path() === '/' && !layerTakes(away.get(), shown.get(), progress.get(), goal.get()) && (flightStore.get()?.phase !== 'landing' || away.get());

/** What a traveller, or the phone, opens as Kashmir comes home. `touched`: by a finger, so only once Journeys has its touches. */
const OPENS: Record<string, { open: () => void; to: string; touched: boolean }> = {
  'a notification’s trip': { open: () => router.push('/trip/bali'), to: '/trip/bali', touched: false },
  'a past row': {
    // As Journeys opens it (`onOpen`).
    open: () => {
      if (flightStore.get()?.phase === 'landing') makeWay();
      router.push('/trip/goa');
    },
    to: '/trip/goa',
    touched: true,
  },
  Me: { open: () => router.navigate('/me'), to: '/me', touched: true },
  'the today bar': { open: () => router.push('/trip/kashmir'), to: '/trip/kashmir', touched: true },
  Updates: { open: () => router.navigate('/updates'), to: '/updates', touched: true },
};

describe('something else opened as a trip comes home', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(async () => {
    await go(clearFlight);
    jest.useRealTimers();
  });

  it.each(Object.entries(OPENS))('never has the layer over it: %s', async (_what, { open, to, touched }) => {
    const drawn: string[] = [];
    let tried = 0;
    for (let after = 0; after <= 700; after += 50) {
      await renderRouter(routes, { initialUrl: '/' });
      await openWindow('kashmir');
      await pass(1500);
      await go(() => router.back());
      await pass(after);
      if (!touched || free()) {
        tried += 1;
        await go(open);
        for (let frame = 0; frame < 20; frame += 1) {
          if (path() === to && shown.get() > 0) drawn.push(`${after} ms after Back, frame ${frame}`);
          await pass(FRAME);
        }
        await pass(1500);
        expect(screen).toHavePathname(to);
        // And back: Journeys is whole, and its windows take a tap.
        await go(() => (to.startsWith('/trip') ? router.back() : router.navigate('/')));
        await pass(1500);
        expect({ after, flight: flightStore.get(), hidden: journeysHidden(flying.get(), progress.get(), wall.get()), p: progress.get(), path: path(), shown: shown.get(), wall: wall.get() }).toEqual({ after, flight: null, hidden: false, p: 0, path: '/', shown: 0, wall: 0 });
        await openWindow('kashmir');
        await pass(1500);
        expect(flightStore.get()).toMatchObject({ phase: 'open', tripId: 'kashmir' });
      }
      await go(clearFlight);
      await screen.unmount();
    }
    expect(drawn).toEqual([]);
    expect(tried).toBeGreaterThan(2);
  }, 60_000);

  it.each([['one', 1], ['a second one', 2]])('goes in again for a link to that very trip, at any moment after Back: %s', async (_which, links) => {
    const wrong: unknown[] = [];
    for (let after = 0; after <= 900; after += 10) {
      // Every tenth of a second in full, and closer about the moment the page closes.
      if (after % 50 !== 0 && (after < 340 || after > 440)) continue;
      await renderRouter(routes, { initialUrl: '/' });
      await openWindow('kashmir');
      await pass(1500);
      for (let link = 1; link <= links; link += 1) {
        await go(() => router.back());
        for (let ms = 0; ms < after; ms += 10) await act(async () => jest.advanceTimersByTime(10));
        await go(() => mockLink.open({ url: 'citius://trip/kashmir' }));
        await pass(2000);
      }
      const there = { after, over: layerTakes(away.get(), shown.get(), progress.get(), goal.get()), path: path(), trips: screen.queryAllByText('trip kashmir').length };
      if (there.over || there.path !== '/trip/kashmir' || there.trips !== 1) wrong.push(there);
      // And one Back closes it.
      await go(() => router.back());
      await pass(2000);
      if (path() !== '/' || flightStore.get()) wrong.push({ after, back: path(), phase: flightStore.get()?.phase });
      await go(clearFlight);
      await screen.unmount();
    }
    expect(wrong).toEqual([]);
  }, 60_000);

  it('comes to its end over Journeys when Journeys’ own tab is tapped again', async () => {
    await renderRouter(routes, { initialUrl: '/' });
    await openWindow('kashmir');
    await pass(1500);
    await go(() => router.back());
    while (!free()) await pass(FRAME);
    await go(() => router.navigate('/'));
    expect([flightStore.get()?.phase, shown.get()]).toEqual(['landing', 1]);
    await pass(1000);
    expect(flightStore.get()).toBeNull();
  });
});
