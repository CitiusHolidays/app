import { sessionRejectedByServer } from './server-session';

describe('sessionRejectedByServer', () => {
  it('treats only an empty answer or 401/403 as the server rejecting the session', () => {
    expect(sessionRejectedByServer({ data: null, error: null, isPending: false })).toBe(true);
    expect(sessionRejectedByServer({ data: null, error: { status: 401 }, isPending: false })).toBe(true);
    expect(sessionRejectedByServer({ data: null, error: { status: 403 }, isPending: false })).toBe(true);
  });

  it('keeps the session through a network failure, a 5xx, an answer or a pending read', () => {
    expect(sessionRejectedByServer({ data: null, error: new TypeError('Network request failed'), isPending: false })).toBe(false);
    expect(sessionRejectedByServer({ data: null, error: { status: 502 }, isPending: false })).toBe(false);
    expect(sessionRejectedByServer({ data: { session: { id: 's' } }, error: { status: 0 }, isPending: false })).toBe(false);
    expect(sessionRejectedByServer({ data: {}, error: null, isPending: false })).toBe(false);
    expect(sessionRejectedByServer({ data: null, error: null, isPending: true })).toBe(false);
  });
});
