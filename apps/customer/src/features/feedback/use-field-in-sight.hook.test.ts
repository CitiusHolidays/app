import { act, renderHook } from '@testing-library/react-native';
import { Keyboard } from 'react-native';

import { useFieldInSight } from './use-field-in-sight';

type Listener = (event: { endCoordinates: { screenY: number } }) => void;
const listeners: Record<string, Listener> = {};
const removed = jest.fn();

/** A view that stands from `top` to `bottom` on the screen. */
const standing = (top: number, bottom: number) => ({ measureInWindow: (say: (x: number, y: number, width: number, height: number) => void) => say(0, top, 360, bottom - top) });

const BAR = 100;
/** The foot's fade over the end of the page's view, which ends at 800. */
const COVER = 44;
const scrollTo = jest.fn();

async function form() {
  jest.spyOn(Keyboard, 'addListener').mockImplementation(((name: string, listener: Listener) => {
    listeners[name] = listener;
    return { remove: removed };
  }) as never);
  scrollTo.mockClear();
  removed.mockClear();
  const scroll = { current: { ...standing(0, 800), scrollTo } } as never;
  const { result, unmount } = await renderHook(() => useFieldInSight({ barBottom: BAR, cover: COVER, offset: () => 40, scroll }));
  return {
    keyboard: (top: number | null) => act(async () => (top === null ? listeners.keyboardDidHide! : listeners.keyboardDidShow!)({ endCoordinates: { screenY: top ?? 800 } })),
    now: () => result.current,
    on: (field: object) => act(async () => result.current.onField(field as never)),
    resized: () => act(async () => result.current.onRoom()),
    unmount,
  };
}

/** Where the scroll goes for a field that ends at `bottom` to stand 16 points over `edge`. */
const over = (edge: number, bottom: number) => ({ animated: true, y: 40 + bottom + 16 - edge });

it('follows the keyboard: room for it, the field above it, and both gone with it', async () => {
  const { keyboard, now, on, resized, unmount } = await form();
  await on(standing(600, 700));
  expect(scrollTo).not.toHaveBeenCalled();
  await keyboard(500);
  expect(now().inset).toBe(300);
  // The room is in: now there is somewhere to scroll to.
  await resized();
  expect(now().room).toBe(500 - BAR - 32);
  expect(scrollTo).toHaveBeenLastCalledWith(over(500, 700));
  // Another field, with the keyboard still up.
  await on(standing(450, 520));
  expect(scrollTo).toHaveBeenLastCalledWith(over(500, 520));

  await keyboard(null);
  await resized();
  expect(now().inset).toBe(0);
  expect(now().room).toBe(800 - COVER - BAR - 32);
  await unmount();
  expect(removed).toHaveBeenCalledTimes(2);
});

it('keeps the field clear of the foot when no keyboard is on the screen: a hardware one, or a screen reader', async () => {
  const { now, on } = await form();
  await on(standing(450, 550));
  expect(scrollTo).not.toHaveBeenCalled();
  // Tab, or Next: the next field stands behind the Send button.
  await on(standing(690, 786));
  expect(scrollTo).toHaveBeenLastCalledWith(over(800 - COVER, 786));
  expect(now().room).toBe(800 - COVER - BAR - 32);
});

it('counts the foot too when the keyboard is only its strip of tools', async () => {
  const { keyboard, on } = await form();
  await on(standing(690, 730));
  await keyboard(780);
  await on(standing(690, 786));
  expect(scrollTo).toHaveBeenLastCalledWith(over(800 - COVER, 786));
});

it('looks again when the page or the foot changes size, but not for a field that was left', async () => {
  const { now, on, resized } = await form();
  const [first, second] = [standing(600, 700), standing(690, 786)];
  await on(first);
  await on(second);
  // The next field can have the focus before the last one says it lost it.
  await act(async () => now().onLeave(first as never));
  scrollTo.mockClear();
  await resized();
  expect(scrollTo).toHaveBeenCalledTimes(1);
  await act(async () => now().onLeave(second as never));
  scrollTo.mockClear();
  await resized();
  expect(scrollTo).not.toHaveBeenCalled();
  expect(now().room).toBeNull();
});
