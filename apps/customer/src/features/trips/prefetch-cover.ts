import type { DestinationPhoto } from '@citius/backend/customer';
import { Image } from 'expo-image';
import { PixelRatio } from 'react-native';

import { heroHeight } from '@/components/trip/hero-size';

import { coverUri, coverWidth, headerFrame, photoWidth, type Size } from './cover';

/**
 * Starts the full photo for a cover the traveller is about to open (the trip header). `disk`
 * fetches it ahead (the trip most likely opened next). `memory`, on press-in, also decodes it
 * into memory, so a card growing into its trip on a cold cache does not decode the hero's photo
 * during the grow (the BlurHash and the card's own copy stay under it until it is drawn). It asks
 * for the very file the header will, which for a wide photo is wider than the screen; told
 * only the screen's width, it asks for that.
 */
export function prefetchCover(photo: DestinationPhoto | null, screen: Size | number, keep: 'disk' | 'memory') {
  if (!photo) return;
  const ratio = PixelRatio.get();
  const width = typeof screen === 'number' ? photoWidth(Math.ceil(screen * ratio)) : coverWidth(photo, headerFrame(photo, { height: heroHeight(screen.height), width: screen.width }), ratio);
  const uri = coverUri(photo.path, width);
  void Image.prefetch(uri, keep === 'memory' ? 'memory-disk' : 'disk').catch(() => undefined);
}
