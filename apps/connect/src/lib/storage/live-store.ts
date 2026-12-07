import { logEvent } from '../safe-log';

import type { KeyValueStore } from './kv';

interface Entry {
  value: unknown;
}

/**
 * Every key under one prefix, read and watched as a group: a record kept as one row per item (a
 * headcount mark, a queued push), so a change writes only its own row.
 */
interface Collection {
  /** Keys under the prefix this mirror has seen, read or written. */
  keys: Set<string>;
  listeners: Set<() => void>;
  loaded: boolean;
  loading: boolean;
  /** What readers see, rebuilt after a change; null until the next read asks for it. */
  view: ReadonlyMap<string, unknown> | null;
}

/** In-memory mirror of the store with per-key and per-prefix subscriptions. */
export class LiveStore {
  private entries = new Map<string, Entry>();
  private listeners = new Map<string, Set<() => void>>();
  private loading = new Set<string>();
  private collections = new Map<string, Collection>();
  /** Bumped by every wipe, so work that started before it can tell it is stale. */
  private epoch = 0;

  constructor(private readonly store: KeyValueStore) {}

  subscribe(key: string, listener: () => void) {
    const set = this.listeners.get(key) ?? new Set();
    set.add(listener);
    this.listeners.set(key, set);
    return () => {
      set.delete(listener);
    };
  }

  snapshot(key: string) {
    return this.entries.get(key);
  }

  ensureLoaded(key: string) {
    if (this.entries.has(key) || this.loading.has(key)) return;
    this.loading.add(key);
    const epoch = this.epoch;
    this.store
      .getJSON(key)
      .then((value) => {
        // A wipe since the read started means the value belongs to data that was deleted.
        if (!this.entries.has(key)) this.write(key, epoch === this.epoch ? value : null);
      })
      .catch((error: unknown) => {
        logEvent('store.read-failed', error);
        if (!this.entries.has(key)) this.write(key, null);
      })
      .finally(() => this.loading.delete(key));
  }

  /** Updates the key at once; the returned promise settles when the value is on disk. */
  set(key: string, value: unknown): Promise<void> {
    this.write(key, value);
    return this.store.setJSON(key, value).catch((error: unknown) => logEvent('store.write-failed', error));
  }

  /** Removes the key at once (it reads as empty); the promise settles when it is gone from disk. */
  remove(key: string): Promise<void> {
    this.write(key, null);
    return this.store.delete(key).catch((error: unknown) => logEvent('store.write-failed', error));
  }

  subscribeCollection(prefix: string, listener: () => void) {
    const { listeners } = this.collection(prefix);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  /**
   * The non-empty values under the prefix, by key; undefined until the first read finishes. The
   * same map comes back until a key under the prefix changes, so readers can compare it.
   */
  collectionSnapshot(prefix: string): ReadonlyMap<string, unknown> | undefined {
    const collection = this.collections.get(prefix);
    if (!collection?.loaded) return undefined;
    if (!collection.view) {
      const view = new Map<string, unknown>();
      for (const key of collection.keys) {
        const value = this.entries.get(key)?.value;
        if (value !== null && value !== undefined) view.set(key, value);
      }
      collection.view = view;
    }
    return collection.view;
  }

  /** Reads every key under the prefix in one query. Keys written meanwhile keep their newer value. */
  ensureCollectionLoaded(prefix: string) {
    const collection = this.collection(prefix);
    if (collection.loaded || collection.loading) return;
    collection.loading = true;
    const epoch = this.epoch;
    this.store
      .entries(prefix)
      .then((rows) => {
        // A wipe since the read started means these rows belong to data that was deleted.
        if (epoch !== this.epoch) return;
        for (const [key, value] of rows) {
          if (!this.entries.has(key)) this.write(key, value, { quiet: true });
        }
      })
      .catch((error: unknown) => logEvent('store.read-failed', error))
      .finally(() => {
        collection.loading = false;
        collection.loaded = true;
        collection.view = null;
        for (const listener of collection.listeners) listener();
      });
  }

  /**
   * Returns a check that stays true until the next wipe. Async work (a refresh, an outbox run)
   * takes one before it starts and drops its result if a wipe happened in between.
   */
  fence() {
    const epoch = this.epoch;
    return () => epoch === this.epoch;
  }

  /** Deletes everything on disk; every key then reads as empty, and stays loaded. */
  async wipe() {
    this.epoch += 1;
    this.clearEntries();
    await this.store.clear();
    this.clearEntries();
  }

  private clearEntries() {
    for (const key of [...this.entries.keys()]) this.write(key, null);
  }

  private collection(prefix: string) {
    const existing = this.collections.get(prefix);
    if (existing) return existing;
    // Keys this mirror already holds (written before anyone read the group) belong to it too.
    const keys = new Set([...this.entries.keys()].filter((key) => key.startsWith(prefix)));
    const created: Collection = { keys, listeners: new Set(), loaded: false, loading: false, view: null };
    this.collections.set(prefix, created);
    return created;
  }

  /** `quiet` skips the group listeners, for a bulk read that tells them once at the end. */
  private write(key: string, value: unknown, { quiet = false } = {}) {
    this.entries.set(key, { value });
    this.notify(key);
    for (const [prefix, collection] of this.collections) {
      if (!key.startsWith(prefix)) continue;
      collection.keys.add(key);
      collection.view = null;
      if (!quiet) for (const listener of collection.listeners) listener();
    }
  }

  private notify(key: string) {
    for (const listener of this.listeners.get(key) ?? []) listener();
  }
}
