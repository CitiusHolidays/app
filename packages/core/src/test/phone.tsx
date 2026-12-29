import { storageAdapter } from "@better-auth/expo/client";
import { clearLocalAuthSession, sessionStorageKeys } from "@citius/data/auth-storage";
import { signOutDevice } from "@citius/data/src/session/sign-out";
import { act, render } from "@testing-library/react-native";
import { ConvexReactClient, useConvexAuth } from "convex/react";
import { useNetworkState } from "expo-network";
import type { ReactNode } from "react";
import { AppState, Platform } from "react-native";

import type { AuthClientOptions } from "../clients";
import { type BetterAuthForConvex, ConvexAuthProvider } from "../convex-auth";
import { clearWithoutRequests } from "../session-guard";

/** What the network does with a request sent now. `hang`: it is never answered, as on a dead connection. */
export type Link = "fail" | "hang" | "ok";
/** What the auth server answers once a request reaches it. */
export type Server = "down" | "ok" | "refuses";

const DAY_MS = 86_400_000;
const TS = "AAAAAAAAAAA=";
const SOCKET_MS = 50;
const SCHEME = "test";

const wire = {
  /** How long the auth server's answers take. */
  answerMs: 50,
  asked: [] as { at: number; path: string }[],
  /** Added to each Convex cookie: a real one is long enough for the cookies to be saved in pieces. */
  cookiePad: "",
  /** Whose token Convex was last given. */
  convexAs: null as string | null,
  ended: new Set<string>(),
  /** The session cookie is over a day old, so each answer renews it. */
  renewalDue: false,
  /** Who the next sign-in is for. */
  signsIn: "A" as Person,
  signIns: 0,
  /** Convex's answers, by function name ("module:function"); a function is given who is asking. */
  queries: {} as Record<string, unknown>,
  link: "ok" as Link,
  server: "ok" as Server,
  sockets: new Set<FakeSocket>(),
  /** When the auth server last gave out a Convex token. */
  tokenAt: null as number | null,
  /** Ends each request still under way, as closing the app does. */
  underWay: new Set<() => void>(),
  reads: new Set<() => void>(),
  underWayMost: 0,
};

/** Who a session belongs to. The session cookie is the person and the number of their sign-in ("A.0"). */
export type Person = "A" | "B";

function jwt(person: Person) {
  const part = (value: object) => btoa(JSON.stringify(value)).replace(/=+$/, "");
  const iat = Math.floor(Date.now() / 1000);
  return `${part({ alg: "none" })}.${part({ exp: iat + 900, iat, jti: String(wire.asked.length), sub: person })}.x`;
}

const session = (person: Person, token: string) => ({
  session: { expiresAt: new Date(Date.now() + 7 * DAY_MS).toISOString(), id: `session-${token}`, userId: `user-${person}` },
  user: { email: `${person.toLowerCase()}@example.invalid`, id: `user-${person}` },
});

/**
 * The auth server as the website runs it: it reads the session cookie, sets the Convex cookie with
 * every answer, renews the session cookie once a day (`renewalDue`), and ends a session at sign-out.
 */
function answer(path: string, cookie: string | null) {
  const reply = (body: unknown, cookies: string[] = [], status = 200) =>
    new Response(JSON.stringify(body), { headers: { "content-type": "application/json", ...(cookies.length ? { "set-cookie": cookies.join(", ") } : {}) }, status });
  if (wire.server === "down") return reply({}, [], 503);
  const signedIn = (token: string) => `better-auth.session_token=${token}; Max-Age=2592000; Path=/`;
  const signedOut = "better-auth.session_token=; Max-Age=0; Path=/";
  if (path.endsWith("/sign-in/email") || path.endsWith("/magic-link/verify")) {
    const token = `${wire.signsIn}.${++wire.signIns}`;
    // Only an email link's answer holds the session.
    const { user, ...rest } = session(wire.signsIn, token);
    return reply({ token, user, ...(path.endsWith("/verify") ? rest : {}) }, [signedIn(token), "better-auth.convex_jwt=; Max-Age=0; Path=/"]);
  }
  const token = /session_token=([AB]\.\d+)/.exec(cookie ?? "")?.[1];
  if (path.endsWith("/sign-out")) {
    if (token) wire.ended.add(token);
    return reply({ success: true }, [signedOut]);
  }
  if (!token || wire.server === "refuses" || wire.ended.has(token)) {
    return path.endsWith("/get-session") ? reply(null, token ? [signedOut] : []) : reply({ code: "UNAUTHORIZED" }, [], 401);
  }
  const person = token[0] as Person;
  const cookies = [`better-auth.convex_jwt=${person}${wire.cookiePad}; Max-Age=900; Path=/`, ...(wire.renewalDue ? [signedIn(token)] : [])];
  if (path.endsWith("/get-session")) return reply(session(person, token), cookies);
  wire.tokenAt = Date.now();
  return reply({ token: jwt(person) }, cookies);
}

function fakeFetch(input: string | URL | Request, init?: RequestInit) {
  const path = new URL(String(input)).pathname;
  const { link } = wire;
  const cookie = new Headers(init?.headers).get("cookie");
  wire.asked.push({ at: Date.now(), path });
  return new Promise<Response>((resolve, reject) => {
    const end = () => {
      wire.underWay.delete(end);
      wire.reads.delete(end);
      reject(new Error("The operation was aborted."));
    };
    wire.underWay.add(end);
    if (init?.method !== "POST") wire.reads.add(end);
    wire.underWayMost = Math.max(wire.underWayMost, wire.reads.size);
    init?.signal?.addEventListener("abort", end);
    const settle = (finish: () => void, ms: number) =>
      setTimeout(() => {
        wire.underWay.delete(end);
        wire.reads.delete(end);
        finish();
      }, ms);
    if (link === "fail") settle(() => reject(new TypeError("Network request failed")), 5);
    if (link === "ok") settle(() => resolve(answer(path, cookie)), wire.answerMs);
  });
}

const valueOf = (answer: unknown): unknown => (typeof answer === "function" ? answer(wire.convexAs) : answer);

/** The Convex server's side of the sync protocol, as far as signing in needs it. */
class FakeSocket {
  onclose: ((event: { code: number; reason: string }) => void) | null = null;
  onerror: ((event: object) => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onopen: (() => void) | null = null;
  private readonly link = wire.link;
  private open = true;
  private version = { identity: 0, querySet: 0, ts: TS };

  constructor() {
    wire.sockets.add(this);
    if (this.link === "fail") setTimeout(() => this.drop(), 5);
    if (this.link === "ok") setTimeout(() => this.open && this.onopen?.(), SOCKET_MS);
  }

  send(text: string) {
    const message = JSON.parse(text) as {
      baseVersion?: number;
      modifications?: { queryId: number; type: string; udfPath?: string }[];
      newVersion?: number;
      type: string;
      value?: string;
    };
    if (message.type === "Authenticate") wire.convexAs = message.value ? JSON.parse(atob(message.value.split(".")[1]!)).sub : null;
    const next = { ...this.version };
    if (message.type === "Authenticate") next.identity = (message.baseVersion ?? 0) + 1;
    else if (message.type === "ModifyQuerySet") next.querySet = message.newVersion ?? 0;
    else return;
    const modifications = (message.modifications ?? [])
      .filter(({ type, udfPath }) => type === "Add" && udfPath && udfPath in wire.queries)
      .map(({ queryId, udfPath }) => ({ journal: null, logLines: [], queryId, type: "QueryUpdated", value: valueOf(wire.queries[udfPath!]) }));
    const data = JSON.stringify({ endVersion: next, modifications, startVersion: this.version, type: "Transition" });
    this.version = next;
    setTimeout(() => this.open && this.onmessage?.({ data }), SOCKET_MS);
  }

  drop() {
    if (!this.open) return;
    this.close(1006);
  }

  close(code = 1000) {
    this.open = false;
    wire.sockets.delete(this);
    setTimeout(() => this.onclose?.({ code, reason: "" }), 0);
  }
}

interface NetworkState {
  isConnected: boolean;
  isInternetReachable: boolean;
}

/** The native side of expo-network: `jest.mock("expo-network/build/ExpoNetwork", …)` hands this out. */
export const mockNativeNetwork = {
  listeners: new Set<(state: NetworkState) => void>(),
  state: { isConnected: true, isInternetReachable: true } as NetworkState,
  addListener(_name: string, listener: (state: NetworkState) => void) {
    mockNativeNetwork.listeners.add(listener);
    return { remove: () => mockNativeNetwork.listeners.delete(listener) };
  },
  getNetworkStateAsync: async () => mockNativeNetwork.state,
};

const report = (isConnected: boolean, isInternetReachable: boolean) =>
  act(async () => {
    mockNativeNetwork.state = { isConnected, isInternetReachable };
    mockNativeNetwork.listeners.forEach((listener) => listener(mockNativeNetwork.state));
  });

const items = new Map<string, string>();
/** SecureStore: `jest.mock("expo-secure-store", …)` hands this out, so clearing the phone clears it. */
export const mockKeychain = {
  /** How long a read or write takes; a delete takes three times as long. */
  ms: 0,
  deleteItemAsync: async (key: string) => {
    // The slowest of the three, so that a read that starts after a delete can still find the key.
    await mockKeychain.begin();
    for (let i = 0; i < 2; i++) await mockKeychain.pause();
    items.delete(key);
  },
  /** Stops the next write of this text; what it leaves in `land` lets it through. */
  hold: null as string | null,
  /** Every call hangs from now on. */
  dead: false,
  /** Stops the next read. */
  holdRead: false,
  land: null as (() => void) | null,
  getItem: (key: string) => items.get(key) ?? null,
  getItemAsync: async (key: string) => {
    await mockKeychain.begin();
    if (mockKeychain.holdRead) {
      mockKeychain.holdRead = false;
      await new Promise<void>((resolve) => (mockKeychain.land = resolve));
    }
    return items.get(key) ?? null;
  },
  /** Hangs one call, or that one and every later one, once `after` more calls have been made. */
  stops: null as { after: number; every: boolean } | null,
  /** Lets each hanging call go on. */
  hanging: [] as (() => void)[],
  begin: () => {
    const { stops } = mockKeychain;
    if (!stops || stops.after-- > 0) return mockKeychain.pause();
    if (!stops.every) mockKeychain.stops = null;
    return new Promise<void>((resolve) => mockKeychain.hanging.push(resolve));
  },
  /** The keychain answers again: what hangs goes on, one call after the other, in any `order`. */
  revive: (order: () => number) => {
    mockKeychain.stops = null;
    const calls = mockKeychain.hanging.splice(0).map((goOn) => ({ goOn, place: order() }));
    calls.sort((a, b) => a.place - b.place).forEach(({ goOn }, turn) => setTimeout(goOn, turn * 100));
  },
  pause: () => mockKeychain.dead ? new Promise<void>(() => undefined) : (mockKeychain.ms ? new Promise<void>((resolve) => setTimeout(resolve, mockKeychain.ms)) : Promise.resolve()),
  setItem: (key: string, value: string) => void items.set(key, value),
  setItemAsync: async (key: string, value: string) => {
    await mockKeychain.begin();
    if (mockKeychain.hold && value.includes(mockKeychain.hold)) {
      mockKeychain.hold = null;
      await new Promise<void>((resolve) => (mockKeychain.land = resolve));
    }
    items.set(key, value);
  },
};

/** What an earlier run of the app left in the keychain, with A signed in. */
function fillKeychain(signedIn: boolean, sessionSaved: boolean, cookieMs: number) {
  items.clear();
  if (!signedIn) return;
  const expires = new Date(Date.now() + cookieMs).toISOString();
  items.set(`${SCHEME}_cookie`, JSON.stringify({ "better-auth.session_token": { expires, value: "A.0" } }));
  if (sessionSaved) items.set(`${SCHEME}_session_data`, JSON.stringify(session("A", "A.0")));
}

type AuthClient = BetterAuthForConvex & {
  $store: { atoms: Record<string, { get: () => unknown }> };
  signIn: { email: (input: { email: string; password: string }) => Promise<unknown> };
  signOut: () => Promise<unknown>;
};

export interface Start {
  answerMs?: number;
  children?: ReactNode;
  /** The session cookies are long, so the phone saves them in pieces. */
  longCookies?: boolean;
  /** How long the saved session cookie is still good for. */
  cookieMs?: number;
  createClient: (options: AuthClientOptions) => AuthClient;
  link: Link;
  /** How long the keychain takes over a read or write; a delete takes three times as long. */
  keychainMs?: number;
  /** The phone reports a connection when the app opens. */
  online: boolean;
  platform?: "ios" | "web";
  queries?: Record<string, unknown>;
  renewalDue?: boolean;
  server?: Server;
  /** The session answer an earlier run saved beside the cookie. */
  sessionSaved?: boolean;
  signedIn?: boolean;
}

/**
 * An app opened on a phone: the installed Better Auth and Expo client, Convex client and
 * expo-network, with only the wire, the keychain and the phone's own reports made up. Needs fake timers.
 */
export async function openPhone({
  answerMs = 50,
  children,
  cookieMs = 7 * DAY_MS,
  createClient,
  keychainMs = 0,
  link,
  longCookies = false,
  online,
  platform = "ios",
  queries = {},
  renewalDue = false,
  server = "ok",
  sessionSaved = true,
  signedIn = true,
}: Start) {
  // A test that failed may have left its phone open.
  wire.underWay.forEach((end) => end());
  Object.assign(wire, { answerMs, asked: [], convexAs: null, cookiePad: longCookies ? "x".repeat(2_500) : "", link, queries, renewalDue, server, tokenAt: null, underWayMost: 0 });
  wire.sockets.clear();
  wire.ended.clear();
  Object.assign(mockKeychain, { dead: false, hanging: [], hold: null, holdRead: false, land: null, ms: keychainMs, stops: null });
  fillKeychain(signedIn, sessionSaved, cookieMs);
  mockNativeNetwork.listeners.clear();
  mockNativeNetwork.state = { isConnected: online, isInternetReachable: online };
  // Better Auth keeps one of each per process, so a new "process" starts them again.
  Object.assign((globalThis as Record<symbol, object>)[Symbol.for("better-auth:online-manager")] ?? {}, { isOnline: true });
  Object.assign((globalThis as Record<symbol, object>)[Symbol.for("better-auth:focus-manager")] ?? {}, { isFocused: undefined });
  const appState: ((state: string) => void)[] = [];
  const spy = jest.spyOn(AppState, "addEventListener").mockImplementation((_type, listener) => {
    appState.push(listener as (state: string) => void);
    return { remove: () => void appState.splice(appState.indexOf(listener as (state: string) => void), 1) } as ReturnType<typeof AppState.addEventListener>;
  });
  const realFetch = globalThis.fetch;
  globalThis.fetch = fakeFetch as typeof fetch;
  jest.replaceProperty(Platform, "OS", platform);
  const auth = createClient({ baseURL: "https://auth.invalid", platform, scheme: SCHEME, storage: { ...mockKeychain } });
  const convex = new ConvexReactClient("https://convex.invalid", {
    expectAuth: true,
    logger: false,
    unsavedChangesWarning: false,
    webSocketConstructor: FakeSocket as unknown as typeof WebSocket,
  });

  let signedInNow = false;
  function Probe() {
    signedInNow = useConvexAuth().isAuthenticated;
    return null;
  }
  function App() {
    const state = useNetworkState();
    return (
      <ConvexAuthProvider authClient={auth} client={convex} online={state.isConnected !== false && state.isInternetReachable !== false}>
        <Probe />
        {children}
      </ConvexAuthProvider>
    );
  }
  const screen = await render(<App />);

  // Read as the app's next start would, pieces and all.
  const kept = (name: string) => storageAdapter({ ...mockKeychain }).getItem(`${SCHEME}_${name}`);
  const cookieOf = () => {
    const held = JSON.parse(kept("cookie") || "{}") as Record<string, { expires: string; value: string } | undefined>;
    const cookie = held["better-auth.session_token"];
    return cookie && new Date(cookie.expires).getTime() > Date.now() ? cookie.value[0]! : null;
  };

  const phone = {
    answerMs: (next: number) => void (wire.answerMs = next),
    asked: (path?: string) => wire.asked.filter((request) => !path || request.path.endsWith(path)),
    background: () => act(async () => [...appState].forEach((listener) => listener("background"))),
    /** Clears the session as both apps do, without telling the server: after a refusal or a deleted account. */
    clear: () => clearLocalAuthSession(auth, sessionStorageKeys(SCHEME), clearWithoutRequests),
    close: async () => {
      await screen.unmount();
      wire.underWay.forEach((end) => end());
      await phone.wait(2_000);
      void convex.close();
      await phone.wait(1_000);
      spy.mockRestore();
      globalThis.fetch = realFetch;
    },
    foreground: () => act(async () => [...appState].forEach((listener) => listener("active"))),
    /** What happens to requests from now on; open Convex sockets close with a lost connection. */
    link: (next: Link) => {
      wire.link = next;
      if (next === "fail") wire.sockets.forEach((socket) => socket.drop());
    },
    report,
    /** Whose session the phone holds, in the keychain and in memory, and whom Convex knows it as. */
    people: () => ({
      convex: signedInNow ? wire.convexAs : null,
      cookie: cookieOf(),
      saved: (JSON.parse(kept("session_data") || "null") as { user?: { id: string } } | null)?.user?.id.slice(-1) ?? null,
      session: (phone.session().data as { user?: { id: string } } | null)?.user?.id.slice(-1) ?? null,
    }),
    /** Whoever signs in from now on. */
    nextToSignIn: (person: Person) => void (wire.signsIn = person),
    signIn: (person: Person) => {
      wire.signsIn = person;
      return auth.signIn.email({ email: `${person.toLowerCase()}@example.invalid`, password: "synthetic" });
    },
    /** Opens the email link of `person`; Citius's client only. */
    openLink: (person: Person) => {
      wire.signsIn = person;
      return (auth as unknown as { magicLink: { verify: (input: { query: { token: string } }) => Promise<unknown> } }).magicLink.verify({ query: { token: "synthetic" } });
    },
    /** Signs out as both apps do; it can take 5 s, when the server does not answer. */
    signOut: () =>
      signOutDevice({
        clearSession: phone.clear,
        log: () => undefined,
        revoke: () => auth.signOut(),
        wipeData: async () => undefined,
      }),
    renewalDue: (due: boolean) => void (wire.renewalDue = due),
    server: (next: Server) => void (wire.server = next),
    /** Better Auth's session state, as the gates read it. */
    session: () => auth.$store.atoms.session!.get() as { data: unknown; error: { status?: number } | null; isPending: boolean },
    signedIn: () => signedInNow,
    tokenAt: () => wire.tokenAt,
    /** The most session and token requests at any one time. */
    underWayMost: () => wire.underWayMost,
    wait: async (ms: number) => {
      // In steps, so React renders between timers as it does on a phone.
      for (let left = ms; left > 0; left -= 250) await act(async () => void (await jest.advanceTimersByTimeAsync(Math.min(left, 250))));
    },
  };
  return phone;
}
