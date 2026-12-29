import * as ImagePicker from 'expo-image-picker';

import type { PickedPhoto } from './photo-size';

/**
 * The phone's own photo picker, for up to `room` photos. It shows the app only what is chosen, so
 * there is no permission to ask for. Empty when it is closed with nothing chosen.
 */
export async function pickPhotos(room: number): Promise<PickedPhoto[]> {
  const result = await ImagePicker.launchImageLibraryAsync({ allowsMultipleSelection: room > 1, mediaTypes: 'images', orderedSelection: true, quality: 1, selectionLimit: room });
  return result.canceled ? [] : result.assets;
}
