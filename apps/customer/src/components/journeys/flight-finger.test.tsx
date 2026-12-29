import type { TripSummary } from '@citius/backend/customer';
import { act } from '@testing-library/react-native';
import { Dimensions } from 'react-native';
import * as Reanimated from 'react-native-reanimated';

import { picturesDrawn } from '@/test/flight';
import { renderWithTheme } from '@/test/render';

import { clearFlight, type Flight, flightMotion, flightStore, layerTakes, openThrough, pageGone, pageHere, turnFlight } from './flight';
import { flightCourse } from './flight-course';
import { FlightOverlay } from './flight-overlay';
import { TAKES_AFTER } from './flight-pull';

type Handler = (event: Record<string, unknown>) => void;
const mockGesture: { config: Record<string, Handler> } = { config: {} };
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('react-native-screens', () => ({ FullWindowOverlay: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('react-native-gesture-handler', () => ({
  GestureDetector: ({ children }: { children: React.ReactNode }) => children,
  usePanGesture: (config: Record<string, Handler>) => {
    mockGesture.config = config;
    return {};
  },
}));
jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://www.citiusholidays.com' }));
jest.mock('@/lib/network', () => ({ useOnline: () => true }));

const { away, goal, held, home, progress, shown } = flightMotion;
const size = Dimensions.get('window');
const back = { height: 60, width: 60, x: 12, y: 60 };
const flight = {
  back,
  cardPixelWidth: 1,
  course: flightCourse({ centre: { x: size.width / 2, y: 320 }, hero: size.height - 96, photo: null, screen: { height: size.height, width: size.width }, unit: 7, up: 0.95 }),
  trip: { cover: null, tripId: 'kashmir' } as TripSummary,
  tripId: 'kashmir',
  up: 0.95,
} satisfies Omit<Flight, 'phase'>;

const FRAME = 25;
const pass = (ms: number) => act(async () => jest.advanceTimersByTime(ms));
let pushes = 0;
/** The page as the router has it: there from the push, gone soon after the trip is home. */
let page: 'closing' | 'gone' | 'there' = 'gone';
/** Time goes on, the page closing a moment after the trip has come home. */
async function run(ms: number) {
  for (let part = 0; part < ms; part += FRAME) {
    await pass(FRAME);
    if (page === 'there' && flightStore.get()?.phase === 'landing') page = 'closing';
    else if (page === 'closing') {
      page = 'gone';
      await act(async () => pageGone('kashmir', 'ios'));
    }
  }
}
async function opened(ms: number) {
  await act(async () => {
    clearFlight();
    pageGone('kashmir');
    openThrough(flight, () => {
      pushes += 1;
      page = 'there';
      pageHere('kashmir');
    });
    picturesDrawn();
  });
  if (ms) await run(ms);
}

type Way = readonly [x: number, y: number];
const WAYS = { down: [0, 1], left: [-1, 0], right: [1, 0], up: [0, -1] } as const satisfies Record<string, Way>;
const SPOTS = { 'below it': [size.width / 2, size.height - 40], 'on the next window': [size.width - 12, 330], 'on the window': [size.width / 2, 330] } as const satisfies Record<string, Way>;

/**
 * A finger down at `spot` that goes `far` points and is let go. Fast it is there within the frame it
 * came down in; slowly it takes a quarter of a second. Says whether it ever had the move.
 */
async function finger([x, y]: Way, [across, along]: Way, far: number, slow: boolean) {
  const at = (gone: number) => ({ changedTouches: [{ absoluteX: x + across * gone, absoluteY: y + along * gone }], numberOfTouches: 1 });
  // The pad is off the screen: the finger is Journeys' own, which has its own rules.
  if (!layerTakes(away.get(), shown.get(), progress.get())) return null;
  const steps = slow ? 10 : 2;
  let had = false;
  mockGesture.config.onTouchesDown!(at(0));
  for (let step = 1; step <= steps; step += 1) {
    if (slow) await run(FRAME);
    mockGesture.config.onTouchesMove!(at((far * step) / steps));
    had ||= held.get();
  }
  const last = at(far);
  await act(async () => {
    mockGesture.config.onTouchesUp!({ ...last, numberOfTouches: 0 });
    mockGesture.config.onFinalize!({ ...last, numberOfTouches: 0 });
  });
  return had;
}

describe('a finger on the layer', () => {
  beforeEach(async () => {
    jest.useFakeTimers();
    await renderWithTheme(<FlightOverlay />);
  });
  afterEach(async () => {
    await act(async () => clearFlight());
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  describe.each(Object.entries(SPOTS))('%s, put down after Back', (_spot, spot) => {
    it.each([7, 20, 100, 400])('never sends the trip in again once it has moved %i points, and only a pull down has the move', async (far) => {
      const wrong: string[] = [];
      let tried = 0;
      for (let after = 0; after <= 700; after += 25) {
        for (const [name, way] of Object.entries(WAYS)) {
          // Slow and fast in turn: every way has both, at every other moment.
          const slow = (after / 25 + Object.keys(WAYS).indexOf(name)) % 2 === 0;
          await opened(1300);
          await act(async () => turnFlight(0));
          if (after) await run(after);
          const before = pushes;
          const at = progress.get();
          const had = await finger(spot, way, far, slow);
          if (had === null) continue;
          tried += 1;
          const say = (what: string) => wrong.push(`${after} ms ${name} ${slow ? 'slow' : 'fast'}: ${what}`);
          if (had && name !== 'down') say('stopped on its way');
          if (progress.get() > at) say('went back in a little');
          if (goal.get() !== 0) say('turned round');
          await run(1700);
          if (pushes !== before || flightStore.get()) say('opened');
        }
      }
      expect(wrong).toEqual([]);
      expect(tried).toBeGreaterThan(30);
    }, 60_000);
  });

  describe('as the trip goes home by Back', () => {
    const at = (y: number, x = size.width / 2) => ({ changedTouches: [{ absoluteX: x, absoluteY: y }], numberOfTouches: 1 });
    const on = (name: string, event: Record<string, unknown>) => mockGesture.config[name]!(event);
    const lift = (y: number) => act(async () => on('onTouchesUp', { ...at(y), numberOfTouches: 0 }));
    /** Back pressed, and the trip well on its way but not home. */
    const goingHome = async () => {
      await opened(1300);
      await act(async () => turnFlight(0));
      await run(200);
      expect(home.get()).toBe(false);
    };
    const endsAtHome = async (before: number) => {
      await run(1700);
      expect({ opened: pushes - before, phase: flightStore.get()?.phase }).toEqual({ opened: 0, phase: undefined });
    };

    it('goes along with a finger that pulls it down, and on home the moment that turns up again, without a stop', async () => {
      await goingHome();
      const before = pushes;
      on('onTouchesDown', at(330));
      on('onTouchesMove', at(345));
      expect(held.get()).toBe(true);
      const caught = progress.get();
      on('onTouchesMove', at(400));
      const low = progress.get();
      expect(low).toBeLessThan(caught);
      on('onTouchesMove', at(397));
      // A finger is never quite still.
      expect(held.get()).toBe(true);
      expect(progress.get()).toBe(low);
      on('onTouchesMove', at(390));
      expect(held.get()).toBe(false);
      await run(50);
      expect(progress.get()).toBeLessThan(low);
      for (const y of [340, 200, 60]) on('onTouchesMove', at(y));
      expect(held.get()).toBe(false);
      await lift(60);
      expect(goal.get()).toBe(0);
      await endsAtHome(before);
    });

    it('waits under a finger that lies still, and goes home when that is let go or moves up', async () => {
      let rested = () => undefined as void;
      jest.spyOn(Reanimated, 'withTiming').mockImplementation(((to: number, _config?: object, done?: (finished: boolean) => void) => {
        if (done) rested = () => done(true);
        return to;
      }) as never);
      for (const then of ['let go', 'up'] as const) {
        await goingHome();
        const before = pushes;
        on('onTouchesDown', at(330));
        await act(async () => rested());
        expect(held.get()).toBe(true);
        const still = progress.get();
        await run(300);
        expect(progress.get()).toBe(still);
        if (then === 'up') {
          on('onTouchesMove', at(300));
          expect(held.get()).toBe(false);
        }
        await lift(then === 'up' ? 300 : 330);
        expect(goal.get()).toBe(0);
        await endsAtHome(before);
      }
    });

    it('is not held by a finger that rests only after it has moved up or aside', async () => {
      let rested = () => undefined as void;
      jest.spyOn(Reanimated, 'withTiming').mockImplementation(((to: number, _config?: object, done?: (finished: boolean) => void) => {
        if (done) rested = () => done(true);
        return to;
      }) as never);
      for (const [x, y] of [[size.width / 2, 300], [size.width / 2 + 30, 330]] as const) {
        await goingHome();
        const before = pushes;
        on('onTouchesDown', at(330));
        on('onTouchesMove', at(y, x));
        await act(async () => rested());
        expect(held.get()).toBe(false);
        await lift(y);
        await endsAtHome(before);
      }
    });
  });

  it('opens the closing window again when it stays where it is, up to the movement that takes hold', async () => {
    for (const far of [0, 3, TAKES_AFTER - 0.5]) {
      for (const way of Object.values(WAYS)) {
        await opened(1300);
        await act(async () => turnFlight(0));
        while (!home.get()) await run(FRAME);
        const before = pushes;
        expect(await finger(SPOTS['on the window'], way, far, false)).toBe(false);
        await run(1700);
        expect({ far, opened: pushes - before, phase: flightStore.get()?.phase }).toEqual({ far, opened: 1, phase: 'open' });
      }
    }
  }, 60_000);

  describe('or several', () => {
    type Place = { x: number; y: number };
    /**
     * The fingers on a phone, told to the layer as each system does: Android one at a time, whatever
     * lands or lifts together; iPhone all that land, move or lift at once in one event. The count is of those still down.
     */
    const hands = (system: 'android' | 'ios') => {
      const on = new Map<number, Place>();
      const send = (name: string, ids: readonly number[], places: Map<number, Place>) =>
        mockGesture.config[name]!({ changedTouches: ids.map((id) => ({ absoluteX: places.get(id)!.x, absoluteY: places.get(id)!.y, id })), numberOfTouches: on.size });
      const each = (ids: readonly number[], tell: (some: readonly number[]) => void) => (system === 'ios' ? tell(ids) : ids.forEach((id) => tell([id])));
      return {
        land: (fingers: readonly (readonly [id: number, place: Place])[]) =>
          each(fingers.map(([id]) => id), (some) => {
            for (const id of some) on.set(id, { ...fingers.find(([own]) => own === id)![1] });
            send('onTouchesDown', some, on);
          }),
        /** Lifts them, `from` where they are or, with no word of a move, from somewhere else. */
        lift: (ids: readonly number[], far: Place = { x: 0, y: 0 }) =>
          act(async () => {
            each(ids, (some) => {
              const last = new Map(some.map((id) => [id, { x: on.get(id)!.x + far.x, y: on.get(id)!.y + far.y }]));
              for (const id of some) on.delete(id);
              send('onTouchesUp', some, last);
            });
            if (on.size === 0) mockGesture.config.onFinalize!({ changedTouches: [], numberOfTouches: 0 });
          }),
        move: (ids: readonly number[], by: Place) => {
          for (const id of ids) on.set(id, { x: on.get(id)!.x + by.x, y: on.get(id)!.y + by.y });
          send('onTouchesMove', ids, on);
        },
      };
    };
    const WINDOW = { x: size.width / 2, y: 330 };
    const orders = (ids: number[]): number[][] => (ids.length < 2 ? [ids] : ids.flatMap((id) => orders(ids.filter((other) => other !== id)).map((rest) => [id, ...rest])));
    /** Back pressed `after` ms ago; whether the layer still has the touches. */
    const goingHome = async (after: number) => {
      await opened(0);
      await pass(1300);
      expect(flightStore.get()?.phase).toBe('open');
      await act(async () => turnFlight(0));
      if (after) await run(after);
      return layerTakes(away.get(), shown.get(), progress.get());
    };
    const outcome = async () => {
      for (let part = 0; part < 17; part += 1) {
        await pass(100);
        if (page === 'closing' || (page === 'there' && flightStore.get()?.phase === 'landing')) {
          page = 'gone';
          await act(async () => pageGone('kashmir', 'ios'));
        }
      }
      return flightStore.get()?.phase ?? 'home';
    };

    describe.each(['android', 'ios'] as const)('on %s', (system) => {
      it.each([
        [2, 'together'],
        [2, 'one after the other'],
        [3, 'together'],
        [3, 'one after the other'],
      ] as const)('%i of them, landing %s, never send the trip in again', async (count, landing) => {
        const wrong: string[] = [];
        let [tried, turn] = [0, 0];
        const ids = Array.from({ length: count }, (_, index) => index);
        for (const first of ['on the window', 'beside it']) {
          const places = ids.map((id) => (first === 'on the window' ? { x: WINDOW.x + 40 * id, y: WINDOW.y + 5 * id } : { x: 4 + 30 * id, y: size.height - 20 - 60 * id }));
          for (const order of orders(ids)) {
            for (const scrolls of [true, false]) {
              for (const between of [true, false]) {
                // Every way has a moment in each tenth of a second, and all together every 25 ms.
                turn += 1;
                for (let after = (turn % 4) * 25; after <= 700; after += 100) {
                  if (!(await goingHome(after))) continue;
                  tried += 1;
                  const before = pushes;
                  const { land, lift, move } = hands(system);
                  const fingers = ids.map((id) => [id, places[id]!] as const);
                  if (landing === 'together') land(fingers);
                  else for (const one of fingers) land([one]);
                  if (scrolls) for (let step = 0; step < 6; step += 1) move(ids, { x: 0, y: -20 });
                  for (const [index, id] of order.entries()) {
                    await lift([id]);
                    // A point only: far less than makes a finger's own movement.
                    if (between) for (const left of order.slice(index + 1)) move([left], { x: 1, y: 0 });
                  }
                  const end = await outcome();
                  if (end !== 'home' || pushes !== before) wrong.push(`${after} ms, first ${first}, lifted ${order.join()}, ${scrolls ? 'scrolled' : 'still'}${between ? ', moved between' : ''}: ${end}`);
                }
              }
            }
          }
        }
        expect(wrong).toEqual([]);
        expect(tried).toBeGreaterThan(60);
      }, 60_000);

      it('lifted all at once, or the second landing late, are no tap either', async () => {
        for (let after = 300; after <= 500; after += 25) {
          for (const late of [0, 100]) {
            if (!(await goingHome(after))) continue;
            const before = pushes;
            const { land, lift } = hands(system);
            land([[0, WINDOW]]);
            if (late) await run(late);
            if (!layerTakes(away.get(), shown.get(), progress.get())) continue;
            land([[1, { x: WINDOW.x + 60, y: WINDOW.y }]]);
            await lift([0, 1]);
            expect({ after, end: await outcome(), late, opened: pushes - before }).toEqual({ after, end: 'home', late, opened: 0 });
          }
        }
      }, 60_000);

      it('nor is one lifted far from where it landed, with no word of a move between', async () => {
        for (let after = 0; after <= 700; after += 25) {
          for (const [across, along] of Object.values(WAYS)) {
            if (!(await goingHome(after))) continue;
            const before = pushes;
            const { land, lift } = hands(system);
            land([[0, WINDOW]]);
            await lift([0], { x: 40 * across, y: 40 * along });
            expect({ after, end: await outcome(), opened: pushes - before }).toEqual({ after, end: 'home', opened: 0 });
          }
        }
      }, 60_000);

      it('while one still finger on the closing window opens the trip again, if it lifts a little off too', async () => {
        for (const off of [0, TAKES_AFTER - 1]) {
          await goingHome(0);
          while (!home.get()) await run(FRAME);
          const before = pushes;
          const { land, lift } = hands(system);
          land([[0, WINDOW]]);
          await lift([0], { x: 0, y: off });
          expect({ end: await outcome(), off, opened: pushes - before }).toEqual({ end: 'open', off, opened: 1 });
        }
      });

      it('on the way in: one tap or pull turns it round, two fingers on the place of Back do not', async () => {
        const middle = { x: back.x + 30, y: back.y + 30 };
        for (const [what, ends] of [['tap', 0], ['pull', 0], ['two', 1]] as const) {
          await opened(150);
          const { land, lift, move } = hands(system);
          land([[0, middle]]);
          if (what === 'pull') for (let step = 0; step < 4; step += 1) move([0], { x: 0, y: 20 });
          if (what === 'two') land([[1, { x: middle.x + 10, y: middle.y }]]);
          await lift(what === 'two' ? [1, 0] : [0]);
          expect({ goal: goal.get(), what }).toEqual({ goal: ends, what });
          expect(await outcome()).toBe(ends === 1 ? 'open' : 'home');
        }
      });

      it.each(orders([0, 1]))('a second one while the first drags never leaves the trip half way, lifted %i then %i', async (...order) => {
        for (const homeward of [false, true]) {
          for (const goesOn of [true, false]) {
            if (homeward) await goingHome(150);
            else await opened(200);
            const { land, lift, move } = hands(system);
            land([[0, WINDOW]]);
            for (let step = 0; step < 3; step += 1) move([0], { x: 0, y: 15 });
            expect(held.get()).toBe(true);
            land([[1, { x: WINDOW.x + 50, y: WINDOW.y + 100 }]]);
            move([0, 1], { x: 0, y: 10 });
            await lift([order[0]!]);
            if (goesOn) move([order[1]!], { x: 0, y: 5 });
            await lift([order[1]!]);
            expect(held.get()).toBe(false);
            expect(['home', 'open']).toContain(await outcome());
            expect([0, 1]).toContain(progress.get());
            if (homeward) expect(flightStore.get()).toBeNull();
          }
        }
      });
    });
  });

  it('that lies on the closing window until it is home, and scrolls only then, opens nothing', async () => {
    for (const after of [250, 300, 350, 375]) {
      for (const [across, along] of Object.values(WAYS)) {
        await opened(1300);
        await act(async () => turnFlight(0));
        await run(after);
        const at = (gone: number) => ({ changedTouches: [{ absoluteX: size.width / 2 + across * gone, absoluteY: 330 + along * gone }], numberOfTouches: 1 });
        const before = pushes;
        mockGesture.config.onTouchesDown!(at(0));
        while (!home.get()) await run(FRAME);
        for (const gone of [10, 40, 90, 150]) {
          mockGesture.config.onTouchesMove!(at(gone));
          await run(FRAME);
        }
        await act(async () => mockGesture.config.onTouchesUp!({ ...at(150), numberOfTouches: 0 }));
        await run(1700);
        expect({ after, opened: pushes - before, phase: flightStore.get()?.phase }).toEqual({ after, opened: 0, phase: undefined });
      }
    }
  }, 60_000);

  it('that comes back to where it was is no tap either', async () => {
    await opened(1300);
    await act(async () => turnFlight(0));
    while (!home.get()) await run(FRAME);
    const at = (y: number) => ({ changedTouches: [{ absoluteX: size.width / 2, absoluteY: y }], numberOfTouches: 1 });
    const before = pushes;
    mockGesture.config.onTouchesDown!(at(330));
    for (const y of [360, 330]) mockGesture.config.onTouchesMove!(at(y));
    await act(async () => mockGesture.config.onTouchesUp!({ ...at(330), numberOfTouches: 0 }));
    await run(1700);
    expect({ opened: pushes - before, phase: flightStore.get()?.phase }).toEqual({ opened: 0, phase: undefined });
  });

  it('that moves over the place of Back as a trip opens never turns it round, unless it has the move', async () => {
    const wrong: string[] = [];
    for (let after = 0; after <= 500; after += 25) {
      for (const [name, way] of Object.entries(WAYS)) {
        for (const slow of [true, false]) {
          await opened(after);
          const had = await finger([back.x + 30, back.y + 30], way, 20, slow);
          if (had === false && goal.get() !== 1) wrong.push(`${after} ms ${name} ${slow ? 'slow' : 'fast'}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  }, 60_000);
});
