import type { TripSummary } from '@citius/backend/customer';

import { picturesDrawn } from '@/test/flight';

import { clearFlight, DRAWN_WAIT_MS, fingerDown, type Flight, flightMotion, flightStore, flownThrough, journeysBack, journeysHidden, journeysMoved, layerDrawn, layerGone, layerKey, makeWay, openThrough, pageGone, pageHere, readyFlight, runTo, sendTo, settleFlight, tabPressed, takeHold, turnFlight } from './flight';

/** While there is a list, what the frames say to React waits in it, as it does on a phone; else it is heard at once. */
const mockSaid: { waiting: (() => void)[] | null } = { waiting: null };
jest.mock('react-native-worklets', () => ({
  scheduleOnRN: (run: (...args: unknown[]) => void, ...args: unknown[]) => (mockSaid.waiting ? void mockSaid.waiting.push(() => run(...args)) : run(...args)),
  scheduleOnUI: (run: (...args: unknown[]) => void, ...args: unknown[]) => run(...args),
}));

const flight = (tripId = 'kashmir') => ({ cardPixelWidth: 1200, trip: { cover: null, tripId } as TripSummary, tripId }) as Omit<Flight, 'phase'>;
const { goal, held, progress, shown, wall } = flightMotion;
const phase = () => flightStore.get()?.phase ?? null;
const wait = (ms: number) => jest.advanceTimersByTime(ms);
/** Taps the window, whose layer is drawn already. */
function open(go = jest.fn(), tripId = 'kashmir') {
  readyFlight(flight(tripId));
  picturesDrawn();
  openThrough(flight(tripId), go);
  pageHere(tripId);
  return go;
}
/** The page has gone and Journeys is in front, as the trip screen does it once the flight has landed. */
function landed() {
  expect(phase()).toBe('landing');
  journeysBack('ios');
  // Turned round just as it set off it still coasts in a little, which takes the longest.
  wait(700);
  expect(flightStore.get()).toBeNull();
  expect(progress.get()).toBe(0);
  expect(shown.get()).toBe(0);
}

beforeEach(() => {
  jest.useFakeTimers();
  for (const tripId of ['bali', 'kashmir']) pageGone(tripId);
  clearFlight();
  layerGone();
});
afterEach(() => {
  mockSaid.waiting = null;
  clearFlight();
  jest.useRealTimers();
});

describe('going through a window', () => {
  it('pushes the page in the tap, under a layer that is up at once, and comes to rest open', () => {
    const go = open();
    expect(go).toHaveBeenCalledTimes(1);
    expect(shown.get()).toBe(1);
    expect(phase()).toBe('out');
    wait(1300);
    expect(phase()).toBe('open');
    expect(progress.get()).toBe(1);
  });

  it('keeps a tap that comes before the pictures are drawn, and sets off once the last of them has been on the screen', () => {
    const go = jest.fn();
    openThrough(flight(), go);
    ['place', 'back', 'shade'].forEach((part) => layerDrawn(part));
    wait(60);
    expect(go).not.toHaveBeenCalled();
    layerDrawn('frame');
    // It says it is there; the phone has yet to draw it.
    expect(go).not.toHaveBeenCalled();
    expect(shown.get()).toBe(0);
    wait(40);
    expect(go).toHaveBeenCalledTimes(1);
    expect(shown.get()).toBe(1);
  });

  it.each(['back', 'shade', 'frame'])('opens with a plain fade, never with a part of the window, when its %s does not come in time', (missing) => {
    const go = jest.fn(() => expect(flownThrough('kashmir')).toBe(false));
    openThrough(flight(), go);
    ['place', 'back', 'shade', 'frame'].filter((part) => part !== missing).forEach((part) => layerDrawn(part));
    wait(DRAWN_WAIT_MS);
    expect(go).toHaveBeenCalledTimes(1);
    expect(flightStore.get()).toBeNull();
    expect(shown.get()).toBe(0);
    // Too late now.
    layerDrawn(missing);
    wait(100);
    expect(go).toHaveBeenCalledTimes(1);
    expect(shown.get()).toBe(0);
  });

  it('goes through the window over the photo’s blur when only the photo is not on the phone', () => {
    const go = jest.fn();
    openThrough(flight(), go);
    ['back', 'shade', 'frame'].forEach((part) => layerDrawn(part));
    wait(DRAWN_WAIT_MS);
    expect(go).toHaveBeenCalledTimes(1);
    expect(phase()).toBe('out');
  });

  it('never takes one trip’s pictures for another’s', () => {
    readyFlight(flight('bali'));
    picturesDrawn();
    const go = jest.fn();
    openThrough(flight('kashmir'), go);
    expect(go).not.toHaveBeenCalled();
  });

  it('opens one trip however often it is tapped, and leaves another alone', () => {
    const go = open();
    const other = jest.fn();
    for (let tap = 0; tap < 5; tap += 1) {
      wait(40);
      openThrough(flight(), go);
      openThrough(flight('bali'), other);
    }
    wait(1300);
    expect(go).toHaveBeenCalledTimes(1);
    expect(other).not.toHaveBeenCalled();
    expect(phase()).toBe('open');
  });

  it('never steps back on its way in, however the frames come: late, twice in one, or not for a long time', () => {
    const frames: ((now: number) => void)[] = [];
    const spy = jest.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((frame) => frames.push(frame));
    try {
      for (let seed = 1; seed <= 60; seed += 1) {
        let state = seed;
        const pick = (gaps: readonly number[]) => gaps[((state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff) >>> 8) % gaps.length]!;
        clearFlight();
        layerGone();
        const go = jest.fn(() => pageHere('kashmir'));
        openThrough(flight(), go);
        ['place', 'back', 'shade', 'frame'].forEach((part) => layerDrawn(part));
        let [now, before] = [1000, 0];
        for (let step = 0; step < 400 && progress.get() < 1; step += 1) {
          now += pick([0, 1, 16, 17, 33, 95, 400]);
          for (const frame of frames.splice(0)) frame(now);
          // What the page and React may still say late.
          if (step % 7 === 3) layerDrawn('place');
          if (step % 11 === 5) openThrough(flight(), go);
          if (step % 13 === 6) pageHere('kashmir');
          expect(progress.get()).toBeGreaterThanOrEqual(before);
          before = progress.get();
        }
        expect(progress.get()).toBe(1);
        expect(go).toHaveBeenCalledTimes(1);
        frames.length = 0;
      }
    } finally {
      spy.mockRestore();
    }
  });

  it('turns round at any point on Back, twice as well as once, and closes only when it is all but in the seat again', () => {
    for (const at of [0, 20, 100, 270, 360, 600, 1100, 1500]) {
      open();
      wait(at);
      turnFlight(0);
      turnFlight(0);
      expect(phase()).toBe('back');
      while (phase() === 'back') {
        wait(17);
        // All but there: the layer is still whole over the screen as the page closes.
        if (phase() === 'landing') expect(progress.get()).toBeLessThanOrEqual(0.1);
      }
      landed();
    }
  });

  it('goes back in when its window is tapped as it closes, with no second page', () => {
    const go = open();
    wait(1300);
    turnFlight(0);
    wait(200);
    openThrough(flight(), go);
    expect(phase()).toBe('out');
    wait(1300);
    expect(phase()).toBe('open');
    expect(go).toHaveBeenCalledTimes(1);
  });

  it('waits under a finger for as long as it is held, then runs to an end', () => {
    open();
    wait(150);
    takeHold();
    const at = progress.get();
    expect(at > 0 && at < 1).toBe(true);
    wait(3000);
    expect(progress.get()).toBe(at);
    expect(phase()).toBe('out');
    runTo(1, 0);
    wait(1300);
    expect(phase()).toBe('open');
  });

  it('runs once when it is taken and let go within one frame', () => {
    open();
    wait(100);
    takeHold();
    runTo(1);
    takeHold();
    runTo(1);
    const before = progress.get();
    wait(17);
    // One frame's worth of movement, not three.
    expect(progress.get() - before).toBeLessThan(0.09);
  });

  it('is fully open or fully closed the moment the app is left, never between', () => {
    open();
    wait(120);
    settleFlight();
    expect(progress.get()).toBe(1);
    expect(phase()).toBe('open');
    turnFlight(0);
    wait(120);
    settleFlight();
    expect(progress.get()).toBe(0);
    landed();
  });

  it('is settled when the app is left with a finger still on it', () => {
    open();
    wait(120);
    takeHold();
    settleFlight();
    expect(held.get()).toBe(false);
    expect(progress.get()).toBe(goal.get());
    expect(phase()).toBe('open');
  });

  it('puts everything away should Journeys come back some other way, or not at all', () => {
    open();
    wait(100);
    journeysBack('android');
    expect(flightStore.get()).toBeNull();
    open();
    wait(1300);
    turnFlight(0);
    wait(1000 + 600);
    expect(flightStore.get()).toBeNull();
    expect(shown.get()).toBe(0);
  });

  it('puts Journeys back even when nothing is in flight, whatever was left behind', () => {
    progress.set(0.4);
    flightMotion.flying.set(9);
    journeysBack('ios');
    expect(progress.get()).toBe(0);
    expect(journeysHidden(flightMotion.flying.get(), progress.get(), flightMotion.wall.get())).toBe(false);
  });

  it('cannot be caught or turned round by a finger once it is home, as the page is closing', () => {
    open();
    wait(1300);
    turnFlight(0);
    while (phase() !== 'landing') wait(17);
    takeHold();
    expect(held.get()).toBe(false);
    runTo(1);
    expect(goal.get()).toBe(0);
  });

  it('goes in again when it is asked for just as it gets home, before the app has been told of that', () => {
    const go = open();
    wait(1300);
    turnFlight(0);
    mockSaid.waiting = [];
    while (!flightMotion.home.get()) wait(1);
    expect(phase()).toBe('back');
    turnFlight(1);
    const said = mockSaid.waiting;
    mockSaid.waiting = null;
    for (const run of said) run();
    pageGone('kashmir');
    wait(20);
    expect(go).toHaveBeenCalledTimes(2);
    pageHere('kashmir');
    wait(1400);
    expect(phase()).toBe('open');
  });

  it('goes in again from where it is when its window is tapped as it comes home, with a new page once the old one has closed', () => {
    const go = open();
    wait(1300);
    turnFlight(0);
    while (phase() !== 'landing') wait(17);
    const at = progress.get();
    expect(at).toBeGreaterThan(0);
    // The layer takes the tap: the page is still there.
    sendTo(1);
    expect(go).toHaveBeenCalledTimes(1);
    pageGone('kashmir');
    wait(1);
    expect(go).toHaveBeenCalledTimes(2);
    expect(phase()).toBe('out');
    pageHere('kashmir');
    expect(progress.get()).toBeGreaterThan(0);
    wait(1400);
    expect(phase()).toBe('open');
    expect(shown.get()).toBe(1);
  });

  it('lets a trip come home before another one tapped meanwhile sets off, quicker for it, and nothing jumps', () => {
    /** Taps Bali as Kashmir comes home, or nothing; says how long Kashmir then takes. */
    const home = (tapped: boolean) => {
      open();
      wait(1300);
      turnFlight(0);
      while (phase() !== 'landing') wait(17);
      pageGone('kashmir');
      wait(120);
      const go = jest.fn();
      if (tapped) {
        openThrough(flight('bali'), go);
        picturesDrawn(layerKey(flight('bali')));
      }
      let [frames, before] = [0, progress.get()];
      while (flightStore.get()?.tripId === 'kashmir') {
        wait(17);
        frames += 1;
        if (flightStore.get()?.tripId !== 'kashmir') break;
        expect(go).not.toHaveBeenCalled();
        expect(progress.get()).toBeLessThanOrEqual(before);
        before = progress.get();
      }
      expect(before).toBeLessThan(0.01);
      return { frames, go };
    };
    const alone = home(false).frames;
    clearFlight();
    const { frames, go } = home(true);
    expect(frames).toBeLessThan(alone);
    expect(go).toHaveBeenCalledTimes(1);
    pageHere('bali');
    wait(1300);
    expect(flightStore.get()).toMatchObject({ phase: 'open', tripId: 'bali' });
  });

  it.each([0, 16, 48])('forgets a window that waits once something else is opened %i ms after its tap', (ms) => {
    open();
    wait(1300);
    turnFlight(0);
    while (phase() !== 'landing') wait(17);
    pageGone('kashmir', 'android');
    while (!flightMotion.away.get()) wait(1);
    const go = jest.fn();
    layerGone();
    openThrough(flight('bali'), go);
    wait(ms);
    // A past trip's row, or another tab.
    makeWay();
    wait(1000);
    expect(go).not.toHaveBeenCalled();
    expect(flightStore.get()).toBeNull();
  });

  it('forgets a second tap on its own window once something else is opened', () => {
    const go = open();
    wait(1300);
    turnFlight(0);
    while (phase() !== 'landing') wait(17);
    // It waits for the page to close.
    sendTo(1);
    makeWay();
    pageGone('kashmir');
    wait(1000);
    expect(go).toHaveBeenCalledTimes(1);
    expect(flightStore.get()).toBeNull();
  });

  it('is gone the moment Journeys shows, should Journeys have been moved before', () => {
    open();
    wait(1300);
    turnFlight(0);
    while (phase() !== 'landing') wait(17);
    journeysMoved(30, 0);
    // The page may still be there: nothing of it is uncovered.
    expect(shown.get()).toBe(1);
    pageGone('kashmir', 'android');
    while (!flightMotion.away.get()) wait(1);
    expect(shown.get()).toBe(0);
    landed();
  });

  describe('and another tab is pressed as it comes home', () => {
    const HEIGHT = 874;
    /** Kashmir comes home; `ms` after Journeys has the touches. */
    const home = (ms: number) => {
      open();
      wait(1300);
      turnFlight(0);
      while (phase() !== 'landing') wait(17);
      pageGone('kashmir', 'android');
      while (!flightMotion.away.get()) wait(1);
      wait(ms);
    };

    it.each([0, 40, 120, 200, 300])('is gone when the finger comes down on the tabs, before that shows anything (%i ms)', (ms) => {
      home(ms);
      const at = progress.get();
      expect(shown.get()).toBe(1);
      fingerDown(HEIGHT - 40, HEIGHT);
      expect([shown.get(), wall.get()]).toEqual([0, 0]);
      // Journeys itself does not jump, and stays when the finger thinks better of it.
      expect(progress.get()).toBe(at);
      landed();
    });

    it('counts all of both bars at an iPhone’s foot, and Android’s one with its buttons under it', () => {
      // As `invite-under-words.test.tsx` has them; Material's bar is 80 and the three buttons 48.
      for (const [bars, gone] of [[21 + 62 + 8 + 48, 0], [80 + 48, 0], [150, 1]] as const) {
        home(40);
        fingerDown(HEIGHT - bars, HEIGHT);
        expect({ bars, shown: shown.get() }).toEqual({ bars, shown: gone });
        clearFlight();
      }
    });

    it('stays for a finger anywhere else, and for one that comes before Journeys has the touches', () => {
      home(40);
      fingerDown(HEIGHT / 2, HEIGHT);
      expect(shown.get()).toBe(1);
      clearFlight();
      open();
      fingerDown(HEIGHT - 40, HEIGHT);
      expect(shown.get()).toBe(1);
      wait(1300);
      turnFlight(0);
      while (phase() !== 'landing') wait(17);
      fingerDown(HEIGHT - 40, HEIGHT);
      expect([shown.get(), wall.get()]).toEqual([1, 1]);
    });

    it('goes with the press of another tab, and not with one on Journeys’ own', () => {
      home(40);
      tabPressed('index');
      expect(shown.get()).toBe(1);
      tabPressed('me');
      expect(shown.get()).toBe(0);
      landed();
    });

    it('still opens from its own window after a finger on the tabs', () => {
      home(40);
      fingerDown(HEIGHT - 40, HEIGHT);
      const go = jest.fn();
      openThrough(flight(), go);
      expect(go).toHaveBeenCalledTimes(1);
      expect([phase(), shown.get()]).toEqual(['out', 1]);
    });
  });

  it('goes home in about half the time once another window waits for it', () => {
    /** How many frames the move takes from the tap, or from when it would have been, to its seat. */
    const frames = (tapped: boolean) => {
      open();
      wait(1300);
      turnFlight(0);
      while (phase() !== 'landing') wait(17);
      if (tapped) openThrough(flight('bali'), jest.fn());
      let count = 0;
      while (progress.get() > 0) {
        wait(17);
        count += 1;
      }
      clearFlight();
      return count;
    };
    const alone = frames(false);
    expect(frames(true)).toBeLessThanOrEqual(Math.ceil(alone * 0.6));
  });

  it('never gives a touch to what cannot be seen: Journeys has them from the moment the wall goes', () => {
    for (const os of ['android', 'ios'] as const) {
      open();
      wait(1300);
      turnFlight(0);
      let given = 0;
      for (let ms = 0; ms < 1200; ms += 10) {
        wait(10);
        if (phase() === 'landing' && ms % 50 === 0) pageGone('kashmir', os);
        if (flightMotion.away.get()) given ||= ms;
        if (flightMotion.away.get() && phase() === 'landing') expect(wall.get()).toBeLessThan(1);
        else if (phase() !== null) expect(wall.get()).toBe(1);
      }
      // Soon enough for a quick second tap.
      expect(given).toBeLessThanOrEqual(os === 'android' ? 500 : 560);
      expect(flightStore.get()).toBeNull();
    }
  });

  it('waits for pictures once, however long the window’s own have kept the tap already', () => {
    const go = jest.fn();
    openThrough(flight(), go, Date.now() - 250);
    wait(49);
    expect(go).not.toHaveBeenCalled();
    wait(1);
    expect(go).toHaveBeenCalledTimes(1);
    expect(flightStore.get()).toBeNull();
  });

  it('lets a window that was pressed but not opened go again', () => {
    readyFlight(flight());
    expect(flownThrough('kashmir')).toBe(false);
    wait(3000);
    expect(flightStore.get()).toBeNull();
  });
});
