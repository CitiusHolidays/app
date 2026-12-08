import { act, renderHook, screen } from '@testing-library/react-native';
import { Platform, StyleSheet } from 'react-native';

import { renderWithTheme } from '@/test/render';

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

  it('is a plain spacer: its height lands in one frame, with no animated height', async () => {
    const room = { height: 60, place: () => undefined, shift: undefined };
    await renderWithTheme(<IslandRoom room={room} />);
    const spacer = screen.getByTestId('island-room', { includeHiddenElements: true });
    // A plain style object: not an animated style, no transition on height.
    expect(spacer.props.style).toEqual({ height: 60 });
    const style = StyleSheet.flatten(spacer.props.style) as Record<string, unknown>;
    expect(style.transitionProperty).toBeUndefined();
    expect(style.animationName).toBeUndefined();
  });

  it('slides the content from where it was (minus the change) back to rest as the room changes', async () => {
    const { result } = await renderHook(() => useIslandRoom());
    expect(result.current.height).toBe(0);
    const shift = result.current.shift;
    expect(shift).toBeDefined();
    const set = jest.spyOn(shift!, 'set');
    await act(async () => result.current.place(60));
    expect(result.current.height).toBe(60);
    // First on the same commit as the new height: the content back up by the 60 it moved down.
    expect(set.mock.calls[0]?.[0]).toBe(-60);
    // Then eased to rest (the test's withTiming jumps to its target).
    expect(set.mock.calls.at(-1)?.[0]).toBe(0);
  });

  it('takes no room and moves nothing on iOS, where the island hangs over the content', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    const { result } = await renderHook(() => useIslandRoom());
    expect(result.current.shift).toBeUndefined();
    await renderWithTheme(<IslandRoom room={result.current} />);
    expect(screen.queryByTestId('island-room', { includeHiddenElements: true })).toBeNull();
  });
});
