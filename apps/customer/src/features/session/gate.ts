export interface AuthSessionState {
  data: unknown;
  error: unknown;
  isPending: boolean;
}

/**
 * True only when the server itself said there is no valid session: an empty answer, or 401/403.
 * A network failure, a timeout or a 5xx is not a rejection: the traveller keeps their saved trips.
 */
export function sessionRejectedByServer(state: AuthSessionState) {
  if (state.isPending || state.data) {
    return false;
  }
  if (!state.error) {
    return true;
  }
  const status = (state.error as { status?: unknown }).status;
  return status === 401 || status === 403;
}

export type Gate = { kind: 'loading' } | { kind: 'signedOut' } | { kind: 'signedIn'; offline: boolean };

export interface GateInput {
  /** The session cookie is on this phone (SecureStore); null while it is being read. */
  hasCachedSession: boolean | null;
  /** The traveller's trips, as the server last answered them, are saved on this phone. */
  hasSavedTrips: boolean;
  isAuthenticated: boolean;
  isLoading: boolean;
  online: boolean;
  sessionRejected: boolean;
  /** The server has not answered for a while (a hanging 3G connection never errors). */
  stalled: boolean;
  /** The last gate was signed in. A new session (an email link opened while signed in) briefly
   * reads as unauthenticated while Convex swaps its token; the app must not unmount meanwhile. */
  wasSignedIn: boolean;
}

/**
 * The customer app is open to anyone signed in. It opens from what the phone holds, without
 * waiting on the network:
 * - No session cookie: sign-in at once. Without a cookie the server cannot know the phone, so
 *   there is nothing to ask it.
 * - A cookie and saved trips: signed in at once, on the saved trips. Convex checks the session in
 *   the background; screens say "Updated …" until it is in (`sessionReach`).
 * - A cookie but nothing saved: there is nothing to show, so it waits for the server (or, after
 *   SERVER_STALL_MS, opens the empty saved view and says the server cannot be reached).
 * Only a server that says the session is gone signs it out. `offline` is the phone's connection,
 * or a server that has not taken the session's token for SERVER_STALL_MS, so screens show saved
 * data and say so whenever either drops, signed in or not.
 */
export function resolveGate(input: GateInput): Gate {
  const rejected = input.online && input.sessionRejected && !input.isLoading && !input.isAuthenticated;
  if (input.isAuthenticated) return { kind: 'signedIn', offline: !input.online };
  // Signed in on this phone, but Convex holds no token yet: saved trips only (see `sessionReach`).
  const savedOnly: Gate = { kind: 'signedIn', offline: !input.online || input.stalled };
  if (input.wasSignedIn && !rejected && input.hasCachedSession !== false) return savedOnly;
  if (input.hasCachedSession === null) return { kind: 'loading' };
  if (!input.hasCachedSession) return { kind: 'signedOut' };
  if (!input.online) return savedOnly;
  if (rejected) return { kind: 'signedOut' };
  return input.hasSavedTrips || input.stalled ? savedOnly : { kind: 'loading' };
}

export interface SessionReach {
  /** Signed in, online, and Convex holds the traveller's token: live queries run. */
  live: boolean;
  /** Signed in without a connection (or a server that stalled): screens say so. */
  offline: boolean;
}

/**
 * The traveller's own queries run only once Convex holds their token. The gate stays signed in
 * while a token is fetched (after a reconnect, or a new session from an email link), but a query
 * sent then runs anonymously, and the server answers an anonymous caller with no trips, which
 * would replace the trips saved on this phone. Until the token is in, screens show saved data.
 */
export function sessionReach(gate: Gate, isAuthenticated: boolean): SessionReach {
  if (gate.kind !== 'signedIn') return { live: false, offline: false };
  return { live: !gate.offline && isAuthenticated, offline: gate.offline };
}

export interface ShellViewInput {
  gate: Gate;
  /** The navigator has been on screen before, in this run of the app. */
  shownBefore: boolean;
  /** The traveller asked to sign out, and the phone is being cleared. */
  signingOut: boolean;
}

/**
 * What the root shows: the loading screen, or the navigator. Before the gate first settles (a cold
 * start) it is the loading screen. After that, the gate also passes through `loading` while an
 * email link signs the traveller in, and the navigator must stay: the sign-in screen holds where
 * the traveller is heading (an invite, a screen waiting for them), and a new navigator would open
 * on Journeys. Signing out is the exception: the loading screen covers the wipe, and the app
 * starts again from nothing.
 */
export function shellView(input: ShellViewInput): 'loading' | 'navigator' {
  if (input.gate.kind !== 'loading') return 'navigator';
  return input.shownBefore && !input.signingOut ? 'navigator' : 'loading';
}
