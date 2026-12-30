import { whenMapsAnswer } from './maps-answer';

/** How the maps' own server is asked while a map is blank, and what is made of its answer. */

const before = globalThis.fetch;
/** What it does when asked: answers, fails, or says nothing. */
let server: 'answers' | 'fails' | 'hangs' = 'answers';
let asked: number[] = [];
let started = 0;
const answered = jest.fn<void, [boolean]>();
beforeEach(() => {
  jest.useFakeTimers();
  answered.mockClear();
  asked = [];
  started = Date.now();
  globalThis.fetch = ((_url: string, { signal }: { signal: AbortSignal }) => {
    asked.push((Date.now() - started) / 1000);
    if (server === 'answers') return Promise.resolve({ ok: true });
    if (server === 'fails') return Promise.reject(new TypeError('Network request failed'));
    return new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new Error('aborted'))));
  }) as unknown as typeof fetch;
});
afterEach(() => {
  jest.useRealTimers();
  globalThis.fetch = before;
});

it('is asked every ten seconds for two minutes, then less and less often, down to once a minute', async () => {
  server = 'fails';
  const stop = whenMapsAnswer(answered);
  await jest.advanceTimersByTimeAsync(3_600_000);
  expect(asked.slice(0, 12)).toEqual(Array.from({ length: 12 }, (_, index) => (index + 1) * 10));
  const gaps = asked.slice(12).map((at, index) => at - asked[index + 11]!);
  expect(gaps.slice(0, 5)).toEqual([15, 22.5, 33.75, 50.625, 60]);
  expect(new Set(gaps.slice(4))).toEqual(new Set([60]));
  expect(answered).not.toHaveBeenCalled();
  stop();
  const all = asked.length;
  await jest.advanceTimersByTimeAsync(600_000);
  expect(asked).toHaveLength(all);
});

it.each(['fails', 'hangs'] as const)('has woken when it answers after one that %s, and not when it answers from the first', async (first) => {
  server = 'answers';
  const slow = whenMapsAnswer(answered);
  await jest.advanceTimersByTimeAsync(20_000);
  expect(answered.mock.calls).toEqual([[false], [false]]);
  slow();
  answered.mockClear();
  server = first;
  const stop = whenMapsAnswer(answered);
  await jest.advanceTimersByTimeAsync(15_000);
  expect(answered).not.toHaveBeenCalled();
  server = 'answers';
  await jest.advanceTimersByTimeAsync(10_000);
  expect(answered.mock.calls).toEqual([[true]]);
  stop();
});
