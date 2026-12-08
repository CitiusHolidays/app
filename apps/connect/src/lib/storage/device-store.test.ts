import { Platform } from 'react-native';

import { openDeviceStore } from './device-store';

const mockStore = { encrypted: true };
const mockOpened: unknown[] = [];
jest.mock('@citius/data/device-store', () => ({
  openDeviceStore: async (names: unknown) => {
    mockOpened.push(names);
    return mockStore;
  },
}));
// Where expo-sqlite keeps its databases on an iPhone: a plain path, with the space an app folder may have.
jest.mock('expo-sqlite', () => ({ defaultDatabaseDirectory: '/var/mobile/Containers/Data/Application/A B/Documents/SQLite' }));

const mockExcluded: string[] = [];
const mockExclusion = { fails: false };
jest.mock('react-native-blob-util', () => ({
  __esModule: true,
  default: {
    ios: {
      excludeFromBackupKey: async (path: string) => {
        if (mockExclusion.fails) throw new Error('setResourceValue failed');
        mockExcluded.push(path);
      },
    },
  },
}));

/** Lets the flag, which the open does not wait for, land. */
const settle = () => new Promise<void>((resolve) => setImmediate(() => resolve()));

beforeEach(() => {
  mockOpened.length = 0;
  mockExcluded.length = 0;
  mockExclusion.fails = false;
});

describe("Connect's device store", () => {
  it('opens under its fixed names and keeps SQLite\'s folder (the database, its -wal and -shm) out of iCloud backup', async () => {
    await expect(openDeviceStore()).resolves.toBe(mockStore);
    expect(mockOpened).toEqual([{ databaseName: 'connect.db', keyName: 'citiusconnect.dbkey' }]);
    await settle();
    // The native side makes `file://` + this into a URL, so the path comes percent-encoded.
    expect(mockExcluded).toEqual(['/var/mobile/Containers/Data/Application/A%20B/Documents/SQLite']);
  });

  it('flags the folder again at every start', async () => {
    await openDeviceStore();
    await openDeviceStore();
    await settle();
    expect(mockExcluded).toHaveLength(2);
  });

  it('still opens when iOS refuses the flag', async () => {
    mockExclusion.fails = true;
    await expect(openDeviceStore()).resolves.toBe(mockStore);
    await settle();
    expect(mockExcluded).toEqual([]);
  });

  it('sets no flag on Android, whose backup rules already leave the database out', async () => {
    const os = jest.replaceProperty(Platform, 'OS', 'android');
    try {
      await openDeviceStore();
      await settle();
      expect(mockExcluded).toEqual([]);
    } finally {
      os.restore();
    }
  });
});
