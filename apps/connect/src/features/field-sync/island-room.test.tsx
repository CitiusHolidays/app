import { EASE_SLIDE, motion } from '@citius/ui';
import { act, renderHook, screen } from '@testing-library/react-native';
import { Dimensions, Platform, StyleSheet } from 'react-native';
import { withTiming } from 'react-native-reanimated';

import { renderWithTheme } from '@/test/render';

import { compactRoom, islandIn, ROOM_TIMING } from './island-motion';
import { IslandRoom, useIslandRoom } from './status-layer';

// The status layer reads the session, the outbox, the sync queue and the trip; none matter here.
jest.mock('@/features/gate/session', () => ({ useStaffSession: () => ({ gate: { kind: 'staff', offline: false }, online: true }) }));
jest.mock('@/features/expenses/outbox-context', () => ({ useOutbox: () => ({ items: [] }) }));
jest.mock('@/features/field-sync/field-sync-context', () => ({ useFieldSync: () => ({ items: [] }) }));
jest.mock('@/features/trips/trips-context', () => ({ useTrips: () => ({ selected: null }) }));
jest.mock('expo-sqlite/kv-store', () => ({ __esModule: true, default: { getItemSync: () => null, setItemSync: () => undefined } }));

// The island takes room at the top of the content on both platforms (R3): on iOS it no longer
// hangs over the trip card's date line.
describe.each(['android', 'ios'] as const)('the island room on %s', (os) => {
  beforeEach(() => jest.replaceProperty(Platform, 'OS', os));

  it('is a spacer whose height jumps to the room, never timed', async () => {
    const { result } = await renderHook(() => useIslandRoom());
    await renderWithTheme(<IslandRoom room={result.current} />);
    const spacer = screen.getByTestId('island-room', { includeHiddenElements: true });
    expect(StyleSheet.flatten(spacer.props.style)).toMatchObject({ height: 0 });
    const set = jest.spyOn(result.current.height, 'set');
    await act(async () => result.current.place(60));
    // One write of the final height: no timing, no steps.
    expect(set.mock.calls).toEqual([[60]]);
    expect(result.current.height.get()).toBe(60);
  });

  it('slides the content from where it was (minus the change) back to rest, with the new height', async () => {
    const { result } = await renderHook(() => useIslandRoom());
    const set = jest.spyOn(result.current.shift, 'set');
    await act(async () => result.current.place(60));
    // First, in the same UI-thread write as the new height: the content back up by the 60 it moved down.
    expect(set.mock.calls[0]?.[0]).toBe(-60);
    // Then eased to rest (the test's withTiming jumps to its target).
    expect(set.mock.calls.at(-1)?.[0]).toBe(0);
    // The same room again moves nothing.
    set.mockClear();
    await act(async () => result.current.place(60));
    expect(set).not.toHaveBeenCalled();
  });

  it('opens the room as the island starts to draw, from the size its entrance is handed', async () => {
    const { result } = await renderHook(() => useIslandRoom());
    const { height, shift } = result.current;
    const shifts = jest.spyOn(shift, 'set');
    const entrance = islandIn({ height, shift }, false)({ targetHeight: 44.4 } as Parameters<ReturnType<typeof islandIn>>[0]);
    // The capsule's height and the gap under it, in the same UI-thread call that starts the entrance.
    expect(height.get()).toBe(Math.round(44.4 + 12));
    expect(shifts.mock.calls[0]?.[0]).toBe(-height.get());
    // It grows from 0.92 and fades in: never from nothing.
    expect(entrance.initialValues).toMatchObject({ opacity: 0, transform: [{ scale: 0.92 }] });
    // Its layout then reports the same room: nothing moves twice.
    shifts.mockClear();
    await act(async () => result.current.place(44.4 + 12));
    expect(shifts).not.toHaveBeenCalled();
  });

  it('opens the room at once under reduced motion, and only fades the island in', async () => {
    const { result } = await renderHook(() => useIslandRoom());
    const { height, shift } = result.current;
    const entrance = islandIn({ height, shift }, true)({ targetHeight: 40 } as Parameters<ReturnType<typeof islandIn>>[0]);
    expect(height.get()).toBe(52);
    expect(shift.get()).toBe(0);
    expect(entrance.initialValues).toEqual({ opacity: 0 });
  });
});

// Headcount keeps the room open while the screen is (the list never moves under a finger).
describe.each(['android', 'ios'] as const)('a kept island room on %s', (os) => {
  beforeEach(() => jest.replaceProperty(Platform, 'OS', os));

  it('is open from the first frame at the compact island’s size, and the island arriving moves nothing', async () => {
    const { result } = await renderHook(() => useIslandRoom({ kept: true }));
    const { height, shift } = result.current;
    const opened = height.get();
    expect(opened).toBe(Math.round(36 + 2 * StyleSheet.hairlineWidth + 12));
    const shifts = jest.spyOn(shift, 'set');
    islandIn(result.current, false)({ targetHeight: 36 + 2 * StyleSheet.hairlineWidth } as Parameters<ReturnType<typeof islandIn>>[0]);
    await act(async () => result.current.place(0));
    expect(height.get()).toBe(opened);
    expect(shifts).not.toHaveBeenCalled();
  });

  it('grows once for a taller island (the upload card), then holds that size as it goes', async () => {
    const { result } = await renderHook(() => useIslandRoom({ kept: true }));
    const opened = result.current.height.get();
    const shifts = jest.spyOn(result.current.shift, 'set');
    await act(async () => result.current.place(74));
    expect(result.current.height.get()).toBe(74);
    // The content slides from where it was by the growth alone.
    expect(shifts.mock.calls[0]?.[0]).toBe(-(74 - opened));
    shifts.mockClear();
    await act(async () => result.current.place(49));
    await act(async () => result.current.place(0));
    expect(result.current.height.get()).toBe(74);
    expect(shifts).not.toHaveBeenCalled();
  });

  it('makes room for text the reader has made larger', () => {
    // Up to about twice the size the 36pt capsule holds the label; past that the line sets it.
    expect(compactRoom(1)).toBe(compactRoom(2));
    expect(compactRoom(3)).toBe(Math.round(16 * 3 + 2 * StyleSheet.hairlineWidth + 12));
  });

  it('follows the reader making text larger while the screen is open, at once and with no slide', async () => {
    const window = Dimensions.get('window');
    const textSize = async (fontScale: number) => {
      await act(async () => Dimensions.set({ screen: { ...window, fontScale }, window: { ...window, fontScale } }));
    };
    try {
      await textSize(1);
      const { result } = await renderHook(() => useIslandRoom({ kept: true }));
      const shifts = jest.spyOn(result.current.shift, 'set');
      await textSize(3);
      expect(result.current.height.get()).toBe(compactRoom(3));
      // The island arriving at that size finds its room there.
      islandIn(result.current, false)({ targetHeight: compactRoom(3) - 12 } as Parameters<ReturnType<typeof islandIn>>[0]);
      expect(result.current.height.get()).toBe(compactRoom(3));
      expect(shifts).not.toHaveBeenCalled();
    } finally {
      await textSize(window.fontScale);
    }
  });
});

/** Where a cubic-bezier curve (CSS control points) stands at `x` of its time, 0 to 1. */
function curveAt([x1, y1, x2, y2]: readonly [number, number, number, number], x: number) {
  const along = (t: number, a: number, b: number) => 3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t * t * b + t ** 3;
  let low = 0;
  let high = 1;
  for (let step = 0; step < 50; step += 1) {
    const mid = (low + high) / 2;
    if (along(mid, x1, x2) < x) low = mid;
    else high = mid;
  }
  return along((low + high) / 2, y1, y2);
}

/** How far a slide of `distance` moves in each 60 Hz frame of `duration` ms on `curve`. */
function frameSteps(curve: readonly [number, number, number, number], duration: number, distance: number) {
  const frames = Math.ceil(duration / (1000 / 60));
  const at = Array.from({ length: frames + 1 }, (_, frame) => distance * curveAt(curve, Math.min(1, (frame * 1000) / 60 / duration)));
  return at.slice(1).map((place, frame) => place - at[frame]!);
}

describe('the island room slide', () => {
  it('moves the content no further in any frame than twice its mean, so the room never lands in one step', async () => {
    const room = compactRoom(1);
    const { result } = await renderHook(() => useIslandRoom());
    jest.mocked(withTiming).mockClear();
    await act(async () => result.current.place(room));
    expect(withTiming).toHaveBeenLastCalledWith(0, ROOM_TIMING);
    expect(ROOM_TIMING).toEqual({ duration: motion.morph, easing: EASE_SLIDE });

    // The whole room (49 pt) over the morph's 280 ms: about 2.9 pt a frame on average at 60 Hz. The
    // morph's own curve put about 11 pt (30 px on a Pixel, twice that at 30 fps) into one frame mid-
    // slide, between frames a third of that: it read as a jump.
    const mean = room / Math.ceil(motion.morph / (1000 / 60));
    expect(Math.max(...frameSteps(motion.easeSlide, motion.morph, room))).toBeLessThan(2 * mean);
    expect(Math.max(...frameSteps(motion.easeInOut, motion.morph, room))).toBeGreaterThan(3 * mean);
  });
});
