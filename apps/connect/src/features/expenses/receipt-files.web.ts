import type { ReceiptFile } from './outbox';
// A type only (erased at build): the web preview never loads the native file module.
import type { PickedImage } from './receipt-files';
import type { PartsDeps } from './receipt-parts';
import { storageIdOf } from './upload-answer';

/** Web preview: the picked blob URL is used as is; nothing is written to disk. */
export async function keepReceipt(image: PickedImage, id: string): Promise<ReceiptFile> {
  const mimeType = image.mimeType || 'image/jpeg';
  return { fileName: image.fileName || `receipt-${id}.jpg`, mimeType, size: image.fileSize ?? 0, uri: image.uri };
}

export function deleteReceipt() {}

export function deleteAllReceipts() {}

/** The picked blob lives as long as the page; a reload loses it, and the upload says so. */
export function receiptOnPhone() {
  return true;
}

export async function settleReceipts() {}

export async function uploadReceipt(url: string, receipt: ReceiptFile) {
  const picked = await fetch(receipt.uri);
  if (!picked.ok) {
    // The picked photo is gone (the preview was reloaded): the same refusal as a missing file on a phone.
    throw Object.assign(new Error('Receipt file missing'), { data: 'Receipt file missing' });
  }
  const blob = await picked.blob();
  const response = await fetch(url, { body: blob, headers: { 'Content-Type': receipt.mimeType }, method: 'POST' });
  if (!response.ok) {
    throw new TypeError(`Upload failed with status ${response.status}`);
  }
  const storageId = storageIdOf(await response.json());
  if (!storageId) {
    throw new TypeError('Upload returned no storage id');
  }
  return storageId;
}

/** The server's route for parts takes no requests from a web page: receipts go whole. */
export const receiptParts: Pick<PartsDeps, 'postPart' | 'readReceipt'> | null = null;
