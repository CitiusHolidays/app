import { act, renderHook, screen } from '@testing-library/react-native';
import { Platform, StyleSheet } from 'react-native';

import { renderWithTheme } from '@/test/render';

import { islandIn } from './island-motion';
import { IslandRoom, useIslandRoom } from './status-layer';

// The status layer reads the session, the outbox, the sync queue and the trip; none matter here.
jest.mock('@/features/gate/session', () => ({ useStaffSession: () => ({ gate: { kind: 'staff', offline: false }, online: true }) }));
jest.mock('@/features/expenses/outbox-context', () => ({ useOutbox: () => ({ items: [] }) }));
jest.mock('@/features/field-sync/field-sync-context', () => ({ useFieldSync: () => ({ items: [] }) }));
jest.mock('@/features/trips/trips-context', () => ({ useTrips: () => ({ selected: null }) }));
jest.mock('expo-sqlite/kv-store', () => ({ __esModule: true, default: { getItemSync: () => null, setItemSync: () => undefined } }));

// The island takes room at the top of the content on Android only.
describe('the island room', () => {
  beforeEach(() => jest.replaceProperty(Platform, 'OS', 'android'));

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
    const shift = result.current.shift;
    expect(shift).toBeDefined();
    const set = jest.spyOn(shift!, 'set');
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
    const shifts = jest.spyOn(shift!, 'set');
    const entrance = islandIn({ height, shift: shift! }, false)({ targetHeight: 44.4 } as Parameters<ReturnType<typeof islandIn>>[0]);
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
    const entrance = islandIn({ height, shift: shift! }, true)({ targetHeight: 40 } as Parameters<ReturnType<typeof islandIn>>[0]);
    expect(height.get()).toBe(52);
    expect(shift!.get()).toBe(0);
    expect(entrance.initialValues).toEqual({ opacity: 0 });
  });

  it('takes no room and moves nothing on iOS, where the island hangs over the content', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    const { result } = await renderHook(() => useIslandRoom());
    expect(result.current.shift).toBeUndefined();
    await renderWithTheme(<IslandRoom room={result.current} />);
    expect(screen.queryByTestId('island-room', { includeHiddenElements: true })).toBeNull();
  });
});
