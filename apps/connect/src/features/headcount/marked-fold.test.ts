import { act, renderHook } from '@testing-library/react-native';

import { type Clock, createMarkedFold, FOLD_MS, FOLD_WAIT_MS, type FoldList, foldRows, offsetAfterFold, useMarkedFold } from './marked-fold';

/** A clock turned by hand: nothing here runs on real time. */
function handClock() {
  let time = 1_000_000;
  /** What the phone shows, against the time that really passes: timers do not follow its clock. */
  let shown = 0;
  let timers: { at: number; run: () => void }[] = [];
  const clock: Clock = {
    after: (ms, run) => {
      const timer = { at: time + ms, run };
      timers.push(timer);
      return () => {
        timers = timers.filter((other) => other !== timer);
      };
    },
    now: () => time + shown,
  };
  return {
    clock,
    pass: (ms: number) => {
      const end = time + ms;
      for (;;) {
        const next = timers.filter((timer) => timer.at <= end).sort((left, right) => left.at - right.at)[0];
        if (!next) break;
        // A timer the busy phone ran late does not turn time back.
        time = Math.max(time, next.at);
        timers = timers.filter((timer) => timer !== next);
        next.run();
      }
      time = end;
    },
    /** The phone's own clock is changed. */
    set: (by: number) => {
      shown += by;
    },
    /** The phone was busy: time went by and no timer ran. */
    stall: (ms: number) => {
      time += ms;
    },
    waiting: () => timers.length,
  };
}

const people = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id) => ({ id }));

/** The list as a screen keeps it: who is here, and the rows drawn. */
function list(which: FoldList = 'left') {
  const hand = handClock();
  const left: string[][] = [];
  const fold = createMarkedFold(hand.clock);
  fold.setList(which);
  fold.beforeFold((leaving) => left.push([...leaving]));
  const present = new Set<string>();
  const tap = (id: string) => {
    const was = present.has(id);
    if (!fold.tap(id, was)) return false;
    if (was) present.delete(id);
    else present.add(id);
    return true;
  };
  /** Undo from the bar, which works during a fold too: the mark is written whatever `tap` says. */
  const undo = (id: string) => {
    const was = present.has(id);
    fold.tap(id, was);
    if (was) present.delete(id);
    else present.add(id);
  };
  const rows = (shown: 'left' | 'marked' = which === 'marked' ? 'marked' : 'left') => foldRows(people, present, fold.state().held, shown).map((row) => row.id).join('');
  return { ...hand, fold, left, present, rows, tap, undo };
}

describe('the fold of marked rows', () => {
  it('moves no row for five taps 500 ms apart, then lets all five go together', () => {
    const { fold, left, pass, rows, tap } = list();
    for (const id of ['a', 'c', 'b', 'f', 'e']) {
      expect(tap(id)).toBe(true);
      expect(rows()).toBe('abcdefg');
      pass(500);
      expect(rows()).toBe('abcdefg');
    }
    // 500 ms have gone by since the last tap.
    pass(FOLD_WAIT_MS - 501);
    expect(rows()).toBe('abcdefg');
    pass(1);
    expect(rows()).toBe('dg');
    expect(left).toEqual([['a', 'c', 'b', 'f', 'e']]);
    expect(fold.state().folding).toBe(true);
  });

  it('waits again from the last scroll, on one timer however many events come', () => {
    const { fold, pass, rows, tap, waiting } = list();
    tap('a');
    for (let event = 0; event < 60; event += 1) {
      pass(50);
      fold.scrolled();
      expect(waiting()).toBe(1);
    }
    pass(FOLD_WAIT_MS - 1);
    expect(rows()).toBe('abcdefg');
    pass(1);
    expect(rows()).toBe('bcdefg');
  });

  it('starts nothing for a scroll with no row marked', () => {
    const { fold, waiting } = list();
    fold.scrolled();
    expect(waiting()).toBe(0);
  });

  it('ignores taps while the rows leave, and takes them again after', () => {
    const { pass, present, tap } = list();
    tap('a');
    pass(FOLD_WAIT_MS);
    expect(tap('b')).toBe(false);
    pass(FOLD_MS - 1);
    expect(tap('b')).toBe(false);
    expect([...present]).toEqual(['a']);
    pass(1);
    expect(tap('b')).toBe(true);
  });

  it('counts a tap that comes before a late timer: the rows are still there', () => {
    const { pass, rows, stall, tap } = list();
    tap('a');
    stall(FOLD_WAIT_MS + 300);
    expect(tap('b')).toBe(true);
    pass(FOLD_WAIT_MS - 1);
    expect(rows()).toBe('abcdefg');
    pass(1);
    expect(rows()).toBe('cdefg');
  });

  it('still folds, after one wait more at most, when the phone’s clock is set back', () => {
    const { pass, rows, set, tap } = list();
    tap('a');
    set(-3_600_000);
    pass(FOLD_WAIT_MS * 2);
    expect(rows()).toBe('bcdefg');
    pass(FOLD_MS);
    // A tap after the change waits from the new time.
    tap('b');
    set(-3_600_000);
    tap('c');
    pass(FOLD_WAIT_MS - 1);
    expect(rows()).toBe('bcdefg');
    pass(1);
    expect(rows()).toBe('defg');
  });

  it('does not fold for a mark that was taken back', () => {
    const { fold, left, pass, rows, tap } = list();
    tap('a');
    tap('a');
    pass(FOLD_WAIT_MS);
    expect(fold.state()).toEqual({ folding: false, held: new Map() });
    expect(rows()).toBe('abcdefg');
    expect(left).toEqual([]);
  });

  it('keeps a row unmarked in the marked list too, until the same fold', () => {
    const { left, pass, present, rows, tap } = list('marked');
    present.add('a').add('b').add('c');
    tap('b');
    expect(rows('marked')).toBe('abc');
    pass(FOLD_WAIT_MS);
    expect(left).toEqual([['b']]);
    expect(rows('marked')).toBe('ac');
    expect(rows('left')).toBe('bdefg');
  });

  it('lets the rows go at once, with no timer left, when another list is opened', () => {
    const { fold, left, pass, rows, tap, waiting } = list();
    tap('a');
    fold.clear();
    expect(rows()).toBe('bcdefg');
    expect(waiting()).toBe(0);
    pass(FOLD_WAIT_MS);
    expect(left).toEqual([]);
  });
});

describe('a mark taken back after its row had gone', () => {
  it('is in the "to mark" list again at once, and stays there', () => {
    const { fold, left, pass, rows, tap, undo } = list();
    tap('b');
    pass(5000);
    expect(rows()).toBe('acdefg');
    undo('b');
    expect(rows()).toBe('abcdefg');
    for (const id of ['c', 'd', 'e', 'a']) {
      tap(id);
      expect(rows()).toBe('abcdefg');
      pass(1000);
    }
    pass(FOLD_WAIT_MS);
    expect(rows()).toBe('bfg');
    // b never left its place, so it must not be measured as leaving.
    expect(left).toEqual([['b'], ['c', 'd', 'e', 'a']]);
    expect(fold.state().held.size).toBe(0);
  });

  it('is there at once during a fold too', () => {
    const { fold, pass, rows, tap, undo } = list();
    tap('b');
    pass(FOLD_WAIT_MS);
    expect(fold.state().folding).toBe(true);
    undo('b');
    expect(rows()).toBe('abcdefg');
  });

  it('is in the marked list again when it was an unmark', () => {
    const { left, pass, present, rows, tap, undo } = list('marked');
    present.add('a').add('b');
    tap('b');
    pass(5000);
    undo('b');
    expect(rows()).toBe('ab');
    pass(5000);
    expect(rows()).toBe('ab');
    expect(left).toEqual([['b']]);
  });

  it.each(['left', 'marked'] as const)('never hides anyone who belongs in the %s list, whatever is tapped, undone or waited for', (which) => {
    let seed = 11;
    const roll = (below: number) => {
      seed = (seed * 16807) % 2147483647;
      return seed % below;
    };
    for (let round = 0; round < 200; round += 1) {
      const { fold, left, pass, present, rows, tap, undo } = list(which);
      if (which === 'marked') for (const { id } of people) present.add(id);
      let last: string | null = null;
      for (let step = 0; step < 30; step += 1) {
        const before = rows();
        const folds = left.length;
        const move = roll(5);
        if (move < 2) {
          const id = before[roll(Math.max(1, before.length))];
          if (id && tap(id)) {
            last = id;
            expect(rows()).toBe(before);
          }
        } else if (move === 2 && last) {
          undo(last);
          last = null;
        } else if (move === 3) fold.scrolled();
        else pass(roll(2500));
        const drawn = rows();
        for (const { id } of people) if (present.has(id) === (which === 'marked')) expect(drawn).toContain(id);
        // What a fold said would leave is what left.
        if (move === 4) expect([...before].filter((id) => !drawn.includes(id)).sort()).toEqual(left.slice(folds).flat().sort());
      }
      pass(FOLD_WAIT_MS * 2);
      expect(rows()).toBe(people.filter(({ id }) => present.has(id) === (which === 'marked')).map(({ id }) => id).join(''));
    }
  });
});

describe('a search', () => {
  it('reports the rows that change places, and not one that was taken back', () => {
    const { left, pass, tap } = list('search');
    tap('a');
    tap('b');
    tap('b');
    pass(FOLD_WAIT_MS);
    expect(left).toEqual([['a']]);
  });
});

describe('useMarkedFold', () => {
  it('folds for the list on screen', async () => {
    const { clock, pass } = handClock();
    const beforeFold = jest.fn();
    const { rerender, result } = await renderHook(({ on }: { on: FoldList }) => useMarkedFold({ beforeFold, clock, list: on }), { initialProps: { on: 'left' } });
    await rerender({ on: 'marked' });
    await act(async () => {
      result.current.tap('a', true);
      result.current.tap('b', false);
      pass(FOLD_WAIT_MS);
    });
    expect(beforeFold).toHaveBeenCalledWith(new Set(['a']));
  });

  it('draws again for a tap and a fold, not for a scroll, and stops its timer when the screen goes', async () => {
    const { clock, pass, waiting } = handClock();
    const beforeFold = jest.fn();
    let draws = 0;
    const { result, unmount } = await renderHook(() => {
      draws += 1;
      return useMarkedFold({ beforeFold, clock });
    });
    const { scrolled, tap } = result.current;
    await act(async () => void tap('a', false));
    expect(result.current.held).toEqual(new Map([['a', false]]));
    const drawn = draws;
    await act(async () => scrolled());
    expect(draws).toBe(drawn);
    await act(async () => pass(FOLD_WAIT_MS));
    expect(beforeFold).toHaveBeenCalledWith(new Set(['a']));
    expect(result.current).toMatchObject({ folding: true, held: new Map() });
    expect(result.current.tap).toBe(tap);
    await act(async () => pass(FOLD_MS));
    expect(result.current.folding).toBe(false);
    await act(async () => void tap('b', false));
    expect(waiting()).toBe(1);
    await unmount();
    expect(waiting()).toBe(0);
  });
});

describe('offsetAfterFold', () => {
  // Twenty rows of 60 under a 100 header, 300 of them in view.
  const rows = Array.from({ length: 20 }, (_, index) => ({ height: 60, id: String(index), y: 100 + index * 60 }));
  const layout = { contentHeight: 1300, rows, viewport: 300 };
  const after = (offset: number, ...ids: number[]) => offsetAfterFold({ ...layout, leaving: new Set(ids.map(String)), offset });
  /** Where a row that stays sits on the screen, before and after the fold. */
  const place = (id: number, offset: number, ...ids: number[]) => [100 + id * 60 - offset, 100 + (id - ids.filter((gone) => gone < id).length) * 60 - after(offset, ...ids)];

  it('keeps the first row in view that stays where it is', () => {
    // In view at 700: rows 10 to 14.
    expect(after(700, 2, 5, 12)).toBe(580);
    const [before, then] = place(10, 700, 2, 5, 12);
    expect(then).toBe(before);
    const [below, belowThen] = place(12, 700, 10, 11);
    expect(belowThen).toBe(below);
  });

  it('counts a row that is only partly in view', () => {
    const [before, then] = place(10, 730, 3);
    expect(then).toBe(before);
  });

  it('brings the next row that stays to the top when all in view leave', () => {
    expect(after(700, 10, 11, 12, 13, 14)).toBe(700);
    expect(after(500, 1, 6, 7, 8, 9, 10, 11)).toBe(400);
  });

  it('stays inside what can be scrolled', () => {
    expect(after(0, 0, 1)).toBe(0);
    expect(after(1000, 17, 18, 19)).toBe(820);
    expect(after(200, ...rows.map((_, index) => index))).toBe(0);
  });

  /** Where a row sits on the screen once the list is `ids`, against where it sat before. */
  const moved = (id: number, offset: number, ids: number[], leaving: number[] = []) => {
    const then = ids.map((row) => ({ height: 60, id: String(row) }));
    const next = offsetAfterFold({ ...layout, after: then, leaving: new Set(leaving.map(String)), offset });
    return 100 + ids.indexOf(id) * 60 - next - (100 + id * 60 - offset);
  };
  const all = rows.map((_, index) => index);

  it('keeps its place when a row arrives over it, under it, or at the top', () => {
    const arriving = (at: number) => [...all.slice(0, at), 99, ...all.slice(at)];
    for (const at of [0, 3, 10, 12, 20]) expect(moved(10, 700, arriving(at))).toBe(0);
    expect(moved(0, 0, arriving(0))).toBe(0);
  });

  it('keeps its place when rows leave as another arrives', () => {
    expect(moved(10, 700, [99, ...all.filter((id) => ![2, 5, 12].includes(id))], [2, 5, 12])).toBe(0);
  });

  it('keeps the first row in view when a row of a search moves up over it, or down past it', () => {
    const without = (id: number) => all.filter((other) => other !== id);
    expect(moved(10, 700, [...without(17).slice(0, 4), 17, ...without(17).slice(4)], [17])).toBe(0);
    expect(moved(10, 700, [...without(2), 2], [2])).toBe(0);
    // The first row in view is the one that moves: the next one keeps its place.
    expect(moved(11, 700, [10, ...without(10)], [10])).toBe(0);
  });

  it('stays put when only rows below leave', () => {
    expect(after(160, 9, 10)).toBe(160);
  });
});
