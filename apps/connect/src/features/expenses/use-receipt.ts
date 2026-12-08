import * as ImagePicker from 'expo-image-picker';
import { useEffect, useState } from 'react';

import { logEvent } from '@/lib/safe-log';

import type { CropShare } from './crop-frame';
import type { ReceiptFile } from './outbox';
import { deleteReceipt, keepReceipt, type PickedImage, receiptOnPhone } from './receipt-files';

/** The photo a picker result carries, or null when it was cancelled. */
function pickedAsset(result: ImagePicker.ImagePickerResult): PickedImage | null {
  return result.canceled ? null : (result.assets[0] ?? null);
}

/**
 * The receipt photo for one new expense: taken or picked, cut to the receipt in the crop view
 * (`picked` waits there), then copied into the app's receipts folder. A photo replaced by a
 * retake, or left behind when the form is discarded, is deleted; one that is saved with the
 * expense stays until the expense is sent. Cancelling the crop keeps the receipt there was.
 */
export function useReceipt({ id, onProblem }: { id: string; onProblem: (problem: string | null) => void }) {
  const [receipt, setReceipt] = useState<ReceiptFile | null>(null);
  const [picked, setPicked] = useState<PickedImage | null>(null);

  const crop = (result: ImagePicker.ImagePickerResult) => {
    const asset = pickedAsset(result);
    if (asset) setPicked(asset);
  };

  /** The crop view is done: keeps `share` of the picked photo (all of it when null). */
  const keep = async (share: CropShare | null) => {
    if (!picked) return;
    try {
      const kept = await keepReceipt(picked, id, share);
      // A retake in another format lands under a new name; the old file would be orphaned.
      if (receipt && receipt.uri !== kept.uri) deleteReceipt(receipt);
      setReceipt(kept);
      onProblem(null);
    } catch (error) {
      logEvent('expense.receipt-copy-failed', error);
      onProblem('Could not save the photo on this phone. Try again.');
    }
    setPicked(null);
  };

  const cancelCrop = () => setPicked(null);

  useEffect(() => {
    // Android may stop the app while the camera is open; pick up the photo it took.
    ImagePicker.getPendingResultAsync()
      .then((pending) => {
        const asset = pending && 'assets' in pending ? pickedAsset(pending) : null;
        if (asset) setPicked(asset);
      })
      .catch((error: unknown) => logEvent('expense.pending-photo-failed', error));
  }, []);

  const takePhoto = async () => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      onProblem('Camera access is off. Allow it in Settings, or choose a photo from your library.');
      return;
    }
    crop(await ImagePicker.launchCameraAsync({ mediaTypes: 'images', quality: 1 }));
  };

  const choosePhoto = async () => {
    crop(await ImagePicker.launchImageLibraryAsync({ mediaTypes: 'images', quality: 1 }));
  };

  /** The form is being abandoned: the copied photo has no expense to wait for. */
  const discard = () => {
    if (receipt) deleteReceipt(receipt);
  };

  /**
   * Whether the kept photo is still on this phone, checked as the expense is saved. When it has
   * gone, the form forgets it, so the receipt field asks for a photo again.
   */
  const confirmOnPhone = () => {
    if (receipt && receiptOnPhone(receipt)) return true;
    setReceipt(null);
    return false;
  };

  return { cancelCrop, choosePhoto, confirmOnPhone, discard, keep, picked, receipt, takePhoto };
}
