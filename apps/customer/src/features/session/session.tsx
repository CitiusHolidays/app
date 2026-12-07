import { customerApi } from '@citius/backend/customer';
import { useConvexAuth, useMutation } from 'convex/react';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { LANGUAGE_KEY } from '@/i18n/i18n';
import { useAppStore } from '@/lib/app-store';
import { clearLocalAuthSession } from '@/lib/auth-storage';
import { clients } from '@/lib/clients';
import { useOnline } from '@/lib/network';
import { runThen } from '@/lib/run-then';
import { logEvent } from '@/lib/safe-log';

import { type AuthSessionState, type Gate, resolveGate, sessionReach, sessionRejectedByServer } from './gate';
import { signOutDevice } from './sign-out';

/** An invite link that arrived before sign-in; accepted right after. */
export const PENDING_INVITE_KEY = 'session:pendingInvite';
/** A screen waiting for the traveller to come back from an email link (`ReturnTo`, after-sign-in.ts). */
export const RETURN_TO_KEY = 'session:returnTo';
/** Kept through a wipe: the language, and an invite meant for whoever signs in next. */
const KEPT_THROUGH_WIPE = [LANGUAGE_KEY, PENDING_INVITE_KEY];

interface CustomerSession {
  gate: Gate;
  online: boolean;
  /** Signed in, the server can be reached, and Convex holds the token: live queries run. */
  live: boolean;
  /** Signed in without a connection (or a stalled server): screens show what was saved, and say so. */
  offline: boolean;
  /** The traveller asked to sign out, and this phone is being cleared (the gate reads `loading`). */
  signingOut: boolean;
  /** Ends the session here and on the server, and deletes everything saved on this phone. */
  signOut: () => Promise<void>;
  /** Deletes saved data and the local session after the account itself was deleted. */
  forget: () => Promise<void>;
}

const SessionContext = createContext<CustomerSession | null>(null);

const NO_SESSION: AuthSessionState = { data: null, error: null, isPending: false };
const noSession = () => NO_SESSION;
/** Better Auth's session state; `clients` is fixed at start-up, so the hook choice never changes. */
const useAuthSession: () => AuthSessionState = clients ? clients.auth.useSession : noSession;

function useHasCachedSession(isAuthenticated: boolean, epoch: number) {
  const [cached, setCached] = useState<{ for: string; value: boolean } | null>(null);
  const checkFor = `${isAuthenticated}:${epoch}`;
  useEffect(() => {
    let active = true;
    const auth = Platform.OS === 'web' ? undefined : (clients?.auth as { getCookie?: () => Promise<string> } | undefined);
    (auth?.getCookie?.() ?? Promise.resolve(''))
      .then((cookie) => {
        if (active) setCached({ for: checkFor, value: Boolean(cookie) });
      })
      .catch((error: unknown) => {
        logEvent('session.cookie-read-failed', error);
        if (active) setCached({ for: checkFor, value: false });
      });
    return () => {
      active = false;
    };
  }, [checkFor]);
  return cached?.for === checkFor ? cached.value : null;
}

/** How long the gate waits for the server before opening saved trips. */
export const SERVER_STALL_MS = 8_000;

function useStalled(waiting: boolean) {
  const [stalled, setStalled] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setStalled(true), SERVER_STALL_MS);
    return () => {
      clearTimeout(timer);
      setStalled(false);
    };
  }, [waiting]);
  return waiting && stalled;
}

export function CustomerSessionProvider({ children }: { children: ReactNode }) {
  const { live } = useAppStore();
  const { isAuthenticated, isLoading } = useConvexAuth();
  const authSession = useAuthSession();
  const online = useOnline();
  const [epoch, setEpoch] = useState(0);
  const hasCachedSession = useHasCachedSession(isAuthenticated, epoch);
  const [signingOut, setSigningOut] = useState(false);
  const ensureProfile = useMutation(customerApi.ensureMyProfile.ref);
  const profileLinked = useRef(false);

  // Links the canonical identity and creates the profile once per start, as the website does.
  useEffect(() => {
    if (!isAuthenticated || profileLinked.current) return;
    profileLinked.current = true;
    ensureProfile({}).catch((error: unknown) => {
      profileLinked.current = false;
      logEvent('session.profile-link-failed', error);
    });
  }, [ensureProfile, isAuthenticated]);

  /** Clears this phone's session and saved data (and, with `revoke`, the server's session), then re-reads the cookie. */
  const clearPhone = useCallback(
    (revoke: boolean) =>
      runThen(
        () =>
          signOutDevice({
            clearSession: clearLocalAuthSession,
            revoke: async () => {
              if (revoke) await clients?.auth.signOut();
            },
            wipeData: () => live.wipe(KEPT_THROUGH_WIPE),
          }),
        () => {
          profileLinked.current = false;
          setEpoch((value) => value + 1);
        }
      ),
    [live]
  );

  const end = useCallback(
    async (revoke: boolean) => {
      setSigningOut(true);
      await runThen(() => clearPhone(revoke), () => setSigningOut(false));
    },
    [clearPhone]
  );

  const waiting = isLoading || (Boolean(hasCachedSession) && !isAuthenticated);
  const stalled = useStalled(waiting);
  const [wasSignedIn, setWasSignedIn] = useState(false);
  const gate: Gate = signingOut
    ? { kind: 'loading' }
    : resolveGate({
        hasCachedSession,
        isAuthenticated,
        isLoading,
        online,
        sessionRejected: sessionRejectedByServer(authSession),
        stalled,
        wasSignedIn,
      });
  // Remembered from the last render (React's "previous value" pattern), not from an effect.
  if (wasSignedIn !== (gate.kind === 'signedIn')) setWasSignedIn(gate.kind === 'signedIn');

  // The server says this phone's session is gone (expired, revoked on the website, account
  // deleted): its saved trips must not greet whoever signs in next.
  const rejectedWithData = gate.kind === 'signedOut' && hasCachedSession === true;
  useEffect(() => {
    if (!rejectedWithData) return;
    logEvent('session.rejected');
    // Already signed out on screen, so no "signing out" state: just clear the phone, then re-read.
    void clearPhone(false);
  }, [clearPhone, rejectedWithData]);

  return (
    <SessionContext.Provider value={{ ...sessionReach(gate, isAuthenticated), forget: () => end(false), gate, online, signingOut, signOut: () => end(true) }}>
      {children}
    </SessionContext.Provider>
  );
}

export function useCustomerSession() {
  const value = useContext(SessionContext);
  if (!value) {
    throw new Error('useCustomerSession needs CustomerSessionProvider');
  }
  return value;
}
