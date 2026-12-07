import { type GateInput, resolveGate, sessionReach, sessionRejectedByServer, shellView } from './gate';

const base: GateInput = {
  hasCachedSession: true,
  isAuthenticated: false,
  isLoading: true,
  online: true,
  sessionRejected: false,
  stalled: false,
  wasSignedIn: false,
};

describe('customer gate', () => {
  it('waits while the stored session is read', () => {
    expect(resolveGate({ ...base, hasCachedSession: null })).toEqual({ kind: 'loading' });
  });

  it('signs in when Convex has the token', () => {
    expect(resolveGate({ ...base, isAuthenticated: true, isLoading: false })).toEqual({ kind: 'signedIn', offline: false });
  });

  it('shows sign-in when no session is stored', () => {
    expect(resolveGate({ ...base, hasCachedSession: false, isLoading: false })).toEqual({ kind: 'signedOut' });
  });

  it('opens saved trips offline or on a stalled connection', () => {
    expect(resolveGate({ ...base, online: false })).toEqual({ kind: 'signedIn', offline: true });
    expect(resolveGate({ ...base, stalled: true })).toEqual({ kind: 'signedIn', offline: true });
  });

  it('waits for the server while it may still answer', () => {
    expect(resolveGate({ ...base, isLoading: false })).toEqual({ kind: 'loading' });
  });

  it('says offline when the connection drops, even with a live session', () => {
    expect(resolveGate({ ...base, isAuthenticated: true, isLoading: false, online: false })).toEqual({ kind: 'signedIn', offline: true });
  });

  it('stays signed in while a new session swaps the token', () => {
    const swapping = { ...base, isLoading: false, wasSignedIn: true };
    expect(resolveGate(swapping)).toEqual({ kind: 'signedIn', offline: false });
    expect(resolveGate({ ...swapping, hasCachedSession: null })).toEqual({ kind: 'signedIn', offline: false });
    expect(resolveGate({ ...swapping, isLoading: true })).toEqual({ kind: 'signedIn', offline: false });
  });

  it('says offline once the server stalls on a signed-in session without a token (back online, token not yet in)', () => {
    const reconnecting = { ...base, isLoading: false, wasSignedIn: true };
    expect(resolveGate({ ...reconnecting, stalled: true })).toEqual({ kind: 'signedIn', offline: true });
    expect(resolveGate({ ...reconnecting, isAuthenticated: true, stalled: true })).toEqual({ kind: 'signedIn', offline: false });
  });

  it('still signs out a signed-in traveller the server rejects, or whose session is gone from the phone', () => {
    expect(resolveGate({ ...base, isLoading: false, sessionRejected: true, wasSignedIn: true })).toEqual({ kind: 'signedOut' });
    expect(resolveGate({ ...base, hasCachedSession: false, isLoading: false, wasSignedIn: true })).toEqual({ kind: 'signedOut' });
  });

  it('signs out only when the server rejects the session', () => {
    expect(resolveGate({ ...base, isLoading: false, sessionRejected: true })).toEqual({ kind: 'signedOut' });
    expect(resolveGate({ ...base, online: false, sessionRejected: true })).toEqual({ kind: 'signedIn', offline: true });
  });
});

describe('session reach', () => {
  it('runs live queries only when Convex holds the token', () => {
    const online = resolveGate({ ...base, isAuthenticated: true, isLoading: false });
    expect(sessionReach(online, true)).toEqual({ live: true, offline: false });
  });

  it('keeps showing saved trips while signed in and online without a token, so no anonymous answer replaces them', () => {
    // Back online after an offline launch: the gate stays signed in, Convex is not authenticated yet.
    const reconnecting = resolveGate({ ...base, isLoading: false, wasSignedIn: true });
    expect(reconnecting).toEqual({ kind: 'signedIn', offline: false });
    expect(sessionReach(reconnecting, false)).toEqual({ live: false, offline: false });
    expect(sessionReach(resolveGate({ ...base, isLoading: true, wasSignedIn: true }), false).live).toBe(false);
  });

  it('is offline, not live, without a connection, and neither when signed out', () => {
    expect(sessionReach({ kind: 'signedIn', offline: true }, true)).toEqual({ live: false, offline: true });
    expect(sessionReach({ kind: 'signedOut' }, false)).toEqual({ live: false, offline: false });
    expect(sessionReach({ kind: 'loading' }, true)).toEqual({ live: false, offline: false });
  });
});

describe('session rejection', () => {
  it('counts an empty answer or 401/403 as rejected, a network error as not', () => {
    expect(sessionRejectedByServer({ data: null, error: null, isPending: false })).toBe(true);
    expect(sessionRejectedByServer({ data: null, error: { status: 401 }, isPending: false })).toBe(true);
    expect(sessionRejectedByServer({ data: null, error: new TypeError('Network'), isPending: false })).toBe(false);
    expect(sessionRejectedByServer({ data: {}, error: null, isPending: false })).toBe(false);
  });
});

describe('shell view', () => {
  const loading = { kind: 'loading' } as const;

  it('shows the loading screen until the gate first settles', () => {
    expect(shellView({ gate: loading, shownBefore: false, signingOut: false })).toBe('loading');
    expect(shellView({ gate: { kind: 'signedOut' }, shownBefore: false, signingOut: false })).toBe('navigator');
  });

  it('keeps the navigator while an email link signs the traveller in', () => {
    expect(shellView({ gate: loading, shownBefore: true, signingOut: false })).toBe('navigator');
  });

  it('covers signing out with the loading screen, so the app starts again from nothing', () => {
    expect(shellView({ gate: loading, shownBefore: true, signingOut: true })).toBe('loading');
  });
});
