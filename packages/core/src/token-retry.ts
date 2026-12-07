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
 * Waits before each retry while the phone reports a connection. After the last one it waits for
 * the connection or the session to change (coming back online, the app returning to the
 * foreground), so a server that keeps refusing is not asked for ever.
 */
export const TOKEN_RETRY_DELAYS_MS = [1_000, 3_000, 10_000, 30_000] as const;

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
  return TOKEN_RETRY_DELAYS_MS[state.retries] ?? null;
}
