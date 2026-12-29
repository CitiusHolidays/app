import { type PickedPhoto, type PhotoUpload } from './photo-size';

/** Web preview: a chosen photo is used where the browser has it, and nothing is written to disk. */
export async function keepPhoto(photo: PickedPhoto): Promise<string | null> {
  return photo.uri;
}

export const photoUri = (name: string) => name;

export function deletePhoto() {}

export function deleteAllPhotos() {}

export async function uploadPhoto(name: string, { headers, signal, url }: PhotoUpload) {
  const picked = await fetch(name);
  if (!picked.ok) return null;
  const body = await picked.blob();
  const answer = await fetch(url, { body, headers: { ...headers, 'Content-Type': body.type }, method: 'POST', signal });
  // Only a refusal has words worth reading.
  return { body: answer.ok ? '' : await answer.text(), status: answer.status };
}
