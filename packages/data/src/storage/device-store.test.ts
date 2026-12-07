import * as SecureStore from 'expo-secure-store';
import * as SQLite from 'expo-sqlite';

import { type DeviceStoreNames, isWrongKeyError, openDeviceStore as openNamed } from './device-store';

jest.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'unlocked-this-device',
  getItemAsync: jest.fn(async () => 'a'.repeat(64)),
  setItemAsync: jest.fn(async () => undefined),
}));
jest.mock('expo-crypto', () => ({ getRandomBytesAsync: jest.fn(async () => new Uint8Array(32)) }));

const mockFailures: Error[] = [];
const mockSql: { args: unknown[]; sql: string }[] = [];
// Like expo-sqlite on iOS and Android, deleting a database that is still open throws.
const mockDatabase = { open: 0 };
jest.mock('expo-sqlite', () => ({
  deleteDatabaseAsync: jest.fn(async (name: string) => {
    if (mockDatabase.open > 0) throw new Error(`Unable to delete database '${name}' that is currently open`);
  }),
  openDatabaseAsync: jest.fn(async () => {
    mockDatabase.open += 1;
    return {
      closeAsync: async () => {
        mockDatabase.open -= 1;
      },
      execAsync: async (sql: string) => {
        mockSql.push({ args: [], sql });
        if (sql.includes('CREATE TABLE') && mockFailures.length) throw mockFailures.shift();
      },
      getAllAsync: async (sql: string, ...args: unknown[]) => {
        mockSql.push({ args, sql });
        return [{ key: 'trips:list', value: '{"n":1}' }];
      },
      getFirstAsync: async () => ({ cipher_version: '4.6.1' }),
    };
  }),
}));

const NAMES: DeviceStoreNames = { databaseName: 'test.db', keyName: 'test.dbkey' };
const openDeviceStore = () => openNamed(NAMES);

describe('device store', () => {
  beforeEach(() => {
    mockFailures.length = 0;
    mockSql.length = 0;
    mockDatabase.open = 0;
    jest.mocked(SQLite.deleteDatabaseAsync).mockClear();
    jest.mocked(SQLite.openDatabaseAsync).mockClear();
  });

  it('recognises only a wrong-key or not-a-database error', () => {
    expect(isWrongKeyError(new Error('Calling the execAsync function has failed → Caused by: file is not a database'))).toBe(true);
    expect(isWrongKeyError(new Error('Error code 26: SQLITE_NOTADB'))).toBe(true);
    expect(isWrongKeyError(new Error('database is locked'))).toBe(false);
    expect(isWrongKeyError(new Error('disk I/O error'))).toBe(false);
    expect(isWrongKeyError('not an error')).toBe(false);
  });

  it("opens the app's own file with the app's own key", async () => {
    jest.mocked(SecureStore.getItemAsync).mockClear();
    await openDeviceStore();
    expect(SQLite.openDatabaseAsync).toHaveBeenCalledWith('test.db');
    expect(SecureStore.getItemAsync).toHaveBeenCalledWith('test.dbkey', { keychainAccessible: 'unlocked-this-device' });
  });

  it('deletes and recreates the database when the stored key cannot open it', async () => {
    mockFailures.push(new Error('file is not a database'));
    await expect(openDeviceStore()).resolves.toMatchObject({ encrypted: true });
    expect(SQLite.deleteDatabaseAsync).toHaveBeenCalledTimes(1);
    expect(SQLite.deleteDatabaseAsync).toHaveBeenCalledWith('test.db');
    expect(mockDatabase.open).toBe(1);
  });

  it('passes a failed delete on, so the app runs from memory instead of reusing the unreadable file', async () => {
    mockFailures.push(new Error('file is not a database'));
    jest.mocked(SQLite.deleteDatabaseAsync).mockRejectedValueOnce(new Error('disk I/O error'));
    await expect(openDeviceStore()).rejects.toThrow('disk I/O error');
  });

  it('keeps the database on any other open error, so a transient failure loses nothing', async () => {
    mockFailures.push(new Error('database is locked'));
    await expect(openDeviceStore()).rejects.toThrow('database is locked');
    expect(SQLite.deleteDatabaseAsync).not.toHaveBeenCalled();
    expect(mockDatabase.open).toBe(0);
  });

  it('reads the key while the file opens, then keys it and makes the table in one call', async () => {
    let opening: (value: unknown) => void = () => undefined;
    const real = jest.mocked(SQLite.openDatabaseAsync).getMockImplementation();
    jest.mocked(SQLite.openDatabaseAsync).mockImplementationOnce(
      (...args) => new Promise((resolve) => (opening = () => resolve(real?.(...args) as never)))
    );
    jest.mocked(SecureStore.getItemAsync).mockClear();
    const open = openDeviceStore();
    await Promise.resolve();
    // The file has not opened yet, and the key is already being read.
    expect(SecureStore.getItemAsync).toHaveBeenCalledTimes(1);
    opening(undefined);
    await open;
    const exec = mockSql.filter(({ sql }) => sql.includes('PRAGMA key'));
    expect(exec).toHaveLength(1);
    expect(exec[0]?.sql.indexOf('PRAGMA key')).toBeLessThan(exec[0]?.sql.indexOf('CREATE TABLE') ?? -1);
  });

  it('reads several keys in one query', async () => {
    const store = await openDeviceStore();
    mockSql.length = 0;
    await expect(store.getMany(['trips:list', 'prefs:language'])).resolves.toEqual(new Map([['trips:list', { n: 1 }]]));
    expect(mockSql).toEqual([{ args: ['trips:list', 'prefs:language'], sql: 'SELECT key, value FROM kv WHERE key IN (?, ?)' }]);
  });
});
