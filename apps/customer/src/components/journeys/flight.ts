import type { DestinationPhoto, TripSummary } from '@citius/backend/customer';
import { useSyncExternalStore } from 'react';
import { makeMutable, withTiming } from 'react-native-reanimated';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';

import { ARRIVES_AT, type Course, FILLS_AT, type Rect } from './flight-geometry';
import { MEASURES, reportBar, reportFlight, reportTouch } from './flight-marks';
import { moveOn } from './flight-pull';

export type { Rect } from './flight-geometry';

/**
 * Going through a Journeys window into its trip, and back (slice 10). One number drives all of it,
 * `progress`: 0 in your seat, 1 inside the place. A layer over the whole app (`FlightOverlay`) draws
 * the wall, the window and the place until the photo stands where the trip's header has it; the
 * trip's page is pushed under it in the tap and is what you see from there on. The way back is the
 * same move, and the page is closed only once it is all but in the seat, with no finger on it. From
 * there it cannot be turned round any more. So wherever it is turned round, it ends in the trip or in
 * Journeys and never between.
 *
 * The layer holds nothing of Journeys but the tapped window and, around it, bare wall. All the rest
 * is Journeys itself under it, which comes nearer as the wall does (`nearerAbout`): the wall fades
 * in over it as the window sets off, and out again once Journeys is back. From then on Journeys has
 * the touches as well, so whatever takes a tap can be seen, and no tap waits for the move to rest.
 */
export type FlightPhase =
  /** The pressed window's layer is mounted, unseen. */
  | 'ready'
  /** Tapped; its pictures are still being drawn. */
  | 'waiting'
  | 'out'
  | 'open'
  | 'back'
  /** All but in the seat: the page closes, the wall goes once Journeys is drawn under it, and the window with it at rest. */
  | 'landing';

export interface Flight {
  /** Where the trip's own back button will stand: a tap there while the trip opens turns it round. */
  back: Rect;
  /** The pixel width of the window's photo file, already on the phone. */
  cardPixelWidth: number;
  course: Course;
  phase: FlightPhase;
  trip: TripSummary;
  tripId: string;
  /** How far up the window's shade is. */
  up: number;
}

let current: Flight | null = null;
const listeners = new Set<() => void>();

export const flightStore = {
  get: () => current,
  set(next: Flight | null) {
    current = next;
    for (const listener of listeners) listener();
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

export function useFlight() {
  return useSyncExternalStore(flightStore.subscribe, flightStore.get, flightStore.get);
}

const flownTo = (tripId: string) => (current?.tripId === tripId && current.phase !== 'ready' && current.phase !== 'waiting' ? current : null);

/** The pixel width of the photo a trip was opened from through its window, or undefined for a trip opened any other way. */
export function useFlownPixelWidth(tripId: string) {
  const read = () => flownTo(tripId)?.cardPixelWidth;
  return useSyncExternalStore(flightStore.subscribe, read, read);
}

/** Where in its flight a trip is, or null. */
export function useFlightPhase(tripId: string) {
  const read = () => flownTo(tripId)?.phase ?? null;
  return useSyncExternalStore(flightStore.subscribe, read, read);
}

/** Whether this trip's page is being opened, or stands open, through its window. */
export const flownThrough = (tripId: string | undefined) => tripId !== undefined && flownTo(tripId) !== null;

/**
 * The move, on the UI thread. `goal` is the end it runs to, `held` whether a finger has it. `shown`
 * is the layer being up at all, and `wall` how far its bare wall has come in over Journeys; `heroDrawn` and `laidOut` say the page under it can be seen
 * (`uncovered` brings it up from there).
 */
export const flightMotion = {
  /** The trip's page has closed under the layer, and its wall is going: touches are for what is in front now. */
  away: makeMutable(false),
  /** Journeys takes touches by itself again: with `away` on Android; on iOS only once its own change of page has ended. */
  awake: makeMutable(false),
  /** The button that sent the trip back, with the room around it that still counts as on it, and when it was pressed; null for a way back no button began. */
  closedBy: makeMutable<{ at: number; place: Rect } | null>(null),
  /** Where the window is and how it comes nearer, for all that comes with it; null with nothing in flight. */
  course: makeMutable<Course | null>(null),
  /** How far a finger has moved the row and the page on Journeys since the trip came home, in points. */
  drift: makeMutable({ x: 0, y: 0 }),
  /** Which flight is under way, 0 for none. With none nothing moves, whatever a finger still does. */
  flying: makeMutable(0),
  goal: makeMutable(0),
  held: makeMutable(false),
  heroDrawn: makeMutable(false),
  /** Another window waits for this one to be home: it goes there quicker. */
  hurried: makeMutable(false),
  laidOut: makeMutable(false),
  /** Past the point of no return on the way back. */
  home: makeMutable(false),
  progress: makeMutable(0),
  /** Which run of frames is under way, 0 for none. */
  running: makeMutable(0),
  runs: makeMutable(0),
  shown: makeMutable(0),
  /** A finger is down on the layer: it stays until that has been lifted. */
  touched: makeMutable(false),
  uncovered: makeMutable(0),
  velocity: makeMutable(0),
  wall: makeMutable(0),
};
const { away, awake, closedBy, course, drift, flying, goal, held, heroDrawn, home, hurried, laidOut, progress, running, runs, shown, touched, uncovered, velocity, wall } = flightMotion;

/** When this move was asked for, and what the frames have shown since (`flight-marks.ts`). */
const watch = {
  filled: makeMutable(0),
  first: makeMutable(0),
  gap: makeMutable(0),
  since: makeMutable(0),
  touchable: makeMutable(0),
  touched: makeMutable(false),
  /** This is one whole run from end to end, not a pull let go of or a turn half way: only that is timed. */
  whole: makeMutable(false),
};

/**
 * Whether the layer takes the touches (UI thread): on the way to `end` 1 from the first frame until
 * the photo has arrived, and on the way back from the moment Back is known until Journeys is to be
 * seen again. Else its pad is off the screen, and there is nothing else of the layer a finger could land on.
 */
export function layerTakes(gone: boolean, up: number, p: number, end: number) {
  'worklet';
  return !gone && up === 1 && p > 0 && (end === 0 || p < ARRIVES_AT);
}

/**
 * Whether the layer still takes a tap in its window, though its wall is going (UI thread): iOS gives
 * Journeys no touch while it changes the page, so nobody else would hear it. All beside the window is let be.
 */
export function windowTakes(flight: number, gone: boolean, theirs: boolean, end: number) {
  'worklet';
  return flight !== 0 && gone && !theirs && end === 0;
}

function observe(p: number, gapMs: number) {
  'worklet';
  const ms = Date.now() - watch.since.get();
  if (watch.first.get() === 0) watch.first.set(ms);
  else watch.gap.set(Math.max(watch.gap.get(), gapMs));
  if (watch.filled.get() === 0 && p >= FILLS_AT) watch.filled.set(ms);
  // The page is there, and nothing of the layer is in the way of a touch meant for it.
  if (watch.touchable.get() === 0 && goal.get() === 1 && laidOut.get() && !layerTakes(away.get(), shown.get(), p, 1)) watch.touchable.set(ms);
}

/**
 * A real finger has reached the trip's page (UI thread): said once an opening, for the timings. The
 * other marks are the app's own word; this one no view in the way can fake.
 */
export function pageTouched() {
  'worklet';
  if (!MEASURES || goal.get() !== 1 || watch.touched.get()) return;
  watch.touched.set(true);
  scheduleOnRN(reportTouch, Date.now() - watch.since.get());
}

/** What the frames have shown so far (UI thread). */
function seen(): Seen {
  'worklet';
  return { filled: watch.filled.get(), first: watch.first.get(), gap: watch.gap.get(), rest: Date.now() - watch.since.get(), touchable: watch.touchable.get(), whole: watch.whole.get() };
}

function startWatch(since: number) {
  'worklet';
  watch.since.set(since);
  for (const mark of [watch.filled, watch.first, watch.gap, watch.touchable]) mark.set(0);
  watch.touched.set(false);
}

/**
 * On the way back the page closes from here, about .39 s after Back. The layer is still whole over
 * the screen, so nothing of it shows, and Journeys has its touches by the time it looks home.
 */
const HOME_AT = 0.1;
/** How many times quicker it goes from there when another window waits. */
const HURRY = 2;
/** The bare wall coming in over Journeys as the window sets off: gone from sight before the window has come far. */
const WALL_IN_MS = 70;
/** And going again, once Journeys is there. */
const WALL_OUT_MS = 150;
/** The whole layer going, when something else has come in front. */
const LEAVE_MS = 120;

/** Journeys' own window no longer stands under the layer's (UI thread). */
function drifted() {
  'worklet';
  const { x, y } = drift.get();
  return Math.abs(x) >= 0.5 || Math.abs(y) >= 0.5;
}

/** The layer is gone in this frame, and Journeys goes on to its place without it (UI thread). */
function standAside() {
  'worklet';
  shown.set(0);
  wall.set(0);
}

/**
 * Journeys is there: the wall goes from over it, and the layer keeps no touch from it any more (UI
 * thread). `takes`: Journeys takes them from this moment; else the window does until it can (`windowTakes`).
 */
function showJourneys(takes: boolean) {
  'worklet';
  if (flying.get() === 0 || away.get()) return;
  away.set(true);
  if (takes) awake.set(true);
  wall.set(withTiming(0, { duration: WALL_OUT_MS }));
  scheduleOnRN(wallGoing, flying.get(), seen());
  if (drifted()) standAside();
}

/**
 * The row or the page on Journeys has moved by so many points (UI thread). As a trip comes home the
 * layer's window stands where Journeys' own did, so with the first movement it goes. How far that
 * was is kept: the next window sets off from where it stands now (`middleOf` on Journeys).
 */
export function journeysMoved(x: number, y: number) {
  'worklet';
  if (flying.get() === 0 || !home.get() || (x === 0 && y === 0)) return;
  const before = drift.get();
  drift.set({ x: before.x + x, y: before.y + y });
  if (away.get() && drifted()) standAside();
}

/** The layer goes, window and all: with a fade while Journeys is what is under it, else in this frame (UI thread). */
function leave(atOnce: boolean) {
  'worklet';
  away.set(true);
  awake.set(true);
  if (atOnce) standAside();
  else shown.set(withTiming(0, { duration: LEAVE_MS }));
}

/** From here the layer has the screen to itself. */
const COVERED_AT = 0.15;

/**
 * Whether Journeys is left out of the drawing, the layer having the screen to itself (UI thread).
 * Never with nothing in flight: then Journeys is always drawn, wherever the move was left. Never
 * under a wall it can still be seen through.
 */
export function journeysHidden(flight: number, p: number, solid: number) {
  'worklet';
  return flight !== 0 && solid === 1 && p > COVERED_AT;
}

/**
 * Whether the trip's page has to stay out of sight: Journeys is still to be seen through the wall
 * that comes in over it, or again through the wall that goes (UI thread).
 */
export function pageTooSoon(solid: number, end: number, p: number) {
  'worklet';
  return solid < 1 && (end === 1 ? p < ARRIVES_AT : p <= HOME_AT);
}

/** How long after a press on Back or Close the way back can still be its doing. */
const PRESS_COUNTS_MS = 1000;
/** How far around a button a finger still counts as on it, as while it is pressed (`PressableScale`). */
const PRESS_ROOM = 12;

/** The button at `place` sends the trip back: until it is home another press there is the same one twice, not a wish to go in again. */
export function closedFrom(place: Rect) {
  if (!current) return;
  closedBy.set({ at: Date.now(), place: { height: place.height + 2 * PRESS_ROOM, width: place.width + 2 * PRESS_ROOM, x: place.x - PRESS_ROOM, y: place.y - PRESS_ROOM } });
}

/**
 * Lets the move run to `to` from where it is, at the speed it has or the finger gives it (UI
 * thread). `since` is when that was asked for, for the timings.
 */
export function runTo(to: number, speed?: number, since?: number) {
  'worklet';
  if (flying.get() === 0 || (home.get() && to === 1)) return;
  if (goal.get() !== to) {
    // Pressed for something else, long before: the phone's own Back, or a pull, has no place.
    if (to === 0 && Date.now() - (closedBy.get()?.at ?? 0) > PRESS_COUNTS_MS) closedBy.set(null);
    startWatch(since ?? Date.now());
    watch.whole.set(to === 1 ? progress.get() === 0 : progress.get() === 1);
  }
  goal.set(to);
  held.set(false);
  if (speed !== undefined) velocity.set(speed);
  if (running.get() !== 0) return;
  const run = runs.get() + 1;
  runs.set(run);
  running.set(run);
  let last = 0;
  const frame = (now: number) => {
    // Taken by a finger, or another run has begun since.
    if (running.get() !== run) return;
    const gap = last === 0 ? 1000 / 60 : now - last;
    last = now;
    const end = goal.get();
    const next = moveOn({ p: progress.get(), velocity: velocity.get() }, end, (Math.min(64, gap) / 1000) * (home.get() && hurried.get() ? HURRY : 1));
    progress.set(next.p);
    velocity.set(next.velocity);
    observe(next.p, gap);
    if (end === 0 && next.p <= HOME_AT && !home.get()) {
      home.set(true);
      scheduleOnRN(comeHome, flying.get());
    }
    if (next.p !== end || next.velocity !== 0) {
      requestAnimationFrame(frame);
      return;
    }
    running.set(0);
    scheduleOnRN(end === 1 ? rested : seated, flying.get(), seen());
  };
  requestAnimationFrame(frame);
}

/** A flight sets off (UI thread): from the seat, or from wherever the last one had got to on its way there. */
function setGoing(flight: number, since: number, along: Course) {
  'worklet';
  flying.set(flight);
  course.set(along);
  drift.set({ x: 0, y: 0 });
  uncovered.set(0);
  for (const value of [away, awake, heroDrawn, home, hurried, laidOut]) value.set(false);
  shown.set(1);
  // From wherever it is: a trip opened again as it comes home finds it on its way out.
  wall.set(withTiming(1, { duration: WALL_IN_MS }));
  runTo(1, undefined, since);
}

/** A finger takes the move where it is (UI thread). A finger left over from a flight put away takes nothing, nor one that comes too late. */
export function takeHold() {
  'worklet';
  if (flying.get() === 0 || home.get()) return;
  held.set(true);
  watch.whole.set(false);
  running.set(0);
  velocity.set(0);
}

/** The finger that has the move puts it at `p` (UI thread). */
export function pullTo(p: number) {
  'worklet';
  // On its way home it goes along towards home only.
  if (held.get()) progress.set(goal.get() === 0 ? Math.min(p, progress.get()) : p);
}

/** A finger sends the move to an end (UI thread). */
export function sendTo(to: number, speed?: number) {
  'worklet';
  if (flying.get() === 0) return;
  if (home.get()) {
    if (to === 1) scheduleOnRN(openAgain, flying.get());
    return;
  }
  // On its way home already, it is never thrown back up a little first.
  runTo(to, goal.get() === 0 && to === 0 && speed !== undefined ? Math.min(0, speed) : speed);
  scheduleOnRN(noteTurn, flying.get(), to);
}

/** The move as it stands with nothing in flight (UI thread). */
function putAway() {
  'worklet';
  flying.set(0);
  running.set(0);
  course.set(null);
  drift.set({ x: 0, y: 0 });
  for (const value of [goal, progress, shown, uncovered, velocity, wall]) value.set(0);
  for (const value of [away, awake, held, heroDrawn, home, hurried, laidOut, touched]) value.set(false);
}

/** How long Journeys has to be drawn again under the layer before the wall goes: iOS took it off the screen. */
export const JOURNEYS_BACK_MS = { android: 34, ios: 100 } as const;
/** The longest iOS is waited for to say that its change of page has ended, from when the trip's page has gone: it takes about a tenth of a second. */
export const PAGE_CHANGE_MS = 400;
/** The longest the layer stays once the page is to close, whatever becomes of Journeys or of the last frames. */
const LANDING_WAIT_MS = 800;
/**
 * The longest a tap waits for pictures in all, Journeys' own window and the layer's: past this
 * it opens over the photo's blur when only the photo is missing, as the window itself has it, and
 * with a plain fade when any of the window is: never with a part of it.
 */
export const DRAWN_WAIT_MS = 300;
/** How long an opening that has arrived waits for its page to be there at all. */
const PAGE_LATE_MS = 300;
/** How long a window pressed but not opened keeps its layer. */
const READY_MS = 3000;

const timers = new Set<ReturnType<typeof setTimeout>>();
function later(ms: number, run: () => void) {
  const timer = setTimeout(() => {
    timers.delete(timer);
    run();
  }, ms);
  timers.add(timer);
}
function stopTimers() {
  for (const timer of timers) clearTimeout(timer);
  timers.clear();
}

/** The trip whose page is there, opened through its window. */
let page: string | null = null;

/** Which pictures of which layer are on screen. */
interface Pictures {
  parts: Set<string>;
  /** All of them have been drawn. */
  seen: boolean;
  /** All of the window has. */
  window: boolean;
}
const drawn = new Map<string, Pictures>();
const WINDOW_PARTS = ['back', 'shade', 'frame'] as const;
/** Those and the place behind them. */
const PARTS = 4;
export const layerKey = ({ cardPixelWidth, trip, tripId }: Omit<Flight, 'phase'>) => `${tripId}:${trip.cover?.path ?? 'sky'}:${cardPixelWidth}`;
/** The flight under way, as the UI thread knows it (`flightMotion.flying`). */
let flights = 0;
/** Pushes the page of the flight under way once more. */
let pushAgain: (() => void) | null = null;
/** Its window was tapped again before its page had closed. */
let tappedAgain = false;
/** How many trips have come home. */
let homecomings = 0;
/** The wall has gone from over Journeys, and the window is at rest: with both the layer has nothing left to show. */
let uncovering = false;
let wallGone = false;
let atRest = false;
/** Journeys takes touches (`awake`): until then the layer stays, for its window. */
let journeysAwake = false;
interface Tap {
  /** When, in ms. */
  at: number;
  /** Pushes the page. */
  go: () => void;
}
/** The tap that waits for the pictures. */
let push: Tap | null = null;
/** Another window was tapped while one comes home: it sets off when that one is there. */
let upNext: { flight: Omit<Flight, 'phase'>; seat?: () => Course; tap: Tap } | null = null;

function setPhase(phase: FlightPhase) {
  if (current && current.phase !== phase) flightStore.set({ ...current, phase });
}

function setOff() {
  const start = push;
  push = null;
  if (current?.phase !== 'waiting' || !start) return;
  stopTimers();
  pushAgain = start.go;
  setPhase('out');
  flights += 1;
  uncovering = false;
  wallGone = false;
  atRest = false;
  journeysAwake = false;
  scheduleOnUI(setGoing, flights, start.at, current.course);
  // Pushed in the tap: the phone's one stall, the page drawing for the first time, then falls
  // before the picture has visibly moved.
  start.go();
}

/** The tap has waited long enough, or the app is being left: the page opens as from a row, with no layer. */
function openPlainly() {
  const start = push;
  if (current?.phase !== 'waiting' || !start) return;
  clearFlight();
  start.go();
}

/** One of the layer's pictures is on screen; with the last of them a tap that waited sets off. */
export function layerDrawn(part: string, of?: string) {
  const key = of ?? (current ? layerKey(current) : null);
  if (key === null) return;
  const waited = drawn.get(key) ?? { parts: new Set(), seen: false, window: false };
  drawn.set(key, waited);
  waited.parts.add(part);
  const all = waited.parts.size >= PARTS;
  if (waited.seen || !(all || WINDOW_PARTS.every((piece) => waited.parts.has(piece)))) return;
  // A picture says it is there before the phone has drawn it, and the first drawing is the slow one:
  // two frames later all four have been on the screen, too faint to see (`UNSEEN`).
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      if (drawn.get(key) !== waited) return;
      waited.window = true;
      if (!all) return;
      waited.seen = true;
      if (current && layerKey(current) === key) setOff();
    })
  );
}

/** A layer has gone from the screen's tree: its pictures count as not drawn. */
export function layerGone(key?: string) {
  if (key === undefined) drawn.clear();
  else drawn.delete(key);
}

/** Mounts a pressed window's layer, unseen, so its pictures are drawn before the finger lifts. */
export function readyFlight(flight: Omit<Flight, 'phase'>) {
  if (current && current.phase !== 'ready') return;
  stopTimers();
  flightStore.set({ ...flight, phase: 'ready' });
  later(READY_MS, () => {
    if (current?.phase === 'ready') flightStore.set(null);
  });
}

/**
 * Opens a trip through its window: `go` pushes its page. A tap while this same trip is still about
 * turns it back in; nothing else opens until it is on its way home, and then as soon as it is there. `at` is when the
 * tap was, if it has waited already; `seat` works out its course anew, for a window that has waited
 * while a finger moved the row.
 */
export function openThrough(flight: Omit<Flight, 'phase'>, go: () => void, at = Date.now(), seat?: () => Course) {
  // It has just taken a tap; that may be all the layer was still there for.
  journeysTakes();
  if (current?.phase === 'landing') {
    if (current.tripId === flight.tripId) {
      pushAgain = go;
      // From where it stands now, should the row have moved.
      current = { ...current, course: flight.course };
      openAgain(flights);
    } else if (!upNext) {
      // Its pictures come meanwhile, and the one before it hurries: nothing on the screen jumps.
      setUpNext({ flight, seat, tap: { at, go } });
      hurried.set(true);
    }
    return;
  }
  if (current && current.phase !== 'ready') {
    if (current.tripId === flight.tripId) turnFlight(1);
    return;
  }
  begin(flight, { at, go });
}

/** The tapped window's flight: it sets off with its pictures, or without them once the wait is over. */
function begin(flight: Omit<Flight, 'phase'>, tap: Tap) {
  stopTimers();
  push = tap;
  current = { ...flight, phase: 'waiting' };
  const pictures = () => drawn.get(layerKey(flight));
  // One change for React, not two, when nothing has to be waited for: the tap has enough to do.
  if (pictures()?.seen) return setOff();
  flightStore.set(current);
  later(Math.max(0, DRAWN_WAIT_MS - (Date.now() - tap.at)), () => (pictures()?.window ? setOff() : openPlainly()));
}

/** The flight whose layer is made ready while the one before it comes home. */
export function useUpNext() {
  return useSyncExternalStore(flightStore.subscribe, readUpNext, readUpNext);
}
const readUpNext = () => upNext?.flight ?? null;

function setUpNext(next: typeof upNext) {
  upNext = next;
  flightStore.set(current);
}

function forgetNext() {
  if (upNext) setUpNext(null);
}

/** The move has been given another end by a finger: says so to React. */
function noteTurn(flight: number, to: number) {
  if (flight !== flights) return;
  if (current?.phase === 'out' || current?.phase === 'open' || current?.phase === 'back') setPhase(to === 1 ? 'out' : 'back');
}

/** Turns the move round, or starts the way back: 1 into the trip, also when it has just come home; 0 to the seat. */
export function turnFlight(to: 0 | 1) {
  if (current?.phase !== 'out' && current?.phase !== 'open' && current?.phase !== 'back') return;
  if (goal.get() === to && !held.get()) return;
  noteTurn(flights, to);
  if (to === 1) scheduleOnUI(sendTo, to);
  else scheduleOnUI(runTo, to);
}

/** The window of a trip that is all but home is tapped: it goes in again from there, with a new page once the old one has closed. */
function openAgain(flight: number) {
  if (flight !== flights || current?.phase !== 'landing' || !pushAgain) return;
  // The last tap is the one that counts: another window that waited is forgotten.
  forgetNext();
  if (page === current.tripId) {
    tappedAgain = true;
    return;
  }
  tappedAgain = false;
  stopTimers();
  push = { at: Date.now(), go: pushAgain };
  current = { ...current, phase: 'waiting' };
  setOff();
}

interface Seen {
  filled: number;
  first: number;
  gap: number;
  rest: number;
  touchable: number;
  whole: boolean;
}

/** The move has come to rest in the trip. */
function rested(flight: number, marks: Seen) {
  // Put away or turned again in the meantime, or taken up by a finger.
  if (!current || flight !== flights || goal.get() !== 1 || progress.get() !== 1 || held.get()) return;
  if (current.phase === 'landing' || current.phase === 'waiting' || current.phase === 'ready') return;
  if (marks.whole) reportFlight('opening', marks);
  arrive();
}

function arrive() {
  setPhase('open');
  // Back came with the very push, and there is no page: Journeys never left, so nobody would say it is back.
  if (page !== current?.tripId) {
    later(PAGE_LATE_MS, () => {
      if (current?.phase === 'open' && page !== current.tripId) clearFlight();
    });
  }
}

/** The way back is all but done: the page closes now, and Journeys comes back under the layer. */
function comeHome(flight: number) {
  if (flight !== flights || current?.phase === 'landing') return;
  if (current?.phase !== 'back' && current?.phase !== 'out' && current?.phase !== 'open') return;
  homecomings += 1;
  setPhase('landing');
  later(LANDING_WAIT_MS, comeToRest);
}

/** Journeys is back under the layer: once it has been drawn, the wall goes from over it. */
function uncoverJourneys(os: 'android' | 'ios') {
  if (uncovering) return;
  uncovering = true;
  // Android changes no page under a trip: Journeys was there all along.
  if (os === 'android') journeysAwake = true;
  else later(PAGE_CHANGE_MS, journeysTakes);
  later(JOURNEYS_BACK_MS[os], () => scheduleOnUI(showJourneys, os === 'android'));
}

/** iOS has ended its change of page, and gives Journeys touches again (`transitionEnd` of the tabs): the layer lets go of its window. */
export function journeysTakes() {
  if (current?.phase !== 'landing' || journeysAwake) return;
  journeysAwake = true;
  scheduleOnUI(wakeJourneys, flights);
  restIfDone();
}

/** Journeys takes touches from now on (UI thread). */
function wakeJourneys(flight: number) {
  'worklet';
  if (flying.get() === flight) awake.set(true);
}

/** The wall has gone, the window is in its seat, Journeys takes touches and no finger is left on the layer: it is needed no more. */
function restIfDone() {
  if (current?.phase === 'landing' && wallGone && atRest && journeysAwake && !touched.get()) comeToRest();
}

/** The finger on the layer has been lifted, and what it asked for is on its way (UI thread). */
export function fingerGone() {
  'worklet';
  if (!touched.get()) return;
  touched.set(false);
  scheduleOnRN(restIfDone);
}

/** The wall has begun to go. */
function wallGoing(flight: number, marks: Seen) {
  if (flight !== flights || current?.phase !== 'landing') return;
  if (marks.whole) reportFlight('closing', { ...marks, rest: marks.rest + WALL_OUT_MS });
  later(WALL_OUT_MS, () => {
    wallGone = true;
    restIfDone();
  });
}

/** The window is in its seat, on the very pixels of Journeys' own. */
function seated(flight: number) {
  if (flight !== flights || current?.phase !== 'landing') return;
  atRest = true;
  restIfDone();
}

/** The layer has nothing left to show that Journeys does not. The window tapped meanwhile sets off now. */
function comeToRest() {
  const next = upNext;
  // Read while the row's movement is still known.
  const flight = next?.seat ? { ...next.flight, course: next.seat() } : next?.flight;
  clearFlight();
  if (next && flight) begin(flight, next.tap);
}

/** Journeys goes from in front: another tab, or a page opened over it, is what is to be seen now. */
export function journeysLeft() {
  if (current?.phase === 'landing') makeWay(true);
}

/**
 * A tab was pressed, as the bar says before anything of its page is drawn: `journeysLeft` comes only
 * once it has been, and the phone shows the other tab before either. Journeys' own tab leaves nothing.
 */
export function tabPressed(name: string) {
  if (name !== 'index') journeysLeft();
}

/** The bars at the foot of an iPhone's screen, from there up: the room under the tabs, the tabs, a gap, and the "today" bar. Android's one bar, with its buttons under it, is lower. */
const BARS = { gap: 8, tabs: 62, today: 48, under: 21 } as const;
const BAR_REACH = BARS.under + BARS.tabs + BARS.gap + BARS.today;

/**
 * A finger has come down on the screen, at `y` of its `height` (UI thread; `FingersHeard`). On the
 * bars it is about to show something else, and the phone does that before the app hears of it: once
 * Journeys has the touches the layer goes already now, in the time the finger is down. Journeys goes on
 * to its place without it.
 */
export function fingerDown(y: number, height: number) {
  'worklet';
  if (flying.get() === 0 || !away.get() || y < height - BAR_REACH) return;
  if (MEASURES) scheduleOnRN(reportBar, Date.now() - watch.since.get(), shown.get() > 0);
  standAside();
}

/**
 * Something else is opened while a trip is on its way back: the way back ends here, the trip's page
 * goes, and so does the layer. `covered`: the other page is there already, so nothing of the layer
 * may be drawn over it any more; not yet, as in the tap that opens it, the layer fades over Journeys.
 */
export function makeWay(covered = false) {
  if (current?.phase !== 'back' && current?.phase !== 'landing') return;
  // All but home, Journeys goes on to its place under it; from further out it is not to be seen.
  const near = current.phase === 'landing';
  // Nor does anything tapped before it open over it.
  forgetNext();
  tappedAgain = false;
  setPhase('landing');
  stopTimers();
  if (!near) running.set(0);
  scheduleOnUI(leave, covered);
  later(near ? LANDING_WAIT_MS : LEAVE_MS, clearFlight);
  later(LEAVE_MS, () => {
    wallGone = true;
    if (atRest) clearFlight();
  });
}

/** How many trips have come home: a tap after one has is a new tap, however soon. */
export const tripsHome = () => homecomings;

/** The trip's page is there: the opening has somewhere to arrive. */
export function pageHere(tripId: string) {
  page = tripId;
}

/** The trip's page has closed. After a landing the wall goes, also when it is not Journeys that is in front now. */
export function pageGone(tripId: string, os: 'android' | 'ios' = 'ios') {
  if (page === tripId) page = null;
  if (current?.phase !== 'landing' || current.tripId !== tripId) return;
  if (tappedAgain) later(0, () => openAgain(flights));
  else uncoverJourneys(os);
}

/** Journeys is in front again: after a landing the wall goes from over it, once it has been drawn. */
export function journeysBack(os: 'android' | 'ios') {
  if (current?.phase !== 'landing') {
    // Nothing has set off: nothing may be left of an earlier flight either.
    if (!current || current.phase === 'ready' || current.phase === 'waiting') scheduleOnUI(putAway);
    // The page went some other way (a link took its place): there is nothing to come back from.
    else clearFlight();
    return;
  }
  if (!tappedAgain) uncoverJourneys(os);
}

/** Nothing in flight, at once. */
export function clearFlight() {
  stopTimers();
  push = null;
  pushAgain = null;
  tappedAgain = false;
  upNext = null;
  scheduleOnUI(putAway);
  if (current) flightStore.set(null);
}

/** The app is being left: whatever is on its way arrives now, so it is never found half open. */
export function settleFlight() {
  openPlainly();
  if (current?.phase !== 'out' && current?.phase !== 'back') return;
  const end = goal.get();
  running.set(0);
  held.set(false);
  velocity.set(0);
  progress.set(end);
  if (end === 1) return arrive();
  comeHome(flights);
  atRest = true;
}

/** The window under the finger, as `useCardOpen` tells it on press-in: the trip and its photo's file. */
export interface FlightPrime {
  cardPixelWidth: number;
  photo: DestinationPhoto | null;
  tripId: string;
}

let primed: FlightPrime | null = null;

export const primeStore = {
  get: () => primed,
  set(next: FlightPrime) {
    primed = next;
  },
};
