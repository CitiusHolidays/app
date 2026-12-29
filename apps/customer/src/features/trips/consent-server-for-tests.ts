import { type ConsentAnswer, type ConsentState, CUSTOMER_ERRORS, PARENTAL_CONSENT_TEXT_VERSION } from '@citius/backend/customer';
import { getFunctionName } from 'convex/server';
import { ConvexError } from 'convex/values';

import type { ConsentAction } from './consent-row';

type Held = Pick<ConsentAnswer, 'consent' | 'consentTurn'>;

/** One child's consent as Citius keeps it, written from the contract (CONSENT-SHAPE.md), not from the server's code. */
export class ConsentServer {
  /** The trip is paused, access to it has ended, or this account is no longer the child's guardian: all the same to a choice. */
  away = false;
  /** The state at each turn. */
  history: ConsentState[] = ['none'];
  /** The choices that counted, in the order they did. */
  counted: { action: ConsentAction; requestId: string | null; turn: number }[] = [];
  /** The wording the server takes for giving consent. */
  textVersion: string = PARENTAL_CONSENT_TEXT_VERSION;

  get state(): Held {
    return { consent: this.history.at(-1)!, consentTurn: this.history.length - 1 };
  }

  /** `setParentalConsent`, with `choice` or from an app that sends none. */
  choose({ action, choice, textVersion }: { action: ConsentAction; choice?: { requestId: string; seenTurn: number }; textVersion: string }): ConsentAnswer | null {
    if (this.away) throw new ConvexError(CUSTOMER_ERRORS.consentNotGuardian);
    if (choice) this.check(choice);
    if (choice && this.has(choice.requestId)) return { ...this.state, outcome: 'counted' };
    if (action === 'granted' && textVersion !== this.textVersion) throw new ConvexError(CUSTOMER_ERRORS.consentTextVersion);
    if (choice && choice.seenTurn !== this.state.consentTurn) return { ...this.state, outcome: 'not_counted' };
    this.history.push(action);
    this.counted.push({ action, requestId: choice?.requestId ?? null, turn: this.state.consentTurn });
    return choice ? { ...this.state, outcome: 'counted' } : null;
  }

  /** `closeParentalConsentChoice` */
  close(choice: { requestId: string; seenTurn: number }): ConsentAnswer {
    this.check(choice);
    if (this.has(choice.requestId)) return { ...this.state, outcome: 'counted' };
    if (choice.seenTurn === this.state.consentTurn) this.history.push(this.state.consent);
    return { ...this.state, outcome: 'not_counted' };
  }

  has(requestId: string) {
    return this.counted.some((choice) => choice.requestId === requestId);
  }

  private check({ requestId, seenTurn }: { requestId: string; seenTurn: number }) {
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(requestId) || !(seenTurn >= 0 && seenTurn <= this.state.consentTurn)) throw new ConvexError(CUSTOMER_ERRORS.consentChoiceInvalid);
  }
}

/** The app's own connection to Citius, as Convex tells of it. */
export class AppConnection {
  private count = 1;
  private listeners = new Set<(state: { connectionCount: number }) => void>();

  connectionState = () => ({ connectionCount: this.count });
  subscribeToConnectionState = (listener: (state: { connectionCount: number }) => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  /** Something else about it changed: a call is under way. */
  tell() {
    this.listeners.forEach((listener) => listener(this.connectionState()));
  }
  /** It went, and has opened again. */
  comeBack() {
    this.count += 1;
    this.tell();
  }
}

/** One call that left the phone. The test says what becomes of it. */
export interface Flight {
  args: { action: ConsentAction; choice: { requestId: string; seenTurn: number }; minorTravellerId: string; requestId: string; seenTurn: number; textVersion: string; tripId: string };
  /** Who the server takes the caller for. */
  as: string;
  /** The phone's connection goes: no answer comes any more. */
  drop: () => void;
  name: 'closeParentalConsentChoice' | 'getMyTrip' | 'setParentalConsent';
  /** The phone still waits for its answer. */
  open: boolean;
  reject: (error: unknown) => void;
  resolve: (value: unknown) => void;
}

/** The connections a phone makes for its choices (`createAppConvexClient`), with the network in the test's hands. */
export class ConsentLine {
  flights: Flight[] = [];
  /** How many connections were made. */
  made = 0;
  /** Called with each call as it leaves the phone. */
  onFlight: (flight: Flight) => void = () => undefined;
  up = true;

  connect = () => {
    this.made += 1;
    let as = '';
    let state: (now: { isWebSocketConnected: boolean }) => void = () => undefined;
    const mine: Flight[] = [];
    const call = (ref: Parameters<typeof getFunctionName>[0], args: unknown) =>
      new Promise((resolve, reject) => {
        const flight: Flight = {
          args: args as Flight['args'],
          as,
          drop: () => {
            flight.open = false;
            state({ isWebSocketConnected: false });
          },
          name: getFunctionName(ref).split(':')[1] as Flight['name'],
          open: true,
          reject: (error) => {
            flight.open = false;
            reject(error);
          },
          resolve: (value) => {
            flight.open = false;
            resolve(value);
          },
        };
        mine.push(flight);
        this.flights.push(flight);
        this.onFlight(flight);
      });
    return {
      close: async () => mine.forEach((flight) => (flight.open = false)),
      mutation: call,
      query: call,
      setAuth: (fetchToken: (options: { forceRefreshToken: boolean }) => Promise<string | null>, onChange: (signedIn: boolean) => void) => {
        if (!this.up) return;
        void fetchToken({ forceRefreshToken: false }).then((token) => {
          as = token ?? '';
          onChange(token !== null);
        });
      },
      subscribeToConnectionState: (listener: typeof state) => {
        state = listener;
        return () => undefined;
      },
      sync: { getCurrentAuthClaims: () => ({ decoded: { sub: as }, token: as }) },
    };
  };
}
