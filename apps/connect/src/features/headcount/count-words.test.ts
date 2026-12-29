import { refusedWith, syncedAt } from '@/features/field-sync/fixtures';
import { headcountStopPush } from '@/features/field-sync/pushes';
import { enqueuePush, settleItem, type SyncItem } from '@/features/field-sync/queue';

import type { CoachGroup } from './coach-groups';
import { childLine, groupDone, groupWords, markedLink, ofGroup, syncWords, undoWords, unsentMarks } from './count-words';
import { type HeadcountMark, startHeadcount, withMarks } from './headcount';

const group = (label: string, total: number, here: number, kind: CoachGroup['kind'] = 'coach'): CoachGroup => ({ here, kind, label, left: total - here, total, value: label });
const K01 = group('K01', 42, 42);
const K02 = group('K02', 42, 42);
const K03 = group('K03', 42, 17);
const NONE = group('No bus', 6, 4, 'noBus');

describe('the words of a group', () => {
  it('says how many are to mark, or that all are here', () => {
    expect(groupWords(K03, true)).toBe('25 to mark');
    expect(groupWords(K01, true)).toBe('all here');
    expect(groupWords(group('K04', 0, 0), true)).toBe('nobody travelling');
    expect([K03, NONE, group('Everyone', 9, 1, 'everyone')].map(ofGroup)).toEqual(['of 42 on K03', 'of 6 with no bus', 'of 9 on the trip']);
  });

  it('links to the marked list', () => {
    expect([markedLink(38, true), markedLink(1, true), markedLink(0, true)]).toEqual(['The other 38 are here', 'The other 1 is here', null]);
    expect(markedLink(35, false)).toBe('35 are marked here');
  });

  it('goes on to the next coach when one is done', () => {
    const done = (groups: CoachGroup[], current = 'K02') => groupDone({ complete: true, current, groups, online: true, stop: 'Gondola base' });
    expect(done([K01, K02, K03])).toEqual({
      action: { kind: 'go', label: 'Mark K03', value: 'K03' },
      marked: 'See the 42 marked',
      text: '25 still to mark on K03.',
      title: 'Everyone on K02 is here',
    });
    expect(done([K02, NONE])).toMatchObject({ action: { label: 'Mark No bus' }, text: '2 still to mark with no bus.' });
    expect(done([K01, K02, K03], 'K03')).toBeNull();
    expect(done([group('K04', 0, 0), K03], 'K04')).toMatchObject({ marked: null, title: 'Nobody on K04 is travelling' });
  });

  it('offers a new stop when the whole trip is here', () => {
    expect(groupDone({ complete: true, current: 'K02', groups: [K01, K02], online: true, stop: 'Gondola base' })).toEqual({
      action: { kind: 'newStop', label: 'New stop' },
      marked: 'See the 42 on K02',
      text: 'All 84 at Gondola base.',
      title: 'Everyone is here',
    });
  });

  it('says what an Undo takes back', () => {
    expect(undoWords('Mira Rao', true, [K01, K03], true)).toEqual({ text: '59 of 84 here, 25 to mark', title: 'Mira Rao is here' });
    expect(undoWords('Aditi Thomas', false, [K01, K03], true).title).toBe('Aditi Thomas not here');
    expect(undoWords('Mira Rao', true, [K01], true).text).toBe('All 42 here');
  });
});

it('never says all or everyone over a roster that did not fully load', () => {
  const done = groupDone({ complete: false, current: 'K01', groups: [K01, K02], online: true, stop: 'Gondola base' });
  expect(done).toMatchObject({ action: { kind: 'refresh' }, title: '42 marked on K01' });
  const said = [
    groupWords(K01, false),
    groupWords(group('K04', 0, 0), false),
    markedLink(42, false),
    ...Object.values(undoWords('Mira Rao', true, [K01, K02], false)),
    done?.title,
    done?.text,
    done?.marked,
    done?.action?.label,
  ].join(' | ');
  expect(said).not.toMatch(/\ball\b|everyone|\bnobody\b/i);
});

it('offers no Refresh without a connection', () => {
  const done = groupDone({ complete: false, current: 'K01', groups: [K01, K02], online: false, stop: 'Gondola base' });
  expect(done?.action).toBeNull();
  expect(done?.text).toMatch(/Refresh once you are online, before relying on this count\.$/);
});

describe('the sync line', () => {
  const NINE = new Date(2026, 11, 10, 9, 0).getTime();
  const start = startHeadcount('jc_1', NINE);
  const stopId = start.stops[0]?.id ?? '';
  const mark = (travellerId: string, minutes: number, here = true): HeadcountMark => ({ at: NINE + minutes * 60_000, here, stopId, travellerId });
  /** One row per traveller, the last mark each. */
  const latest = (marks: HeadcountMark[]) => [...new Map(marks.map((one) => [one.travellerId, one])).values()];
  /** The stop as queued with these marks, landed at `landedAt` minutes when given. */
  const queue = (marks: HeadcountMark[], landedAt?: number): SyncItem[] => {
    const state = withMarks(start, marks);
    const [stop] = state.stops;
    if (!stop) throw new Error('no stop');
    const items = enqueuePush([], headcountStopPush(state, stop), 'staff_1', NINE);
    return landedAt === undefined ? items : items.map((item) => syncedAt(item, NINE + landedAt * 60_000));
  };
  const say = (change: Partial<Parameters<typeof syncWords>[0]>) => syncWords({ complete: true, items: [], marks: [], now: NINE, online: true, undoShown: false, ...change });

  it('says when the office has it, and nothing before the first mark', () => {
    expect(say({ items: queue([mark('a', 1)], 38), marks: [mark('a', 1)] }).text).toBe('Synced to office 09:38');
    expect(say({})).toMatchObject({ kind: 'none', text: '' });
  });

  it('never says "Synced" while Undo shows or a mark is unsent', () => {
    const marks = [mark('a', 1)];
    expect(say({ items: queue(marks), marks, undoShown: true }).text).toBe('Waiting to sync');
    expect(say({ items: queue(marks), marks }).text).toBe('Waiting to sync');
    expect(say({ items: queue(marks), marks, online: false, undoShown: true }).text).toBe('Offline · 1 waiting, saved on this phone');
  });

  it('draws nothing beside Undo once every mark is sent: nothing waits', () => {
    const marks = [mark('a', 1)];
    expect(say({ items: queue(marks, 38), marks, undoShown: true })).toEqual({ action: null, kind: 'none', short: '', text: '' });
    // Before the tap's stop is in the queue, too.
    expect(say({ undoShown: true }).kind).toBe('none');
  });

  it('says how many wait when offline', () => {
    const marks = [mark('a', 1), mark('b', 2), mark('c', 3)];
    expect(say({ items: queue(marks), marks, online: false })).toMatchObject({ short: 'Offline · 3 waiting', text: 'Offline · 3 waiting, saved on this phone' });
    expect(say({ items: queue(marks, 38), marks, online: false }).text).toBe('Offline. Marks are saved on this phone');
    expect(say({ online: false }).text).toBe('Offline. Marks are saved on this phone');
  });

  it('counts only the marks made since the stop last reached the office', () => {
    const sent = [mark('a', 1), mark('b', 2)];
    const [landed] = queue(sent, 10);
    if (!landed) throw new Error('no item');
    const again = (marks: HeadcountMark[]) => {
      const [stop] = withMarks(start, marks).stops;
      if (!stop) throw new Error('no stop');
      return enqueuePush([landed], headcountStopPush(start, stop), 'staff_1', NINE);
    };
    const later = [...sent, mark('c', 11), mark('d', 12), mark('e', 12, false)];
    expect(unsentMarks(again(later), later)).toBe(3);
    // Saved before the queue kept what was sent, and made during the send: at least one waits.
    const during = [...sent, mark('c', 9)];
    expect(unsentMarks(again(during), during)).toBe(1);
  });

  it('counts the marks made while a send was on its way', () => {
    // One mark is sent. Twelve more are made before the office answers, at 09:10.
    const [sent] = queue([mark('p0', 1)]);
    const marks = Array.from({ length: 13 }, (_, index) => mark(`p${index}`, 1 + index / 60));
    const [stop] = withMarks(start, marks).stops;
    if (!sent || !stop) throw new Error('no item');
    const [changed] = enqueuePush([sent], headcountStopPush(start, stop), 'staff_1', NINE);
    if (!changed) throw new Error('no item');
    const settled = settleItem(changed, sent, { at: NINE + 10 * 60_000, ignored: 0, kind: 'applied' });
    expect(say({ items: [settled], marks, online: false }).text).toBe('Offline · 12 waiting, saved on this phone');
    // And once those are sent, none.
    const done = settleItem(settled, settled, { at: NINE + 11 * 60_000, ignored: 0, kind: 'applied' });
    expect(say({ items: [done], marks, online: false }).text).toBe('Offline. Marks are saved on this phone');
  });

  it('counts eleven when twelve were marked offline and one taken back', () => {
    // The stop starts with its first mark, and is queued again at each one, as on the phone.
    const made = Array.from({ length: 12 }, (_, index) => mark(`p${index}`, index));
    const all = [...made, mark('p11', 20, false)];
    let items: SyncItem[] = [];
    all.forEach((_, index) => {
      const [stop] = withMarks(start, latest(all.slice(0, index + 1))).stops;
      if (stop) items = enqueuePush(items, headcountStopPush(start, stop), 'staff_1', NINE + index);
    });
    expect(unsentMarks(items, latest(all))).toBe(11);
    // The last tap is in its own row a moment before the queue has it.
    expect(unsentMarks(items, latest([...all, mark('p0', 21, false)]))).toBe(10);
  });

  it('counts people marked before each mark had its own row', () => {
    const old = withMarks(start, [mark('a', 1), mark('b', 1)]);
    const [stop] = old.stops;
    if (!stop) throw new Error('no stop');
    expect(unsentMarks(enqueuePush([], headcountStopPush(old, stop), 'staff_1', NINE), [mark('b', 2), mark('c', 3)])).toBe(3);
  });

  it('puts a refusal first, then what waits, then a roster that did not fully load', () => {
    const marks = [mark('a', 1)];
    const refused = queue(marks).map((item) => refusedWith(item, 'No.'));
    expect(say({ complete: false, items: refused, marks, online: false })).toMatchObject({ action: 'why', text: 'Not synced to the office' });
    expect(say({ complete: false, items: queue(marks), marks, online: false })).toMatchObject({ action: null, text: 'Offline · 1 waiting, saved on this phone' });
    expect(say({ complete: false, items: queue(marks, 38), marks, online: false })).toMatchObject({ action: null, kind: 'offline' });
    expect(say({ complete: false, items: queue(marks), marks })).toMatchObject({ action: null, text: 'Waiting to sync' });
    expect(say({ complete: false, items: queue(marks, 38), marks })).toMatchObject({ action: 'refresh', text: 'Some travellers did not load' });
    expect(say({ complete: false, items: queue(marks, 38), marks, undoShown: true }).kind).toBe('partial');
  });
});

describe('childLine', () => {
  const guardian = (fullName: string) => ({ fullName, id: fullName });
  it('names who a child is with', () => {
    expect(childLine({ guardians: [guardian('Asha Rao')], isMinor: true })).toBe('Child, with Asha Rao');
    expect(childLine({ guardians: [guardian('Asha Rao'), guardian(' Dev Rao ')], isMinor: true })).toBe('Child, with Asha Rao and Dev Rao');
  });

  it.each([
    ['an older server', {}],
    ['no guardians sent', { isMinor: true }],
    ['no guardian on the trip', { guardians: [], isMinor: true }],
    ['a guardian without a name', { guardians: [guardian(' ')], isMinor: true }],
    ['age not recorded', { guardians: [guardian('Asha Rao')], isMinor: null }],
    ['an adult', { guardians: [guardian('Asha Rao')], isMinor: false }],
  ])('has no line for %s', (_, row) => {
    expect(childLine(row)).toBeNull();
  });
});
