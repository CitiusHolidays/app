/**
 * When to ask Better Auth for a Convex token again. Convex asks once per `fetchAccessToken`; if
 * that request fails (no connection at launch, a dropped 3G request) Convex stays signed out
 * until it is handed a new `fetchAccessToken`. Each retry bumps `attempt`, which is part of that
 * function's identity, so Convex asks again.
 */
export interface TokenRetry {
  /** Bumped by each retry. */
  attempt: number;
  /** The attempt whose token request failed for want of a connection, and for which session. */
  failed: { attempt: number; sessionId: string | undefined } | null;
  /** Retries since the last token, the last change of connection, or the last session refresh. */
  retries: number;
  online: boolean;
  /** Better Auth's session answer; a new one means the auth server just answered. */
  session: unknown;
}

export type TokenRetryEvent =
  | { attempt: number; sessionId: string | undefined; type: 'tokenFailed' }
  | { type: 'tokenReceived' }
  | { type: 'retry' }
  | { online: boolean; type: 'online' }
  | { session: unknown; type: 'session' };

/**
 * Waits before each retry while the phone reports a connection; the last one repeats for as long
 * as the server cannot be reached. A server that refuses the session is not asked again.
 */
export const RETRY_DELAYS_MS = [1_000, 3_000, 10_000, 30_000, 60_000] as const;

export function retryDelay(retries: number): number {
  return RETRY_DELAYS_MS[Math.min(retries, RETRY_DELAYS_MS.length - 1)]!;
}

export function initialTokenRetry(online: boolean, session: unknown): TokenRetry {
  return { attempt: 0, failed: null, online, retries: 0, session };
}

/** Every transition returns the same object when nothing changes, so React skips the render. */
export function tokenRetry(state: TokenRetry, event: TokenRetryEvent): TokenRetry {
  switch (event.type) {
    case 'tokenFailed':
      // An answer for an earlier attempt is already being retried.
      return event.attempt === state.attempt ? { ...state, failed: { attempt: event.attempt, sessionId: event.sessionId } } : state;
    case 'tokenReceived':
      return state.failed === null && state.retries === 0 ? state : { ...state, failed: null, retries: 0 };
    case 'retry':
      return { ...state, attempt: state.attempt + 1, failed: null, retries: state.retries + 1 };
    case 'online':
      return event.online === state.online ? state : { ...state, online: event.online, retries: 0 };
    case 'session':
      return event.session === state.session ? state : { ...state, retries: 0, session: event.session };
  }
}

/**
 * How long to wait before asking again, or null when no retry is due: the current attempt failed
 * for want of a connection, the session it was for is still signed in, and the phone is online.
 */
export function tokenRetryDelay(state: TokenRetry, sessionId: string | undefined, signedIn: boolean): number | null {
  const { failed } = state;
  if (!failed || failed.attempt !== state.attempt || failed.sessionId !== sessionId || !signedIn || !state.online) {
    return null;
  }
  return retryDelay(state.retries);
}

/** When to ask Better Auth for the session again, after a request that failed. */
export interface SessionRetry {
  /** The session has been asked for again, and no answer has come yet. */
  askingAgain: boolean;
  online: boolean;
  /** Retries since the last answer or the last change of connection. */
  retries: number;
}

export type SessionRetryEvent = { type: 'answered' } | { type: 'askedAgain' } | { type: 'keychainRefused' } | { online: boolean; type: 'online' };

/** What Better Auth's session request is doing: under way, failed for want of a connection, or answered. */
export type SessionRequest = 'answered' | 'failed' | 'waiting';

export function sessionRetry(state: SessionRetry, event: SessionRetryEvent): SessionRetry {
  switch (event.type) {
    case 'answered':
      return state.askingAgain || state.retries > 0 ? { ...state, askingAgain: false, retries: 0 } : state;
    case 'askedAgain':
      return { ...state, askingAgain: true, retries: state.retries + 1 };
    case 'keychainRefused':
      return { ...state, retries: state.retries + 1 };
    case 'online':
      return event.online === state.online ? state : { ...state, online: event.online, retries: 0 };
  }
}

/** How long to wait before asking for the session again, or null when no retry is due. */
export function sessionRetryDelay(state: SessionRetry, request: SessionRequest): number | null {
  return state.online && request === 'failed' ? retryDelay(state.retries) : null;
}
