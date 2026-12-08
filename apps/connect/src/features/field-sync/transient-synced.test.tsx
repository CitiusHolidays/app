import { act, renderHook } from '@testing-library/react-native';

import type { IslandState } from './field-status';
import { useTransientSynced } from './transient-synced';

const HOUR = 60 * 60 * 1000;

describe('the synced island', () => {
  beforeEach(() => jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'], now: 12 * HOUR }));
  afterEach(() => jest.useRealTimers());

  it('stays away at a cold start, when a landing from hours ago is read once the queue loads', async () => {
    // The first frame: the queue is still being read from the phone, or the office not reached yet.
    const { rerender, result } = await renderHook(({ island }: { island: IslandState | null }) => useTransientSynced(island), {
      initialProps: { island: null },
    });
    expect(result.current).toBeNull();
    await act(async () => jest.advanceTimersByTime(300));
    await rerender({ island: { at: 12 * HOUR - 3 * HOUR, kind: 'synced' } });
    expect(result.current).toBeNull();
  });

  it('shows "Synced" for its moment when a send lands while the screen is open, then goes', async () => {
    const { rerender, result } = await renderHook(({ island }: { island: IslandState | null }) => useTransientSynced(island), {
      initialProps: { island: { kind: 'sending', label: 'Sending 1 to the office' } as IslandState },
    });
    expect(result.current).toEqual({ kind: 'sending', label: 'Sending 1 to the office' });
    await act(async () => jest.advanceTimersByTime(1000));
    const landed: IslandState = { at: Date.now(), kind: 'synced' };
    await rerender({ island: landed });
    expect(result.current).toEqual(landed);
    await act(async () => jest.advanceTimersByTime(2400));
    expect(result.current).toBeNull();
  });
});
