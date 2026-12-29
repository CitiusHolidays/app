import { customerApi, type TripDetail } from '@citius/backend/customer';
import { useToday } from '@citius/core/clock';
import { CACHE_SHAPE, readCached, useLiveCollection, useSerialRun } from '@citius/data';
import { useConvex } from 'convex/react';
import { router, useRootNavigationState } from 'expo-router';
import { Component, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { useCustomerSession } from '@/features/session/session';
import { tripStage } from '@/features/trips/model';
import { useTrip } from '@/features/trips/use-trips';
import { useI18n } from '@/i18n/i18n';
import { useAppStore } from '@/lib/app-store';
import { logEvent } from '@/lib/safe-log';

import { checklistOf, rowKey } from './model';
import { clearShown, holdReminders, onReminderOpened, showWhileOpen, type Tapped } from './notifications';
import { openRows, REMINDERS_PREFIX, tripReminders } from './reminders';
import { sendTicks, type Tick, TICKS_PREFIX, withTicks } from './ticks';
import { useTicks } from './use-checklist';
import { plannedNotification } from './words';

/** Where `useTrip` keeps each trip on the phone. */
const SAVED_TRIPS = 'trips:detail:';
const RETRY_MS = 30_000;
/** How long a trip that could not be read is left alone. */
const READ_AGAIN_MS = 5 * 60_000;
const HOUR = 60 * 60 * 1000;

showWhileOpen();

/** Asks Citius for a trip as its own screen does (`useReferenceNow`), so an open trip answers from what it holds. */
const askForTrip = (convex: ReturnType<typeof useConvex>, tripId: string) =>
  convex.query(customerApi.getMyTrip.ref, { referenceNow: Math.floor(Date.now() / HOUR) * HOUR, tripId });

/**
 * Sends the waiting ticks: a new one at once, all of them the moment the connection is back, and otherwise those whose
 * delay is over, looked at every 30 s and on coming back to the app.
 */
function useSendTicks() {
  const convex = useConvex();
  const { live: reachable } = useCustomerSession();
  const { live: store } = useAppStore();
  const [ticks, loaded] = useTicks();
  const waiting = ticks.size > 0;
  /** The connection came back and no run has started since. */
  const reconnected = useRef(false);
  const send = useCallback(async () => {
    if (!reachable || !loaded) return;
    const hurry = reconnected.current;
    reconnected.current = false;
    await sendTicks([...(store.collectionSnapshot(TICKS_PREFIX)?.keys() ?? [])], {
      current: (key) => (store.snapshot(key)?.value ?? null) as Tick | null,
      hurry,
      // Signing out wipes the store; nothing is written back after it.
      isCurrent: store.fence(),
      log: logEvent,
      now: () => Date.now(),
      refresh: async (tripId) => {
        const fresh = store.fence();
        const value = await askForTrip(convex, tripId);
        if (fresh()) await store.set(`${SAVED_TRIPS}${tripId}`, { savedAt: Date.now(), shape: CACHE_SHAPE, value });
      },
      remove: (key) => store.remove(key),
      save: (key, tick) => store.set(key, tick),
      send: ({ done, itemId, travellerId, tripId }) => convex.mutation(customerApi.setMyChecklistItem.ref, { done, itemId, travellerId, tripId }),
    });
  }, [convex, loaded, reachable, store]);
  const run = useSerialRun(send, (error) => logEvent('checklist.send-failed', error));
  // Before the run below, which this change of connection also starts.
  useEffect(() => {
    if (reachable) reconnected.current = true;
  }, [reachable]);
  useEffect(() => {
    if (waiting) void run();
  }, [run, ticks, waiting]);
  useEffect(() => {
    if (!reachable || !waiting) return;
    const timer = setInterval(() => void run(), RETRY_MS);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void run();
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [reachable, run, waiting]);
}

/**
 * Keeps the phone's reminders in step with the trips saved on it: a date that moved, a row that is done, a
 * trip that is over, reminders turned off; those already shown too. A wiped phone (signed out, account deleted) has no
 * trip that wants them, so all of them go, at the latest when the app next starts.
 */
function useHoldReminders() {
  const i18n = useI18n();
  const today = useToday();
  const { live: store } = useAppStore();
  const [ticks, ticksLoaded] = useTicks();
  const [asked, askedLoaded] = useLiveCollection<boolean>(store, REMINDERS_PREFIX);
  const tripIds = [...asked].filter(([, on]) => on).map(([key]) => key.slice(REMINDERS_PREFIX.length));
  const [saved, savedLoaded] = useLiveCollection<unknown>(store, tripIds.length ? SAVED_TRIPS : null);
  const wantedTrips = tripIds.join('\n');
  const ready = ticksLoaded && askedLoaded && (savedLoaded || !wantedTrips);
  const hold = useCallback(async () => {
    if (!ready) return;
    // The time now, not today's midnight: one that should have come this morning is not put back.
    const now = Date.now();
    const details = (wantedTrips ? wantedTrips.split('\n') : []).map((tripId) => [tripId, readCached<TripDetail | null>(saved.get(`${SAVED_TRIPS}${tripId}`))?.value] as const);
    const wanted = details.flatMap(([tripId, detail]) => {
      if (!detail?.checklist) return [];
      const { people } = checklistOf(detail, withTicks(tripId, detail.checklist, ticks));
      return tripReminders(detail, ticks, now).map((reminder) => plannedNotification(i18n, detail.trip, reminder, people));
    });
    const open = new Map(details.map(([tripId, detail]) => [tripId, openRows(detail, ticks, now)]));
    await Promise.all([holdReminders(wanted, i18n.t('checklist.title')), clearShown(open)]);
  }, [i18n, ready, saved, ticks, wantedTrips]);
  const run = useSerialRun(hold, (error) => logEvent('checklist.reminders-failed', error));
  useEffect(() => {
    void run();
    // Coming back to the app too: notifications allowed in Settings meanwhile, or a phone carried to another time zone.
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void run();
    });
    return () => subscription.remove();
  }, [run, today]);
  return tripIds;
}

/** Reads a trip with reminders on whenever the app is open, so a date Citius moved moves its reminder too. */
function KeepFresh({ tripId }: { tripId: string }) {
  const today = useToday();
  const { live: store } = useAppStore();
  const { data } = useTrip(tripId);
  const over = data ? tripStage(data.trip, today).phase === 'past' : false;
  useEffect(() => {
    if (over) void store.remove(`${REMINDERS_PREFIX}${tripId}`);
  }, [over, store, tripId]);
  return null;
}

/**
 * Keeps a trip that cannot be read to itself: Convex throws a failed query while drawing, and nothing above the runtime
 * would catch it but the whole app going. The reminders planned from the saved trip stay; the trip is
 * asked for again after a while, or when the app is opened again.
 */
class ReadQuietly extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  private timer: ReturnType<typeof setTimeout> | undefined;
  private opened: { remove: () => void } | undefined;

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    logEvent('checklist.trip-read-failed', error);
    this.stop();
    this.timer = setTimeout(this.again, READ_AGAIN_MS);
    this.opened = AppState.addEventListener('change', (state) => {
      if (state === 'active') this.again();
    });
  }

  componentWillUnmount() {
    this.stop();
  }

  private again = () => {
    this.stop();
    this.setState({ failed: false });
  };

  private stop() {
    clearTimeout(this.timer);
    this.opened?.remove();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/**
 * A tapped reminder opens its trip's checklist, once the app's screens are there to open it on. A tap from while nobody was
 * signed in waits for sign-in, and then opens only for a traveller it was about; it goes with everything
 * else when the phone is wiped.
 */
function useOpenFromReminder() {
  const convex = useConvex();
  const { gate, live: reachable } = useCustomerSession();
  const { live: store } = useAppStore();
  const screens = useRootNavigationState();
  const signedIn = gate.kind === 'signedIn';
  const ready = signedIn && Boolean(screens?.key);
  const [tap, setTap] = useState<(Tapped & { kept: () => boolean }) | null>(null);
  // Whoever is signed in now may not be who was when the reminder was tapped.
  const [signedOutSince, setSignedOutSince] = useState(false);
  if (gate.kind === 'signedOut' && !signedOutSince) setSignedOutSince(true);
  if (signedIn && !tap && signedOutSince) setSignedOutSince(false);
  useEffect(() => onReminderOpened((reminder) => setTap({ ...reminder, kept: store.fence() })), [store]);
  useEffect(() => {
    if (!tap || !ready || (signedOutSince && !reachable)) return;
    let active = true;
    const isTheirs = async () => {
      if (!tap.kept()) return false;
      if (!signedOutSince) return true;
      const detail = await askForTrip(convex, tap.tripId);
      const named = new Set(tap.rows);
      return Boolean(detail?.checklist?.some((row) => named.has(rowKey(row))));
    };
    isTheirs()
      .catch((error: unknown) => {
        logEvent('checklist.reminder-open-failed', error);
        return false;
      })
      .then((theirs) => {
        if (!active) return;
        setTap(null);
        if (theirs) router.push({ params: { id: tap.tripId }, pathname: '/trip/[id]/checklist' });
      });
    return () => {
      active = false;
    };
  }, [convex, reachable, ready, signedOutSince, tap]);
}

/**
 * The checklist's work away from its screens: sending ticks and keeping reminders. Mounted once, inside the session and
 * outside the signed-in screens, so it still runs when the traveller has just signed out.
 */
export function ChecklistRuntime() {
  useSendTicks();
  useOpenFromReminder();
  const tripIds = useHoldReminders();
  return tripIds.filter((tripId) => !tripId.startsWith('seed-')).map((tripId) => (
    <ReadQuietly key={tripId}>
      <KeepFresh tripId={tripId} />
    </ReadQuietly>
  ));
}
