import { Platform } from 'react-native';
import type * as BlobUtil from 'react-native-blob-util';

/**
 * Keeps one of an app's local folders out of the iCloud backup. The flag is on the folder, so it
 * covers every file in it, now and later (SQLite's -wal and -shm files, a receipt saved tomorrow).
 * Setting it again changes nothing, and it goes with the folder when that is deleted, so it is set
 * at every start and whenever the folder is made. The folder must exist.
 *
 * Nothing the apps keep in these folders is worth a backup. Connect's queue is encrypted with a key
 * that never leaves this phone, so no other phone can read it, and once it has synced the server
 * holds it all. The traveller's saved maps can be fetched again.
 * On Android there is nothing to do: the Auto Backup rules (set by expo-secure-store) back up
 * shared preferences only, never files or databases.
 *
 * `folderUri` is a file URL (expo-file-system's `uri`). Rejects when iOS refuses the flag.
 */
export async function keepOutOfBackup(folderUri: string) {
  if (Platform.OS !== 'ios') return;
  // Only here: the customer app has no such module on Android, where nothing asks for it.
  const { default: ReactNativeBlobUtil } = require('react-native-blob-util') as typeof BlobUtil;
  // The native side makes the URL again from `file://` + this path.
  await ReactNativeBlobUtil.ios.excludeFromBackupKey(folderUri.replace(/^file:\/\//, '').replace(/\/$/, ''));
}

/** A file URL for a plain path, as SQLite gives its folder. */
export const fileUrl = (path: string) => `file://${path.split('/').map(encodeURIComponent).join('/')}`;
