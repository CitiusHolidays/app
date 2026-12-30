import { customerApi, TRIP_MAP_PATH, type TripSummary } from '@citius/backend/customer';
import { addNetworkStateListener, getNetworkStateAsync, type NetworkState, NetworkStateType } from 'expo-network';
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';

import { tripStage } from '@/features/trips/model';
import { clients } from '@/lib/clients';
import { freshToken } from '@/lib/convex-token';
import { publicConfig } from '@/lib/env';
import { logEvent } from '@/lib/safe-log';

import { KNOWN } from './piece-file';
import { choosePiece, notePiece, onWipe, pieceNotes, savedPiece, savePiece } from './saved-map';
import { heightsOf, shortOf } from './trip-map';

/**
 * The trip's map from our own server. The app says which squares it needs, and is told when they have been cut out of the
 * map of the world; on wifi they then come to the phone by themselves, on any other line when the traveller says so. A
 * server that knows nothing of this, or refuses, is taken for one with no piece: nothing is shown, and nothing said.
 */

/**
 * `none`: the server has no piece, or there is no word yet. `ready`: it can be fetched. `failed`: it was asked for by hand,
 * and did not come. `refused`: it was asked for by hand, and the server gives no more today. `saved`: the whole of the plan, as it is now, is on the phone.
 */
export type PieceState = 'failed' | 'none' | 'ready' | 'refused' | 'saved' | 'saving';

export interface TripPiece {
  /** How much there is to fetch, where that is known. */
  bytes: number | null;
  /** Fetches it at once, on any line. */
  save: () => void;
  state: PieceState;
}

interface Shown {
  bytes: number | null;
  state: PieceState;
}

type Found = { bytes: number; key: string; version: string };

/** A plan's squares, and what is known of their piece. */
interface Entry {
  /** The fetch under way, or waiting its turn, was asked for by hand: it goes on over any line. */
  asked: boolean;
  /** It is on its way to the phone. */
  busy: boolean;
  /** Its bytes are here: it needs the line no more. */
  came: boolean;
  /** Set while the server is asked and listened to. */
  ends: (() => void) | null;
  /** The last fetch was asked for by hand, and did not come. */
  failed: boolean;
  found: Found | null;
  /** The server had the piece, and has it no more. */
  gone: boolean;
  /** The version of it that is on the phone. */
  has: string | null;
  /** Stops the request under way. */
  leave: (() => void) | null;
  /** Looks at the server's last answer anew. */
  look: (() => void) | null;
  /** How many pages show it. */
  pages: number;
  /** Asked for by hand, on a day the server gives no more: until its pages are left, or the day is over. */
  refused: boolean;
  /** Asked for once more since a page last opened. */
  renewed: boolean;
  shown: Shown;
  short: string;
  squares: readonly string[];
  /** The file (`unreadName`) that was asked for by hand and cannot be read: it is said to have failed until its pages are left. */
  tapped: string | null;
  /** How often it failed unasked since a page last opened: one that fails is not tried for ever. */
  tries: number;
  tripId: string;
}

/** The page stands, and has asked for what it shows, before anything is asked for the time without a line. */
const AFTER_PAGE = 2000;
const MOST_TRIES = 2;
/** A slow line may take as long as it needs; one that brings nothing for this long is dead. */
const SILENCE = 5 * 60_000;
/** The server makes none larger: a size beyond it is no size of a map, and is not fetched. */
const MOST_BYTES = 20_000_000;
/** A broken file may be put right on the server under the same name: after this long it is fetched once more. */
const BROKEN_FOR = 24 * 60 * 60_000;
/** The files of a later kind that are remembered, and the broken ones. */
const MOST_UNREAD = 20;
/** The longest day there is: a rest that seems longer is a clock put back. */
const DAY = 25 * 60 * 60_000;
const NOTHING: Shown = { bytes: null, state: 'none' };

/** By trip and plan. */
const entries = new Map<string, Entry>();
const listeners = new Set<() => void>();
let wifi = false;

type TripDates = Pick<TripSummary, 'phase' | 'travelEndDate' | 'travelStartDate' | 'tripId'>;
let trips: readonly TripDates[] = [];
/** The traveller's trips, so that the map of one under way is never cleared away for another's. */
export function tellTrips(all: readonly TripDates[]) {
  trips = all;
}
const underWay = () => trips.filter((trip) => tripStage(trip, Date.now()).phase === 'ongoing').map(({ tripId }) => tripId);

function stateOf({ asked, busy, came, failed, found, has, refused }: Entry): PieceState {
  if (has !== null) return 'saved';
  if (busy && (asked || came || wifi)) return 'saving';
  if (!found) return 'none';
  if (refused) return 'refused';
  return failed ? 'failed' : 'ready';
}

/** Says how it stands. */
function tell(entry: Entry) {
  const [bytes, state] = [entry.found?.bytes ?? null, stateOf(entry)];
  if (entry.shown.state === state && entry.shown.bytes === bytes) return;
  entry.shown = { bytes, state };
  for (const listener of listeners) listener();
}

const nameOf = ({ short, tripId }: Pick<Entry, 'short' | 'tripId'>) => `${tripId} ${short}`;

function entryOf({ short, squares, tripId }: Pick<Entry, 'short' | 'squares' | 'tripId'>): Entry {
  const known = entries.get(nameOf({ short, tripId }));
  if (known) return known;
  const has = savedPiece(tripId, short);
  const shown = has === null ? NOTHING : ({ bytes: null, state: 'saved' } as const);
  const entry: Entry = { asked: false, busy: false, came: false, ends: null, failed: false, found: null, gone: false, has, leave: null, look: null, pages: 0, refused: false, renewed: false, short, shown, squares, tapped: null, tries: 0, tripId };
  entries.set(nameOf(entry), entry);
  return entry;
}

// At a sign-out: nothing more is asked, and nothing more is known.
onWipe(() => {
  for (const { ends } of entries.values()) ends?.();
  entries.clear();
  trips = [];
  for (const listener of listeners) listener();
});

/** After a save, also one that failed: it may have cleared others away before. Each says it is on the phone only while it is. */
function lookAgain() {
  for (const entry of entries.values()) {
    const had = entry.has;
    entry.has = savedPiece(entry.tripId, entry.short);
    if (entry.has !== null && entry.ends) choosePiece(entry.tripId, entry.short);
    // Cleared away for another trip's, it comes again only when its own page opens: else they would push each other out for ever.
    if (had !== null && entry.has === null) entry.ends?.();
    tell(entry);
  }
}

/** No fetch nobody asked for before then: the server has said that it is enough for today. */
function isResting() {
  const left = pieceNotes().rest - Date.now();
  return left > 0 && left <= DAY;
}
let restEnds: ReturnType<typeof setTimeout> | undefined;
function restToday() {
  const now = new Date();
  const rest = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
  notePiece({ rest });
  clearTimeout(restEnds);
  restEnds = setTimeout(goOnTomorrow, rest - now.getTime());
}
/** A page may stand open through the night. */
function goOnTomorrow() {
  for (const entry of entries.values()) {
    entry.refused = false;
    bringOnWifi(entry);
    tell(entry);
  }
}
/** An app that reads other files looks at it anew. */
const unreadName = ({ key, version }: Found) => `${KNOWN} ${key} ${version}`;
const isLately = (at: number) => at <= Date.now() && Date.now() - at < BROKEN_FOR;
/** It was fetched before, and could not be read: it is not fetched again by itself. */
function isUnread(found: Found) {
  const name = unreadName(found);
  const { broken, unread } = pieceNotes();
  return unread.includes(name) || broken.some((one) => one.name === name && isLately(one.at));
}
function noteUnread(found: Found, came: 'broken' | 'unknown') {
  const name = unreadName(found);
  const { broken, unread } = pieceNotes();
  if (came === 'unknown') notePiece({ unread: [name, ...unread].slice(0, MOST_UNREAD) });
  else notePiece({ broken: [{ at: Date.now(), name }, ...broken.filter((one) => one.name !== name)].slice(0, MOST_UNREAD) });
}

/** The server's answer when this person has had all of the day's downloads. 503 is only trouble that passes: one more try that failed. */
const ENOUGH = 429;
/** The server's answer, where it is not the file. */
class Refused extends Error {
  constructor(readonly status: number) {
    super(`Piece${status}`);
  }
}
/** Nobody asked for it, and there is no wifi for it, or another plan by now. */
class NotNow extends Error {}

/** To be called right before each request: one that nobody asked for goes only over wifi, as it is at this moment. */
async function mayGo(entry: Entry, signal: AbortSignal) {
  if (!entry.asked) {
    onNetwork(await getNetworkStateAsync());
    if (!entry.asked && !(wifi && entry.ends)) throw new NotNow();
  }
  if (signal.aborted) throw new Error('Stopped');
}

/** The body of an answer, which is `size` long and no other. `onBytes` is called whenever some of it comes. */
async function bytesOf(answer: Response, size: number, onBytes: () => void): Promise<Uint8Array> {
  const reader = answer.body?.getReader();
  if (!reader) {
    const whole = new Uint8Array(await answer.arrayBuffer());
    if (whole.length !== size) throw new Error('PieceSize');
    return whole;
  }
  const whole = new Uint8Array(size);
  const readFrom = async (at: number): Promise<number> => {
    const { done, value } = await reader.read();
    if (done) return at;
    onBytes();
    if (at + value.length > size) throw new Error('PieceSize');
    whole.set(value, at);
    return readFrom(at + value.length);
  };
  if ((await readFrom(0)) !== size) throw new Error('PieceSize');
  return whole;
}

/** The piece's own file. A token that has run out is replaced once. */
async function askFor(entry: Entry, { bytes, key }: Found, signal: AbortSignal, onBytes: () => void): Promise<Uint8Array> {
  if (!publicConfig.ok) throw new Error('NoServer');
  const url = `${publicConfig.siteUrl}${TRIP_MAP_PATH}?trip=${encodeURIComponent(entry.tripId)}&key=${encodeURIComponent(key)}`;
  const once = async () => {
    await mayGo(entry, signal);
    const token = await freshToken();
    if (!token) throw new Error('SignedOut');
    await mayGo(entry, signal);
    return fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal });
  };
  const first = await once();
  const answer = first.status === 401 ? await once() : first;
  if (!answer.ok) throw new Refused(answer.status);
  return bytesOf(answer, bytes, onBytes);
}

/** `askFor`, given up at a sign-out, when wifi goes (`leave`), or when nothing more comes: a phone puts no limit on a request itself, and what is behind it would wait for good. */
async function fetchPiece(entry: Entry, found: Found, signedOut: AbortSignal): Promise<Uint8Array> {
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let giveUp: (why: Error) => void = () => undefined;
  const given = new Promise<never>((_resolve, reject) => {
    giveUp = reject;
  });
  const wait = () => {
    clearTimeout(timer);
    timer = setTimeout(() => giveUp(new Error('NothingComes')), SILENCE);
  };
  const onSignOut = () => giveUp(new Error('SignedOut'));
  entry.leave = () => giveUp(new NotNow());
  signedOut.addEventListener('abort', onSignOut);
  wait();
  try {
    return await Promise.race([askFor(entry, found, stop.signal, wait), given]);
  } catch (error) {
    stop.abort();
    throw error;
  } finally {
    clearTimeout(timer);
    signedOut.removeEventListener('abort', onSignOut);
    entry.leave = null;
  }
}

async function bringPiece(entry: Entry) {
  const { found, short, squares, tripId } = entry;
  if (!found || entry.busy || entry.has === found.version) return;
  Object.assign(entry, { busy: true, came: false, failed: false, refused: false });
  // A newer one comes in unseen: the one on the phone is good until then.
  tell(entry);
  let refused = 0;
  const bring = async (signal: AbortSignal) => {
    try {
      const file = await fetchPiece(entry, found, signal);
      entry.came = true;
      return file;
    } catch (error) {
      if (error instanceof NotNow) return null;
      if (error instanceof Refused) refused = error.status;
      throw error;
    }
  };
  const said = await savePiece(tripId, squares, { squares: short, version: found.version }, bring, underWay);
  // One that cannot be found again is not saved, whatever the reason: it is a try that failed, or it would be fetched without end.
  const lost = said === 'saved' && savedPiece(tripId, short) !== found.version;
  const came = lost ? 'failed' : said;
  const { asked } = entry;
  Object.assign(entry, { asked: false, busy: false, came: false });
  // Signed out.
  if (entries.get(nameOf(entry)) !== entry) return;
  if (lost) logEvent('map.piece-lost', new Error('PieceLost'));
  if (came === 'failed') {
    if (!asked) entry.tries += 1;
    // One that nobody asked for says nothing.
    entry.refused = asked && refused === ENOUGH && entry.pages > 0;
    entry.failed = asked && refused !== ENOUGH;
  }
  lookAgain();
  if (came === 'stopped') {
    // Asked for by hand just as it stopped, it begins again.
    if (asked) byHand(entry);
    else bringOnWifi(entry);
  } else if (came === 'saved') {
    bringOnWifi(entry);
  } else if (came === 'broken' || came === 'unknown') {
    noteUnread(found, came);
    if (asked && entry.pages > 0) Object.assign(entry, { failed: true, tapped: unreadName(found) });
    else if (entry.found?.version === found.version) entry.found = null;
  } else if (refused === ENOUGH) restToday();
  else if (refused === 404) {
    entry.gone = true;
    askAgain(entry);
  }
  tell(entry);
}

function byHand(entry: Entry) {
  if (!entry.busy && !entry.found) return;
  entry.asked = true;
  if (entry.busy) tell(entry);
  else void bringPiece(entry);
}

function bringOnWifi(entry: Entry) {
  if (wifi && entry.ends && entry.tries < MOST_TRIES && !isResting() && !(entry.found && isUnread(entry.found))) void bringPiece(entry);
}

const onNetwork = ({ isConnected, type }: NetworkState) => {
  const before = wifi;
  wifi = type === NetworkStateType.WIFI && isConnected !== false;
  if (wifi === before) return;
  for (const entry of entries.values()) {
    if (wifi) {
      entry.tries = 0;
      bringOnWifi(entry);
    } else if (!entry.asked) entry.leave?.();
    tell(entry);
  }
};
let listening = false;

/** A server older than this app knows no such question. */
const isUnknown = (error: unknown) => /could not find public function/i.test(String((error as Error | null)?.message));

/** Asks for the squares with their heights, and once more without for a server that does not take those: the map is flat then, and whole. */
async function askServer({ squares, tripId }: Entry, isOver: () => boolean) {
  if (!clients) return null;
  const { convex } = clients;
  const flat = { tiles: [...squares], tripId };
  try {
    const asked = await convex.mutation(customerApi.askForTripMap.ref, { ...flat, heights: heightsOf(squares) });
    if (asked || isOver()) return asked;
  } catch (error) {
    // What it threw does not say why: a server of ours tells nobody.
    if (isUnknown(error) || isOver()) throw error;
    logEvent('map.heights-refused', error);
  }
  return convex.mutation(customerApi.askForTripMap.ref, flat);
}

/** Asks for the piece, and waits for as long as the app runs: it may be cut only after the page has closed. */
async function follow(entry: Entry, isOver: () => boolean, onWatch: (stop: () => void) => void) {
  if (!clients) return;
  if (!listening) {
    listening = true;
    addNetworkStateListener(onNetwork);
  }
  onNetwork(await getNetworkStateAsync());
  if (isOver()) return;
  const { convex } = clients;
  const asked = await askServer(entry, isOver);
  if (isOver()) return;
  if (!asked) {
    entry.ends?.();
    return;
  }
  const { key } = asked;
  // It was just asked for: with none there yet, it is being cut.
  entry.found = null;
  const watch = convex.watchQuery(customerApi.getTripMap.ref, { key, tripId: entry.tripId });
  const look = () => {
    if (isOver()) return;
    const had = entry.found !== null;
    entry.found = null;
    try {
      const piece = watch.localQueryResult();
      const found = piece && piece.bytes <= MOST_BYTES ? { bytes: piece.bytes, key, version: piece.version } : null;
      if (found && (entry.tapped === unreadName(found) || !isUnread(found))) entry.found = found;
      if (piece === null && had && entry.has === null) {
        entry.gone = true;
        askAgain(entry);
      }
    } catch {
      // A server that no longer knows the question.
    }
    // On its way already, it is not first said to be ready.
    bringOnWifi(entry);
    tell(entry);
  };
  entry.look = look;
  onWatch(watch.onUpdate(look));
  look();
}

function start(entry: Entry) {
  let over = false;
  let stop: (() => void) | null = null;
  const end = () => {
    over = true;
    stop?.();
    if (entry.ends === end) entry.ends = null;
  };
  entry.ends = end;
  entry.gone = false;
  follow(
    entry,
    () => over,
    (watching) => {
      stop = watching;
    },
  ).catch((error: unknown) => {
    if (!isUnknown(error)) logEvent('map.piece-ask-failed', error);
    end();
  });
}

/** The server no longer has it, and cuts it again when asked. Once until a page opens. */
function askAgain(entry: Entry) {
  if (entry.renewed) return;
  entry.renewed = true;
  entry.ends?.();
  start(entry);
}

/** Begins to follow it, once for a plan, until a sign-out or another plan. One that could not ask is asked again by the next page. */
function begin(entry: Entry) {
  // The same trip as it was planned before.
  for (const other of entries.values()) if (other !== entry && other.tripId === entry.tripId) other.ends?.();
  entry.tries = 0;
  entry.renewed = false;
  entry.has = savedPiece(entry.tripId, entry.short);
  if (entry.has !== null) choosePiece(entry.tripId, entry.short);
  tell(entry);
  if (entry.ends && !entry.gone) {
    // What could not be read may be put right by now, with no word from the server.
    if (!entry.found) entry.look?.();
    bringOnWifi(entry);
    return;
  }
  entry.ends?.();
  start(entry);
}

/** A page shows it, until what this returns is called. With the last of them goes the word that a file cannot be read, or that there is no more today. */
function showOn(entry: Entry) {
  entry.pages += 1;
  return () => {
    entry.pages -= 1;
    if (entry.pages > 0) return;
    if (entry.refused) {
      entry.refused = false;
      tell(entry);
    }
    if (entry.tapped === null) return;
    entry.tapped = null;
    if (entry.busy || !entry.found || !isUnread(entry.found)) return;
    Object.assign(entry, { failed: false, found: null });
    tell(entry);
  };
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** The state of the piece with these squares. With `asks` false (no line, a trip that is over) it only says what is on the phone. */
export function useTripPiece(tripId: string, squares: readonly string[], asks: boolean): TripPiece {
  const short = shortOf(squares.join());
  // The clock makes the plan anew each minute: the same squares are the same piece.
  const [plan, setPlan] = useState({ short, squares, tripId });
  if (plan.short !== short || plan.tripId !== tripId) setPlan({ short, squares, tripId });
  const known = plan.squares.length > 0;
  const read = useCallback(() => (known ? entryOf(plan).shown : NOTHING), [known, plan]);
  const wanted = known && asks;
  // Listening to a piece is what has the server asked for it.
  const listen = useCallback(
    (listener: () => void) => {
      const stop = subscribe(listener);
      const timer = wanted ? setTimeout(() => begin(entryOf(plan)), AFTER_PAGE) : undefined;
      return () => {
        clearTimeout(timer);
        stop();
      };
    },
    [plan, wanted],
  );
  useEffect(() => (known ? showOn(entryOf(plan)) : undefined), [known, plan]);
  const shown = useSyncExternalStore(listen, read);
  const save = useCallback(() => byHand(entryOf(plan)), [plan]);
  return useMemo(() => ({ ...shown, save }), [save, shown]);
}
