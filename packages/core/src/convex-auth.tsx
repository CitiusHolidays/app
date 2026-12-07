import { ConvexProviderWithAuth, type ConvexReactClient } from "convex/react";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useReducer, useRef } from "react";

import { initialTokenRetry, tokenRetry, tokenRetryDelay } from "./token-retry";

/** The parts of a Better Auth client (with the Convex plugin) that Convex's auth needs. */
export interface BetterAuthForConvex {
  convex: {
    token: (options: { fetchOptions: { throw: false } }) => Promise<{ data?: { token?: string | null } | null; error?: unknown }>;
  };
  useSession: () => { data: { session?: { id: string } | null } | null | undefined; isPending: boolean };
}

export interface ConvexAuthState {
  fetchAccessToken: (args?: { forceRefreshToken?: boolean }) => Promise<string | null>;
  isAuthenticated: boolean;
  isLoading: boolean;
}

/** A 401 or 403: the server refused this session. Asking again would get the same answer. */
function refusedByServer(error: unknown) {
  const status = typeof error === "object" && error !== null && "status" in error ? error.status : undefined;
  return status === 401 || status === 403;
}

/**
 * Convex auth from Better Auth, adapted from `@convex-dev/better-auth/react`'s
 * `useAuthFromBetterAuth` (0.13), with one change: a token request that fails for want of a
 * connection is asked again. The library builds a new `fetchAccessToken` (which makes Convex ask
 * for a token) only when the session id changes. A phone opened offline keeps its session id, so
 * once the first request failed Convex stayed signed out for the life of the app, and queries ran
 * anonymously. Here `fetchAccessToken` also changes with a retry key, bumped when the phone comes
 * back online, when the auth server answers again, and on a short backoff while online.
 *
 * Tokens stay cached per session, as in the library, so a token is never reused for another one.
 */
export function useConvexAuthFromBetterAuth(authClient: BetterAuthForConvex, online: boolean): ConvexAuthState {
  const { data: session, isPending } = authClient.useSession();
  const isAuthenticated = Boolean(session?.session);
  const sessionId = session?.session?.id;
  const [retry, dispatch] = useReducer(tokenRetry, undefined, () => initialTokenRetry(online, session));
  // Remembered from the last render (React's "previous value" pattern), not from an effect.
  if (retry.online !== online) dispatch({ online, type: "online" });
  if (retry.session !== session) dispatch({ session, type: "session" });

  const cachedTokenRef = useRef<{ sessionId: string | undefined; token: string } | null>(null);
  const pendingTokenRef = useRef<{ promise: Promise<string | null>; sessionId: string | undefined } | null>(null);
  const { attempt } = retry;

  const fetchAccessToken = useCallback(
    async ({ forceRefreshToken = false }: { forceRefreshToken?: boolean } = {}) => {
      if (!forceRefreshToken) {
        // Prefer an in-flight request, which may be refreshing a rejected token, over the cache.
        const pending = pendingTokenRef.current;
        if (pending && pending.sessionId === sessionId) {
          return pending.promise;
        }
        const cached = cachedTokenRef.current;
        if (cached && cached.sessionId === sessionId) {
          return cached.token;
        }
      }
      const promise: Promise<string | null> = authClient.convex
        .token({ fetchOptions: { throw: false } })
        .then(({ data, error }) => ({ retry: Boolean(error) && !refusedByServer(error), token: data?.token || null }))
        .catch(() => ({ retry: true, token: null }))
        .then((answer) => {
          if (pendingTokenRef.current?.promise === promise) {
            pendingTokenRef.current = null;
          }
          if (answer.token) {
            cachedTokenRef.current = { sessionId, token: answer.token };
            dispatch({ type: "tokenReceived" });
          } else {
            if (cachedTokenRef.current?.sessionId === sessionId) {
              cachedTokenRef.current = null;
            }
            if (answer.retry) {
              dispatch({ attempt, sessionId, type: "tokenFailed" });
            }
          }
          return answer.token;
        });
      pendingTokenRef.current = { promise, sessionId };
      return promise;
    },
    // A new fetchAccessToken makes Convex call setAuth() and ask for a token: when the session
    // changes, and for each retry.
    [attempt, authClient, sessionId]
  );

  const delay = tokenRetryDelay(retry, sessionId, isAuthenticated);
  useEffect(() => {
    if (delay === null) return;
    const timer = setTimeout(() => dispatch({ type: "retry" }), delay);
    return () => clearTimeout(timer);
  }, [attempt, delay]);

  return useMemo(
    () => ({ fetchAccessToken, isAuthenticated, isLoading: isPending && !isAuthenticated }),
    [fetchAccessToken, isAuthenticated, isPending]
  );
}

interface AuthInputs {
  authClient: BetterAuthForConvex;
  online: boolean;
}

const AuthInputsContext = createContext<AuthInputs | null>(null);

/** The `useAuth` Convex calls; it takes no arguments, so it reads them from context. */
function useAuthFromContext() {
  const inputs = useContext(AuthInputsContext);
  if (!inputs) {
    throw new Error("useAuthFromContext needs ConvexAuthProvider");
  }
  return useConvexAuthFromBetterAuth(inputs.authClient, inputs.online);
}

/**
 * Convex signed in with Better Auth, in place of the library's `ConvexBetterAuthProvider`: the
 * same token handling, but Convex signs in again after the phone reconnects (see
 * `useConvexAuthFromBetterAuth`). `online` is the phone's connection (expo-network).
 */
export function ConvexAuthProvider({
  authClient,
  children,
  client,
  online,
}: {
  authClient: BetterAuthForConvex;
  children: ReactNode;
  client: ConvexReactClient;
  online: boolean;
}) {
  const inputs = useMemo(() => ({ authClient, online }), [authClient, online]);
  return (
    <AuthInputsContext.Provider value={inputs}>
      <ConvexProviderWithAuth client={client} useAuth={useAuthFromContext}>
        {children}
      </ConvexProviderWithAuth>
    </AuthInputsContext.Provider>
  );
}
