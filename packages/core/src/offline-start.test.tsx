import { createAppAuthClient, createCustomerAuthClient } from "./clients";
import { type Link, mockKeychain, mockNativeNetwork, openPhone, type Person } from "./test/phone";

jest.mock("expo-network/build/ExpoNetwork", () => ({
  __esModule: true,
  get default() {
    return mockNativeNetwork;
  },
}));
jest.mock("expo-linking", () => ({ createURL: (path: string) => `test://${path}` }));

jest.mock("expo-secure-store", () => ({
  deleteItemAsync: (key: string) => mockKeychain.deleteItemAsync(key),
  getItemAsync: (key: string) => mockKeychain.getItemAsync(key),
}));

type Phone = Awaited<ReturnType<typeof openPhone>>;

const APPS = [
  ["Citius", createCustomerAuthClient],
  ["Citius Connect", createAppAuthClient],
] as const;
const createClient = createCustomerAuthClient;
const MINUTE_MS = 60_000;
/** Convex gives up on a dead socket after 60 s, then waits up to 24 s before the next one. */
const LIVE_WITHIN_MS = 90_000;
/** A request on its way when the network returns, the first retry, and quick answers. */
const TOKEN_WITHIN_MS = 23_000;
/** Answer times of a working network: quick, around the first wait for an answer (20 s), and far over it. */
const ANSWERS_MS = [50, 5_000, 19_000, 20_000, 21_000, 40_000, 60_000] as const;

/** What signs a phone out: the server's own word that there is no session. */
function rejected(phone: Phone) {
  const { data, error, isPending } = phone.session();
  return !isPending && !data && (!error || error.status === 401 || error.status === 403);
}

async function comeBack(phone: Phone) {
  phone.link("ok");
  await phone.report(true, true);
}

/** Mulberry32: the same orders on every run. */
function random(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe.each(APPS)("%s opened without network", (_name, create) => {
  it("is not held up by a token request that is never answered", async () => {
    const phone = await openPhone({ createClient: create, link: "fail", online: false });
    await phone.wait(20_000);
    phone.link("hang");
    await phone.report(true, true);
    await phone.wait(5_000);
    phone.link("ok");
    await phone.wait(LIVE_WITHIN_MS);
    expect(phone.signedIn()).toBe(true);
    await phone.close();
  });

  it("asks for the session again when the phone holds a cookie but no saved session", async () => {
    const phone = await openPhone({ createClient: create, link: "fail", online: false, sessionSaved: false });
    await phone.wait(20_000);
    expect(rejected(phone)).toBe(false);
    await comeBack(phone);
    await phone.wait(LIVE_WITHIN_MS);
    expect(phone.signedIn()).toBe(true);
    await phone.close();
  });
});

describe("a slow network", () => {
  /** How long until the phone is live, to the second. */
  async function liveAfter(phone: Phone) {
    const start = Date.now();
    while (!phone.signedIn() && Date.now() - start < 5 * MINUTE_MS) await phone.wait(1_000);
    return Date.now() - start;
  }

  it.each(ANSWERS_MS)("signs in as soon as the answers are in, each taking %i ms", async (answerMs) => {
    const saved = await openPhone({ answerMs, createClient, link: "ok", online: true });
    expect(await liveAfter(saved)).toBeLessThanOrEqual(answerMs + 3_000);
    await saved.close();
    // First the session, then the token.
    const unsaved = await openPhone({ answerMs, createClient, link: "ok", online: true, sessionSaved: false });
    expect(await liveAfter(unsaved)).toBeLessThanOrEqual(2 * answerMs + 3_000);
    expect(unsaved.underWayMost()).toBeLessThanOrEqual(4);
    await unsaved.close();
  });

  it.each(ANSWERS_MS)("stays live through token refreshes that take %i ms", async (answerMs) => {
    const phone = await openPhone({ createClient, link: "ok", online: true });
    await phone.wait(5_000);
    phone.answerMs(answerMs);
    const refreshed = phone.asked("/convex/token").length;
    for (let minute = 0; minute < 30; minute++) {
      await phone.wait(MINUTE_MS);
      expect(phone.signedIn()).toBe(true);
    }
    expect(phone.asked("/convex/token").length).toBeGreaterThan(refreshed);
    await phone.close();
  });
});

describe("the web preview", () => {
  it("asks the server for the session alone, never for a cookie", async () => {
    const phone = await openPhone({ createClient, link: "ok", online: true, platform: "web", server: "down", signedIn: false });
    await phone.wait(2 * MINUTE_MS);
    expect(phone.asked().map(({ path }) => path)).toEqual(["/api/auth/get-session"]);
    await phone.close();
  });
});

describe("the auth server's answers", () => {
  it("signs in when a server that was down for ten minutes answers, asking at most four times a minute meanwhile", async () => {
    const phone = await openPhone({ createClient, link: "fail", online: false });
    await phone.wait(20_000);
    phone.server("down");
    await comeBack(phone);
    await phone.wait(5 * MINUTE_MS);
    const before = phone.asked().length;
    await phone.wait(5 * MINUTE_MS);
    expect(phone.asked().length - before).toBeLessThanOrEqual(20);
    expect(rejected(phone)).toBe(false);
    phone.server("ok");
    await phone.wait(LIVE_WITHIN_MS);
    expect(phone.signedIn()).toBe(true);
    await phone.close();
  });

  it("asks for nothing while the phone reports no connection", async () => {
    const phone = await openPhone({ createClient, link: "fail", online: false });
    await phone.wait(MINUTE_MS);
    const before = phone.asked().length;
    await phone.wait(10 * MINUTE_MS);
    expect(phone.asked()).toHaveLength(before);
    await phone.close();
  });

  it("learns that the session ended while the phone was offline, and stops asking", async () => {
    const phone = await openPhone({ createClient, link: "fail", online: false });
    await phone.wait(20_000);
    phone.server("refuses");
    await comeBack(phone);
    await phone.wait(5_000);
    expect(rejected(phone)).toBe(true);
    const before = phone.asked().length;
    await phone.wait(10 * MINUTE_MS);
    expect(phone.asked()).toHaveLength(before);
    await phone.close();
  });

  it.each(["fail", "hang"] as const)("leaves a phone nobody is signed in on alone (first request: %s)", async (link) => {
    const phone = await openPhone({ createClient, link, online: false, signedIn: false });
    await phone.wait(20_000);
    phone.server("down");
    await comeBack(phone);
    await phone.wait(10 * MINUTE_MS);
    expect(phone.asked()).toHaveLength(1);
    await phone.close();
  });
});

const NOBODY = { convex: null, cookie: null, saved: null, session: null };
const holds = (person: Person) => ({ convex: person, cookie: person, saved: person, session: person });

describe.each(APPS)("signing out of %s", (_name, create) => {
  const WAYS = [true, false].flatMap((renewalDue) =>
    (
      [
        ["requests hang", { link: "hang" }, true],
        ["requests hang, and airplane mode is on", { link: "hang" }, false],
        ["the first answers take 30 s", { answerMs: 30_000, link: "ok" }, true],
      ] as const
    ).flatMap(([what, network, online]) => ([null, "B"] as const).map((next) => ({ network, next, online, renewalDue, what })))
  );

  it.each(WAYS)("holds while $what (renewal due: $renewalDue, then signs in: $next)", async ({ network, next, online, renewalDue }) => {
    const phone = await openPhone({ createClient: create, ...network, online: true, renewalDue });
    await phone.wait(10_000);
    if (!online) await phone.report(false, false);
    // The server never hears of the sign-out, so A's session lives on there. Older requests go on.
    phone.link("hang");
    void phone.signOut();
    await phone.wait(6_000);
    expect(phone.people()).toEqual(NOBODY);
    phone.link("ok");
    phone.answerMs(50);
    if (!online) await phone.report(true, true);
    if (next) void phone.signIn(next);
    await phone.wait(1_000);
    for (let second = 0; second < 180; second++) {
      await phone.wait(1_000);
      if (!next) expect(phone.people()).toEqual(NOBODY);
      else expect(phone.people()).toMatchObject({ cookie: next, session: next });
    }
    expect(phone.people()).toEqual(next ? holds(next) : NOBODY);
    await phone.close();
  });

  /** Signs A out after 1 s, on a keychain that takes 20 ms a call; the server never hears of it, so clearing starts at about 6 s. */
  async function clearSlowly(answerMs: number) {
    const phone = await openPhone({ answerMs, createClient: create, keychainMs: 20, link: "ok", online: true, renewalDue: true });
    await phone.wait(1_000);
    phone.link("hang");
    void phone.signOut();
    return phone;
  }
  const EVERY_10_MS = Array.from({ length: 80 }, (_, step) => 5_800 + step * 10);

  it("keeps nothing of an older request, whatever moment of the clearing its answer comes at", async () => {
    const kept: number[] = [];
    for (const moment of EVERY_10_MS) {
      const phone = await clearSlowly(moment);
      await phone.wait(7_000);
      if (JSON.stringify(phone.people()) !== JSON.stringify(NOBODY)) kept.push(moment);
      await phone.close();
    }
    expect(kept).toEqual([]);
  }, 30_000);

  it("keeps nothing of a request made during the clearing, whatever the moment", async () => {
    const kept: number[] = [];
    // With the account deleted or the session refused, the cookie is there until its key goes.
    for (let moment = 0; moment <= 400; moment += 10) {
      const phone = await openPhone({ answerMs: 60_000, createClient: create, keychainMs: 20, link: "ok", online: true, renewalDue: true });
      await phone.wait(1_000);
      phone.answerMs(10);
      void phone.clear();
      await phone.wait(moment);
      await phone.foreground();
      await phone.wait(3_000);
      if (JSON.stringify(phone.people()) !== JSON.stringify(NOBODY)) kept.push(moment);
      await phone.close();
    }
    expect(kept).toEqual([]);
  }, 30_000);
});

it("drops the first person's requests when someone else signs in over them, as an email link does", async () => {
  const phone = await openPhone({ createClient, link: "hang", online: true, renewalDue: true });
  await phone.wait(10_000);
  phone.link("ok");
  void phone.signIn("B");
  await phone.wait(LIVE_WITHIN_MS);
  expect(phone.people()).toEqual(holds("B"));
  await phone.close();
});

/** Signs B in and says when the phone holds B alone, or null after 100 s. */
async function secondsToB(phone: Phone) {
  void phone.signIn("B");
  for (let second = 1; second <= 100; second++) {
    await phone.wait(1_000);
    if (JSON.stringify(phone.people()) === JSON.stringify(holds("B"))) return second;
  }
  return null;
}

it.each([20, 50, 100, 200])("ends as the person who signs in over a live session, whatever the moment (keychain: %i ms a call)", async (keychainMs) => {
  const wrong: number[] = [];
  let slowest = 0;
  for (let moment = 0; moment <= 1_800; moment += 60) {
    const phone = await openPhone({ createClient, keychainMs, link: "ok", online: true, renewalDue: true });
    await phone.wait(moment);
    const seconds = await secondsToB(phone);
    slowest = Math.max(slowest, seconds ?? 0);
    await phone.wait(30_000);
    if (!seconds || JSON.stringify(phone.people()) !== JSON.stringify(holds("B"))) wrong.push(moment);
    await phone.close();
  }
  expect(wrong).toEqual([]);
  expect(slowest).toBeLessThanOrEqual(keychainMs < 100 ? 3 : 6);
}, 30_000);

it("signs out, and stays signed out, though the keychain answers nothing at all", async () => {
  const phone = await openPhone({ createClient, link: "ok", online: true, renewalDue: true });
  await phone.wait(5_000);
  mockKeychain.dead = true;
  let ended = false;
  void phone.signOut().then(() => (ended = true));
  await phone.wait(30_000);
  expect(ended).toBe(true);
  await phone.wait(5 * MINUTE_MS);
  // Only what the keychain itself still holds is left; this run of the app no longer reads it.
  expect(phone.people()).toMatchObject({ convex: null, session: null });
  await phone.close();
});

describe("a keychain call that never ends", () => {
  /** A phone whose keychain is stuck on an answer for A: on reading the cookie, or on writing it or the session. */
  async function stuck(on: "read" | "session" | "write") {
    const phone = await openPhone({ answerMs: 3_000, createClient, link: "ok", online: true, renewalDue: true });
    await phone.wait(2_750);
    if (on === "read") mockKeychain.holdRead = true;
    else mockKeychain.hold = on === "write" ? "session_token" : "user-A";
    await phone.wait(500);
    expect(mockKeychain.land).not.toBeNull();
    return phone;
  }

  it.each(["write", "session", "read"] as const)("lets the phone be cleared and the next person sign in (stuck on: %s)", async (on) => {
    const phone = await stuck(on);
    let cleared = false;
    void phone.clear().then(() => (cleared = true));
    await phone.wait(10_000);
    expect(cleared).toBe(true);
    expect(phone.people()).toEqual(NOBODY);
    expect(await secondsToB(phone)).toBeLessThanOrEqual(10);
    // The stuck call ends after all.
    mockKeychain.land!();
    await phone.wait(60_000);
    expect(phone.people()).toEqual(holds("B"));
    await phone.close();
  });

  it.each(["write", "session", "read"] as const)("leaves nobody signed in when it ends after the clearing (stuck on: %s)", async (on) => {
    const phone = await stuck(on);
    void phone.clear();
    await phone.wait(10_000);
    mockKeychain.land!();
    await phone.wait(180_000);
    expect(phone.people()).toEqual(NOBODY);
    await phone.close();
  });

  it.each(["write", "session", "read"] as const)("lets someone else sign in over it (stuck on: %s)", async (on) => {
    const phone = await stuck(on);
    expect(await secondsToB(phone)).toBeLessThanOrEqual(15);
    mockKeychain.land!();
    await phone.wait(60_000);
    expect(phone.people()).toEqual(holds("B"));
    await phone.close();
  });
});

describe("signing out on a keychain that stops answering", () => {
  /**
   * Signs out while an answer for A is being saved, or on a sign-out's own calls, on a keychain that
   * stops after `step` more calls.
   */
  async function signOutStoppedAt(step: number, { every, longCookies }: { every: boolean; longCookies: boolean }) {
    const phone = await openPhone({ answerMs: 3_000, createClient, keychainMs: 20, link: "ok", longCookies, online: true, renewalDue: true });
    await phone.wait(2_750);
    mockKeychain.stops = { after: step, every };
    await phone.wait(500);
    let endedAfter: number | null = null;
    const start = Date.now();
    void phone.signOut().then(() => (endedAfter = Date.now() - start));
    return { ended: () => endedAfter, phone };
  }
  const STOPS = [true, false].flatMap((every) => [true, false].map((longCookies) => ({ calls: every ? "every call from" : "only", every, longCookies })));

  it.each(STOPS)("ends, on a keychain that never answers $calls one step on (long cookies: $longCookies)", async (stop) => {
    const wrong: object[] = [];
    let slowest = 0;
    let step = 0;
    for (let reached = true; reached; step++) {
      const { ended, phone } = await signOutStoppedAt(step, stop);
      await phone.wait(60_000);
      reached = mockKeychain.hanging.length > 0;
      slowest = Math.max(slowest, ended() ?? Infinity);
      // What the keychain will not delete is still in it; this run of the app no longer reads it.
      const { convex, session } = phone.people();
      if (ended() === null || convex || session) wrong.push({ convex, ended: ended(), session, step });
      await phone.close();
    }
    expect(wrong).toEqual([]);
    expect(slowest).toBeLessThanOrEqual(25_000);
    expect(step).toBeGreaterThan(10);
  }, 60_000);

  it.each(STOPS)("brings nobody back when $calls one step on ends late (long cookies: $longCookies)", async (stop) => {
    const wrong: object[] = [];
    for (const round of [0, 1, 2]) {
      for (let step = 0, reached = true; reached; step++) {
        const next = random(round * 1_000 + step);
        const lateMs = 500 + Math.floor(next() * 30_000);
        const { ended, phone } = await signOutStoppedAt(step, stop);
        await phone.wait(lateMs);
        reached = mockKeychain.hanging.length > 0;
        mockKeychain.revive(next);
        await phone.wait(60_000);
        const people = phone.people();
        if (ended() === null || JSON.stringify(people) !== JSON.stringify(NOBODY)) wrong.push({ ended: ended(), lateMs, people, round, step });
        await phone.close();
      }
    }
    expect(wrong).toEqual([]);
  }, 60_000);
});

it.each([null, "B"] as const)("saves nothing of an answer still being read at the sign-out (then signs in: %s)", async (next) => {
  const phone = await openPhone({ createClient, link: "ok", online: true, renewalDue: true });
  const send = globalThis.fetch;
  globalThis.fetch = async (...request) => {
    const response = await send(...request);
    const text = await response.text();
    response.text = () => new Promise((resolve) => setTimeout(() => resolve(text), 20_000));
    return response;
  };
  await phone.wait(10_000);
  globalThis.fetch = send;
  phone.link("hang");
  void phone.signOut();
  await phone.wait(6_000);
  phone.link("ok");
  if (next) void phone.signIn(next);
  await phone.wait(LIVE_WITHIN_MS);
  expect(phone.people()).toEqual(next ? holds(next) : NOBODY);
  await phone.close();
});

it("sends none of the first person's requests again after a sign-out", async () => {
  const phone = await openPhone({ createClient, link: "hang", online: true });
  await phone.wait(10_000);
  void phone.signOut();
  await phone.wait(6_000);
  const before = phone.asked().length;
  await phone.wait(5 * MINUTE_MS);
  expect(phone.asked()).toHaveLength(before);
  await phone.close();
});

it("repeats the requests of the next person as before", async () => {
  const phone = await openPhone({ createClient, link: "hang", online: true });
  void phone.signOut();
  await phone.wait(6_000);
  phone.link("ok");
  void phone.signIn("B");
  await phone.wait(70);
  phone.link("hang");
  await phone.wait(5_000);
  phone.link("ok");
  await phone.wait(LIVE_WITHIN_MS);
  expect(phone.people()).toEqual(holds("B"));
  await phone.close();
});

describe("any order of network, reports, visits to the home screen and people", () => {
  it.each(Array.from({ length: 40 }, (_, seed) => seed))("ends up live as whoever signed in last, or as nobody, order %i", async (seed) => {
    const next = random(seed);
    const pick = <T,>(...options: T[]) => options[Math.floor(next() * options.length)]!;
    const links: Link[] = ["fail", "hang", "ok"];
    const steps: string[] = [];
    const start = { link: pick(...links), online: pick(true, false), server: pick("ok", "ok", "down"), sessionSaved: pick(true, true, false), answerMs: pick(...ANSWERS_MS), renewalDue: pick(true, false) } as const;
    const phone = await openPhone({ createClient, ...start });
    let who: Person | null = "A";
    let wasStuck = false;
    for (let count = Math.floor(next() * 8); count > 0; count--) {
      await phone.wait(pick(0, 300, 1_000, 4_000, 20_000, 45_000));
      const step = pick("link", "link", "offline", "connected", "online", "home", "server", "speed", "sign out", "sign in", "stuck", "ends");
      steps.push(step);
      if (step === "link") phone.link(pick(...links));
      else if (step === "offline") await phone.report(false, false);
      else if (step === "connected") await phone.report(true, false);
      else if (step === "online") await phone.report(true, true);
      else if (step === "speed") phone.answerMs(pick(...ANSWERS_MS));
      else if (step === "server") phone.server(pick("ok", "down"));
      else if (step === "home") {
        await phone.background();
        await phone.wait(pick(500, 8_000));
        await phone.foreground();
      } else if (step === "stuck") {
        // The next write of a cookie or of a saved session does not end, or only at a later "ends".
        mockKeychain.hold = pick("session_token", "convex_jwt", "user-");
        wasStuck = true;
      } else if (step === "ends") {
        mockKeychain.land?.();
        await phone.wait(100);
      } else if (step === "sign out") {
        let ended = false;
        void phone.signOut().then(() => (ended = true));
        await phone.wait(wasStuck ? 25_000 : 6_000);
        expect({ ended, start, steps }).toEqual({ ended: true, start, steps });
        who = null;
      } else {
        // Over whoever is signed in, as an email link does, or after a sign-out.
        phone.link("ok");
        phone.server("ok");
        phone.answerMs(50);
        who = pick("A", "B");
        void phone.signIn(who);
        await phone.wait(wasStuck ? 25_000 : 500);
      }
      expect({ cookie: phone.people().cookie, start, steps }).toEqual({ cookie: who, start, steps });
      if (who) expect({ rejected: rejected(phone), start, steps }).toEqual({ rejected: false, start, steps });
    }

    // The network returns: in one step, or connected first and checked later.
    phone.server("ok");
    await phone.report(false, false);
    await phone.wait(pick(0, 5_000));
    if (pick(true, false)) await phone.report(true, false);
    await phone.wait(pick(0, 3_000));
    const answerMs = pick(...ANSWERS_MS);
    phone.answerMs(answerMs);
    await comeBack(phone);
    const wasLive = phone.signedIn();
    const waited = answerMs <= 5_000 ? TOKEN_WITHIN_MS : 0;
    await phone.wait(waited);
    if (who && !wasLive && waited) expect({ start, steps, token: phone.tokenAt() !== null }).toEqual({ start, steps, token: true });
    // A slow answer is waited for longer each time (20, 40, 80 s), for the session and then the token.
    await phone.wait(LIVE_WITHIN_MS - waited + 3 * answerMs + (answerMs >= 19_000 ? 2 * MINUTE_MS : 0));
    expect({ people: phone.people(), start, steps }).toEqual({ people: who ? holds(who) : NOBODY, start, steps });
    expect(phone.underWayMost()).toBeLessThanOrEqual(4);
    await phone.close();
  });
});
