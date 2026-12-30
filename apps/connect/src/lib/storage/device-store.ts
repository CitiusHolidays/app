import type { KeyValueStore } from '@citius/data';
import { openDeviceStore as openNamedStore } from '@citius/data/device-store';
import { fileUrl, keepOutOfBackup } from '@citius/data/src/storage/backup';
import { defaultDatabaseDirectory } from 'expo-sqlite';

import { logEvent } from '@/lib/safe-log';

/**
 * Connect's encrypted store. These names are fixed: a different name is a different (empty)
 * database or key, and everything saved on the phone (including the expense outbox) would be lost.
 *
 * Once it is open, SQLite's folder (the database with its -wal and -shm files) is kept out of the
 * iCloud backup, at every start. Not waited for: the open is on the launch path, and the flag only
 * matters by the time the phone next backs up.
 */
export async function openDeviceStore(): Promise<KeyValueStore> {
  const store = await openNamedStore({ databaseName: 'connect.db', keyName: 'citiusconnect.dbkey' });
  const folder: unknown = defaultDatabaseDirectory;
  if (typeof folder === 'string' && folder) {
    void keepOutOfBackup(fileUrl(folder)).catch((error: unknown) => logEvent('store.backup-exclusion-failed', error));
  } else {
    logEvent('store.backup-exclusion-skipped');
  }
  return store;
}
