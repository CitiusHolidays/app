import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import * as SQLite from 'expo-sqlite';

import type { KeyValueStore } from './kv';

const DATABASE_NAME = 'citius.db';
const KEY_NAME = 'citius.dbkey';
const KEY_OPTIONS: SecureStore.SecureStoreOptions = {
  // Not restored to another device from a backup; readable only while the phone is unlocked.
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

/** The binary has no SQLCipher, so nothing may be written: the app falls back to memory only. */
class EncryptionUnavailableError extends Error {
  constructor() {
    super('Encrypted storage is not available in this build');
    this.name = 'EncryptionUnavailableError';
  }
}

async function databaseKey() {
  const existing = await SecureStore.getItemAsync(KEY_NAME, KEY_OPTIONS);
  if (existing) {
    return existing;
  }
  const bytes = await Crypto.getRandomBytesAsync(32);
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  await SecureStore.setItemAsync(KEY_NAME, hex, KEY_OPTIONS);
  return hex;
}

/** Opens the file and checks that this build can encrypt it. */
async function openCipherDatabase() {
  const db = await SQLite.openDatabaseAsync(DATABASE_NAME);
  // SQLite ignores PRAGMA key without SQLCipher and would store plain text, so check first.
  const cipher = await db.getFirstAsync<{ cipher_version?: string }>('PRAGMA cipher_version');
  if (!cipher?.cipher_version) {
    await db.closeAsync();
    throw new EncryptionUnavailableError();
  }
  return db;
}

/**
 * The open is on the launch path, so the key is read from SecureStore while the file opens, and the
 * key and the table go in one call (the key is applied first, as SQLCipher needs).
 */
async function openKeyed() {
  const [opened, key] = await Promise.allSettled([openCipherDatabase(), databaseKey()]);
  if (opened.status === 'rejected') throw opened.reason;
  const db = opened.value;
  if (key.status === 'rejected' || !/^[0-9a-f]{64}$/.test(key.value)) {
    await db.closeAsync();
    throw key.status === 'rejected' ? key.reason : new Error('Stored database key is malformed');
  }
  await db.execAsync(
    `PRAGMA key = "x'${key.value}'"; CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL, updated_at INTEGER NOT NULL)`
  );
  return db;
}

/**
 * SQLCipher reports a wrong key as SQLITE_NOTADB ("file is not a database") on the first read.
 * Only that error proves the stored key cannot open the file.
 */
export function isWrongKeyError(error: unknown) {
  const message = error instanceof Error ? error.message : '';
  return /file is not a database|SQLITE_NOTADB/i.test(message);
}

/**
 * Opens the encrypted store. If the database cannot be read with the stored key (for example the
 * key was removed), the cache is deleted and recreated: it only holds data the server can resend.
 * Any other error (a locked file,
 * low disk) is passed on and the app runs from memory, so a transient failure deletes nothing.
 */
export async function openDeviceStore(): Promise<KeyValueStore> {
  let db: SQLite.SQLiteDatabase;
  try {
    db = await openKeyed();
  } catch (error) {
    if (!isWrongKeyError(error)) {
      throw error;
    }
    await SQLite.deleteDatabaseAsync(DATABASE_NAME).catch(() => undefined);
    db = await openKeyed();
  }
  return {
    clear: async () => {
      await db.runAsync('DELETE FROM kv');
    },
    encrypted: true,
    getJSON: async <T,>(key: string) => {
      const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM kv WHERE key = ?', key);
      return row ? (JSON.parse(row.value) as T) : null;
    },
    getMany: async (keys) => {
      if (!keys.length) return new Map();
      const marks = keys.map(() => '?').join(', ');
      const rows = await db.getAllAsync<{ key: string; value: string }>(`SELECT key, value FROM kv WHERE key IN (${marks})`, ...keys);
      return new Map(rows.map((row) => [row.key, JSON.parse(row.value) as unknown]));
    },
    setJSON: async (key, value) => {
      await db.runAsync(
        'INSERT INTO kv (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
        key,
        JSON.stringify(value),
        Date.now()
      );
    },
  };
}
