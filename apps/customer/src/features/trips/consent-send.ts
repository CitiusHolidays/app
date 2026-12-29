import { type ConsentState, customerApi, PARENTAL_CONSENT_TEXT_VERSION } from '@citius/backend/customer';
import { createAppConvexClient } from '@citius/core';
import { haptic } from '@citius/ui';
import type { BaseConvexClient } from 'convex/browser';
import { useSyncExternalStore } from 'react';

import { clients } from '@/lib/clients';
import { publicConfig } from '@/lib/env';
import { logEvent } from '@/lib/safe-log';

import type { ConsentAction, ConsentChange } from './consent-row';

/** How long a choice may take in all, the sign-in of its connection included. */
export const CONSENT_LIMIT_MS = 20_000;

/** How long a token the app holds must still be good for, to be used for a choice. */
export const HELD_TOKEN_MIN_MS = 60_000;

interface Choice {
  action: ConsentAction;
  minorTravellerId: string;
  tripId: string;
}

type Changes = Readonly<Partial<Record<string, ConsentChange>>>;

/** In memory only. What must outlive the app is saved on the phone (`consent-choice.ts`). */
let changes: Changes = {};
const listeners = new Set<() => void>();
/** Ends the work under way for a child: its connection, or the reading that follows it. */
export const running = new Map<string, () => void>();

export const consentKey = (tripId: string, minorTravellerId: string) => `${tripId}:${minorTravellerId}`;

export function show(key: string, change: ConsentChange | null) {
  const { [key]: _before, ...others } = changes;
  changes = change ? { ...others, [key]: change } : others;
  listeners.forEach((listener) => listener());
}

function stop(key: string) {
  running.get(key)?.();
  running.delete(key);
}

/** Each child's choice, by `consentKey`. Kept outside the card, so leaving the trip page and coming back shows it still. */
export const useConsentChanges = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => changes
  );

/** Ends a child's choice and forgets it: the server's own state says all there is to say. */
export function forgetConsent(key: string) {
  stop(key);
  if (changes[key]) show(key, null);
}

/** Ends every choice, so none goes out once its parent has signed out. */
export function dropConsentChoices() {
  [...running.keys()].forEach(stop);
  Object.keys(changes).forEach((key) => show(key, null));
}

/** Who is signed in now, as Better Auth says; null for nobody. */
export const signedInUser = () => signedIn()?.userId ?? null;

function signedIn() {
  const session = clients?.auth.$store.atoms.session?.get().data as { session?: { id?: string }; user?: { id?: string } } | null | undefined;
  return session?.user?.id && session.session?.id ? { sessionId: session.session.id, userId: session.user.id } : null;
}

/** The token a connection signed in with. Convex keeps `sync` out of its types; without it there is none to see. */
function claimsOf(convex: ReturnType<typeof createAppConvexClient>) {
  const { sync } = convex as unknown as { sync?: Partial<Pick<BaseConvexClient, 'getCurrentAuthClaims'>> };
  return sync?.getCurrentAuthClaims?.() ?? null;
}

/**
 * The token the app's own connection signed in with, if it is of the session signed in now and good for a while yet. A
 * request for a new one can wait for minutes on a connection that died in an outage (Android).
 */
function heldToken(): string | null {
  const held = clients ? claimsOf(clients.convex) : null;
  const now = held ? signedIn() : null;
  if (!held || !now) return null;
  // Better Auth's Convex plugin puts the user's id and the session's id in every token.
  const { exp, sessionId, sub } = held.decoded;
  const own = sub === now.userId && sessionId === now.sessionId;
  return own && typeof exp === 'number' && exp * 1000 - Date.now() >= HELD_TOKEN_MIN_MS ? held.token : null;
}

/** `refused`: the server answered no. `unsent`: it never left the phone. `unanswered`: the server may have it. */
export type End<T> = { kind: 'answered'; value: T } | { error: unknown; kind: 'refused' } | { kind: 'unsent' } | { kind: 'unanswered' };

/**
 * Makes one call on a connection of its own, closed when it ends. The app's connection keeps an unanswered change and
 * sends it after an outage, however old; a closed connection sends nothing. The call is handed over only once the
 * server has accepted the sign-in on this connection, so in an outage it never leaves the phone.
 *
 * @param by the only person the call may go out as
 * @returns ends the call without a word
 */
export function overOwnConnection<T>(call: (convex: ReturnType<typeof createAppConvexClient>) => Promise<T>, onEnd: (end: End<T>) => void, by?: string): () => void {
  if (!publicConfig.ok || !clients) {
    onEnd({ kind: 'unsent' });
    return () => undefined;
  }
  const { auth } = clients;
  const tapped = Date.now();
  const convex = createAppConvexClient(publicConfig.convexUrl);
  const tokenRequest = new AbortController();
  let handedOver = false;
  let open = true;
  const close = () => {
    if (!open) return false;
    open = false;
    clearTimeout(timer);
    tokenRequest.abort();
    void convex.close().catch((error: unknown) => logEvent('trip.consent-close-failed', error));
    return true;
  };
  const end = (outcome: End<T>) => {
    if (close()) onEnd(outcome);
  };
  const giveUp = () => end({ kind: handedOver ? 'unanswered' : 'unsent' });
  const timer = setTimeout(giveUp, CONSENT_LIMIT_MS);

  const held = heldToken();
  let asked: Promise<string | null> | undefined;
  // Asked for once at most, so the choice goes out as whoever tapped.
  const newToken = () =>
    (asked ??= auth.convex.token({ fetchOptions: { signal: tokenRequest.signal, throw: false } }).then(
      ({ data }) => data?.token ?? null,
      () => null
    ));
  /**
   * Convex asks again (`forceRefreshToken`) both when the server refused a token and, just before it reports the
   * sign-in, when the server accepted one. A moment later the choice has been handed over in the second case only.
   */
  const fetchToken = async ({ forceRefreshToken }: { forceRefreshToken: boolean }) => {
    if (held && !forceRefreshToken) return held;
    await Promise.resolve();
    return handedOver || !open ? (held ?? asked ?? null) : newToken();
  };
  const handOver = () => {
    // Timers stand still while the phone sleeps; the clock does not.
    if (Date.now() - tapped >= CONSENT_LIMIT_MS) return giveUp();
    if (by !== undefined && claimsOf(convex)?.decoded.sub !== by) return giveUp();
    handedOver = true;
    call(convex).then(
      (value) => end({ kind: 'answered', value }),
      (error: unknown) => {
        if (open) logEvent('trip.consent-failed', error);
        end({ error, kind: 'refused' });
      }
    );
    // The client would send the choice again on its next connection.
    convex.subscribeToConnectionState(({ isWebSocketConnected }) => {
      if (!isWebSocketConnected) giveUp();
    });
  };
  convex.setAuth(
    fetchToken,
    (accepted) => {
      if (!open || handedOver) return;
      if (accepted) handOver();
      else giveUp();
    }
  );
  return () => void close();
}

let lastAsked = 0;

/**
 * Calls back once with the child's consent as the server holds it after this call. A time nobody asked with before makes
 * it a new question, so the answer cannot be one the app already had. Someone not signed in gets no trip: not an answer.
 */
function readOnce({ minorTravellerId, tripId }: Choice, onAnswer: (consent: ConsentState) => void): () => void {
  if (!clients) return () => undefined;
  lastAsked = Math.max(Date.now(), lastAsked + 1);
  const watch = clients.convex.watchQuery(customerApi.getMyTrip.ref, { referenceNow: lastAsked, tripId });
  const unsubscribe = watch.onUpdate(() => {
    try {
      const minor = watch.localQueryResult()?.minors.find(({ travellerId }) => travellerId === minorTravellerId);
      if (!minor) return;
      unsubscribe();
      onAnswer(minor.consent);
    } catch (error) {
      logEvent('trip.consent-read-failed', error);
    }
  });
  return unsubscribe;
}

/**
 * Sends a parent's choice for one child, in place of any earlier one still under way for that child, to a server that
 * does not number choices. One that does takes them through `consent-choice.ts`.
 */
export function chooseConsent(choice: Choice) {
  const { action, minorTravellerId, tripId } = choice;
  const key = consentKey(tripId, minorTravellerId);
  stop(key);
  show(key, { action, kind: 'sending' });
  const read = (onAnswer: (consent: ConsentState) => void) => {
    const unsubscribe = readOnce(choice, (consent) => {
      running.delete(key);
      onAnswer(consent);
    });
    running.set(key, unsubscribe);
  };
  const send = (convex: ReturnType<typeof createAppConvexClient>) =>
    convex.mutation(customerApi.setParentalConsent.ref, { action, minorTravellerId, textVersion: PARENTAL_CONSENT_TEXT_VERSION, tripId });
  const close = overOwnConnection(send, ({ kind }) => {
    running.delete(key);
    if (kind === 'answered') {
      haptic('success');
      // The app's own connection can be behind this one; until it has caught up the card would show the old state.
      read(() => show(key, null));
    } else if (kind === 'unanswered') {
      show(key, { action, kind: 'unanswered' });
      read((consent) => show(key, consent === action ? null : { action, kind: 'failed' }));
    } else {
      show(key, { action, kind: 'failed' });
    }
  });
  if (changes[key]?.kind === 'sending') running.set(key, close);
}
