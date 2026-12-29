import { openDatabaseAsync } from 'expo-sqlite';

import { findNames, PLACES_VERSION } from './places-list';

jest.mock('@/lib/safe-log', () => ({ logEvent: jest.fn() }));
jest.mock('@/assets/places.db', () => 7, { virtual: true });
const mockDownload = jest.fn();
jest.mock('expo-asset', () => ({ Asset: { fromModule: () => ({ downloadAsync: () => mockDownload(), hash: 'f00d' }) } }));
const mockFiles = ['ExponentAsset-0ld.db', 'ExponentAsset-f00d.db', 'ExponentAsset-0ld.ttf', 'photo.db'];
const mockGone: string[] = [];
jest.mock('expo-file-system', () => {
  class File {
    name: string;
    constructor(name: string) {
      this.name = name;
    }
    delete() {
      mockGone.push(this.name);
    }
  }
  return { Directory: class { list = () => mockFiles.map((name) => new File(name)); }, File, Paths: { cache: 'file:///cache' } };
});
jest.mock('expo-sqlite', () => ({ openDatabaseAsync: jest.fn(async () => ({ getAllAsync: async () => [] })) }));

describe('the list of places on the phone', () => {
  it('goes by the fingerprint of the file itself', () => expect(PLACES_VERSION).toBe('f00d'));

  it('is asked for again after a failed try, and opened only from a copy that expo-asset has checked', async () => {
    // A full phone: the copy could not be made.
    mockDownload.mockRejectedValueOnce(new Error('No space left on device'));
    await expect(findNames(['gmrg'])).rejects.toThrow('No space');
    expect(openDatabaseAsync).not.toHaveBeenCalled();
    mockDownload.mockResolvedValue({ localUri: 'file:///cache/ExponentAsset-f00d.db' });
    await findNames(['gmrg']);
    expect(openDatabaseAsync).toHaveBeenCalledWith('ExponentAsset-f00d.db', undefined, 'file:///cache');
    // Copies of another list go; nothing else does.
    expect(mockGone).toEqual(['ExponentAsset-0ld.db']);
    await findNames(['jpr']);
    expect(openDatabaseAsync).toHaveBeenCalledTimes(1);
  });
});
