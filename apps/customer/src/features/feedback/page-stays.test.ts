import { act, renderHook } from '@testing-library/react-native';
import { Keyboard } from 'react-native';

import { useFieldInSight } from './use-field-in-sight';

/**
 * The form's page as a phone lays it out: it scrolls, it ends, and its fields stand where the scroll puts
 * them. The page may move by itself only for the field being typed in, and only when something new covers it.
 */

type Listener = (event: { endCoordinates: { screenY: number } }) => void;
const listeners: Record<string, Listener> = {};

const BAR = 100;
const COVER = 44;
/** Where a keyboard starts. */
const KEYS = 480;

async function form() {
  jest.spyOn(Keyboard, 'addListener').mockImplementation(((name: string, listener: Listener) => {
    listeners[name] = listener;
    return { remove: jest.fn() };
  }) as never);
  /** The page's own view on the screen, the scroll, and all that is on the page but the room at its end. */
  const page = { bottom: 700, content: 1700, offset: 0 };
  const field = (top: number) => {
    const box = { height: 96, top };
    return { box, view: { measureInWindow: (say: (x: number, y: number, width: number, height: number) => void) => say(0, box.top - page.offset, 360, box.height) } };
  };
  const fields = { hotel: field(700), overall: field(350) };
  const { result } = await renderHook(() =>
    useFieldInSight({
      barBottom: BAR,
      cover: COVER,
      offset: () => page.offset,
      scroll: {
        current: {
          measureInWindow: (say: (x: number, y: number, width: number, height: number) => void) => say(0, 0, 360, page.bottom),
          scrollTo: ({ y }: { y: number }) => {
            page.offset = Math.min(y, end());
          },
        },
      } as never,
    })
  );
  const end = () => Math.max(0, page.content + Math.max(COVER, result.current.inset + 16) - page.bottom);
  /** Something on the page changed: a phone moves the scroll only when the page now ends before it, and says so. */
  const laidOut = (change: () => void) =>
    act(async () => {
      change();
      page.offset = Math.min(page.offset, end());
      result.current.onRoom();
    });
  const keyboard = async (top: number | null) => {
    const { inset } = result.current;
    await act(async () => (top === null ? listeners.keyboardDidHide! : listeners.keyboardDidShow!)({ endCoordinates: { screenY: top ?? 800 } }));
    if (result.current.inset !== inset) await laidOut(() => undefined);
  };
  return {
    fields,
    focus: (name: keyof typeof fields) => act(async () => result.current.onField(fields[name].view as never)),
    keyboard,
    laidOut,
    leave: (name: keyof typeof fields) => act(async () => result.current.onLeave(fields[name].view as never)),
    page,
    room: () => result.current.room,
    /** The traveller's own scroll, by finger, wheel or screen reader. */
    scroll: (to: number) => {
      page.offset = Math.min(to, end());
    },
    /** Where a field stands on the screen. */
    stands: (name: keyof typeof fields) => ({ bottom: fields[name].box.top - page.offset + fields[name].box.height, top: fields[name].box.top - page.offset }),
    /** A letter, which may make the field taller. */
    type: async (name: keyof typeof fields, taller = 0) => {
      await act(async () => (result.current as { onType?: () => void }).onType?.());
      if (taller)
        await laidOut(() => {
          fields[name].box.height += taller;
          page.content += taller;
        });
    },
  };
}
type Form = Awaited<ReturnType<typeof form>>;

const KEYBOARDS: Record<string, (on: Form) => Promise<void>> = {
  'hidden with Back, the field keeping the focus': async (on) => {
    await on.focus('overall');
    await on.keyboard(KEYS);
    await on.type('overall');
    await on.keyboard(null);
  },
  'gone, and no field in use': async (on) => {
    await on.focus('overall');
    await on.keyboard(KEYS);
    await on.type('overall');
    await on.leave('overall');
    await on.keyboard(null);
  },
  'a hardware one, the field keeping the focus': async (on) => {
    await on.focus('overall');
    await on.type('overall');
  },
  up: async (on) => {
    await on.focus('overall');
    await on.keyboard(KEYS);
    await on.type('overall');
  },
};

const CHANGES: Record<string, (on: Form) => Promise<void>> = {
  'a second row of photos': (on) => on.laidOut(() => (on.page.content += 120)),
  'photos one by one': async (on) => {
    await on.laidOut(() => (on.page.content += 120));
    await on.laidOut(() => undefined);
    await on.laidOut(() => (on.page.content += 120));
  },
  'a photo taken away': (on) => on.laidOut(() => (on.page.content -= 120)),
  '“Not sent” coming': (on) => on.laidOut(() => (on.page.bottom -= 90)),
  '“Not sent” coming and going': async (on) => {
    await on.laidOut(() => (on.page.bottom -= 90));
    await on.laidOut(() => (on.page.bottom += 90));
  },
  'the line about a refused photo': (on) => on.laidOut(() => (on.page.content += 42)),
  'a larger text size': (on) =>
    on.laidOut(() => {
      on.fields.overall.box.top += 60;
      on.fields.overall.box.height += 70;
      on.page.content += 500;
    }),
  'the phone turned': (on) =>
    on.laidOut(() => {
      on.page.bottom = 360;
      on.page.content -= 150;
    }),
};

describe.each(Object.keys(KEYBOARDS))('scrolled away from the field, the keyboard %s', (keyboard) => {
  it.each(Object.keys(CHANGES))('the page stays where the traveller put it: %s', async (change) => {
    const on = await form();
    await KEYBOARDS[keyboard]!(on);
    on.scroll(800);
    const { offset } = on.page;
    expect(on.stands('overall').bottom).toBeLessThan(BAR);
    await CHANGES[change]!(on);
    expect(on.page.offset).toBe(offset);
  });
});

describe('scrolled away from the field', () => {
  it('the page stays as the keyboard goes, and the field does not change its height behind the traveller’s back', async () => {
    const on = await form();
    await KEYBOARDS.up!(on);
    const room = on.room();
    on.scroll(800);
    await on.keyboard(null);
    expect(on.page.offset).toBe(800);
    expect(on.room()).toBe(room);
  });

  it('the page stays as a keyboard already up changes its height', async () => {
    const on = await form();
    await KEYBOARDS.up!(on);
    on.scroll(800);
    await on.keyboard(KEYS - 50);
    expect(on.page.offset).toBe(800);
  });

  it('the page stays with the field half out of sight too, as a keyboard already up shrinks a little', async () => {
    const on = await form();
    await KEYBOARDS.up!(on);
    on.scroll(300);
    expect(on.stands('overall').top).toBeLessThan(BAR);
    expect(on.stands('overall').bottom).toBeGreaterThan(BAR);
    await on.keyboard(KEYS + 40);
    expect(on.page.offset).toBe(300);
  });

  it('the page stays when the phone itself puts the keyboard back, as after choosing photos', async () => {
    const on = await form();
    await KEYBOARDS.up!(on);
    on.scroll(800);
    await on.keyboard(null);
    await on.keyboard(KEYS);
    expect(on.page.offset).toBe(800);
  });
});

describe('the field being typed in', () => {
  it('stays in sight as it grows, also when the traveller had scrolled it half under the keyboard', async () => {
    const on = await form();
    await on.focus('hotel');
    await on.keyboard(KEYS);
    expect(on.stands('hotel').bottom).toBe(KEYS - 16);
    await on.type('hotel', 24);
    expect(on.stands('hotel').bottom).toBe(KEYS - 16);
    on.scroll(on.page.offset - 60);
    await on.type('hotel', 24);
    expect(on.stands('hotel').bottom).toBe(KEYS - 16);
  });

  it('comes back into sight for the traveller who types again after scrolling away', async () => {
    const on = await form();
    await KEYBOARDS.up!(on);
    on.scroll(800);
    await on.type('overall', 24);
    expect(on.stands('overall').top).toBeGreaterThanOrEqual(BAR);
  });

  it('is brought up by a keyboard called for by a tap on it', async () => {
    const on = await form();
    await on.focus('hotel');
    await on.keyboard(null);
    on.scroll(150);
    await on.keyboard(KEYS);
    expect(on.stands('hotel').bottom).toBe(KEYS - 16);
  });

  it('is kept clear of a foot that grows over it, after a scroll that left it in sight', async () => {
    const on = await form();
    await on.focus('hotel');
    on.scroll(on.page.offset + 20);
    const { bottom } = on.stands('hotel');
    await on.laidOut(() => (on.page.bottom = bottom));
    expect(on.stands('hotel').bottom).toBe(on.page.bottom - COVER - 16);
  });

  it('is brought up at the page’s end too, where the scroll cannot go the whole way until the keyboard has its room', async () => {
    const on = await form();
    on.page.content = 830;
    await on.focus('hotel');
    await on.keyboard(KEYS);
    expect(on.stands('hotel').bottom).toBe(KEYS - 16);
  });
});
