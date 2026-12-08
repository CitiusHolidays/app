import type { DestinationPhoto } from '@citius/backend/customer';
import { Image } from 'expo-image';
import { PixelRatio } from 'react-native';

import { coverUri, photoWidth } from './cover';

/**
 * Starts the full photo for a cover the traveller is about to open (the trip header). `disk`
 * fetches it ahead (the trip most likely opened next). `memory`, on press-in, also decodes it
 * into memory, so a card growing into its trip on a cold cache does not decode the hero's photo
 * during the grow (the BlurHash and the card's own copy stay under it until it is drawn).
 */
export function prefetchCover(photo: DestinationPhoto | null, screenWidth: number, keep: 'disk' | 'memory') {
  if (!photo) return;
  const uri = coverUri(photo.path, photoWidth(Math.ceil(screenWidth * PixelRatio.get())));
  void Image.prefetch(uri, keep === 'memory' ? 'memory-disk' : 'disk').catch(() => undefined);
}
