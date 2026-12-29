import { receiptParts } from './receipt-files';

const mockFetch = jest.fn();
let mockBytes: Uint8Array | null = null;

jest.mock('expo/fetch', () => ({ fetch: (...args: unknown[]) => mockFetch(...args) }));
jest.mock('@/lib/env', () => ({ publicConfig: { convexUrl: 'https://x.convex.cloud', ok: true, siteUrl: 'https://x.convex.site' } }));
jest.mock('expo-image-manipulator', () => ({}));
jest.mock('expo-crypto', () => {
  const { createHash } = jest.requireActual('node:crypto');
  return {
    CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
    digest: async (_algorithm: string, bytes: Uint8Array) => Uint8Array.from(createHash('sha256').update(bytes).digest()).buffer,
  };
});
jest.mock('expo-file-system', () => ({
  Directory: class {},
  File: class {
    get exists() {
      return mockBytes !== null;
    }
    async bytes() {
      return mockBytes;
    }
  },
  Paths: {},
}));

const receipt = { fileName: 'receipt.jpg', mimeType: 'image/jpeg', size: 3, uri: 'file:///receipts/ob_1.jpg' };

describe('sending a receipt in parts from a phone', () => {
  it('reads the photo with its SHA-256 as 64 lower-case hex digits', async () => {
    mockBytes = new TextEncoder().encode('abc');
    await expect(receiptParts!.readReceipt(receipt)).resolves.toEqual({
      bytes: mockBytes,
      // FIPS 180-2's own example.
      sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    });
  });

  it('refuses with the words for a missing photo when it is gone', async () => {
    mockBytes = null;
    await expect(receiptParts!.readReceipt(receipt)).rejects.toHaveProperty('data', 'Receipt file missing');
  });

  it('posts the raw bytes of a part with the token, the upload and its number', async () => {
    mockFetch.mockResolvedValue({ status: 409, text: async () => '{"error":"UPLOAD_PART_CONFLICT"}' });
    const { signal } = new AbortController();
    const bytes = Uint8Array.of(1, 2, 3);
    await expect(receiptParts!.postPart({ bytes, index: 7, signal, token: 'jwt', uploadId: 'up_1' })).resolves.toEqual({ body: '{"error":"UPLOAD_PART_CONFLICT"}', status: 409 });
    expect(mockFetch).toHaveBeenCalledWith('https://x.convex.site/upload-part', {
      body: bytes,
      credentials: 'omit',
      headers: { Authorization: 'Bearer jwt', 'Content-Type': 'application/octet-stream', 'X-Upload-Id': 'up_1', 'X-Upload-Part': '7' },
      method: 'POST',
      signal,
    });
  });

  it('is left out of the web preview', () => {
    expect(jest.requireActual<{ receiptParts: unknown }>('./receipt-files.web').receiptParts).toBeNull();
  });

  it("goes out on React Native's own Android client, and has no time limit of its own on either phone", () => {
    // The dead-connection piece sits in that client's factory; the 180 seconds are the app's.
    const { readFileSync } = jest.requireActual<{ readFileSync: (path: string, encoding: 'utf8') => string }>('fs');
    const { resolve } = require as unknown as { resolve: (id: string) => string };
    const expo = resolve('expo/package.json').replace(/package\.json$/, '');
    expect(readFileSync(`${expo}android/src/main/java/expo/modules/fetch/ExpoFetchModule.kt`, 'utf8')).toMatch(/client by lazy \{\s*OkHttpClientProvider\.createClient\(reactContext\)/);
    expect(readFileSync(`${expo}ios/Expo/Fetch/ExpoURLSessionTask.swift`, 'utf8')).toContain('request.timeoutInterval = 0');
  });
});
