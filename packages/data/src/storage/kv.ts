/**
 * The app's only local store. On iOS and Android it is an SQLCipher database whose key lives in
 * SecureStore (see device-store.ts). Everything that leaves memory goes through here.
 */
export interface KeyValueStore {
  clear: () => Promise<void>;
  delete: (key: string) => Promise<void>;
  /** True only when the store is encrypted at rest. The web preview store is not. */
  encrypted: boolean;
  /** Every key under the prefix with its value, in one read (a collection of per-row records). */
  entries: <T>(prefix: string) => Promise<[string, T][]>;
  getJSON: <T>(key: string) => Promise<T | null>;
  /** Several keys in one read; a key with nothing stored is missing from the map. */
  getMany: (keys: readonly string[]) => Promise<Map<string, unknown>>;
  keys: (prefix: string) => Promise<string[]>;
  setJSON: (key: string, value: unknown) => Promise<void>;
}
