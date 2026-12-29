import { act, renderHook } from '@testing-library/react-native';

import { AIM_MS, type Clock, createMarkedFold, DONE_WAIT_MS, FOLD_WAIT_MS, type FoldList, foldRows, HOLD_MS, movedRows, offsetAfterFold, OPENED_MS, QUICK_MS, useMarkedFold } from './marked-fold';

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
  fold.beforeFold((leaving) => {
    left.push([...leaving]);
    return new Set();
  });
  const present = new Set<string>();
  const tap = (id: string) => {
    const was = present.has(id);
    fold.tap(id, was);
    if (was) present.delete(id);
    else present.add(id);
  };
  const rows = (shown: 'left' | 'marked' = which === 'marked' ? 'marked' : 'left') => foldRows(people, present, fold.state(), shown).map((row) => row.id).join('');
  return { ...hand, fold, left, present, rows, tap, undo: tap };
}

describe('the fold of marked rows', () => {
  it('moves no row for five taps 500 ms apart, then lets all five go together', () => {
    const { left, pass, rows, tap } = list();
    for (const id of ['a', 'c', 'b', 'f', 'e']) {
      tap(id);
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

  it('keeps the rows while a finger is down, and waits again from when it lifts', () => {
    const { fold, pass, rows, tap } = list();
    tap('a');
    pass(FOLD_WAIT_MS - 1);
    fold.touch(true);
    pass(FOLD_WAIT_MS * 3);
    expect(rows()).toBe('abcdefg');
    fold.touch(false);
    pass(FOLD_WAIT_MS - 1);
    expect(rows()).toBe('abcdefg');
    pass(1);
    expect(rows()).toBe('bcdefg');
  });

  it('still folds when a finger was never said to lift', () => {
    const { fold, pass, rows, tap } = list();
    fold.down('a', true, null);
    fold.down('b', true, null);
    tap('b');
    fold.touch(false);
    pass(FOLD_WAIT_MS);
    expect(rows()).toBe('acdefg');
  });

  it('counts a tap that comes before a late timer: the rows are still there', () => {
    const { pass, rows, stall, tap } = list();
    tap('a');
    stall(FOLD_WAIT_MS + 300);
    tap('b');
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
    expect(fold.state()).toEqual(new Map());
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
    pass(FOLD_WAIT_MS + 1000);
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
    expect(fold.state().size).toBe(0);
  });

  it('is there at once right after a fold too', () => {
    const { pass, rows, tap, undo } = list();
    tap('b');
    pass(FOLD_WAIT_MS);
    undo('b');
    expect(rows()).toBe('abcdefg');
  });

  it('is in the marked list again when it was an unmark', () => {
    const { left, pass, present, rows, tap, undo } = list('marked');
    present.add('a').add('b');
    tap('b');
    pass(FOLD_WAIT_MS + 1000);
    undo('b');
    expect(rows()).toBe('ab');
    pass(FOLD_WAIT_MS + 1000);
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
          if (id) {
            tap(id);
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
    const beforeFold = jest.fn(() => new Set<string>());
    const { rerender, result } = await renderHook(({ on }: { on: FoldList }) => useMarkedFold({ beforeFold, clock, list: on }), { initialProps: { on: 'left' } });
    await rerender({ on: 'marked' });
    await act(async () => {
      result.current.tap('a', true);
      result.current.tap('b', false);
      pass(FOLD_WAIT_MS);
    });
    expect(beforeFold).toHaveBeenCalledWith(new Set(['a']), new Map(), undefined, expect.any(Function));
  });

  it('draws again for a tap and a fold, not for a scroll, and stops its timer when the screen goes', async () => {
    const { clock, pass, waiting } = handClock();
    const beforeFold = jest.fn(() => new Set<string>());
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
    expect(beforeFold).toHaveBeenCalledWith(new Set(['a']), new Map(), undefined, expect.any(Function));
    expect(result.current.held).toEqual(new Map());
    expect(result.current.tap).toBe(tap);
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

/**
 * A phone with a list on it: rows of 60 under a header of 100, 480 in view. What is drawn is worked
 * out here from who is here and held, so it can disagree with what the fold believes.
 */
/** From the moment rows are asked to leave until a phone has drawn them where they stay. */
const DRAWN_MS = 40;

function screenOf(count: number) {
  const { clock, pass } = handClock();
  const everyone = Array.from({ length: count }, (_, index) => ({ id: `p${index}` }));
  const fold = createMarkedFold(clock);
  const present = new Set<string>();
  const marks: string[] = [];
  const layout = { header: 100, row: 60, viewport: 480 };
  let offset = 0;
  const frames = (held = fold.state()) => foldRows(everyone, present, held, 'left').map(({ id }, index) => ({ height: layout.row, id, y: layout.header + index * layout.row }));
  const drawing = () => {
    const [rows, from] = [frames(), offset];
    return (y: number) => rows.find((row) => row.y <= y + from && y + from < row.y + row.height);
  };
  const at = (y: number) => drawing()(y)?.id;
  const heightOf = (rows: readonly unknown[]) => layout.header + rows.length * layout.row;
  /** Each screen that was drawn before the rows moved, where it was scrolled to, and when it went. */
  let past: { drawn: ReturnType<typeof drawing>; from: number; until: number }[] = [];
  const redraw = (after: ReturnType<typeof frames>, leaving: ReadonlySet<string>, keep: string | undefined, settled: () => void) => {
    const rows = frames();
    const was = offset;
    const gone = { drawn: drawing(), from: was, until: Infinity };
    past.push(gone);
    clock.after(DRAWN_MS, () => {
      gone.until = clock.now();
      settled();
    });
    offset = offsetAfterFold({ after, contentHeight: heightOf(rows), keep, leaving, offset, rows, viewport: layout.viewport });
    return movedRows({ offset: was, rows }, { offset, rows: after });
  };
  fold.beforeFold((leaving, held, keep, settled) => redraw(frames(held), leaving, keep, settled));
  const write = (id: string, by?: { finger: boolean; last: boolean }) => {
    fold.tap(id, present.has(id), by);
    if (!present.delete(id)) present.add(id);
    marks.push(id);
  };
  return {
    at,
    /** Whether the row at `y` has been drawn right there for as long as a finger takes to aim. */
    still: (y: number) => {
      const row = drawing()(y);
      return past.every(({ drawn, from, until }) => {
        const was = drawn(y);
        return clock.now() - until >= AIM_MS || (row !== undefined && was?.id === row.id && was.y - from === row.y - offset);
      });
    },
    marks,
    pass,
    present,
    /** A finger on the glass at `y` for `ms`. Null when refused, else who was marked. `look` is the eye, just before it lifts. */
    press: (y: number, ms: number, look?: () => void) => {
      const under = at(y);
      if (!under) return undefined;
      const own = fold.down(under, true, null);
      pass(ms);
      const drawn = at(y);
      const { id, refused } = fold.aim(drawn ?? under, own);
      if (!refused) write(id, { finger: true, last: false });
      look?.();
      fold.touch(false);
      return { drawn, marked: refused ? null : id, under };
    },
    scroll: (by: number) => {
      offset = Math.min(Math.max(0, offset + by), Math.max(0, heightOf(frames()) - layout.viewport));
      fold.scrolled();
      // Whoever scrolls looks at the names again before the next tap.
      pass(DRAWN_MS + AIM_MS);
      past = [];
    },
    undo: (id: string) => {
      const held = new Map(fold.state());
      if (!held.has(id)) held.set(id, present.has(id));
      const after = everyone.filter((person) => person.id === id || frames().some((row) => row.id === person.id)).map((person, index) => ({ height: layout.row, id: person.id, y: layout.header + index * layout.row }));
      const moved = redraw(after, new Set(), undefined, fold.settled);
      write(id);
      fold.moved(moved);
    },
    yOf: (id: string) => {
      const row = frames().find((frame) => frame.id === id);
      return row ? row.y - offset + layout.row / 2 : null;
    },
  };
}

function dice(seed: number) {
  let at = seed;
  return (below: number) => {
    at = (at * 16807) % 2147483647;
    return at % below;
  };
}

describe('a finger on a name', () => {
  it('is one mark for the name it came down on, or is refused where the rows had just moved, at any rhythm', () => {
    const seen = { counted: 0, justAfterAMove: 0, refused: 0 };
    for (let seed = 1; seed <= 400; seed += 1) {
      const roll = dice(seed);
      const phone = screenOf(30);
      // Each round keeps a pace of its own, from very fast to slower than the wait.
      const pace = 150 + roll(4300);
      let last: string | null = null;
      for (let step = 0; step < 40; step += 1) {
        const move = roll(12);
        if (move === 0) phone.scroll(roll(600) - 200);
        else if (move === 1 && last) {
          phone.undo(last);
          last = null;
        }
        const y = 100 + roll(380);
        const [now, still, count] = [phone.at(y), phone.still(y), phone.marks.length];
        const was = now !== undefined && phone.present.has(now);
        const done = phone.press(y, 30 + roll(roll(8) === 0 ? 6000 : 120));
        if (done) {
          // Nothing slides away under a finger.
          expect(done.drawn).toBe(done.under);
          if (!still) seen.justAfterAMove += 1;
          if (done.marked === null) {
            seen.refused += 1;
            expect(still).toBe(false);
            expect(phone.marks).toHaveLength(count);
          } else {
            seen.counted += 1;
            expect(done.marked).toBe(now);
            expect(still).toBe(true);
            expect(phone.marks.slice(count)).toEqual([now]);
            expect(phone.present.has(done.marked)).toBe(!was);
            last = done.marked;
          }
        }
        phone.pass(roll(3) === 0 ? roll(FOLD_WAIT_MS + 2 * AIM_MS) : pace);
      }
    }
    // The rounds met every case.
    expect(seen.counted).toBeGreaterThan(5000);
    expect(seen.refused).toBeGreaterThan(50);
    expect(seen.justAfterAMove).toBe(seen.refused);
  });

  it.each([350, 500, 1000, 1200, 1900, 2000, 3000])('never refuses one name every %i ms, and does not hold marked rows for ever unless the taps are quick', (pace) => {
    for (let seed = 1; seed <= 40; seed += 1) {
      const roll = dice(seed);
      const phone = screenOf(40);
      for (let next = 0; next < 40; next += 1) {
        const id = `p${next}`;
        for (let y = phone.yOf(id); y === null || y > 460; y = phone.yOf(id)) phone.scroll(200);
        const y = phone.yOf(id)!;
        expect(phone.press(y, 80)?.marked).toBe(id);
        // The oldest rows have gone: no more stay than were tapped in the time they are held.
        const held = Array.from({ length: next + 1 }, (_, index) => `p${index}`).filter((marked) => phone.yOf(marked) !== null);
        if (pace * 0.8 >= QUICK_MS) expect(held.length).toBeLessThanOrEqual(Math.ceil(HOLD_MS / (pace * 0.8)) + 1);
        // Nothing moves for a quick tapper, who chose the next name before this tap ended.
        if (pace * 1.2 < QUICK_MS) expect(held).toHaveLength(next + 1);
        phone.pass(pace * 0.8 + roll(pace * 0.4) - 80);
      }
      expect(phone.marks).toHaveLength(40);
    }
  });

  it.each([[350], [500], [700], [1000], [2000], [400, 1200], [400, 400, 1200], [1200, 1200, 400]])('marks nobody but the name that was chosen, when the eye is a third of a second ahead of the finger: a tap every %i ms and so on', (...gaps) => {
    const EYE = 350;
    for (let seed = 1; seed <= 40; seed += 1) {
      const roll = dice(seed);
      const phone = screenOf(40);
      /** The next name to mark and where it is, once it is in reach. */
      const next = () => {
        for (let index = 0; index < 40; index += 1) {
          const [id, y] = [`p${index}`, phone.yOf(`p${index}`)];
          if (!phone.present.has(id)) return { id, y: y ?? Infinity };
        }
        return null;
      };
      let chosen = next();
      for (let tap = 0; chosen; tap += 1) {
        // Out of reach: scrolled, looked at again, and tapped.
        while (chosen.y > 450) {
          phone.scroll(200);
          phone.pass(roll(900));
          chosen = next()!;
          phone.pass(EYE);
        }
        const free = Math.round(gaps[tap % gaps.length]! * (0.9 + roll(20) / 100)) - 80;
        let early: ReturnType<typeof next> = null;
        const done = phone.press(chosen.y, 80, () => {
          if (free < EYE) early = next();
        });
        // A quick tap after slow ones can meet the guard; at one pace none does.
        if (gaps.length === 1 || done?.marked !== null) expect(done?.marked).toBe(chosen.id);
        if (free >= EYE) phone.pass(free - EYE);
        chosen = early ?? next();
        phone.pass(Math.min(free, EYE));
      }
      expect(phone.marks).toHaveLength(40);
    }
  });

  it('keeps the tapped row, and the names under it, in their place as the rows over it leave', () => {
    const phone = screenOf(30);
    phone.scroll(900);
    // Someone not here yet is over them, and stays.
    const names = [180, 240, 300, 360, 420].map((y) => phone.at(y)!);
    const under = phone.yOf(names[4]!);
    for (const id of names.slice(0, 4)) {
      phone.press(phone.yOf(id)!, 80);
      phone.pass(2000);
    }
    expect(phone.yOf(names[0]!)).toBeNull();
    expect(phone.yOf(names[4]!)).toBe(under);
  });

  it('is for the name it came down on when the row is drawn for someone else by the time it lifts', () => {
    const { fold, pass } = list();
    const own = fold.down('b', true, null);
    expect(fold.aim('c', own)).toMatchObject({ id: 'b', refused: false });
    // The same view, drawn for someone else and touched again before every finger has lifted: which one is not known.
    expect(fold.down('c', false, own).refused).toBe(true);
    fold.touch(false);
    // Its press can come a little late.
    expect(fold.aim('c', own)).toMatchObject({ id: 'b', refused: false });
    pass(500);
    // That finger is gone: this is a screen reader's press.
    expect(fold.aim('c', own)).toEqual({ id: 'c', refused: false });
  });

  it('refuses a finger that lands right after another list was opened', () => {
    const { fold, pass } = list();
    fold.clear();
    expect(fold.down('a', true, null).refused).toBe(true);
    fold.touch(false);
    pass(OPENED_MS);
    expect(fold.down('a', true, null).refused).toBe(false);
  });
});

/** One number from a bell curve round 0, mostly within 1. */
function spread(roll: (below: number) => number) {
  return Math.sqrt(-2 * Math.log((roll(9999) + 1) / 10_000)) * Math.cos((2 * Math.PI * roll(10_000)) / 10_000);
}

describe('sixteen names at a steady pace, with a hand’s own spread of a tenth', () => {
  it.each([500, 1000, 2000, 3000, 4000, 5000])('has no more than three refused in sixteen on the whole, at one every %i ms', (pace) => {
    const rounds = 400;
    let refused = 0;
    for (let seed = 1; seed <= rounds; seed += 1) {
      const roll = dice(seed * 7919);
      const phone = screenOf(24);
      for (let tap = 0; tap < 16; tap += 1) {
        const next = Array.from({ length: 24 }, (_, index) => `p${index}`).find((id) => !phone.present.has(id))!;
        const y = phone.yOf(next)!;
        // Out of sight: moved into view without a pause, so the pace alone is measured.
        const done = y < 460 ? phone.press(y, 80) : phone.press((phone.scroll(300), phone.yOf(next)!), 80);
        if (done?.marked === null) refused += 1;
        phone.pass(Math.max(100, pace * (1 + spread(roll) / 10)) - 80);
      }
    }
    expect(refused / rounds).toBeLessThanOrEqual(3);
  });
});

describe('the wait when nobody is left to mark', () => {
  const last = { finger: true, last: true };

  it('is short, and counts from the last tap although a longer one was running', () => {
    const { fold, pass, tap } = list();
    tap('a');
    pass(1000);
    fold.tap('b', false, last);
    pass(DONE_WAIT_MS - 1);
    expect(fold.state().size).toBe(2);
    pass(1);
    expect(fold.state().size).toBe(0);
  });

  it('is the long one again once someone is to mark again', () => {
    const { fold, pass } = list();
    fold.tap('a', false, last);
    pass(DONE_WAIT_MS - 100);
    fold.tap('a', true);
    pass(FOLD_WAIT_MS - 1);
    expect(fold.state().size).toBe(1);
    pass(1);
    expect(fold.state().size).toBe(0);
  });
});
