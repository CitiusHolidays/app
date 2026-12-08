import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Platform } from 'react-native';
import ReactNativeBlobUtil from 'react-native-blob-util';

import { logEvent } from '@/lib/safe-log';

import { type CropShare, pixelCrop } from './crop-frame';
import type { ReceiptFile } from './outbox';
import { storageIdOf } from './upload-answer';

/**
 * Receipts wait in the receipts folder of the app's documents until the server holds them (their
 * expense's proof is attached), and are deleted then. The OS never clears that folder, so a
 * receipt queued offline waits as long as it takes. It still never leaves the phone in a backup:
 * on iOS the folder is marked excluded from iCloud backup, and on Android the app's Auto Backup
 * rules (set by expo-secure-store) back up shared preferences only, never files.
 */
function receiptsDirectory() {
  return new Directory(Paths.document, 'receipts');
}

/**
 * Where the previous build kept receipts: the cache, which the OS may clear when storage runs low.
 * Receipts still waiting there are moved into the receipts folder at start-up (`settleReceipts`).
 */
function cachedReceiptsDirectory() {
  return new Directory(Paths.cache, 'receipts');
}

/** The receipts folder, made when it is missing and kept out of iCloud backup. */
async function openReceiptsDirectory() {
  const directory = receiptsDirectory();
  if (!directory.exists) {
    directory.create({ idempotent: true, intermediates: true });
  }
  if (Platform.OS === 'ios') {
    try {
      // The flag is on the folder, so it covers every receipt in it, now and later.
      await ReactNativeBlobUtil.ios.excludeFromBackupKey(directory.uri.replace(/^file:\/\//, '').replace(/\/$/, ''));
    } catch (error) {
      // The receipt is still kept: losing it would cost the tour manager the expense.
      logEvent('expense.receipt-backup-exclusion-failed', error);
    }
  }
  return directory;
}

/** The file's own name: the last part of its URI. */
const nameOf = (uri: string) => uri.slice(uri.lastIndexOf('/') + 1);

/**
 * The receipt's file on this phone, or null when it is gone. It is looked for where it was saved,
 * then by its name in the receipts folder: a receipt saved by the previous build points into the
 * cache until it is moved, and iOS may move the app's folders when the app is updated.
 */
function receiptFile(receipt: ReceiptFile) {
  const saved = new File(receipt.uri);
  if (saved.exists) return saved;
  const kept = new File(receiptsDirectory(), nameOf(receipt.uri));
  return kept.exists ? kept : null;
}

/** Whether the receipt photo is still on this phone. */
export function receiptOnPhone(receipt: ReceiptFile) {
  return receiptFile(receipt) !== null;
}

export interface PickedImage {
  fileName?: string | null;
  fileSize?: number;
  height?: number;
  mimeType?: string | null;
  uri: string;
  width?: number;
}

/**
 * Small print on a receipt (GST numbers, totals) stays sharp at 2048 px on the long edge and JPEG
 * quality 0.8, typically 400–700 KB; a 12 MP photo is several MB of wasted bytes on 3G. This is
 * the only lossy step: the camera and library hand over the photo at full quality.
 */
const RECEIPT_LONG_EDGE = 2048;
const RECEIPT_QUALITY = 0.8;

/** The resize for a photo, or null when it is already small enough or its size is unknown. */
export function receiptSize(width: number | undefined, height: number | undefined) {
  if (!width || !height || Math.max(width, height) <= RECEIPT_LONG_EDGE) {
    return null;
  }
  return width >= height ? { height: null, width: RECEIPT_LONG_EDGE } : { height: RECEIPT_LONG_EDGE, width: null };
}

/**
 * A smaller JPEG of the photo, cut to `crop` when there is one, or null when it cannot be decoded
 * (the original is kept then, uncropped). The crop is a share of the photo as it was shown, so it
 * is turned into pixels of the decoded image (turned upright first), whatever the picker reported.
 */
async function shrink(image: PickedImage, crop: CropShare | null) {
  try {
    let context = ImageManipulator.manipulate(image.uri);
    let width = image.width;
    let height = image.height;
    if (crop) {
      const upright = await context.renderAsync();
      const cut = pixelCrop(crop, upright.width, upright.height);
      context = ImageManipulator.manipulate(upright).crop(cut);
      width = cut.width;
      height = cut.height;
    }
    const size = receiptSize(width, height);
    if (size) context.resize(size);
    const rendered = await context.renderAsync();
    const result = await rendered.saveAsync({ compress: RECEIPT_QUALITY, format: SaveFormat.JPEG });
    return result.uri;
  } catch (error) {
    logEvent('expense.receipt-shrink-failed', error);
    return null;
  }
}

function extensionFor(mimeType: string) {
  if (mimeType === 'image/png') return 'png';
  if (mimeType === 'image/heic' || mimeType === 'image/heif') return 'heic';
  if (mimeType === 'image/webp') return 'webp';
  return 'jpg';
}

/**
 * Shrinks a picked photo to a receipt-sized JPEG and copies it out of the picker's temporary cache
 * before anything else happens, so the receipt survives the picker cleaning up, the app restarting
 * or a failed upload, and costs a few hundred KB to send instead of several MB.
 */
export async function keepReceipt(image: PickedImage, id: string, crop: CropShare | null = null): Promise<ReceiptFile> {
  const [directory, smaller] = await Promise.all([openReceiptsDirectory(), shrink(image, crop)]);
  const mimeType = smaller ? 'image/jpeg' : image.mimeType || 'image/jpeg';
  const extension = extensionFor(mimeType);
  const destination = new File(directory, `${id}.${extension}`);
  await new File(smaller ?? image.uri).copy(destination, { overwrite: true });
  if (smaller) {
    try {
      new File(smaller).delete();
    } catch (error) {
      // The manipulator's temporary file is cleared with the cache anyway.
      logEvent('expense.receipt-temp-delete-failed', error);
    }
  }
  return { fileName: `receipt-${id}.${extension}`, mimeType, size: destination.size, uri: destination.uri };
}

/** Deletes the receipt photo, wherever it is kept. Nothing happens when it is already gone. */
export function deleteReceipt(receipt: ReceiptFile) {
  try {
    receiptFile(receipt)?.delete();
  } catch (error) {
    // Left behind, it is deleted at the next start (`settleReceipts`) or on sign-out.
    logEvent('expense.receipt-delete-failed', error);
  }
}

/** Every receipt on this phone, on sign-out: the receipts folder and the previous build's cache. */
export function deleteAllReceipts() {
  for (const directory of [receiptsDirectory(), cachedReceiptsDirectory()]) {
    if (directory.exists) {
      directory.delete();
    }
  }
}

/**
 * A photo in the receipts folder that no saved expense waits for, older than this, was left by a
 * form that never saved (the app was closed with it open). A newer one may belong to a form that
 * is open now.
 */
const LEFT_BEHIND_MS = 24 * 60 * 60 * 1000;

/**
 * Run once at start-up with the receipts the saved expenses still wait for (`needsReceipt`). Those
 * still in the cache, saved by the previous build, are moved into the receipts folder before the
 * OS can clear them, and the cache folder goes. Any other photo there is deleted: the server
 * already holds it, or a form left it behind (`LEFT_BEHIND_MS`).
 */
export async function settleReceipts(waiting: ReceiptFile[], now: number) {
  const directory = await openReceiptsDirectory();
  const names = new Set(waiting.map((receipt) => nameOf(receipt.uri)));
  const cached = cachedReceiptsDirectory();
  if (cached.exists) {
    const moves = cached.list().flatMap((entry) => {
      if (!(entry instanceof File) || !names.has(entry.name)) return [];
      const kept = new File(directory, entry.name);
      return kept.exists ? [] : [entry.move(kept)];
    });
    // Only once every move has landed: a failed one leaves the cache folder for the next start.
    await Promise.all(moves);
    cached.delete();
  }
  for (const entry of directory.list()) {
    if (entry instanceof File && !names.has(entry.name) && now - (entry.lastModified ?? now) > LEFT_BEHIND_MS) {
      entry.delete();
    }
  }
}

/** The storage id in a Convex upload answer, or null when the answer is not the expected JSON. */
function storageIdFrom(body: string) {
  let answer: unknown;
  try {
    answer = JSON.parse(body);
  } catch {
    return null;
  }
  return storageIdOf(answer);
}

/** Uploads the receipt bytes to a Convex upload URL and returns the storage id. */
export async function uploadReceipt(url: string, receipt: ReceiptFile) {
  const file = receiptFile(receipt);
  if (!file) {
    throw Object.assign(new Error('Receipt file missing'), { data: 'Receipt file missing' });
  }
  const result = await file.upload(url, { headers: { 'Content-Type': receipt.mimeType }, httpMethod: 'POST' });
  if (result.status < 200 || result.status >= 300) {
    throw new TypeError(`Upload failed with status ${result.status}`);
  }
  const storageId = storageIdFrom(result.body);
  if (!storageId) {
    throw new TypeError('Upload returned no storage id');
  }
  return storageId;
}
