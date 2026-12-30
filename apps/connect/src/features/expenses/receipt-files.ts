import { keepOutOfBackup } from '@citius/data/src/storage/backup';
import { UPLOAD_ID_HEADER, UPLOAD_PART_HEADER, UPLOAD_PART_PATH } from '@citius/backend';
import { CryptoDigestAlgorithm, digest } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { fetch } from 'expo/fetch';

import { publicConfig } from '@/lib/env';
import { logEvent } from '@/lib/safe-log';
import { timeLimit } from '@/lib/time-limit';

import { type CropShare, pixelCrop } from './crop-frame';
import type { ReceiptFile } from './outbox';
import type { PartPost, PartsDeps, ReceiptBytes } from './receipt-parts';
import { storageIdOf } from './upload-answer';

/**
 * Receipts wait in the expense-receipts folder of the app's documents until their expense is
 * submitted for approval, and are deleted then. The OS never clears that folder, so a receipt
 * queued offline waits as long as it takes. Like the queue that waits for them, they never go into
 * a backup: on iOS the folder is flagged excluded from iCloud backup (`keepOutOfBackup`, set each
 * time it is opened), and on Android the app's Auto Backup rules back up shared preferences only.
 */
function receiptsDirectory() {
  return new Directory(Paths.document, 'expense-receipts');
}

/**
 * Where earlier builds kept receipts. Receipts still waiting there are moved into the
 * expense-receipts folder at start-up (`settleReceipts`), and the old folders go:
 * - `Documents/receipts`, used before receipts went to expense-receipts;
 * - the cache, which the OS may clear when storage runs low.
 */
function earlierReceiptsDirectories() {
  return [new Directory(Paths.document, 'receipts'), new Directory(Paths.cache, 'receipts')];
}

/** The receipts folder, made when it is missing, and kept out of iCloud backup. */
async function openReceiptsDirectory() {
  const directory = receiptsDirectory();
  if (!directory.exists) {
    directory.create({ idempotent: true, intermediates: true });
  }
  try {
    await keepOutOfBackup(directory.uri);
  } catch (error) {
    // The receipt is still kept: losing it would cost the tour manager the expense.
    logEvent('expense.receipt-backup-exclusion-failed', error);
  }
  return directory;
}

/** The file's own name: the last part of its URI. */
const nameOf = (uri: string) => uri.slice(uri.lastIndexOf('/') + 1);

/**
 * The receipt's file on this phone, or null when it is gone. It is looked for where it was saved,
 * then by its name in the receipts folder and the folders earlier builds used: a receipt saved by
 * an earlier build points into its old folder until it is moved, and iOS may move the app's
 * folders when the app is updated.
 */
function receiptFile(receipt: ReceiptFile) {
  const saved = new File(receipt.uri);
  if (saved.exists) return saved;
  for (const directory of [receiptsDirectory(), ...earlierReceiptsDirectories()]) {
    const kept = new File(directory, nameOf(receipt.uri));
    if (kept.exists) return kept;
  }
  return null;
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

/** Every receipt on this phone, on sign-out: the receipts folder and the folders earlier builds used. */
export function deleteAllReceipts() {
  for (const directory of [receiptsDirectory(), ...earlierReceiptsDirectories()]) {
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
 * Run once at start-up with the receipts the saved expenses still wait for (`needsReceipt`). The
 * receipts folder is flagged out of backup (again: the flag is lost if the folder was deleted).
 * Receipts still in a folder an earlier build used are moved into it, and the old folder goes. Any
 * other photo is deleted: its expense is submitted, or a form left it behind (`LEFT_BEHIND_MS`).
 */
export async function settleReceipts(waiting: ReceiptFile[], now: number) {
  const directory = await openReceiptsDirectory();
  const names = new Set(waiting.map((receipt) => nameOf(receipt.uri)));
  for (const earlier of earlierReceiptsDirectories()) {
    if (!earlier.exists) continue;
    const moves = earlier.list().flatMap((entry) => {
      if (!(entry instanceof File) || !names.has(entry.name)) return [];
      const kept = new File(directory, entry.name);
      return kept.exists ? [] : [entry.move(kept)];
    });
    // Only once every move has landed: a failed one leaves the old folder for the next start.
    await Promise.all(moves);
    earlier.delete();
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

/** The refusal of a receipt whose photo is no longer on this phone (`refusalMessage` has its words). */
const receiptMissing = () => Object.assign(new Error('Receipt file missing'), { data: 'Receipt file missing' });

/** Convex takes no upload that lasts longer than two minutes: a little after that, no good answer can come. */
const WHOLE_UPLOAD_LIMIT_MS = 125_000;

/**
 * Uploads the receipt bytes to a Convex upload URL and returns the storage id. An upload without an
 * answer at the limit is cancelled, and rejects once the phone has stopped sending.
 *
 * On iOS it stays out of the background session `expo-file-system` uses by default. That session
 * sends a file again and again without telling the app, and goes on when iOS has ended the app;
 * nothing in JavaScript can cancel it then, and it would take the slow line the parts need.
 */
export async function uploadReceipt(url: string, receipt: ReceiptFile) {
  const file = receiptFile(receipt);
  if (!file) {
    throw receiptMissing();
  }
  const limit = timeLimit(WHOLE_UPLOAD_LIMIT_MS);
  const result = await file
    .upload(url, { headers: { 'Content-Type': receipt.mimeType }, httpMethod: 'POST', sessionType: 'foreground', signal: limit.signal })
    .finally(limit.clear);
  if (result.status < 200 || result.status >= 300) {
    throw new TypeError(`Upload failed with status ${result.status}`);
  }
  const storageId = storageIdFrom(result.body);
  if (!storageId) {
    throw new TypeError('Upload returned no storage id');
  }
  return storageId;
}

/** The whole photo with its hash, which is how the server knows it again. */
async function readReceipt(receipt: ReceiptFile): Promise<ReceiptBytes> {
  const file = receiptFile(receipt);
  if (!file) throw receiptMissing();
  const bytes = await file.bytes();
  const hash = new Uint8Array(await digest(CryptoDigestAlgorithm.SHA256, bytes));
  return { bytes, sha256: Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('') };
}

/**
 * Sends one part of a receipt and returns the answer as it came. It goes through `expo/fetch`,
 * which sends bytes as they are, sets no time limit of its own on either phone (the caller's
 * `signal` does), and on Android uses React Native's own client, dead-connection limit included.
 */
async function postPart(siteUrl: string, { bytes, index, signal, token, uploadId }: PartPost) {
  const response = await fetch(`${siteUrl}${UPLOAD_PART_PATH}`, {
    body: bytes,
    credentials: 'omit',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/octet-stream',
      [UPLOAD_ID_HEADER]: uploadId,
      [UPLOAD_PART_HEADER]: String(index),
    },
    method: 'POST',
    signal,
  });
  return { body: await response.text(), status: response.status };
}

/** What sending in parts needs from the phone, or null where receipts only go whole. */
export const receiptParts: Pick<PartsDeps, 'postPart' | 'readReceipt'> | null = publicConfig.ok
  ? { postPart: postPart.bind(null, publicConfig.siteUrl), readReceipt }
  : null;
