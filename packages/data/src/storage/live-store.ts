import type { DataLog } from '../log';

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

  /** `log` is the app's `logEvent`; failed reads and writes are reported there. */
  constructor(
    private readonly store: KeyValueStore,
    private readonly log: DataLog = () => undefined
  ) {}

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
        this.log('store.read-failed', error);
        if (!this.entries.has(key)) this.write(key, null);
      })
      .finally(() => this.loading.delete(key));
  }

  /**
   * Reads several keys in one go, before anything subscribes (the first screen's keys, at start-up),
   * so they are loaded on the first render instead of each one rendering, reading and rendering
   * again. If the batch fails, each key falls back to its own read.
   */
  async preload(keys: readonly string[]) {
    const wanted = keys.filter((key) => !this.entries.has(key) && !this.loading.has(key));
    if (!wanted.length) return;
    for (const key of wanted) this.loading.add(key);
    const epoch = this.epoch;
    let values: Map<string, unknown> | null = null;
    try {
      values = await this.store.getMany(wanted);
    } catch (error) {
      this.log('store.read-failed', error);
    } finally {
      for (const key of wanted) this.loading.delete(key);
    }
    for (const key of wanted) {
      if (this.entries.has(key)) continue;
      // A wipe since the read started means the values belong to data that was deleted.
      if (epoch !== this.epoch) this.write(key, null);
      else if (values) this.write(key, values.get(key) ?? null);
      else this.ensureLoaded(key);
    }
  }

  /** Updates the key at once; the returned promise settles when the value is on disk. */
  set(key: string, value: unknown): Promise<void> {
    this.write(key, value);
    return this.store.setJSON(key, value).catch((error: unknown) => this.log('store.write-failed', error));
  }

  /**
   * For a row that must be on disk before anything is done about it: written there first, and only then shown. Rejects,
   * with nothing changed, when the disk does not take it. A wipe meanwhile leaves the key empty.
   */
  async setOnDisk(key: string, value: unknown): Promise<void> {
    const current = this.fence();
    await this.store.setJSON(key, value);
    if (current()) this.write(key, value);
  }

  /** Removes the key at once (it reads as empty); the promise settles when it is gone from disk. */
  remove(key: string): Promise<void> {
    this.write(key, null);
    return this.store.delete(key).catch((error: unknown) => this.log('store.write-failed', error));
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
      .catch((error: unknown) => this.log('store.read-failed', error))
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

  /**
   * Deletes everything on disk; every key then reads as empty, and stays loaded. Keys in `keep`
   * (read from disk if no screen has loaded them) are written back afterwards. With nothing to
   * keep, the wipe takes effect at once: a fence taken before the call is stale straight away.
   */
  async wipe(keep: readonly string[] = []) {
    const kept = keep.length
      ? await Promise.all(
          keep.map(async (key) => [key, this.entries.has(key) ? this.entries.get(key)?.value : await this.readKept(key)] as const)
        )
      : [];
    this.epoch += 1;
    this.clearEntries();
    await this.store.clear();
    this.clearEntries();
    if (kept.length) {
      await Promise.all(kept.map(([key, value]) => (value === null || value === undefined ? undefined : this.set(key, value))));
    }
  }

  private async readKept(key: string) {
    try {
      return await this.store.getJSON(key);
    } catch (error) {
      this.log('store.read-failed', error);
      return null;
    }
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
