import type { KeyValueStore } from '@citius/data';
import { openDeviceStore as openNamedStore } from '@citius/data/device-store';

/**
 * Connect's encrypted store. These names are fixed: a different name is a different (empty)
 * database or key, and everything saved on the phone (including the expense outbox) would be lost.
 */
export function openDeviceStore(): Promise<KeyValueStore> {
  return openNamedStore({ databaseName: 'connect.db', keyName: 'citiusconnect.dbkey' });
}
