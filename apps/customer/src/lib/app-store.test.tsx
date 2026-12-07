import { act, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { AppStoreProvider, useStoredValue } from './app-store';
import { openAppStore, startAppStore } from './app-store-boot';
import type { KeyValueStore } from './storage/kv';
import { createMemoryStore } from './storage/memory-store';
import { BOOT_KEYS, LANGUAGE_KEY, PENDING_INVITE_KEY, RETURN_TO_KEY, TRIPS_KEY } from './store-keys';

const mockDisk: { store: KeyValueStore | null } = { store: null };
jest.mock('./storage/device-store', () => ({ openDeviceStore: async () => mockDisk.store }));

/** A store on disk with the first screen's keys saved, counting every read. */
async function savedPhone() {
  const store = createMemoryStore();
  await store.setJSON(TRIPS_KEY, { savedAt: 1, shape: 1, value: [{ id: 'bali' }] });
  await store.setJSON(LANGUAGE_KEY, 'hi');
  await store.setJSON(PENDING_INVITE_KEY, 'invite-token');
  const reads = { getJSON: jest.spyOn(store, 'getJSON'), getMany: jest.spyOn(store, 'getMany') };
  mockDisk.store = store;
  return reads;
}

/** Each render of a reader, as [key, value, loaded]. */
const renders: [string, unknown, boolean][] = [];

function Reader({ name }: { name: string }) {
  const [value, , loaded] = useStoredValue<unknown>(name, null);
  renders.push([name, value, loaded]);
  return <Text>{`${name}=${JSON.stringify(value)}`}</Text>;
}

describe('app store start-up', () => {
  beforeEach(() => {
    renders.length = 0;
  });

  it('reads every boot key in one store read', async () => {
    const reads = await savedPhone();
    const live = await openAppStore();
    expect(reads.getMany).toHaveBeenCalledTimes(1);
    expect(reads.getMany).toHaveBeenCalledWith(BOOT_KEYS);
    expect(reads.getJSON).not.toHaveBeenCalled();
    expect(live.snapshot(LANGUAGE_KEY)).toEqual({ value: 'hi' });
    // Nothing saved still counts as read, so screens don't ask again.
    expect(live.snapshot(RETURN_TO_KEY)).toEqual({ value: null });
  });

  it('renders the first screen once, with every boot key already loaded: no read, re-render cascade', async () => {
    const reads = await savedPhone();
    const store = startAppStore();
    await act(async () => {
      await store;
    });
    await render(
      <AppStoreProvider fallback={<Text>Waiting</Text>} store={store}>
        {BOOT_KEYS.map((key) => (
          <Reader key={key} name={key} />
        ))}
      </AppStoreProvider>
    );
    expect(screen.queryByText('Waiting')).toBeNull();
    expect(screen.getByText(`${LANGUAGE_KEY}="hi"`)).toBeOnTheScreen();
    // One render per reader, each already loaded.
    expect(renders.map(([key, , loaded]) => [key, loaded])).toEqual(BOOT_KEYS.map((key) => [key, true]));
    expect(reads.getMany).toHaveBeenCalledTimes(1);
    expect(reads.getJSON).not.toHaveBeenCalled();
  });

  it('waits for the start-up reads that run alongside, then renders the app', async () => {
    await savedPhone();
    let finishCookieRead: () => void = () => undefined;
    const cookieRead = new Promise<void>((resolve) => {
      finishCookieRead = resolve;
    });
    const store = startAppStore([cookieRead]);
    await render(
      <AppStoreProvider fallback={<Text>Waiting</Text>} store={store}>
        <Reader name={TRIPS_KEY} />
      </AppStoreProvider>
    );
    expect(screen.getByText('Waiting')).toBeOnTheScreen();
    await act(async () => finishCookieRead());
    expect(screen.queryByText('Waiting')).toBeNull();
    expect(renders).toEqual([[TRIPS_KEY, { savedAt: 1, shape: 1, value: [{ id: 'bali' }] }, true]]);
  });

  it('still reads other keys on demand', async () => {
    const reads = await savedPhone();
    const store = startAppStore();
    await act(async () => {
      await store;
    });
    await render(
      <AppStoreProvider fallback={null} store={store}>
        <Reader name="trips:detail:bali" />
      </AppStoreProvider>
    );
    expect(reads.getJSON).toHaveBeenCalledWith('trips:detail:bali');
  });
});
