import { initialTokenRetry, RETRY_DELAYS_MS, tokenRetry, tokenRetryDelay } from "./token-retry";

const session = { session: { id: "s1" } };

describe("token retry", () => {
  it("waits for the connection before retrying a token request that failed offline", () => {
    const failed = tokenRetry(initialTokenRetry(false, session), { attempt: 0, sessionId: "s1", type: "tokenFailed" });
    expect(tokenRetryDelay(failed, "s1", true)).toBeNull();
    const online = tokenRetry(failed, { online: true, type: "online" });
    expect(tokenRetryDelay(online, "s1", true)).toBe(RETRY_DELAYS_MS[0]);
  });

  it("retries with a growing wait while online, then keeps to the longest one", () => {
    let state = initialTokenRetry(true, session);
    const delays: (number | null)[] = [];
    for (let i = 0; i <= RETRY_DELAYS_MS.length; i++) {
      state = tokenRetry(state, { attempt: state.attempt, sessionId: "s1", type: "tokenFailed" });
      delays.push(tokenRetryDelay(state, "s1", true));
      state = tokenRetry(state, { type: "retry" });
    }
    expect(delays).toEqual([...RETRY_DELAYS_MS, RETRY_DELAYS_MS.at(-1)]);
    expect(state.attempt).toBe(RETRY_DELAYS_MS.length + 1);

    // The auth server answering again (or a reconnect) starts the backoff over.
    const failed = tokenRetry(state, { attempt: state.attempt, sessionId: "s1", type: "tokenFailed" });
    expect(tokenRetryDelay(failed, "s1", true)).toBe(RETRY_DELAYS_MS.at(-1));
    const refreshed = tokenRetry(failed, { session: { session: { id: "s1" } }, type: "session" });
    expect(tokenRetryDelay(refreshed, "s1", true)).toBe(RETRY_DELAYS_MS[0]);
  });

  it("does not retry after a token, for another session, or when signed out", () => {
    const failed = tokenRetry(initialTokenRetry(true, session), { attempt: 0, sessionId: "s1", type: "tokenFailed" });
    expect(tokenRetryDelay(tokenRetry(failed, { type: "tokenReceived" }), "s1", true)).toBeNull();
    expect(tokenRetryDelay(failed, "s2", true)).toBeNull();
    expect(tokenRetryDelay(failed, "s1", false)).toBeNull();
  });

  it("ignores a failure from an attempt already retried", () => {
    const retried = tokenRetry(initialTokenRetry(true, session), { type: "retry" });
    const late = tokenRetry(retried, { attempt: 0, sessionId: "s1", type: "tokenFailed" });
    expect(late).toBe(retried);
    expect(tokenRetryDelay(late, "s1", true)).toBeNull();
  });

  it("returns the same state when nothing changes", () => {
    const state = initialTokenRetry(true, session);
    expect(tokenRetry(state, { type: "tokenReceived" })).toBe(state);
    expect(tokenRetry(state, { online: true, type: "online" })).toBe(state);
    expect(tokenRetry(state, { session, type: "session" })).toBe(state);
  });
});
