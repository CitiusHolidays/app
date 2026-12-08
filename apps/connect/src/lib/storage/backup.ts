import { Platform } from 'react-native';
import ReactNativeBlobUtil from 'react-native-blob-util';

/**
 * Keeps one of Connect's local folders out of the iCloud backup. The flag is on the folder, so it
 * covers every file in it, now and later (SQLite's -wal and -shm files, a receipt saved tomorrow).
 * Setting it again changes nothing, so it is set at every start. The folder must exist.
 *
 * Nothing Connect keeps on the phone is worth a backup: the queue is encrypted with a key that never
 * leaves this phone, so no other phone can read it, and once it has synced the server holds it all.
 * On Android there is nothing to do: the Auto Backup rules (set by expo-secure-store) back up
 * shared preferences only, never files or databases.
 *
 * `folderUri` is a file URL (expo-file-system's `uri`). Rejects when iOS refuses the flag.
 */
export async function keepOutOfBackup(folderUri: string) {
  if (Platform.OS !== 'ios') return;
  // The native side makes the URL again from `file://` + this path.
  await ReactNativeBlobUtil.ios.excludeFromBackupKey(folderUri.replace(/^file:\/\//, '').replace(/\/$/, ''));
}

/** A file URL for a plain path, as SQLite gives its folder. */
export const fileUrl = (path: string) => `file://${path.split('/').map(encodeURIComponent).join('/')}`;
