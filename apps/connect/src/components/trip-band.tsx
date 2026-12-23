import type { DestinationPhoto } from '@citius/backend';
import { space, Text, useAppTheme } from '@citius/ui';
import { View } from 'react-native';

import { CoverTitle, DestinationCover } from '@/components/destination-cover';
import { mayWrap } from '@/features/trips/long-name';
import { useLargeText } from '@/lib/large-text';

const BAND_PAD = space.lg + 2;

/**
 * A screen's opening on the trip's own photo: the serif title, the place and job code under
 * it, and a meta line, in white on the
 * darkened foot of the picture. Read as one heading. The photo is the one saved
 * with the trip pack, so it opens offline. The trip's name is never cut; at large text the place and
 * meta wrap too, and the band grows to hold them.
 */
export function TripBand({ cover, meta, place, title }: { cover: DestinationPhoto | null; meta: string; place: string; title: string }) {
  const theme = useAppTheme();
  const large = useLargeText();
  const lines = (n: number) => (large ? undefined : n);
  return (
    <View
      accessibilityLabel={[title, place, meta].join(', ')}
      accessibilityRole="header"
      accessible
      style={{ borderRadius: theme.radius.card, minHeight: 196, overflow: 'hidden' }}
    >
      {/* The foot's shade covers one line of name; a second one, or large text, climbs above it. */}
      <DestinationCover photo={cover} veil={large || mayWrap(title)} />
      <View style={{ flex: 1, gap: space.xs, justifyContent: 'flex-end', padding: BAND_PAD }}>
        {/* Never cut: clear of the planes, and a size down when long. */}
        <CoverTitle padding={BAND_PAD} photo={cover} title={title} />
        <Text numberOfLines={lines(1)} style={{ color: cover ? theme.color.onGlassMuted : theme.color.onNavyQuiet }} variant="secondary">
          {place}
        </Text>
        <Text numberOfLines={lines(1)} style={{ color: cover ? theme.color.onGlassMuted : theme.color.onNavyQuiet }} variant="secondary">
          {meta}
        </Text>
      </View>
    </View>
  );
}
