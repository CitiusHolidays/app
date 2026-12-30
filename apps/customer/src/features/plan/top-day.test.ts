import { moveTop, openedOn, type TopChange, topDay } from './top-day';

/** A plan of six days, opened on `day`, and what happened since. */
const LAST = 5;
const after = (day: number, ...changes: TopChange[]) => changes.reduce((now, change) => moveTop(now, change, LAST), openedOn(day));
const named = (day: number, ...changes: TopChange[]) => topDay(after(day, ...changes), LAST);
const seen = (day: number): TopChange => ({ day, kind: 'seen' });
const sent = (day: number): TopChange => ({ focus: { day, page: 0 }, kind: 'sent' });
const END: TopChange = { kind: 'end' };
const UP: TopChange = { back: true, kind: 'left' };
const HELD: TopChange = { kind: 'held' };

describe('the day the plan is on', () => {
  it('is the one at the top of the list, and at the end of the scroll the last', () => {
    expect(named(0, seen(0), seen(1), seen(2))).toBe(2);
    expect(named(0, seen(0), seen(4), END)).toBe(5);
    expect(named(0, seen(0), seen(4), END, UP)).toBe(4);
  });

  it('is the day it opened on, though the end stopped the list short of it, until the list is moved from there', () => {
    expect(named(4, seen(3), END)).toBe(4);
    expect(named(4, END, seen(3), HELD)).toBe(4);
    expect(named(4, seen(3), END, UP)).toBe(3);
    expect(named(4, seen(3), END, UP, END)).toBe(5);
  });

  it('is the day it opened on in a plan that fits the screen whole, whichever is told first', () => {
    const fits: TopChange = { fits: true, kind: 'fits' };
    for (const day of [0, 1]) {
      expect(named(day, fits, seen(0), HELD)).toBe(day);
      expect(named(day, seen(0), fits, HELD)).toBe(day);
      expect(named(day, seen(0), END, fits)).toBe(day);
    }
    // It grows past the screen: then it has an end again.
    expect(named(0, seen(0), fits, { fits: false, kind: 'fits' }, END)).toBe(LAST);
  });

  it('is the day it was sent to, all the way there, unless a finger stops it', () => {
    expect(named(0, seen(0), sent(3), seen(1))).toBe(3);
    expect(named(0, seen(0), sent(3), seen(3), seen(2))).toBe(2);
    expect(named(0, seen(0), sent(3), seen(1), HELD)).toBe(1);
    expect(named(0, seen(0), sent(4), seen(3), END)).toBe(4);
    // From the end, where there is nothing more to scroll, too.
    expect(named(0, seen(3), END, sent(4))).toBe(4);
  });

  it('keeps a stop picked on another day until the day at the top changes', () => {
    const picked: TopChange = { focus: { day: 3, page: 1 }, kind: 'picked' };
    expect(after(2, seen(2), picked, seen(2)).picked).toEqual({ day: 3, page: 1 });
    expect(after(2, seen(2), picked, seen(1)).picked).toBeNull();
  });

  it('says nothing new when nothing is', () => {
    const now = after(2, seen(2));
    expect(moveTop(now, seen(2), LAST)).toBe(now);
  });
});
