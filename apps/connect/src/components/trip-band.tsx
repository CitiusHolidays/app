import type { DestinationPhoto } from '@citius/backend';
import { space, Text, useAppTheme } from '@citius/ui';
import { View } from 'react-native';

import { DestinationCover } from '@/components/destination-cover';
import { useLargeText } from '@/lib/large-text';

/**
 * A screen's opening on the trip's own photo: a mono kicker over a serif title and a meta line,
 * in white on the darkened foot of the picture. Read as one heading. The photo is the one saved
 * with the trip pack, so it opens offline. At large text every line wraps instead of being cut, so
 * the trip's name and place stay readable; the band grows to hold them.
 */
export function TripBand({ cover, kicker, meta, title }: { cover: DestinationPhoto | null; kicker: string; meta: string; title: string }) {
  const theme = useAppTheme();
  const large = useLargeText();
  const lines = (n: number) => (large ? undefined : n);
  return (
    <View
      accessibilityLabel={[title, kicker, meta].join(', ')}
      accessibilityRole="header"
      accessible
      style={{ borderRadius: theme.radius.hero, minHeight: 196, overflow: 'hidden' }}
    >
      <DestinationCover photo={cover} />
      <View style={{ flex: 1, gap: space.xs, justifyContent: 'flex-end', padding: space.lg + 2 }}>
        <Text numberOfLines={lines(1)} style={{ color: theme.color.onGlassMuted }} variant="mono">
          {kicker}
        </Text>
        <Text numberOfLines={lines(2)} style={{ color: theme.color.onGlass }} variant="display">
          {title}
        </Text>
        <Text numberOfLines={lines(1)} style={{ color: theme.color.onGlassMuted }} variant="secondary">
          {meta}
        </Text>
      </View>
    </View>
  );
}
