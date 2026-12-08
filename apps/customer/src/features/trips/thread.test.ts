import { RUN_GAP_MS, threadOf } from './thread';

const HOUR = 3_600_000;
const at = (id: string, authorName: string, sharedAt: number) => ({ authorName, body: id, id, sharedAt });

describe('the office thread', () => {
  it('reads oldest first, from the newest-first list the trip holds', () => {
    const thread = threadOf([at('c', 'Rahul', 3 * HOUR * 24), at('b', 'Citius', 2 * HOUR * 24), at('a', 'Rahul', HOUR * 24)]);
    expect(thread.map((message) => message.announcement.id)).toEqual(['a', 'b', 'c']);
  });

  it('gathers one sender sending close together into a run: the name above the first, the avatar and time by the last', () => {
    const thread = threadOf([at('c', 'Rahul', 20 * 60_000), at('b', 'Rahul', 10 * 60_000), at('a', 'Rahul', 0)]);
    expect(thread.map(({ first, last }) => [first, last])).toEqual([
      [true, false],
      [false, false],
      [false, true],
    ]);
  });

  it('starts a new run for another sender, or after a long pause', () => {
    const thread = threadOf([at('c', 'Rahul', 2 * RUN_GAP_MS), at('b', 'Rahul', 0 + 60_000), at('a', 'Citius', 0)]);
    expect(thread.map(({ first, last }) => [first, last])).toEqual([
      [true, true],
      [true, true],
      [true, true],
    ]);
  });

  it('is empty with no messages', () => {
    expect(threadOf([])).toEqual([]);
  });
});
