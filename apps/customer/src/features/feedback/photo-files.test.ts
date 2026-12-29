import { deleteAllPhotos, keepPhoto, photoUri, uploadPhoto } from './photo-files';

/** Files by address, with their size in bytes. */
const mockDisk = new Map<string, number>();
const mockSizes: number[] = [];
const mockEdges: unknown[] = [];
let mockOpens = true;
let mockLocked = false;

jest.mock('@/lib/safe-log', () => ({ logEvent: jest.fn() }));
jest.mock('expo-image-manipulator', () => ({
  ImageManipulator: {
    manipulate: () => {
      if (!mockOpens) throw new Error('decode failed');
      return {
        renderAsync: async () => ({
          saveAsync: async () => {
            const uri = `file:///cache/${mockSizes.length}.jpg`;
            mockDisk.set(uri, mockSizes.shift() ?? 0);
            return { uri };
          },
        }),
        resize: (to: unknown) => mockEdges.push(to),
      };
    },
  },
  SaveFormat: { JPEG: 'jpeg' },
}));
jest.mock('expo-file-system', () => {
  class Entry {
    uri: string;
    constructor(parent: string | { uri: string }, name?: string) {
      this.uri = [typeof parent === 'string' ? parent : parent.uri, name].filter(Boolean).join('/');
    }
    get exists() {
      return [...mockDisk.keys()].some((uri) => uri.startsWith(this.uri));
    }
    get size() {
      return mockDisk.get(this.uri) ?? 0;
    }
    async copy(to: Entry) {
      mockDisk.set(to.uri, this.size);
    }
    create() {}
    delete() {
      if (mockLocked) throw new Error('locked');
      for (const uri of [...mockDisk.keys()]) if (uri.startsWith(this.uri)) mockDisk.delete(uri);
    }
    async upload(_url: string, options: { headers: Record<string, string> }) {
      return { body: JSON.stringify(options.headers), headers: {}, status: 201 };
    }
  }
  return { Directory: Entry, File: Entry, Paths: { document: 'file:///docs' } };
});

const heic = { height: 3024, mimeType: 'image/heic', uri: 'file:///picker/a.heic', width: 4032 };

beforeEach(() => {
  mockDisk.clear();
  mockSizes.length = 0;
  mockEdges.length = 0;
  mockOpens = true;
  mockLocked = false;
  mockDisk.set(heic.uri, 3_000_000);
});

describe('feedback photos on the phone', () => {
  it('turns a HEIC into a JPEG, kept in the app under its own name', async () => {
    mockSizes.push(700_000);
    expect(await keepPhoto(heic, 'a')).toBe('a.jpg');
    expect(mockDisk.get(photoUri('a.jpg'))).toBe(700_000);
    expect(mockEdges).toEqual([{ height: null, width: 2048 }]);
  });

  it('makes a photo smaller until it is under 4 MB', async () => {
    mockSizes.push(5_000_000, 3_900_000);
    await keepPhoto(heic, 'a');
    expect(mockEdges).toEqual([{ height: null, width: 2048 }, { height: null, width: 1600 }]);
    expect(mockDisk.get(photoUri('a.jpg'))).toBe(3_900_000);
  });

  it.each(['heic', 'jpg', 'png'])('never keeps a %s it cannot redraw: the original may say where it was taken', async (kind) => {
    mockOpens = false;
    const uri = `file:///picker/b.${kind}`;
    mockDisk.set(uri, 1000);
    expect(await keepPhoto({ uri }, 'b')).toBeNull();
    expect([...mockDisk.keys()].filter((name) => name.startsWith('file:///docs'))).toEqual([]);
  });

  it('does not stop a sign-out when the folder cannot be deleted', () => {
    mockLocked = true;
    mockDisk.set(photoUri('a.jpg'), 1000);
    expect(deleteAllPhotos).not.toThrow();
  });

  it('uploads with the file’s own type, says when the file is gone, and leaves none behind on sign-out', async () => {
    mockSizes.push(1000);
    await keepPhoto(heic, 'a');
    const options = { headers: {}, signal: new AbortController().signal, url: 'https://site.test' };
    expect((await uploadPhoto('a.jpg', options))?.body).toContain('image/jpeg');
    expect(await uploadPhoto('b.jpg', options)).toBeNull();
    deleteAllPhotos();
    expect(await uploadPhoto('a.jpg', options)).toBeNull();
  });
});
