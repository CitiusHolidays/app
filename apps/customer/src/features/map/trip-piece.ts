import { customerApi, TRIP_MAP_PATH } from '@citius/backend/customer';
import { addNetworkStateListener, getNetworkStateAsync, type NetworkState, NetworkStateType } from 'expo-network';
import { useCallback, useMemo, useState, useSyncExternalStore } from 'react';

import { clients } from '@/lib/clients';
import { freshToken } from '@/lib/convex-token';
import { publicConfig } from '@/lib/env';
import { logEvent } from '@/lib/safe-log';

import { onWipe, savedPiece, savePiece } from './saved-map';
import { shortOf } from './trip-map';

/**
 * The trip's map from our own server. The app says which squares it needs, and is told when they have been cut out of the
 * map of the world; on wifi they then come to the phone by themselves, on any other line when the traveller says so. A
 * server that knows nothing of this, or refuses, is taken for one with no piece: nothing is shown, and nothing said.
 */

/**
 * `none`: the server has no piece, or there is no word yet. `ready`: it can be fetched. `failed`: it was asked for by hand,
 * and did not come. `saved`: the whole of the plan, as it is now, is on the phone.
 */
export type PieceState = 'failed' | 'none' | 'ready' | 'saved' | 'saving';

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

/** A plan's squares, and what is known of their piece. */
interface Entry {
  /** It is on its way to the phone. */
  busy: boolean;
  /** Set while the server is asked and listened to. */
  ends: (() => void) | null;
  found: { bytes: number; key: string; version: string } | null;
  /** The piece that is on the phone. */
  has: string | null;
  shown: Shown;
  short: string;
  squares: readonly string[];
  /** How often it was fetched unasked since a page last opened: one that fails is not tried for ever. */
  tries: number;
  tripId: string;
}

/** The page stands, and has asked for what it shows, before anything is asked for the time without a line. */
const AFTER_PAGE = 2000;
const MOST_TRIES = 2;
/** Enough for the largest piece on a slow line (8 MB at 30 kB a second). */
const LONGEST = 5 * 60_000;
const NOTHING: Shown = { bytes: null, state: 'none' };

/** By trip and plan. */
const entries = new Map<string, Entry>();
const listeners = new Set<() => void>();
let wifi = false;

function show(entry: Entry, state: PieceState) {
  const bytes = entry.found?.bytes ?? null;
  if (entry.shown.state === state && entry.shown.bytes === bytes) return;
  entry.shown = { bytes, state };
  for (const listener of listeners) listener();
}

function entryOf({ short, squares, tripId }: Pick<Entry, 'short' | 'squares' | 'tripId'>): Entry {
  const name = `${tripId} ${short}`;
  const known = entries.get(name);
  if (known) return known;
  const piece = savedPiece(tripId);
  const has = piece?.squares === short ? piece.version : null;
  const entry: Entry = { busy: false, ends: null, found: null, has, short, shown: has === null ? NOTHING : { bytes: null, state: 'saved' }, squares, tries: 0, tripId };
  entries.set(name, entry);
  return entry;
}

/** The same trip as it was planned before. */
const othersOf = (entry: Entry) => [...entries.values()].filter((other) => other !== entry && other.tripId === entry.tripId);

// At a sign-out: nothing more is asked, and nothing more is known.
onWipe(() => {
  for (const { ends } of entries.values()) ends?.();
  entries.clear();
  for (const listener of listeners) listener();
});

/** The piece's own file. A token that has run out is replaced once. */
async function askFor(tripId: string, key: string, signal: AbortSignal): Promise<Uint8Array> {
  if (!publicConfig.ok) throw new Error('NoServer');
  const url = `${publicConfig.siteUrl}${TRIP_MAP_PATH}?trip=${encodeURIComponent(tripId)}&key=${encodeURIComponent(key)}`;
  const once = async () => {
    const token = await freshToken();
    if (!token || signal.aborted) throw new Error('SignedOut');
    return fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal });
  };
  const first = await once();
  const answer = first.status === 401 ? await once() : first;
  if (!answer.ok) throw new Error(`Piece${answer.status}`);
  return new Uint8Array(await answer.arrayBuffer());
}

/** `askFor`, given up at a sign-out, or when no end of it comes: a phone puts no limit on a request itself, and what is behind it would wait for good. */
async function fetchPiece(tripId: string, key: string, signedOut: AbortSignal): Promise<Uint8Array> {
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const given = new Promise<never>((_resolve, reject) => {
    const giveUp = () => {
      stop.abort();
      reject(new Error('GivenUp'));
    };
    timer = setTimeout(giveUp, LONGEST);
    signedOut.addEventListener('abort', giveUp);
  });
  try {
    return await Promise.race([askFor(tripId, key, stop.signal), given]);
  } finally {
    clearTimeout(timer);
  }
}

async function bringPiece(entry: Entry, byHand: boolean) {
  const { found, has, short, squares, tripId } = entry;
  if (!found || entry.busy || has === found.version) return;
  if (!byHand) entry.tries += 1;
  entry.busy = true;
  // A newer one comes in unseen: the one on the phone is good until then.
  if (has === null) show(entry, 'saving');
  const came = await savePiece(tripId, squares, { squares: short, version: found.version }, (signal) => fetchPiece(tripId, found.key, signal));
  entry.busy = false;
  // Signed out.
  if (entries.get(`${tripId} ${short}`) !== entry) return;
  if (came === 'saved') {
    entry.has = found.version;
    for (const other of othersOf(entry)) {
      other.has = null;
      if (other.shown.state === 'saved') show(other, 'none');
    }
  }
  // A kind of file this app cannot read stays one.
  if (came === 'unknown') {
    entry.ends?.();
    entry.found = null;
  }
  tell(entry, byHand && came === 'failed');
}

/** Says how it stands with one that is not on its way. */
function tell(entry: Entry, failed: boolean) {
  show(entry, entry.has !== null ? 'saved' : !entry.found ? 'none' : failed ? 'failed' : 'ready');
}

function bringOnWifi(entry: Entry) {
  if (wifi && entry.ends && entry.tries < MOST_TRIES) void bringPiece(entry, false);
}

const onNetwork = ({ isConnected, type }: NetworkState) => {
  const before = wifi;
  wifi = type === NetworkStateType.WIFI && isConnected !== false;
  if (!wifi || before) return;
  for (const entry of entries.values()) {
    entry.tries = 0;
    bringOnWifi(entry);
  }
};
let listening = false;

/** Asks for the piece, and waits for as long as the app runs: it may be cut only after the page has closed. */
async function follow(entry: Entry, isOver: () => boolean) {
  if (!clients) return;
  if (!listening) {
    listening = true;
    addNetworkStateListener(onNetwork);
  }
  onNetwork(await getNetworkStateAsync());
  if (isOver()) return;
  const { convex } = clients;
  const asked = await convex.mutation(customerApi.askForTripMap.ref, { tiles: [...entry.squares], tripId: entry.tripId });
  if (isOver()) return;
  if (!asked) {
    entry.ends?.();
    return;
  }
  const { key } = asked;
  const watch = convex.watchQuery(customerApi.getTripMap.ref, { key, tripId: entry.tripId });
  const look = () => {
    if (isOver()) return;
    try {
      const piece = watch.localQueryResult();
      entry.found = piece ? { bytes: piece.bytes, key, version: piece.version } : null;
    } catch {
      // A server that no longer knows the question.
      entry.found = null;
    }
    if (entry.busy) return;
    bringOnWifi(entry);
    // On its way already, it is not first said to be ready.
    if (!entry.busy) tell(entry, entry.shown.state === 'failed');
  };
  const stop = watch.onUpdate(look);
  const before = entry.ends;
  entry.ends = () => {
    before?.();
    stop();
  };
  look();
}

/** Begins to follow it, once for a plan, until a sign-out or another plan. One that could not ask is asked again by the next page. */
function begin(entry: Entry) {
  for (const other of othersOf(entry)) other.ends?.();
  entry.tries = 0;
  if (entry.ends) {
    bringOnWifi(entry);
    return;
  }
  let over = false;
  const end = () => {
    over = true;
    entry.ends = null;
  };
  entry.ends = end;
  follow(entry, () => over).catch((error: unknown) => {
    // Older than this app, the server knows no such question: that is no fault.
    if (!/could not find public function/i.test(String((error as Error | null)?.message))) logEvent('map.piece-ask-failed', error);
    if (entry.ends === end) end();
  });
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
  const shown = useSyncExternalStore(listen, read);
  const save = useCallback(() => void bringPiece(entryOf(plan), true), [plan]);
  return useMemo(() => ({ ...shown, save }), [save, shown]);
}
