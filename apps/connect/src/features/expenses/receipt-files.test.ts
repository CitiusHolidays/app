import { AppState } from 'react-native';

import { deleteAllReceipts, deleteReceipt, keepReceipt, receiptOnPhone, receiptSize, settleReceipts, uploadReceipt } from './receipt-files';

const mockResize = jest.fn();
const mockSave = jest.fn();
const mockCrop = jest.fn();
let mockManipulateFails = false;

jest.mock('expo-image-manipulator', () => ({
  ImageManipulator: {
    manipulate: () => {
      if (mockManipulateFails) throw new Error('decode failed');
      const context = {
        crop: (rect: unknown) => {
          mockCrop(rect);
          return context;
        },
        // Decoded upright: a portrait photo the picker may have reported on its side.
        renderAsync: async () => ({ height: 4032, saveAsync: mockSave, width: 3024 }),
        resize: (size: unknown) => {
          mockResize(size);
          return context;
        },
      };
      return context;
    },
  },
  SaveFormat: { JPEG: 'jpeg' },
}));

/**
 * The phone's disk as the receipt code sees it: files by URI with their last-modified time, and
 * the folders that exist. Folders are `file:///app/Documents` (kept until the app deletes them)
 * and `file:///app/Library/Caches` (the OS may clear it when storage runs low).
 */
const mockDisk = new Map<string, number>();
const mockMoveFails = new Set<string>();
const mockFolders = new Set<string>();
const mockClock = { now: 1_000_000 };
const mockBackupExcluded: string[] = [];
const mockExclusion = { fails: false };
const mockUpload = { body: '', status: 200 };
const mockUploaded: string[] = [];
/** The options of the last upload; `hangs` makes it end only when it is cancelled, as on a line too slow. */
const mockSending: { hangs: boolean; options?: { sessionType?: string; signal?: AbortSignal } } = { hangs: false };

jest.mock('react-native-blob-util', () => ({
  __esModule: true,
  default: {
    ios: {
      excludeFromBackupKey: async (path: string) => {
        if (mockExclusion.fails) throw new Error('setResourceValue failed');
        mockBackupExcluded.push(path);
      },
    },
  },
}));

jest.mock('expo-file-system', () => {
  const pathOf = (parent: unknown, name?: string) =>
    [typeof parent === 'string' ? parent : (parent as { uri: string }).uri, name].filter(Boolean).join('/');
  class File {
    uri: string;
    constructor(parent: unknown, name?: string) {
      this.uri = pathOf(parent, name);
    }
    get exists() {
      return mockDisk.has(this.uri);
    }
    get name() {
      return this.uri.slice(this.uri.lastIndexOf('/') + 1);
    }
    get size() {
      return this.exists ? 2048 : 0;
    }
    get lastModified() {
      return mockDisk.get(this.uri) ?? null;
    }
    async copy(destination: { uri: string }) {
      mockDisk.set(destination.uri, mockClock.now);
    }
    async move(destination: { uri: string }) {
      // Resolves on a later turn, as the native move does, so the folder delete really waits for it.
      await Promise.resolve();
      if (!this.exists || mockMoveFails.has(this.name)) throw new Error(`Could not move ${this.uri}`);
      mockDisk.set(destination.uri, mockDisk.get(this.uri) ?? mockClock.now);
      mockDisk.delete(this.uri);
      this.uri = destination.uri;
    }
    delete() {
      if (!this.exists) throw new Error(`No file at ${this.uri}`);
      mockDisk.delete(this.uri);
    }
    async upload(_url: string, options: { sessionType?: string; signal?: AbortSignal }) {
      if (!this.exists) throw new Error(`No file at ${this.uri}`);
      mockUploaded.push(this.uri);
      mockSending.options = options;
      if (mockSending.hangs) {
        await new Promise((_resolve, reject) => {
          options.signal?.addEventListener('abort', () => reject(Object.assign(new Error('The operation was aborted.'), { name: 'AbortError' })));
        });
      }
      return { ...mockUpload };
    }
  }
  class Directory {
    uri: string;
    constructor(parent: unknown, name?: string) {
      this.uri = pathOf(parent, name);
    }
    get exists() {
      return mockFolders.has(this.uri);
    }
    create() {
      mockFolders.add(this.uri);
    }
    delete() {
      mockFolders.delete(this.uri);
      for (const uri of [...mockDisk.keys()]) if (uri.startsWith(`${this.uri}/`)) mockDisk.delete(uri);
    }
    list() {
      return [...mockDisk.keys()].filter((uri) => uri.slice(0, uri.lastIndexOf('/')) === this.uri).map((uri) => new File(uri));
    }
  }
  return {
    Directory,
    File,
    Paths: { cache: { uri: 'file:///app/Library/Caches' }, document: { uri: 'file:///app/Documents' } },
  };
});

const CACHE = 'file:///app/Library/Caches';
const KEPT = 'file:///app/Documents/expense-receipts';
/** The receipts folder as iOS's backup flag is set on it: a path. */
const KEPT_PATH = '/app/Documents/expense-receipts';
/** Where an earlier build kept receipts. */
const FLAGGED = 'file:///app/Documents/receipts';
const DAY = 24 * 60 * 60 * 1000;

/** Puts a file on the disk, as the app or an earlier build left it. */
function onDisk(uri: string, modified = mockClock.now) {
  mockFolders.add(uri.slice(0, uri.lastIndexOf('/')));
  mockDisk.set(uri, modified);
}
const receiptAt = (uri: string) => ({ fileName: 'receipt.jpg', mimeType: 'image/jpeg', size: 2048, uri });

beforeEach(() => {
  mockDisk.clear();
  mockFolders.clear();
  mockMoveFails.clear();
  mockBackupExcluded.length = 0;
  mockExclusion.fails = false;
  mockUploaded.length = 0;
  mockClock.now = 1_000_000;
});

describe('receipt files', () => {
  beforeEach(() => {
    mockResize.mockReset();
    mockCrop.mockReset();
    mockSave.mockReset();
    mockSave.mockImplementation(async () => {
      onDisk('file:///manipulator/out.jpg');
      return { height: 1536, uri: 'file:///manipulator/out.jpg', width: 2048 };
    });
    mockManipulateFails = false;
  });

  it('shrinks a camera photo once, to a sharp 3G-friendly JPEG, before keeping it', async () => {
    const receipt = await keepReceipt({ height: 3024, mimeType: 'image/heic', uri: 'file:///picker/tmp.heic', width: 4032 }, 'exp_2');
    expect(mockResize).toHaveBeenCalledWith({ height: null, width: 2048 });
    expect(mockSave).toHaveBeenCalledWith({ compress: 0.8, format: 'jpeg' });
    expect(receipt).toMatchObject({ mimeType: 'image/jpeg', uri: `${KEPT}/exp_2.jpg` });
  });

  it('cuts the photo to the crop frame, in pixels of the upright image, then shrinks what is left', async () => {
    await keepReceipt({ height: 3024, mimeType: 'image/jpeg', uri: 'file:///picker/tmp.jpg', width: 4032 }, 'exp_4', { height: 0.5, width: 0.5, x: 0.25, y: 0.1 });
    expect(mockCrop).toHaveBeenCalledWith({ height: 2016, originX: 756, originY: 403, width: 1512 });
    // 1512 × 2016 is already within 2048 on the long edge: no resize.
    expect(mockResize).not.toHaveBeenCalled();
  });

  it('does not crop when the frame was left on the whole photo', async () => {
    await keepReceipt({ height: 3024, mimeType: 'image/jpeg', uri: 'file:///picker/tmp.jpg', width: 4032 }, 'exp_5', null);
    expect(mockCrop).not.toHaveBeenCalled();
  });

  it('keeps the original when the photo cannot be shrunk, so no receipt is lost', async () => {
    mockManipulateFails = true;
    const receipt = await keepReceipt({ height: 3024, mimeType: 'image/png', uri: 'file:///picker/tmp.png', width: 4032 }, 'exp_3');
    expect(receipt).toMatchObject({ mimeType: 'image/png', uri: `${KEPT}/exp_3.png` });
  });

  it('keeps a receipt where the OS never clears it (not the cache), in a folder kept out of iCloud backup', async () => {
    const receipt = await keepReceipt({ mimeType: 'image/jpeg', uri: 'file:///picker/tmp.jpg' }, 'exp_1');
    expect(receipt.uri).toBe(`${KEPT}/exp_1.jpg`);
    expect(receipt.uri.startsWith(`${CACHE}/`)).toBe(false);
    expect(mockDisk.has(`${KEPT}/exp_1.jpg`)).toBe(true);
    expect([...mockDisk.keys()].filter((uri) => uri.startsWith(`${CACHE}/`))).toEqual([]);
    // Flagged when the receipt is kept too: a sign-out deletes the folder, and the next receipt makes it again.
    expect(mockBackupExcluded).toEqual([KEPT_PATH]);
  });

  it('still keeps the receipt when iOS refuses the backup flag', async () => {
    mockExclusion.fails = true;
    const receipt = await keepReceipt({ mimeType: 'image/jpeg', uri: 'file:///picker/tmp.jpg' }, 'exp_11');
    expect(mockDisk.has(receipt.uri)).toBe(true);
  });

  it('deletes every receipt on sign-out: the receipts folder and the folders earlier builds used', () => {
    onDisk(`${KEPT}/exp_1.jpg`);
    onDisk(`${CACHE}/receipts/exp_2.jpg`);
    onDisk(`${FLAGGED}/exp_3.jpg`);
    deleteAllReceipts();
    expect([...mockDisk.keys()]).toEqual([]);
  });

  it('deletes a discarded receipt, and does nothing when it is already gone', async () => {
    const receipt = await keepReceipt({ mimeType: 'image/jpeg', uri: 'file:///picker/tmp.jpg' }, 'exp_6');
    deleteReceipt(receipt);
    expect(mockDisk.has(receipt.uri)).toBe(false);
    expect(() => deleteReceipt(receipt)).not.toThrow();
  });

  it('says whether the photo is still on the phone, wherever it is kept', async () => {
    const receipt = await keepReceipt({ mimeType: 'image/jpeg', uri: 'file:///picker/tmp.jpg' }, 'exp_7');
    expect(receiptOnPhone(receipt)).toBe(true);
    mockDisk.delete(receipt.uri);
    expect(receiptOnPhone(receipt)).toBe(false);
  });
});

describe('settleReceipts (start-up)', () => {
  it('moves receipts queued by the previous build out of the cache, and they still upload', async () => {
    const queued = receiptAt(`${CACHE}/receipts/exp_old.jpg`);
    onDisk(queued.uri);
    await settleReceipts([queued], mockClock.now);
    expect(mockDisk.has(`${KEPT}/exp_old.jpg`)).toBe(true);
    expect(mockFolders.has(`${CACHE}/receipts`)).toBe(false);
    // The saved item still points at the cache: it is found in the receipts folder by its name.
    expect(receiptOnPhone(queued)).toBe(true);
    Object.assign(mockUpload, { body: JSON.stringify({ storageId: 'storage_1' }), status: 200 });
    await expect(uploadReceipt('https://upload.example.test/1', queued)).resolves.toBe('storage_1');
    expect(mockUploaded).toEqual([`${KEPT}/exp_old.jpg`]);
    deleteReceipt(queued);
    expect(mockDisk.has(`${KEPT}/exp_old.jpg`)).toBe(false);
  });

  it('finds a receipt by its name when iOS has moved the app folder since it was saved', async () => {
    const saved = receiptAt('file:///old-container/Documents/receipts/exp_8.jpg');
    onDisk(`${KEPT}/exp_8.jpg`);
    expect(receiptOnPhone(saved)).toBe(true);
  });

  it('deletes receipts nothing waits for: one whose expense is submitted, or one a closed form left a day ago', async () => {
    onDisk(`${KEPT}/exp_waiting.jpg`, mockClock.now - 3 * DAY);
    onDisk(`${KEPT}/exp_attached.jpg`, mockClock.now - 3 * DAY);
    onDisk(`${KEPT}/exp_form_now.jpg`, mockClock.now - 60_000);
    onDisk(`${CACHE}/receipts/exp_unqueued.jpg`);
    await settleReceipts([receiptAt(`${KEPT}/exp_waiting.jpg`)], mockClock.now);
    expect([...mockDisk.keys()].sort()).toEqual([`${KEPT}/exp_form_now.jpg`, `${KEPT}/exp_waiting.jpg`]);
  });

  it('flags the receipts folder out of backup at every start, leaving the receipts already in it where they are', async () => {
    // Receipts the previous build kept in this folder while it was backed up.
    const queued = receiptAt(`${KEPT}/exp_queued.jpg`);
    onDisk(queued.uri, mockClock.now - 3 * DAY);
    await settleReceipts([queued], mockClock.now);
    await settleReceipts([queued], mockClock.now + 1);
    expect(mockBackupExcluded).toEqual([KEPT_PATH, KEPT_PATH]);
    expect([...mockDisk.keys()]).toEqual([queued.uri]);
    expect(receiptOnPhone(queued)).toBe(true);
  });

  it('flags the receipts folder at start-up even when nothing waits, so the next receipt goes into a flagged folder', async () => {
    await settleReceipts([], mockClock.now);
    expect(mockFolders.has(KEPT)).toBe(true);
    expect(mockBackupExcluded).toEqual([KEPT_PATH]);
  });

  it('moves receipts out of the folder an earlier build used, into the one kept out of backup', async () => {
    const queued = receiptAt(`${FLAGGED}/exp_queued.jpg`);
    onDisk(queued.uri, mockClock.now - 3 * DAY);
    onDisk(`${FLAGGED}/exp_attached.jpg`, mockClock.now - 3 * DAY);
    await settleReceipts([queued], mockClock.now);
    expect([...mockDisk.keys()]).toEqual([`${KEPT}/exp_queued.jpg`]);
    expect(mockFolders.has(FLAGGED)).toBe(false);
    expect(mockBackupExcluded).toEqual([KEPT_PATH]);
    expect(receiptOnPhone(queued)).toBe(true);
    Object.assign(mockUpload, { body: JSON.stringify({ storageId: 'storage_2' }), status: 200 });
    await expect(uploadReceipt('https://upload.example.test/2', queued)).resolves.toBe('storage_2');
    expect(mockUploaded).toEqual([`${KEPT}/exp_queued.jpg`]);
  });

  it('keeps the old folder when a move fails, so the receipt is still found and moves at the next start', async () => {
    const moved = receiptAt(`${FLAGGED}/exp_a.jpg`);
    const stuck = receiptAt(`${FLAGGED}/exp_b.jpg`);
    onDisk(moved.uri);
    onDisk(stuck.uri);
    mockMoveFails.add('exp_b.jpg');
    await expect(settleReceipts([moved, stuck], mockClock.now)).rejects.toThrow();
    expect(mockFolders.has(FLAGGED)).toBe(true);
    expect(mockDisk.has(stuck.uri)).toBe(true);
    expect(receiptOnPhone(stuck)).toBe(true);

    mockMoveFails.clear();
    await settleReceipts([moved, stuck], mockClock.now);
    expect([...mockDisk.keys()].sort()).toEqual([`${KEPT}/exp_a.jpg`, `${KEPT}/exp_b.jpg`]);
    expect(mockFolders.has(FLAGGED)).toBe(false);
  });

  it('still finds a receipt in the folder the previous build used, before start-up has moved it', () => {
    const queued = receiptAt('file:///old-container/Documents/receipts/exp_10.jpg');
    onDisk(`${FLAGGED}/exp_10.jpg`);
    expect(receiptOnPhone(queued)).toBe(true);
  });

  it('keeps the receipt already in the receipts folder when the cache holds one of the same name', async () => {
    onDisk(`${KEPT}/exp_9.jpg`, 5);
    onDisk(`${CACHE}/receipts/exp_9.jpg`, 7);
    await settleReceipts([receiptAt(`${CACHE}/receipts/exp_9.jpg`)], mockClock.now);
    expect(mockDisk.get(`${KEPT}/exp_9.jpg`)).toBe(5);
    expect(mockFolders.has(`${CACHE}/receipts`)).toBe(false);
  });
});

describe('uploadReceipt', () => {
  const receipt = receiptAt(`${KEPT}/ob_1.jpg`);
  beforeEach(() => onDisk(receipt.uri));

  it('refuses, in words the outbox shows, when the photo is no longer on the phone', async () => {
    mockDisk.delete(receipt.uri);
    await expect(uploadReceipt('https://upload.example.test/1', receipt)).rejects.toMatchObject({ data: 'Receipt file missing' });
  });

  it('returns the storage id the upload answered with', async () => {
    Object.assign(mockUpload, { body: JSON.stringify({ storageId: 'storage_1' }), status: 200 });
    await expect(uploadReceipt('https://upload.example.test/1', receipt)).resolves.toBe('storage_1');
  });

  it('treats an answer that is not the expected JSON as a failed upload, to be retried', async () => {
    for (const body of ['<html>gateway timeout</html>', '', 'null', JSON.stringify({ storageId: 42 })]) {
      Object.assign(mockUpload, { body, status: 200 });
      const failure = uploadReceipt('https://upload.example.test/1', receipt);
      await expect(failure).rejects.toBeInstanceOf(TypeError);
      await expect(failure).rejects.toThrow('Upload returned no storage id');
    }
  });
});

describe('an upload the line cannot carry', () => {
  const receipt = receiptAt(`${KEPT}/ob_1.jpg`);
  const start = () => {
    const ended = jest.fn();
    void uploadReceipt('https://upload.example.test/1', receipt).catch(ended);
    return ended;
  };
  beforeEach(() => {
    onDisk(receipt.uri);
    mockSending.hangs = true;
    jest.useFakeTimers();
  });
  afterEach(() => {
    mockSending.hangs = false;
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('is cancelled after 125 seconds, and that is a failed try, no refusal', async () => {
    const ended = start();
    await jest.advanceTimersByTimeAsync(124_999);
    expect(mockSending.options?.signal?.aborted).toBe(false);
    expect(ended).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(1);
    expect(mockSending.options?.signal?.aborted).toBe(true);
    expect(ended).toHaveBeenCalledTimes(1);
    expect(ended.mock.calls[0][0]).not.toHaveProperty('data');
  });

  it('counts the time the phone had the app suspended, looked at on coming back', async () => {
    const listen = jest.spyOn(AppState, 'addEventListener');
    const ended = start();
    await jest.advanceTimersByTimeAsync(5000);
    const comeBack = listen.mock.calls.at(-1)![1] as (state: string) => void;
    // The app's timers stood still meanwhile; the clock did not.
    jest.setSystemTime(Date.now() + 60_000);
    comeBack('active');
    await jest.advanceTimersByTimeAsync(0);
    expect(ended).not.toHaveBeenCalled();
    jest.setSystemTime(Date.now() + 60_000);
    comeBack('active');
    await jest.advanceTimersByTimeAsync(0);
    expect(ended).toHaveBeenCalledTimes(1);
  });

  it("does not hand the photo to the iPhone's background session, which sends it again and again by itself, even once the app is gone", async () => {
    start();
    expect(mockSending.options?.sessionType).toBe('foreground');
  });

  it('leaves nothing waiting once the answer came', async () => {
    mockSending.hangs = false;
    Object.assign(mockUpload, { body: JSON.stringify({ storageId: 'storage_1' }), status: 200 });
    const remove = jest.fn();
    jest.spyOn(AppState, 'addEventListener').mockReturnValue({ remove });
    await expect(uploadReceipt('https://upload.example.test/1', receipt)).resolves.toBe('storage_1');
    expect(jest.getTimerCount()).toBe(0);
    expect(remove).toHaveBeenCalledTimes(1);
  });
});

describe('receiptSize', () => {
  it('caps the long edge at 2048 and never enlarges', () => {
    expect(receiptSize(4032, 3024)).toEqual({ height: null, width: 2048 });
    expect(receiptSize(3024, 4032)).toEqual({ height: 2048, width: null });
    expect(receiptSize(2048, 1536)).toBeNull();
    expect(receiptSize(1200, 900)).toBeNull();
    expect(receiptSize(undefined, undefined)).toBeNull();
  });
});
