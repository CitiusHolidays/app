import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import * as SQLite from 'expo-sqlite';

import type { KeyValueStore } from './kv';

const DATABASE_NAME = 'connect.db';
const KEY_NAME = 'citiusconnect.dbkey';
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

async function unlock(db: SQLite.SQLiteDatabase) {
  // SQLite ignores PRAGMA key without SQLCipher and would store plain text, so check first.
  const cipher = await db.getFirstAsync<{ cipher_version?: string }>('PRAGMA cipher_version');
  if (!cipher?.cipher_version) {
    throw new EncryptionUnavailableError();
  }
  const key = await databaseKey();
  if (!/^[0-9a-f]{64}$/.test(key)) {
    throw new Error('Stored database key is malformed');
  }
  await db.execAsync(`PRAGMA key = "x'${key}'"`);
  await db.execAsync(
    'CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL, updated_at INTEGER NOT NULL)'
  );
}

async function openKeyed() {
  const db = await SQLite.openDatabaseAsync(DATABASE_NAME);
  try {
    await unlock(db);
    return db;
  } catch (error) {
    // Closed on every failure: expo-sqlite refuses to delete a database that is still open.
    await db.closeAsync();
    throw error;
  }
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
 * key was removed), the cache is deleted and recreated: it only holds data the server can resend,
 * plus the expense outbox, whose receipt files live separately. Any other error (a locked file,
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
    await SQLite.deleteDatabaseAsync(DATABASE_NAME);
    db = await openKeyed();
  }
  return {
    clear: async () => {
      await db.runAsync('DELETE FROM kv');
    },
    delete: async (key) => {
      await db.runAsync('DELETE FROM kv WHERE key = ?', key);
    },
    encrypted: true,
    entries: async <T,>(prefix: string) => {
      const rows = await db.getAllAsync<{ key: string; value: string }>(
        'SELECT key, value FROM kv WHERE substr(key, 1, length(?)) = ?',
        prefix,
        prefix
      );
      return rows.map((row): [string, T] => [row.key, JSON.parse(row.value) as T]);
    },
    getJSON: async <T,>(key: string) => {
      const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM kv WHERE key = ?', key);
      return row ? (JSON.parse(row.value) as T) : null;
    },
    keys: async (prefix) => {
      const rows = await db.getAllAsync<{ key: string }>(
        "SELECT key FROM kv WHERE substr(key, 1, length(?)) = ?",
        prefix,
        prefix
      );
      return rows.map((row) => row.key);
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
