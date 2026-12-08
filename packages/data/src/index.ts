/**
 * The on-device data layer both apps share. Native-only parts have their own entry points:
 * `@citius/data/device-store` (the SQLCipher store) and `@citius/data/auth-storage` (SecureStore).
 */
export { openedStore, openStoreOrMemory, startStore } from './boot';
export { CACHE_SHAPE, type Cached, type CachedResult, cachedResult, type CacheInput, type CacheStatus, readCached } from './cached/cached-result';
export { useCachedAnswer } from './cached/use-cached-answer';
export type { DataLog } from './log';
export { runThen } from './run/run-then';
export { serialRunner, useSerialRun } from './run/serial-runner';
export { type AuthSessionState, SERVER_STALL_MS, sessionRejectedByServer } from './session/server-session';
export { type SignOutDeps, signOutDevice } from './session/sign-out';
export type { KeyValueStore } from './storage/kv';
export { LiveStore } from './storage/live-store';
export { createMemoryStore } from './storage/memory-store';
export { type StoredValue, useLiveCollection, useLiveValue } from './store-hooks';
