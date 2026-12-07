import { LiveStore } from './live-store';
import { createMemoryStore } from './memory-store';

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('LiveStore', () => {
  it('loads a key once, shares it with every subscriber and writes changes through', async () => {
    const store = createMemoryStore();
    await store.setJSON('k', { n: 1 });
    const live = new LiveStore(store);
    const seen: unknown[] = [];
    live.subscribe('k', () => seen.push(live.snapshot('k')?.value));
    expect(live.snapshot('k')).toBeUndefined();
    live.ensureLoaded('k');
    await flush();
    expect(live.snapshot('k')).toEqual({ value: { n: 1 } });
    live.set('k', { n: 2 });
    await flush();
    expect(await store.getJSON('k')).toEqual({ n: 2 });
    expect(seen).toEqual([{ n: 1 }, { n: 2 }]);
  });

  it('wipes the store and keeps every key loaded but empty', async () => {
    const store = createMemoryStore();
    const live = new LiveStore(store);
    await live.set('k', 'v');
    await live.wipe();
    expect(live.snapshot('k')).toEqual({ value: null });
    expect(await store.getJSON('k')).toBeNull();
  });

  it('resolves set only once the value is on disk', async () => {
    const store = createMemoryStore();
    const live = new LiveStore(store);
    await live.set('k', { n: 3 });
    expect(await store.getJSON('k')).toEqual({ n: 3 });
  });

  it('does not let a read that started before a wipe bring old data back', async () => {
    const store = createMemoryStore();
    await store.setJSON('k', 'user A');
    const live = new LiveStore(store);
    live.ensureLoaded('k');
    await live.wipe();
    await flush();
    expect(live.snapshot('k')).toEqual({ value: null });
  });

  it('fences work that started before a wipe', async () => {
    const live = new LiveStore(createMemoryStore());
    const stillCurrent = live.fence();
    expect(stillCurrent()).toBe(true);
    await live.wipe();
    expect(stillCurrent()).toBe(false);
    expect(live.fence()()).toBe(true);
  });

  it('reads a prefix in one query, shares it and keeps it live as rows are written and removed', async () => {
    const store = createMemoryStore();
    await store.setJSON('row:a', 1);
    await store.setJSON('row:b', 2);
    await store.setJSON('other', 3);
    const entries = jest.spyOn(store, 'entries');
    const live = new LiveStore(store);
    let calls = 0;
    live.subscribeCollection('row:', () => (calls += 1));
    expect(live.collectionSnapshot('row:')).toBeUndefined();
    live.ensureCollectionLoaded('row:');
    live.ensureCollectionLoaded('row:');
    await flush();
    expect(entries).toHaveBeenCalledTimes(1);
    const first = live.collectionSnapshot('row:');
    expect(Object.fromEntries(first ?? [])).toEqual({ 'row:a': 1, 'row:b': 2 });
    // The same map until something under the prefix changes.
    expect(live.collectionSnapshot('row:')).toBe(first);
    await live.set('other', 4);
    expect(live.collectionSnapshot('row:')).toBe(first);

    await live.set('row:c', 5);
    await live.remove('row:a');
    expect(Object.fromEntries(live.collectionSnapshot('row:') ?? [])).toEqual({ 'row:b': 2, 'row:c': 5 });
    expect(await store.entries('row:')).toEqual([
      ['row:b', 2],
      ['row:c', 5],
    ]);
    expect(calls).toBe(3);
  });

  it('keeps a row written while the prefix was still being read', async () => {
    const store = createMemoryStore();
    await store.setJSON('row:a', 'old');
    const live = new LiveStore(store);
    live.ensureCollectionLoaded('row:');
    await live.set('row:a', 'new');
    await flush();
    expect(Object.fromEntries(live.collectionSnapshot('row:') ?? [])).toEqual({ 'row:a': 'new' });
  });

  it('empties a prefix on wipe, including a read that started before it', async () => {
    const store = createMemoryStore();
    await store.setJSON('row:a', 'user A');
    const live = new LiveStore(store);
    live.ensureCollectionLoaded('row:');
    await live.wipe();
    await flush();
    expect(live.collectionSnapshot('row:')?.size).toBe(0);
  });
});
