import { logEvent } from '../safe-log';

import type { KeyValueStore } from './kv';

interface Entry {
  value: unknown;
}

/** In-memory mirror of the store with per-key subscriptions. */
export class LiveStore {
  private entries = new Map<string, Entry>();
  private listeners = new Map<string, Set<() => void>>();
  private loading = new Set<string>();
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
      logEvent('store.read-failed', error);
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
    return this.store.setJSON(key, value).catch((error: unknown) => logEvent('store.write-failed', error));
  }

  /**
   * Deletes everything on disk; every key then reads as empty, and stays loaded. Keys in `keep`
   * (read from disk if no screen has loaded them) are written back afterwards.
   */
  async wipe(keep: readonly string[] = []) {
    const kept = await Promise.all(
      keep.map(async (key) => [key, this.entries.has(key) ? this.entries.get(key)?.value : await this.readKept(key)] as const)
    );
    this.epoch += 1;
    this.clearEntries();
    await this.store.clear();
    this.clearEntries();
    await Promise.all(kept.map(([key, value]) => (value === null || value === undefined ? undefined : this.set(key, value))));
  }

  private async readKept(key: string) {
    try {
      return await this.store.getJSON(key);
    } catch (error) {
      logEvent('store.read-failed', error);
      return null;
    }
  }

  private clearEntries() {
    for (const key of [...this.entries.keys()]) this.write(key, null);
  }

  private write(key: string, value: unknown) {
    this.entries.set(key, { value });
    this.notify(key);
  }

  private notify(key: string) {
    for (const listener of this.listeners.get(key) ?? []) listener();
  }
}
