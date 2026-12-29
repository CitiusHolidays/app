import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { act, renderRouter, screen } from 'expo-router/testing-library';
import { useCallback } from 'react';
import { Text } from 'react-native';

import { clearFlight, flightMotion, flightStore, flownThrough, journeysBack, journeysHidden, journeysLeft, layerKey, makeWay, openThrough } from '@/components/journeys/flight';

import { picturesDrawn } from '@/test/flight';

import { useWayBack } from './use-trip-scroll';

// As in `app-shell.test.tsx`: the router's own helpers would swap in Reanimated's mock, which throws here.
jest.mock('expo-router/build/testing-library/mocks', () => ({}));
jest.mock('expo-linking', () => ({
  ...jest.requireActual('expo-linking'),
  addEventListener: () => ({ remove: () => undefined }),
  createURL: (path: string) => `citius://${path}`,
  resolveScheme: () => 'citius',
}));

function Trip() {
  const { id } = useLocalSearchParams<{ id: string }>();
  useWayBack(id);
  return <Text>{`trip ${id}`}</Text>;
}
function Journeys() {
  useFocusEffect(
    useCallback(() => {
      journeysBack('ios');
      return journeysLeft;
    }, [])
  );
  return <Text>journeys</Text>;
}

/** Journeys with a trip opened over it, on the real router. */
async function show(through: boolean) {
  await renderRouter({ _layout: () => <Stack />, index: Journeys, invite: () => <Text>invite</Text>, 'trip/[id]/checklist': () => <Text>checklist</Text>, 'trip/[id]/index': Trip }, { initialUrl: '/' });
  const go = () => router.push('/trip/kashmir');
  await act(async () => {
    if (through) openThrough({ cardPixelWidth: 1, trip: { cover: null, tripId: 'kashmir' }, tripId: 'kashmir' } as never, go);
    else go();
    if (through) picturesDrawn();
  });
}
const pass = (ms: number) => act(async () => jest.advanceTimersByTime(ms));

describe('the way back of a trip, on the real router', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(async () => {
    await act(async () => clearFlight());
    jest.useRealTimers();
  });

  it('holds the page through Back, twice too, until the window has closed around it, then goes', async () => {
    await show(true);
    expect(screen).toHavePathname('/trip/kashmir');
    expect(flownThrough('kashmir')).toBe(true);
    await pass(1300);
    await act(async () => router.back());
    await act(async () => router.back());
    await pass(300);
    expect(screen).toHavePathname('/trip/kashmir');
    expect(flightStore.get()?.phase).toBe('back');
    await pass(800);
    expect(screen).toHavePathname('/');
  });

  it('turns round when Back comes as it opens', async () => {
    await show(true);
    await pass(100);
    await act(async () => router.back());
    expect(screen).toHavePathname('/trip/kashmir');
    await pass(1100);
    expect(screen).toHavePathname('/');
  });

  it('lets a link take its place at once', async () => {
    await show(true);
    await pass(100);
    await act(async () => router.replace('/invite'));
    expect(screen).toHavePathname('/invite');
    expect(flightStore.get()).toBeNull();
  });

  it('closes a trip that did not come through a window on Back, at once', async () => {
    await show(false);
    expect(screen).toHavePathname('/trip/kashmir');
    await act(async () => router.back());
    expect(screen).toHavePathname('/');
  });

  it.each(['/trip/kashmir/checklist', '/trip/bali', '/invite'] as const)('leaves %s open when it is opened as the trip closes, with Journeys under it', async (to) => {
    for (const after of [30, 200, 500, 800]) {
      await show(true);
      await pass(1300);
      await act(async () => router.back());
      await pass(after);
      await act(async () => router.push(to));
      // The layer makes way for it, rather than finishing its move over it.
      await pass(300);
      expect(flightMotion.shown.get()).toBe(0);
      await pass(2000);
      expect(flightStore.get()).toBeNull();
      expect(screen).toHavePathname(to);
      await act(async () => router.back());
      expect(screen).toHavePathname('/');
      await screen.unmount();
    }
  });

  it('ends on Journeys when Back comes in the very tick of the push, before there is a page', async () => {
    await renderRouter({ _layout: () => <Stack />, index: Journeys, 'trip/[id]/index': Trip }, { initialUrl: '/' });
    await act(async () => {
      openThrough({ cardPixelWidth: 1, trip: { cover: null, tripId: 'kashmir' }, tripId: 'kashmir' } as never, () => router.push('/trip/kashmir'));
      picturesDrawn();
      router.back();
    });
    await pass(1500);
    expect(screen).toHavePathname('/');
    expect(flightStore.get()).toBeNull();
    expect(journeysHidden(flightMotion.flying.get(), flightMotion.progress.get(), flightMotion.wall.get())).toBe(false);
  });

  it('has closed the page and left the touches to Journeys half a second after Back', async () => {
    await show(true);
    await pass(1300);
    await act(async () => router.back());
    // Frame by frame, as the page closes in between.
    for (let frame = 0; frame < 30; frame += 1) await pass(1000 / 60);
    expect(screen).toHavePathname('/');
    expect(flightMotion.away.get()).toBe(true);
    // The layer is still whole over Journeys: nothing of the page closing is seen.
    expect(flightMotion.shown.get()).toBe(1);
  });

  it.each([400, 500, 600, 700, 800, 1000])('takes a tap on the window %i ms after Back', async (after) => {
    await show(true);
    await pass(1300);
    await act(async () => router.back());
    for (let ms = 0; ms < after; ms += 20) await pass(20);
    await act(async () => void openThrough({ cardPixelWidth: 1, trip: { cover: null, tripId: 'kashmir' }, tripId: 'kashmir' } as never, () => router.push('/trip/kashmir')));
    for (let part = 0; part < 20; part += 1) await pass(100);
    expect(screen).toHavePathname('/trip/kashmir');
    expect(flightStore.get()?.phase).toBe('open');
    await act(async () => router.back());
    for (let part = 0; part < 20; part += 1) await pass(100);
    expect(screen).toHavePathname('/');
  });

  describe('with windows tapped as a trip comes home', () => {
    // The router's `screen` has it; its type does not say so.
    const path = () => (screen as unknown as { getPathname: () => string }).getPathname();
    let pushes: string[] = [];
    const run = async (ms: number) => {
      for (let part = 0; part < ms; part += 24) await pass(24);
    };
    const flightTo = (id: string) => ({ cardPixelWidth: 1, trip: { cover: null, tripId: id }, tripId: id }) as never;
    /** A tap on a window, with its pictures there. */
    const tap = (id: string) =>
      act(async () => {
        openThrough(flightTo(id), () => {
          pushes.push(id);
          router.push(`/trip/${id}`);
        });
        picturesDrawn(layerKey(flightTo(id)));
      });
    /** A past trip's row, as Journeys opens it. */
    const row = () =>
      act(async () => {
        const phase = flightStore.get()?.phase;
        if (phase === 'landing') makeWay();
        else if (phase && phase !== 'ready') return;
        pushes.push('goa');
        router.push('/trip/goa');
      });
    /** Kashmir opened, and closed as far as Journeys having its touches again. */
    const comingHome = async () => {
      pushes = [];
      await renderRouter({ _layout: () => <Stack />, index: Journeys, 'trip/[id]/index': Trip }, { initialUrl: '/' });
      await tap('kashmir');
      await run(1500);
      await act(async () => router.back());
      for (let part = 0; part < 60 && !flightMotion.away.get(); part += 1) await pass(24);
      expect(flightMotion.away.get()).toBe(true);
    };

    it.each([24, 48, 72])('opens the one tapped last, and no other on Back: another window, then its own %i ms later', async (gap) => {
      await comingHome();
      await tap('bali');
      await run(gap);
      const waits = flightStore.get()?.phase === 'landing';
      await tap('kashmir');
      await run(2000);
      expect(screen).toHavePathname(waits ? '/trip/kashmir' : '/trip/bali');
      const opened = pushes.length;
      await act(async () => router.back());
      await run(3000);
      expect(screen).toHavePathname('/');
      expect(pushes).toHaveLength(opened);
      expect(flightStore.get()).toBeNull();
    });

    it.each(Array.from({ length: 40 }, (_, index) => index + 1))('never opens a trip by itself, order %i', async (seed) => {
      // Numbers that look random and are the same on every run.
      let state = seed;
      const pick = <Item,>(items: readonly Item[]) => {
        state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
        return items[(state >>> 8) % items.length]!;
      };
      await comingHome();
      const said: string[] = [];
      for (let step = 0; step < 10; step += 1) {
        const name = pick(['bali then kashmir', 'bali then kashmir', 'kashmir', 'bali', 'row', 'back', 'back', 'back'] as const);
        const ms = pick([0, 24, 72, 240, 480, 1500]);
        said.push(`${name} ${ms}`);
        // Only what can be touched is tapped.
        const free = () => path() === '/' && (flightStore.get()?.phase !== 'landing' || flightMotion.away.get());
        if (name === 'back') {
          if (router.canGoBack()) await act(async () => router.back());
        } else if (free()) {
          if (name === 'row') await row();
          else if (name !== 'bali then kashmir') await tap(name);
          else {
            await tap('bali');
            await run(24);
            if (free()) await tap('kashmir');
          }
        }
        await run(ms);
      }
      await run(2500);
      // Whatever is open now closes on Back, and then nothing more comes.
      const opened = pushes.length;
      for (let back = 0; back < 2 && router.canGoBack(); back += 1) {
        await act(async () => router.back());
        await run(2500);
        expect({ opened: pushes.length, path: path(), said }).toEqual({ opened, path: '/', said });
      }
      expect(flightStore.get()).toBeNull();
    });
  });
});
