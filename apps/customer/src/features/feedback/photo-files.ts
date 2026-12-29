import { FEEDBACK_PHOTO_MAX_BYTES } from '@citius/backend/customer';
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { logEvent } from '@/lib/safe-log';

import { type PickedPhoto, type PhotoUpload, SIZES, shrunk } from './photo-size';

/**
 * Photos wait in the feedback-photos folder of the app's documents, which the phone never clears,
 * until they have arrived. They are named by the draft, not by path: iOS may move the app's folders.
 */
function folder() {
  return new Directory(Paths.document, 'feedback-photos');
}

const fileOf = (name: string) => new File(folder(), name);

/** Where a photo is shown from. A specimen build's sample photos are whole addresses already. */
export const photoUri = (name: string) => (name.includes('://') ? name : fileOf(name).uri);

/** The photo as a JPEG that fits, or null when the phone cannot open it. A HEIC becomes a JPEG here, and where it was taken is left behind. */
async function asJpeg(photo: PickedPhoto) {
  try {
    for (const size of SIZES) {
      const context = ImageManipulator.manipulate(photo.uri);
      const to = shrunk(photo, size.edge);
      if (to) context.resize(to);
      // Smaller only when the size before it is still too heavy.
      const image = await context.renderAsync();
      const { uri } = await image.saveAsync({ compress: size.quality, format: SaveFormat.JPEG });
      const file = new File(uri);
      if (file.size <= FEEDBACK_PHOTO_MAX_BYTES) return file;
      file.delete();
    }
  } catch (error) {
    logEvent('feedback.photo-open-failed', error);
  }
  return null;
}

/**
 * Copies a chosen photo into the app, ready to send, and gives its name. Null when the phone cannot
 * redraw it: it is never sent as it came, as the original may say where it was taken.
 */
export async function keepPhoto(photo: PickedPhoto, id: string): Promise<string | null> {
  const jpeg = await asJpeg(photo);
  if (!jpeg) return null;
  const directory = folder();
  if (!directory.exists) directory.create({ idempotent: true, intermediates: true });
  const name = `${id}.jpg`;
  await jpeg.copy(fileOf(name), { overwrite: true });
  try {
    jpeg.delete();
  } catch (error) {
    // The phone clears it with the cache anyway.
    logEvent('feedback.photo-temp-delete-failed', error);
  }
  return name;
}

export function deletePhoto(name: string) {
  try {
    const file = fileOf(name);
    if (file.exists) file.delete();
  } catch (error) {
    // Left behind, it goes with the rest when the phone is cleared on sign-out.
    logEvent('feedback.photo-delete-failed', error);
  }
}

/** Every feedback photo on this phone, for signing out: they belong to the traveller, not to the phone. Never throws, so the rest of the sign-out goes on. */
export function deleteAllPhotos() {
  try {
    const directory = folder();
    if (directory.exists) directory.delete();
  } catch (error) {
    logEvent('feedback.photos-delete-failed', error);
  }
}

/** Sends one photo's file. Null when the file is no longer on this phone. */
export async function uploadPhoto(name: string, { headers, signal, url }: PhotoUpload) {
  const file = fileOf(name);
  if (!file.exists) return null;
  const { body, status } = await file.upload(url, { headers: { ...headers, 'Content-Type': 'image/jpeg' }, httpMethod: 'POST', signal });
  return { body, status };
}
