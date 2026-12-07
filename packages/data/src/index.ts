/**
 * The on-device data layer both apps share. Native-only parts have their own entry points:
 * `@citius/data/device-store` (the SQLCipher store).
 */
export { openedStore, openStoreOrMemory, startStore } from './boot';
export type { DataLog } from './log';
export type { KeyValueStore } from './storage/kv';
export { LiveStore } from './storage/live-store';
export { createMemoryStore } from './storage/memory-store';
export { type StoredValue, useLiveCollection, useLiveValue } from './store-hooks';
