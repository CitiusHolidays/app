import { sendPhoto } from './photo-upload';

const mockToken = jest.fn();
const mockUpload = jest.fn();
jest.mock('@/lib/clients', () => ({ clients: { auth: { convex: { token: () => mockToken() } } } }));
jest.mock('@/lib/env', () => ({ publicConfig: { ok: true, siteUrl: 'https://site.test' } }));
jest.mock('@/lib/safe-log', () => ({ logEvent: jest.fn() }));
jest.mock('./photo-files', () => ({ uploadPhoto: (...args: unknown[]) => mockUpload(...args) }));

const photo = { id: 'a', name: 'a.jpg', problem: null, sent: false };

beforeEach(() => {
  mockToken.mockReset().mockResolvedValue({ data: { token: 'fresh' } });
  mockUpload.mockReset().mockResolvedValue({ body: '{}', status: 201 });
});

describe('one photo on its way', () => {
  it('goes to Citius with its trip and the overall category', async () => {
    expect(await sendPhoto('trip', photo, 2)).toBeNull();
    const [name, { headers, url }] = mockUpload.mock.calls[0]!;
    expect([name, url]).toEqual(['a.jpg', 'https://site.test/customer-app/feedback-photo']);
    expect(headers).toEqual({ Authorization: 'Bearer fresh', 'X-Feedback-Category': 'overall', 'X-Feedback-Trip': 'trip', 'X-File-Name': 'photo-2.jpg' });
  });

  it('asks for a new token once when one has run out', async () => {
    mockUpload.mockResolvedValueOnce({ body: '{"error":"UNAUTHORIZED"}', status: 401 });
    expect(await sendPhoto('trip', photo, 1)).toBeNull();
    expect(mockToken).toHaveBeenCalledTimes(2);
    mockUpload.mockResolvedValue({ body: '{"error":"UNAUTHORIZED"}', status: 401 });
    expect(await sendPhoto('trip', photo, 1)).toEqual({ code: 'signIn' });
  });

  it('gives the token and the upload one limit between them', async () => {
    jest.useFakeTimers();
    let late: (value: unknown) => void = () => undefined;
    mockToken.mockReturnValue(new Promise((resolve) => (late = resolve)));
    const answer = jest.fn();
    void sendPhoto('trip', photo, 1).then(answer);
    await jest.advanceTimersByTimeAsync(119_000);
    expect(answer).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(2_000);
    expect(answer).toHaveBeenCalledWith({ code: 'network' });
    // A token that comes after all sends nothing behind the traveller's back.
    late({ data: { token: 'late' } });
    await jest.advanceTimersByTimeAsync(0);
    expect(mockUpload).not.toHaveBeenCalled();
    jest.useRealTimers();
  });

  it('reads a dropped connection as one to try again, and a lost file as gone', async () => {
    mockUpload.mockRejectedValueOnce(new TypeError('dropped'));
    expect(await sendPhoto('trip', photo, 1)).toEqual({ code: 'network' });
    mockUpload.mockResolvedValueOnce(null);
    expect(await sendPhoto('trip', photo, 1)).toEqual({ code: 'missing' });
  });
});
