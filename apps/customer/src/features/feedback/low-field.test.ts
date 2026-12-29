import { act, renderHook } from '@testing-library/react-native';
import { Keyboard } from 'react-native';

import { useFieldInSight } from './use-field-in-sight';

/**
 * A tap on a field low on the page, moment by moment: the page starts to scroll, the keyboard comes while
 * it still moves, and the page gets its room at the end a little later. Wherever these fall, the field
 * ends clear of the keyboard; and a scroll of the traveller's own, which arrives in steps, stands.
 */

type Say = (x: number, y: number, width: number, height: number) => void;
type Listener = (event: { endCoordinates: { screenY: number } }) => void;

const BAR = 100;
const COVER = 44;
/** Where the keyboard starts. */
const KEYS = 480;
const FIELD = 96;
const FRAME = 16;
/** How far a finger takes the page in one frame. */
const STEP = 30;

/** A phone with one field at `fieldTop` on its page, the page scrolled to `at`. `late`: it answers what is measured a moment later. */
async function phone({ at, fieldTop, glide, late }: { at: number; fieldTop: number; glide: number; late: boolean }) {
  const listeners: Record<string, Listener> = {};
  jest.spyOn(Keyboard, 'addListener').mockImplementation(((name: string, listener: Listener) => {
    listeners[name] = listener;
    return { remove: jest.fn() };
  }) as never);
  let clock = 1_000_000;
  jest.spyOn(Date, 'now').mockImplementation(() => clock);
  const page = { bottom: 700, content: 1700, offset: at };
  let moving: { from: number; time: number; to: number } | null = null;
  let inset = 0;
  const answers: (() => void)[] = [];
  const measured = (top: () => number, height: () => number) => ({
    measureInWindow: (say: Say) => {
      const answer = () => say(0, top(), 360, height());
      if (late) answers.push(answer);
      else answer();
    },
  });
  const field = measured(
    () => fieldTop - page.offset,
    () => FIELD
  );
  const scroll = {
    current: {
      ...measured(
        () => 0,
        () => page.bottom
      ),
      scrollTo: ({ y }: { y: number }) => {
        moving = { from: page.offset, time: 0, to: y };
      },
    },
  };
  const { result, unmount } = await renderHook(() => useFieldInSight({ barBottom: BAR, cover: COVER, offset: () => page.offset, scroll: scroll as never }));
  const end = () => Math.max(0, page.content + Math.max(COVER, inset + 16) - page.bottom);
  const happens = (what: () => void) =>
    act(async () => {
      what();
      for (let answer = answers.shift(); answer; answer = answers.shift()) answer();
    });
  return {
    /** The page grows by the keyboard's room, if it asked for some. */
    commit: async () => {
      if (result.current.inset === inset) return;
      inset = result.current.inset;
      await happens(() => result.current.onRoom());
    },
    /** How far the field stands above the keyboard. */
    clear: () => KEYS - (fieldTop - page.offset + FIELD),
    /** A finger takes the page towards `to` for at most `ms`, and stops whatever scroll was under way. */
    drag: (to: number, ms = Number.POSITIVE_INFINITY) => {
      const goal = Math.min(end(), Math.max(0, to));
      for (let time = 0; time < ms && page.offset !== goal; time += FRAME) {
        clock += FRAME;
        moving = null;
        page.offset += Math.sign(goal - page.offset) * Math.min(STEP, Math.abs(goal - page.offset));
      }
    },
    keyboard: () => happens(() => listeners.keyboardDidShow!({ endCoordinates: { screenY: KEYS } })),
    page,
    /** A second row of photos under the field. */
    photos: async () => {
      page.content += 120;
      await happens(() => result.current.onRoom());
    },
    tap: () => happens(() => result.current.onField(field as never)),
    unmount,
    /** Time goes by, frame by frame, and the page with it. */
    wait: (ms: number) => {
      for (let time = 0; time < ms; time += FRAME) {
        clock += FRAME;
        if (!moving) continue;
        moving.time += FRAME;
        const done = Math.min(1, moving.time / glide);
        page.offset = Math.min(end(), moving.from + (moving.to - moving.from) * (1 - (1 - done) ** 2));
        if (done === 1) moving = null;
      }
    },
  };
}

afterEach(() => jest.restoreAllMocks());

/** Where the page stands, and where on it a field is tapped: from high enough for any keyboard to behind the foot, and under the bar. */
const PLACES = [
  { at: 0, tops: [450, 500, 540, 545, 560, 600, 650] },
  { at: 300, tops: [360, 800, 860, 900, 950] },
].flatMap(({ at, tops }) => tops.map((fieldTop) => ({ at, fieldTop })));

const PHONES = [false, true].flatMap((late) => [250, 300].map((glide) => ({ glide, late })));

describe.each(PHONES)('a tapped field ends clear of the keyboard, on a phone that scrolls for $glide ms (measuring late: $late)', ({ glide, late }) => {
  it.each(PLACES)('at $fieldTop on the page, scrolled to $at', async ({ at, fieldTop }) => {
    const under: string[] = [];
    for (const keyboard of [0, 48, 96, 160, 240, 320, 400]) {
      for (const commit of [16, 32]) {
        const on = await phone({ at, fieldTop, glide, late });
        await on.tap();
        on.wait(keyboard);
        await on.keyboard();
        on.wait(commit);
        await on.commit();
        on.wait(1000);
        if (on.clear() < 0) under.push(`${Math.round(-on.clear())} points under, the keyboard after ${keyboard} ms and its room ${commit} ms later`);
        await on.unmount();
      }
    }
    expect(under).toEqual([]);
  });
});

/** Far enough for the field, tapped 250 points above the foot or lower, to be out of sight; or only a little back, half under the keyboard again. */
const SCROLLS = { back: -400, 'a little back': -60, on: 700 } as const;

describe.each(Object.keys(SCROLLS) as (keyof typeof SCROLLS)[])('the traveller scrolls %s, in steps', (way) => {
  const fieldTop = 900;
  const start = () => phone({ at: 300, fieldTop, glide: 300, late: false });

  it.each([0, 160, 400])('after the keyboard has come, %i ms after the tap: nothing pulls the page back', async (keyboard) => {
    const on = await start();
    await on.tap();
    on.wait(keyboard);
    await on.keyboard();
    on.wait(16);
    await on.commit();
    on.wait(1000);
    on.drag(on.page.offset + SCROLLS[way]);
    const { offset } = on.page;
    await on.photos();
    on.wait(1000);
    expect(on.page.offset).toBe(offset);
  });
});

describe.each(['back', 'on'] as const)('the traveller scrolls %s while the keyboard is coming, in steps', (way) => {
  it.each([0, 48, 96, 160, 240])('the page ends where their finger left it, the keyboard after %i ms', async (keyboard) => {
    for (const before of [0, 48, 96]) {
      const on = await phone({ at: 300, fieldTop: 900, glide: 300, late: false });
      await on.tap();
      on.wait(keyboard);
      const goal = way === 'back' ? 0 : 1000;
      on.drag(goal, before);
      await on.keyboard();
      on.drag(goal, 32);
      await on.commit();
      on.drag(goal);
      const { offset } = on.page;
      expect(offset).toBe(goal);
      await on.photos();
      on.wait(1000);
      expect(on.page.offset).toBe(offset);
      await on.unmount();
    }
  });
});
