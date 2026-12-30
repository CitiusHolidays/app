import { customerApi } from '@citius/backend/customer';
import { dropAuthRequests } from '@citius/core/session-guard';
import { type AuthSessionState, type LiveStore, readCached, runThen, SERVER_STALL_MS, sessionRejectedByServer, signOutDevice } from '@citius/data';
import { useConvexAuth, useMutation } from 'convex/react';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';

import { deleteAllPhotos } from '@/features/feedback/photo-files';
import { deleteSavedMaps, finishWipe, wipeDue } from '@/features/map/saved-map';
import { dropConsentChoices } from '@/features/trips/consent-send';
import { useAppStore, useStoredValue } from '@/lib/app-store';
import { clearLocalAuthSession } from '@/lib/auth-storage';
import { clients } from '@/lib/clients';
import { useOnline } from '@/lib/network';
import { logEvent } from '@/lib/safe-log';
import { LANGUAGE_KEY, PENDING_INVITE_KEY, SAVED_FOR_KEY, TRIPS_KEY } from '@/lib/store-keys';
import { hasStoredSession, lastKnownStoredSession } from '@/lib/stored-session';

import { type Gate, resolveGate, sessionReach } from './gate';

export { PENDING_INVITE_KEY, RETURN_TO_KEY } from '@/lib/store-keys';

/** Kept through a wipe: the language, and an invite meant for whoever signs in next. */
const KEPT_THROUGH_WIPE = [LANGUAGE_KEY, PENDING_INVITE_KEY];

/**
 * Deletes what this phone saved for the traveller. The photos go last: until the store is wiped, one
 * just chosen could still be kept. So do the saved maps, as they say where the traveller goes. Neither ever throws.
 */
function wipeSaved(live: LiveStore) {
  // Written on the phone before the trips go: without them, a wipe cut short would leave no sign that maps are still here.
  wipeDue();
  return runThen(() => live.wipe(KEPT_THROUGH_WIPE), deleteAllFiles);
}
function deleteAllFiles() {
  deleteAllPhotos();
  deleteSavedMaps();
}

// Maps a sign-out could not finish deleting go before any screen can draw or save one.
finishWipe();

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
/** The id of whoever Better Auth says is signed in. */
const personOf = ({ data }: AuthSessionState) => (data as { user?: { id?: string } } | null)?.user?.id ?? null;
/** Better Auth's session state; `clients` is fixed at start-up, so the hook choice never changes. */
const useAuthSession: () => AuthSessionState = clients ? clients.auth.useSession : noSession;

/**
 * Whether the phone holds a session cookie, read again whenever Convex's sign-in changes or the
 * phone is cleared. The first answer comes from the read made while the app started
 * (`readStoredSessionAtBoot`), so a cold start knows it on its first render.
 */
function useHasCachedSession(isAuthenticated: boolean, epoch: number) {
  const checkFor = `${isAuthenticated}:${epoch}`;
  const [cached, setCached] = useState<{ for: string; value: boolean } | null>(() => {
    const last = lastKnownStoredSession();
    return last === null ? null : { for: checkFor, value: last };
  });
  const known = cached?.for === checkFor;
  useEffect(() => {
    if (known) return;
    let active = true;
    void hasStoredSession().then((value) => {
      if (active) setCached({ for: checkFor, value });
    });
    return () => {
      active = false;
    };
  }, [checkFor, known]);
  return cached && known ? cached.value : null;
}

/** How long the gate waits for the server before opening saved trips. */
export { SERVER_STALL_MS };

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
  // Read before the first render (BOOT_KEYS), so a returning traveller opens on them at once.
  const [savedTrips] = useStoredValue<unknown>(TRIPS_KEY, null);
  const [savedFor, setSavedFor] = useStoredValue<string | null>(SAVED_FOR_KEY, null);
  const [endingSession, setSigningOut] = useState(false);
  const person = personOf(authSession);
  // Someone signed in over someone else (an email link opened while signed in): what the phone saved
  // is not theirs. It goes as at a sign-out, behind the loading screen.
  const someoneElse = person !== null && savedFor !== null && person !== savedFor;
  useEffect(() => {
    if (someoneElse) void wipeSaved(live).catch((error: unknown) => logEvent('session.other-person-wipe-failed', error));
    else if (person !== null && savedFor === null) void setSavedFor(person);
  }, [live, person, savedFor, setSavedFor, someoneElse]);
  const signingOut = endingSession || someoneElse;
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
            log: logEvent,
            revoke: async () => {
              if (revoke) await clients?.auth.signOut();
            },
            wipeData: () => wipeSaved(live),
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
        hasSavedTrips: readCached(savedTrips) !== null,
        isAuthenticated,
        isLoading,
        online,
        sessionRejected: sessionRejectedByServer(authSession),
        stalled,
        wasSignedIn,
      });
  // Remembered from the last render (React's "previous value" pattern), not from an effect.
  if (wasSignedIn !== (gate.kind === 'signedIn')) setWasSignedIn(gate.kind === 'signedIn');

  // A consent choice goes out as the parent who made it, or not at all.
  useEffect(() => {
    if (gate.kind !== 'signedIn') dropConsentChoices();
  }, [gate.kind]);

  // Signed out on screen, but the phone still holds a session's data: the server said the session
  // is gone (expired, revoked on the website, account deleted), or its cookie expired on the phone
  // without a wipe (the stored-cookie read skips expired cookies). Either way, those saved trips
  // must not greet whoever signs in next.
  const leftover: 'rejected' | 'leftover-data' | null =
    gate.kind !== 'signedOut' ? null : hasCachedSession === true ? 'rejected' : savedTrips === null ? null : 'leftover-data';
  useEffect(() => {
    if (!leftover) return;
    logEvent(`session.${leftover}`);
    // Already signed out on screen, so no "signing out" state. A rejected session's cookie is
    // cleared and read again; an expired one already reads as none, so only the data goes.
    if (leftover === 'rejected') void clearPhone(false);
    else void wipeSaved(live).catch((error: unknown) => logEvent('session.leftover-wipe-failed', error));
  }, [clearPhone, leftover, live]);

  // A request still carrying a cookie that has since run out could renew it.
  const cookieGone = gate.kind === 'signedOut' && hasCachedSession === false;
  useEffect(() => {
    if (cookieGone) void dropAuthRequests();
  }, [cookieGone]);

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
