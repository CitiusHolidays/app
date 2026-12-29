import type { TripSummary } from '@citius/backend/customer';
import { act } from '@testing-library/react-native';
import { Dimensions } from 'react-native';
import * as Reanimated from 'react-native-reanimated';

import { picturesDrawn } from '@/test/flight';
import { renderWithTheme } from '@/test/render';

import { clearFlight, closedFrom, type Flight, flightMotion, flightStore, journeysTakes, layerTakes, openThrough, PAGE_CHANGE_MS, pageGone, pageHere, turnFlight, windowTakes } from './flight';
import { flightCourse } from './flight-course';
import { holds, openingAt } from './flight-geometry';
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

const { away, awake, flying, goal, held, home, progress, shown } = flightMotion;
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
  if (!layerTakes(away.get(), shown.get(), progress.get(), goal.get())) return null;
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

  describe('tapping still after Back, at any moment', () => {
    interface Button {
      height: number;
      width: number;
      x: number;
      y: number;
    }
    /** The page's own Back, as it stands at the top and with the page scrolled, and the Close of a trip that is not there any more. */
    const BUTTONS = {
      Back: { height: 48, width: 48, x: 20, y: 68 },
      'Back, the page scrolled': { height: 48, width: 48, x: 20, y: 64 },
      Close: { height: 48, width: 120, x: size.width / 2 - 60, y: 440 },
    } as const satisfies Record<string, Button>;
    /**
     * Back is pressed and the UI thread hears of it `late` ms on; a still finger comes down `after`
     * ms after the press and lifts `hold` ms later. Until Back is heard of the page has the finger.
     */
    const tapped = async ([x, y]: Way, late: number, after: number, hold: number, button: Button | null = BUTTONS.Back) => {
      await opened(1300);
      const before = pushes;
      const at = { changedTouches: [{ absoluteX: x, absoluteY: y }], numberOfTouches: 1 };
      let who: 'journeys' | 'layer' | 'page' = 'page';
      let window = false;
      for (let ms = 0; ms <= 900; ms += 10) {
        if (ms === late) {
          await act(async () => {
            if (button) closedFrom(button);
            turnFlight(0);
          });
        }
        if (ms === after) {
          who = layerTakes(away.get(), shown.get(), progress.get(), goal.get()) ? 'layer' : ms < late ? 'page' : 'journeys';
          window = holds(openingAt(flight.course, progress.get()), x, y);
          if (who === 'layer') mockGesture.config.onTouchesDown!(at);
        }
        if (ms === after + hold && who === 'layer') {
          await act(async () => {
            mockGesture.config.onTouchesUp!({ ...at, numberOfTouches: 0 });
            mockGesture.config.onFinalize!({ ...at, numberOfTouches: 0 });
          });
        }
        await run10();
      }
      await run(1700);
      return { end: flightStore.get()?.phase ?? 'home', pushed: pushes - before, who, window };
    };
    /** Ten ms, the page closing soon after the trip is home. */
    const run10 = async () => {
      await pass(10);
      if (page === 'there' && flightStore.get()?.phase === 'landing') page = 'closing';
      else if (page === 'closing') {
        page = 'gone';
        await act(async () => pageGone('kashmir', 'ios'));
      }
    };
    const LATE = [0, 20, 50, 80, 100];

    it.each(LATE)('opens the trip from its window, Back heard of %i ms late', async (late) => {
      const wrong: string[] = [];
      let tried = 0;
      for (let after = late; after <= 700; after += 20) {
        const hold = [30, 60, 100, 140][Math.floor(after / 20) % 4]!;
        const { end, who } = await tapped(SPOTS['on the window'], late, after, hold);
        // From the moment Back is heard of the finger is the layer's, then Journeys' own.
        if (who === 'page') wrong.push(`${after} ms: the page still has the finger`);
        if (who !== 'layer') continue;
        tried += 1;
        if (end !== 'open') wrong.push(`${after} ms, held ${hold}: ${end}`);
      }
      expect(wrong).toEqual([]);
      expect(tried).toBeGreaterThan(20);
    }, 60_000);

    it.each(Object.entries(BUTTONS).flatMap(([name, button]) => [0, 50, 100].map((late) => [name, late, button] as const)))('never goes in again from the button that closed it, nor back twice: %s, heard of %i ms late', async (_name, late, button) => {
      const wrong: string[] = [];
      let inWindow = 0;
      const { height, width, x, y } = button;
      // Its middle, and each corner with the room around it.
      const points = [[x + width / 2, y + height / 2], [x - 8, y - 8], [x + width + 8, y - 8], [x - 8, y + height + 8], [x + width + 8, y + height + 8]] as const;
      for (let after = 0; after <= 700; after += 20) {
        const point = points[Math.floor(after / 20) % points.length]!;
        const { end, pushed, who, window } = await tapped(point, late, after, 60, button);
        if (who === 'layer' && window) inWindow += 1;
        if (end !== 'home' || pushed) wrong.push(`${after} ms at ${point.join()}: ${end}`);
      }
      expect(wrong).toEqual([]);
      expect(inWindow).toBeGreaterThan(5);
    }, 60_000);

    it('opens it from anywhere else in the window, close by the button too, and from all of it after a Back no button began', async () => {
      const wrong: string[] = [];
      const { height, width, x, y } = BUTTONS.Close;
      const middle = [x + width / 2, y + height / 2] as const;
      for (const after of [60, 160, 260]) {
        for (const [name, point, button] of [['above Close', [middle[0], y - 20], BUTTONS.Close], ['Back’s place after Close', [44, 92], BUTTONS.Close], ['Close’s place after Back', middle, BUTTONS.Back], ['the middle after the phone’s own Back', middle, null], ['Back’s place after the phone’s own Back', [44, 92], null]] as const) {
          const { end, window } = await tapped(point, 0, after, 60, button);
          if ((end === 'open') !== window) wrong.push(`${after} ms, ${name}: ${end}`);
        }
      }
      expect(wrong).toEqual([]);
    }, 60_000);

    it('has forgotten a button pressed long before the phone’s own Back', async () => {
      await opened(1300);
      await act(async () => closedFrom(BUTTONS.Close));
      await run(1100);
      await act(async () => turnFlight(0));
      await run(100);
      await finger([size.width / 2, 464], WAYS.up, 0, false);
      expect(goal.get()).toBe(1);
    });

    it('opens it from all of the window as it stood when the finger came down, and from no point beside it', async () => {
      const wrong: string[] = [];
      for (const after of [120, 200, 280, 360, 420]) {
        await opened(1300);
        await act(async () => turnFlight(0));
        await run(0);
        for (let ms = 0; ms < after; ms += 10) await run10();
        const { height, width, x, y } = openingAt(flight.course, progress.get());
        const middle = y + height / 2;
        for (const [px, py, opens] of [[x + 2, middle, true], [x + width - 2, middle, true], [x + width / 2, y + height - 2, true], [x - 4, middle, false], [x + width + 4, middle, false]] as const) {
          if (px < 0 || px > size.width) continue;
          const { end } = await tapped([px, py], 0, after, 100);
          if ((end === 'open') !== opens) wrong.push(`${after} ms at ${Math.round(px)},${Math.round(py)}: ${end}`);
        }
      }
      expect(wrong).toEqual([]);
    }, 60_000);
  });

  describe('tapping still while the phone changes the page back to Journeys', () => {
    const WINDOW = SPOTS['on the window'];
    /** Who has a finger that comes down there now, as the phone has it: the layer's pad lies over Journeys. */
    const under = ([x, y]: Way, ended: boolean) => {
      if (layerTakes(away.get(), shown.get(), progress.get(), goal.get())) return 'layer';
      if (windowTakes(flying.get(), away.get(), awake.get(), goal.get()) && holds(openingAt(flight.course, progress.get()), x, y)) return 'layer';
      return ended ? 'journeys' : 'nobody';
    };
    const goAgain = () => {
      pushes += 1;
      page = 'there';
      pageHere('kashmir');
    };
    /**
     * Back is pressed, and a still finger comes down `after` ms later. The page has gone 20 ms after
     * the trip is home; from there iOS changes the page for `change` ms and gives Journeys no touch,
     * and the app hears of the end `told` ms after it. Null: it never does.
     */
    const tapped = async (system: 'android' | 'ios', spot: Way, after: number, hold: number, change: number, told: number | null) => {
      await opened(1300);
      const before = pushes;
      const at = { changedTouches: [{ absoluteX: spot[0], absoluteY: spot[1] }], numberOfTouches: 1 };
      let [who, started, home_, letGo] = ['', -1, -1, -1];
      const ended = (ms: number) => started >= 0 && (system === 'android' || ms >= started + change);
      await act(async () => turnFlight(0));
      for (let ms = 0; ms <= 1500; ms += 10) {
        if (home_ < 0 && flightStore.get()?.phase === 'landing') home_ = ms;
        if (home_ >= 0 && started < 0 && ms >= home_ + 20) {
          started = ms;
          page = 'gone';
          await act(async () => pageGone('kashmir', system));
        }
        if (system === 'ios' && told !== null && started >= 0 && ms === started + change + told && !who.startsWith('journeys')) await act(async () => journeysTakes());
        if (ms === after) {
          who = under(spot, ended(ms));
          if (who === 'layer') mockGesture.config.onTouchesDown!(at);
        }
        if (ms === after + hold) {
          await act(async () => {
            if (who === 'journeys') openThrough(flight, goAgain);
            if (who !== 'layer') return;
            mockGesture.config.onTouchesUp!({ ...at, numberOfTouches: 0 });
            mockGesture.config.onFinalize!({ ...at, numberOfTouches: 0 });
          });
        }
        if (letGo < 0 && started >= 0 && away.get() && !windowTakes(flying.get(), away.get(), awake.get(), goal.get())) letGo = ms - started;
        await pass(10);
      }
      await run(1300);
      const phase = flightStore.get()?.phase;
      // Once the layer has gone Journeys opens a trip anew; with no pictures here to wait for, its page comes plainly.
      return { end: phase ?? (pushes > before && page === 'there' ? 'open' : 'home'), letGo, pushed: pushes - before, who };
    };

    // The change ends before the wall goes, as it does on the phone, late, after the window is in its seat, and with no word of it.
    const CHANGES = [['short', 60, 10], ['as on the phone', 120, 10], ['long', 170, 30], ['told late', 120, 120], ['as long as is waited for', 390, 0], ['never told', 200, null]] as const;
    it.each(CHANGES)('opens the trip once, whoever has the finger, and there is always someone: a change %s', async (_name, change, told) => {
      const wrong: string[] = [];
      const had = { journeys: 0, layer: 0, nobody: 0 };
      for (let after = 0; after <= 1000; after += after >= 380 && after < 860 ? 10 : 40) {
        const hold = [30, 60, 100][Math.round(after / 10) % 3]!;
        const { end, pushed, who } = await tapped('ios', WINDOW, after, hold, change, told);
        had[who as keyof typeof had] += 1;
        // Turned round on its way it keeps its page; from home it has a new one.
        if (end !== 'open' || pushed > 1) wrong.push(`${after} ms, held ${hold}, ${who}: ${end}, ${pushed} pages`);
      }
      expect(wrong).toEqual([]);
      expect(had.nobody).toBe(0);
      expect(had.layer).toBeGreaterThan(10);
      expect(had.journeys).toBeGreaterThan(3);
    }, 60_000);

    it('has only its window meanwhile: a finger beside it is let be, as it was', async () => {
      const wrong: string[] = [];
      for (const [name, spot] of Object.entries({ 'the next window': SPOTS['on the next window'], 'the tabs': SPOTS['below it'], 'the title': [40, 90] as const })) {
        for (let after = 380; after <= 700; after += 20) {
          const { end, who } = await tapped('ios', spot, after, 60, 120, 10);
          if (away.get() && who === 'layer') wrong.push(`${name} ${after} ms`);
          if (end !== 'home' && who !== 'journeys') wrong.push(`${name} ${after} ms: ${end}`);
        }
      }
      expect(wrong).toEqual([]);
    }, 60_000);

    it('lets go as it hears the end, else a while after the page has gone, and on Android as the wall goes', async () => {
      const never = 5000;
      /** How long after the page has gone the layer lets go of its window; -1: only as it is put away. */
      const letGo = async (system: 'android' | 'ios', told: number | null) => {
        const { end, letGo: after } = await tapped(system, WINDOW, never, 0, system === 'ios' ? 150 : 0, told);
        expect(end).toBe('home');
        return after;
      };
      expect(await letGo('ios', 0)).toBe(150);
      expect(Math.abs((await letGo('ios', null)) - PAGE_CHANGE_MS)).toBeLessThanOrEqual(10);
      const android = await letGo('android', null);
      expect(android).toBeGreaterThanOrEqual(0);
      expect(android).toBeLessThanOrEqual(50);
    });
  });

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
      return layerTakes(away.get(), shown.get(), progress.get(), goal.get());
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
            if (!layerTakes(away.get(), shown.get(), progress.get(), goal.get())) continue;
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
