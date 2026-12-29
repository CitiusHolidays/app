import { PATIENCE_MS, reportConnection, RETURN_MS, steadyFetch } from "./steady-fetch";

const SESSION = "https://auth.invalid/api/auth/get-session";
const headers = { cookie: "better-auth.session_token=synthetic" };

describe("steadyFetch", () => {
  const realFetch = globalThis.fetch;
  /** Every request sent, answered by the test. */
  let sent: { answer: (status: number) => void; fail: () => void; signal: AbortSignal }[] = [];

  beforeEach(() => {
    jest.useFakeTimers();
    sent = [];
    globalThis.fetch = jest.fn(
      (_input: unknown, init?: RequestInit) =>
        new Promise<Response>((resolve, reject) => {
          sent.push({ answer: (status) => resolve(new Response("{}", { status })), fail: () => reject(new TypeError("Network request failed")), signal: init!.signal! });
        })
    ) as typeof fetch;
  });
  afterEach(() => {
    reportConnection(true);
    globalThis.fetch = realFetch;
    jest.useRealTimers();
  });

  it("sends a read again beside the first, never more than two at once, and never gives up the first", async () => {
    const answer = steadyFetch(SESSION, { headers, method: "GET" });
    for (const wait of [...PATIENCE_MS, PATIENCE_MS.at(-1)!]) await jest.advanceTimersByTimeAsync(wait);
    expect(sent.map(({ signal }) => signal.aborted)).toEqual([false, true, true, true, false]);
    sent[0]!.answer(200);
    expect((await answer).status).toBe(200);
    expect(sent[4]!.signal.aborted).toBe(true);
    expect(sent[0]!.signal.aborted).toBe(false);
    await jest.advanceTimersByTimeAsync(600_000);
    expect(sent).toHaveLength(5);
  });

  it("takes a refusal from the second request, but not a server in trouble", async () => {
    const answer = steadyFetch(SESSION, { headers });
    await jest.advanceTimersByTimeAsync(PATIENCE_MS[0]);
    sent[1]!.answer(503);
    await jest.advanceTimersByTimeAsync(PATIENCE_MS[1]);
    sent[2]!.answer(401);
    expect((await answer).status).toBe(401);
  });

  it("fails when the first request fails", async () => {
    const answer = steadyFetch(SESSION, { headers });
    const failed = expect(answer).rejects.toThrow("Network request failed");
    await jest.advanceTimersByTimeAsync(PATIENCE_MS[0]);
    sent[0]!.fail();
    await failed;
    expect(sent[1]!.signal.aborted).toBe(true);
  });

  it("sends nothing while offline, and sends again soon after the phone is back", async () => {
    void steadyFetch(SESSION, { headers });
    reportConnection(false);
    await jest.advanceTimersByTimeAsync(600_000);
    expect(sent).toHaveLength(1);
    reportConnection(true);
    await jest.advanceTimersByTimeAsync(RETURN_MS);
    expect(sent).toHaveLength(2);
  });

  it("stops everything when the caller cancels", async () => {
    const caller = new AbortController();
    const cancelled = expect(steadyFetch(SESSION, { headers, signal: caller.signal })).rejects.toThrow("cancelled");
    await jest.advanceTimersByTimeAsync(PATIENCE_MS[0]);
    caller.abort();
    await cancelled;
    await jest.advanceTimersByTimeAsync(600_000);
    expect(sent.map(({ signal }) => signal.aborted)).toEqual([true, true]);
  });

  it("sends nothing for a caller that has already cancelled", async () => {
    const caller = new AbortController();
    caller.abort();
    await expect(steadyFetch(SESSION, { headers, signal: caller.signal })).rejects.toThrow("cancelled");
    await jest.advanceTimersByTimeAsync(600_000);
    expect(sent).toHaveLength(0);
  });

  it.each([
    ["an email link, which works once", "https://auth.invalid/api/auth/magic-link/verify?token=x", "GET", headers],
    ["a sign-out", "https://auth.invalid/api/auth/sign-out", "POST", headers],
    ["the session of a phone nobody is signed in on", SESSION, "GET", {}],
  ])("sends %s once only", async (_what, url, method, sentHeaders) => {
    void steadyFetch(url, { headers: sentHeaders, method, signal: new AbortController().signal });
    await jest.advanceTimersByTimeAsync(600_000);
    expect(sent).toHaveLength(1);
  });
});
