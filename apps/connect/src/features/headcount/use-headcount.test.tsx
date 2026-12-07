import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { AppStoreProvider } from '@/lib/app-store';
import type { KeyValueStore } from '@/lib/storage/kv';

import { headcountKey, headcountMarkKey, startHeadcount, togglePresent } from './headcount';
import { useHeadcount } from './use-headcount';

let mockStore: KeyValueStore;
jest.mock('@/lib/storage/device-store', () => ({ openDeviceStore: async () => mockStore }));

const wrapper = ({ children }: { children: ReactNode }) => <AppStoreProvider fallback={null}>{children}</AppStoreProvider>;

describe('useHeadcount', () => {
  beforeEach(() => {
    mockStore = jest.requireActual('@/lib/storage/memory-store').createMemoryStore();
  });
  afterEach(() => jest.useRealTimers());

  it('saves nothing before today’s record is read, so a fresh start cannot overwrite it', async () => {
    const now = new Date(2026, 10, 6, 9, 0).getTime();
    jest.useFakeTimers({ advanceTimers: true, now });
    const key = headcountKey('jc_test_1', '2026-11-06');
    await mockStore.setJSON(key, togglePresent(startHeadcount('jc_test_1', now), 't_9', now));
    // The encrypted store is slow to answer for today's record.
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const memory = mockStore;
    mockStore = { ...memory, getJSON: async (name) => (name === key ? gate.then(() => memory.getJSON(name)) : memory.getJSON(name)) } as KeyValueStore;

    const { result } = await renderHook(() => useHeadcount('jc_test_1'), { wrapper });
    await waitFor(() => expect(result.current).toBeTruthy());
    expect(result.current.loaded).toBe(false);
    expect(result.current.toggle('t_1')).toBeNull();
    expect(result.current.newStop('Lunch')).toBeNull();

    await act(async () => release());
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.state?.stops).toHaveLength(1);
    expect(result.current.state?.stops[0]?.present).toEqual(['t_9']);
  });

  it('moves to a fresh day at midnight without the screen being reopened', async () => {
    jest.useFakeTimers({ now: new Date(2026, 10, 6, 23, 59, 30) });
    const { result } = await renderHook(() => useHeadcount('jc_test_1'), { wrapper });
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.state?.day).toBe('2026-11-06');
    await act(async () => result.current.toggle('t_1'));
    expect(result.current.state?.stops[0]?.present).toEqual(['t_1']);

    await act(async () => {
      jest.advanceTimersByTime(2 * 60_000);
    });
    await waitFor(() => expect(result.current.state?.day).toBe('2026-11-07'));
    expect(result.current.state?.stops[0]?.present).toEqual([]);
  });

  it("writes only the tapped traveller's row, never the whole day, and reads it back after a restart", async () => {
    const now = new Date(2026, 10, 6, 9, 0).getTime();
    jest.useFakeTimers({ advanceTimers: true, now });
    const key = headcountKey('jc_test_1', '2026-11-06');
    const saved = togglePresent(startHeadcount('jc_test_1', now), 't_9', now);
    await mockStore.setJSON(key, saved);
    const writes = jest.spyOn(mockStore, 'setJSON');

    const first = await renderHook(() => useHeadcount('jc_test_1'), { wrapper });
    await waitFor(() => expect(first.result.current.loaded).toBe(true));
    await act(async () => first.result.current.toggle('t_1'));
    await act(async () => first.result.current.toggle('t_9'));
    const stopId = saved.stops[0]?.id ?? '';
    expect(writes.mock.calls.map(([name]) => name)).toEqual([
      headcountMarkKey('jc_test_1', '2026-11-06', { stopId, travellerId: 't_1' }),
      headcountMarkKey('jc_test_1', '2026-11-06', { stopId, travellerId: 't_9' }),
    ]);
    expect(writes.mock.calls[1]?.[1]).toMatchObject({ here: false, travellerId: 't_9' });
    expect(first.result.current.state?.stops[0]?.present).toEqual(['t_1']);
    await first.unmount();

    const again = await renderHook(() => useHeadcount('jc_test_1'), { wrapper });
    await waitFor(() => expect(again.result.current.loaded).toBe(true));
    expect(again.result.current.state?.stops[0]?.present).toEqual(['t_1']);
  });

  it("saves the day's record once, with the first tap, so its marks keep their stop", async () => {
    jest.useFakeTimers({ advanceTimers: true, now: new Date(2026, 10, 6, 9, 0) });
    const writes = jest.spyOn(mockStore, 'setJSON');
    const { result } = await renderHook(() => useHeadcount('jc_test_1'), { wrapper });
    await waitFor(() => expect(result.current.loaded).toBe(true));
    await act(async () => result.current.toggle('t_1'));
    await act(async () => result.current.toggle('t_2'));
    const names = writes.mock.calls.map(([name]) => name);
    expect(names.filter((name) => name === headcountKey('jc_test_1', '2026-11-06'))).toHaveLength(1);
    expect(names).toHaveLength(3);
    // A minute later the display-only fresh start would have a new stop id; the saved one stays.
    await act(async () => {
      jest.advanceTimersByTime(60_000);
    });
    expect(result.current.state?.stops[0]?.present).toEqual(['t_1', 't_2']);
  });
});
