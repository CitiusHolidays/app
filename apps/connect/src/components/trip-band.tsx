import type { DestinationPhoto } from '@citius/backend';
import { space, Text, useAppTheme } from '@citius/ui';
import { View } from 'react-native';

import { DestinationCover, useCoverInset } from '@/components/destination-cover';
import { useLargeText } from '@/lib/large-text';

const BAND_PAD = space.lg + 2;

/**
 * A screen's opening on the trip's own photo: the serif title, the place and job code in mono under
 * it (Direction A: mono lines go under titles, never above), and a meta line, in white on the
 * darkened foot of the picture. Read as one heading. The photo is the one saved
 * with the trip pack, so it opens offline. At large text every line wraps instead of being cut, so
 * the trip's name and place stay readable; the band grows to hold them.
 */
export function TripBand({ cover, meta, place, title }: { cover: DestinationPhoto | null; meta: string; place: string; title: string }) {
  const theme = useAppTheme();
  const large = useLargeText();
  const lines = (n: number) => (large ? undefined : n);
  // On the night poster the title stops short of the planes in its top right.
  const inset = useCoverInset(cover, BAND_PAD);
  return (
    <View
      accessibilityLabel={[title, place, meta].join(', ')}
      accessibilityRole="header"
      accessible
      style={{ borderRadius: theme.radius.hero, minHeight: 196, overflow: 'hidden' }}
    >
      <DestinationCover photo={cover} />
      <View style={{ flex: 1, gap: space.xs, justifyContent: 'flex-end', padding: BAND_PAD }}>
        <Text numberOfLines={lines(2)} style={{ color: theme.color.onGlass, paddingRight: inset }} variant="display">
          {title}
        </Text>
        <Text numberOfLines={lines(1)} style={{ color: theme.color.onGlassMuted }} variant="mono">
          {place}
        </Text>
        <Text numberOfLines={lines(1)} style={{ color: theme.color.onGlassMuted }} variant="secondary">
          {meta}
        </Text>
      </View>
    </View>
  );
}
