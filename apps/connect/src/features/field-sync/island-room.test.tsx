import { act, renderHook, screen } from '@testing-library/react-native';
import { Dimensions, Platform, StyleSheet } from 'react-native';

import { renderWithTheme } from '@/test/render';

import { compactRoom, islandIn } from './island-motion';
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
