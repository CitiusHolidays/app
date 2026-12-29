import { act, render, renderHook } from "@testing-library/react-native";
import { type ConvexReactClient, useConvexAuth } from "convex/react";
import { useState } from "react";

import { type BetterAuthForConvex, ConvexAuthProvider, useConvexAuthFromBetterAuth } from "./convex-auth";
import { RETRY_DELAYS_MS } from "./token-retry";

type TokenAnswer = Awaited<ReturnType<BetterAuthForConvex["convex"]["token"]>>;

/** What `fetch` throws with no connection. */
const NO_CONNECTION = new TypeError("Network request failed");

const SIGNED_IN = { data: { session: { id: "session-1" } }, isPending: false };

/** A Better Auth client whose session is signed in, answering token requests in order. */
function fakeAuthClient(answers: (TokenAnswer | Error)[]) {
  const token = jest.fn(async () => {
    const next = answers.shift();
    if (!next) throw new Error("no more token answers");
    if (next instanceof Error) throw next;
    return next;
  });
  const authClient: BetterAuthForConvex = { convex: { token }, useSession: () => SIGNED_IN };
  return { authClient, token };
}

async function wait(ms: number) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
}

describe("useConvexAuthFromBetterAuth", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("asks for a token again once the phone is back online, after a launch without a connection", async () => {
    const { authClient, token } = fakeAuthClient([NO_CONNECTION, { data: { token: "jwt-1" } }]);
    const { rerender, result } = await renderHook(({ online }: { online: boolean }) => useConvexAuthFromBetterAuth(authClient, online), {
      initialProps: { online: false },
    });
    expect(result.current.isAuthenticated).toBe(true);
    const offlineFetch = result.current.fetchAccessToken;
    await act(async () => {
      expect(await offlineFetch()).toBeNull();
    });

    // Offline, nothing is asked again, however long the phone waits.
    await wait(5 * 60_000);
    expect(result.current.fetchAccessToken).toBe(offlineFetch);

    await rerender({ online: true });
    await wait(RETRY_DELAYS_MS[0]);
    // A new function is what makes Convex call setAuth() and ask again.
    expect(result.current.fetchAccessToken).not.toBe(offlineFetch);
    await act(async () => {
      expect(await result.current.fetchAccessToken()).toBe("jwt-1");
    });
    expect(token).toHaveBeenCalledTimes(2);
  });

  it("retries a token request that failed while online, as a dropped 3G request does", async () => {
    const { authClient } = fakeAuthClient([{ data: null, error: { status: 502 } }, { data: { token: "jwt-1" } }]);
    const { result } = await renderHook(() => useConvexAuthFromBetterAuth(authClient, true));
    const first = result.current.fetchAccessToken;
    await act(async () => {
      expect(await first()).toBeNull();
    });
    await wait(RETRY_DELAYS_MS[0]);
    expect(result.current.fetchAccessToken).not.toBe(first);
    await act(async () => {
      expect(await result.current.fetchAccessToken()).toBe("jwt-1");
    });
  });

  it("does not ask again when the server refuses the session", async () => {
    const { authClient, token } = fakeAuthClient([{ data: null, error: { status: 401 } }]);
    const { result } = await renderHook(() => useConvexAuthFromBetterAuth(authClient, true));
    const first = result.current.fetchAccessToken;
    await act(async () => {
      expect(await first()).toBeNull();
    });
    await wait(5 * 60_000);
    expect(result.current.fetchAccessToken).toBe(first);
    expect(token).toHaveBeenCalledTimes(1);
  });

  it("keeps the library's per-session token cache", async () => {
    const { authClient, token } = fakeAuthClient([{ data: { token: "jwt-1" } }, { data: { token: "jwt-2" } }]);
    const { result } = await renderHook(() => useConvexAuthFromBetterAuth(authClient, true));
    await act(async () => {
      expect(await result.current.fetchAccessToken()).toBe("jwt-1");
      expect(await result.current.fetchAccessToken()).toBe("jwt-1");
      expect(await result.current.fetchAccessToken({ forceRefreshToken: true })).toBe("jwt-2");
    });
    expect(token).toHaveBeenCalledTimes(2);
  });
});

describe("asking for the session again", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("is not a first load, so an Offline notice stays up while a retry is on its way", async () => {
    let show: (next: Partial<ReturnType<BetterAuthForConvex["useSession"]>>) => void = () => undefined;
    // As Better Auth does it: with no session yet, a new request reads as pending again.
    const refetch = jest.fn(async () => show({ error: null, isPending: true }));
    const authClient: BetterAuthForConvex = {
      convex: { token: jest.fn(async () => ({ data: { token: "jwt-1" } })) },
      getCookie: async () => "better-auth.session_token=synthetic",
      useSession: () => {
        const [state, setState] = useState<ReturnType<BetterAuthForConvex["useSession"]>>({ data: null, error: null, isPending: true, refetch });
        show = (next) => setState((last) => ({ ...last, ...next }));
        return state;
      },
    };
    const { result } = await renderHook(() => useConvexAuthFromBetterAuth(authClient, true));
    expect(result.current.isLoading).toBe(true);
    await act(async () => show({ error: NO_CONNECTION, isPending: false }));
    expect(result.current.isLoading).toBe(false);
    await wait(RETRY_DELAYS_MS[0]);
    expect(refetch).toHaveBeenCalledTimes(1);
    expect(result.current.isLoading).toBe(false);
    await act(async () => show({ data: SIGNED_IN.data, isPending: false }));
    expect(result.current).toMatchObject({ isAuthenticated: true, isLoading: false });
  });

  it("goes on after the keychain refused to be read once", async () => {
    const refetch = jest.fn(async () => undefined);
    const failed = { data: null, error: NO_CONNECTION, isPending: false, refetch };
    const getCookie = jest.fn(async () => "better-auth.session_token=synthetic").mockRejectedValueOnce(new Error("keychain locked"));
    const authClient: BetterAuthForConvex = { convex: { token: jest.fn() }, getCookie, useSession: () => failed };
    await renderHook(() => useConvexAuthFromBetterAuth(authClient, true));
    await wait(RETRY_DELAYS_MS[0]);
    expect(refetch).not.toHaveBeenCalled();
    await wait(RETRY_DELAYS_MS[1]);
    expect(refetch).toHaveBeenCalledTimes(1);
  });
});

describe("ConvexAuthProvider", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("signs Convex in again after the phone reconnects", async () => {
    const { authClient } = fakeAuthClient([NO_CONNECTION, NO_CONNECTION, { data: { token: "jwt-1" } }]);
    // Convex's client asks for a token on each setAuth() and reports whether it got one.
    const setAuth = jest.fn((fetchToken: (args: { forceRefreshToken: boolean }) => Promise<string | null>, onChange: (ok: boolean) => void) => {
      void fetchToken({ forceRefreshToken: false }).then((value) => onChange(Boolean(value)));
    });
    const convex = { clearAuth: jest.fn(), setAuth } as unknown as ConvexReactClient;
    const seen: boolean[] = [];
    function Probe() {
      const { isAuthenticated, isLoading } = useConvexAuth();
      if (!isLoading) seen.push(isAuthenticated);
      return null;
    }
    const app = (online: boolean) => (
      <ConvexAuthProvider authClient={authClient} client={convex} online={online}>
        <Probe />
      </ConvexAuthProvider>
    );

    const screen = await render(app(false));
    await wait(0);
    expect(seen.at(-1)).toBe(false);
    await wait(60_000);
    expect(setAuth).toHaveBeenCalledTimes(1);

    // Back online, but the first request after the switch still fails: it backs off and asks again.
    await screen.rerender(app(true));
    await wait(RETRY_DELAYS_MS[0]);
    expect(setAuth).toHaveBeenCalledTimes(2);
    expect(seen.at(-1)).toBe(false);
    await wait(RETRY_DELAYS_MS[1]);
    expect(setAuth).toHaveBeenCalledTimes(3);
    expect(seen.at(-1)).toBe(true);
  });
});
