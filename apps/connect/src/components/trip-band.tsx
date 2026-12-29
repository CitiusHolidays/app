import type { DestinationPhoto } from '@citius/backend';
import { space, Text, useAppTheme } from '@citius/ui';
import { useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { DestinationCover, useCoverInset } from '@/components/destination-cover';
import { CodeTitle, PlaceLine } from '@/components/place-line';
import { useLargeText } from '@/lib/large-text';

const BAND_PAD = space.lg + 2;
/** The band's least height, at the normal text size. */
const BAND_HEIGHT = 180;

/** How many lines each name took, by name, text size and screen width: a band seen before opens right at once. */
const seenLines = new Map<string, number>();

/**
 * The lines a name takes, as the phone laid them out; null until it has. A new name keeps the last
 * one's count until its own is in, so the shade changes once and never flickers.
 */
function useLines(title: string) {
  const { fontScale, width } = useWindowDimensions();
  const key = `${title}|${fontScale}|${width}`;
  const [last, setLast] = useState<number | null>(null);
  const measure = (count: number) => {
    seenLines.set(key, count);
    setLast(count);
  };
  return { lines: seenLines.get(key) ?? last, measure };
}

/**
 * A screen's opening on the trip's own photo: the serif title, the place and job code under
 * it, and a meta line, in white on the
 * darkened foot of the picture. Read as one heading. The photo is the one saved
 * with the trip pack, so it opens offline. How far it is darkened goes by the lines the name takes;
 * for the frame before they are counted the words lie on plain navy, so the photo never changes
 * brightness once it shows. The trip's name is never cut; at large text the place and
 * meta wrap too, the job code in one piece (`PlaceLine`), and the band grows to hold them.
 */
export function TripBand({ code, cover, meta, place, title }: { code: string; cover: DestinationPhoto | null; meta: string; place: string; title: string }) {
  const theme = useAppTheme();
  const large = useLargeText();
  // Under large text it grows with the words, so one line of name stays on the shaded foot of the photo.
  const { fontScale } = useWindowDimensions();
  const inset = useCoverInset(cover, BAND_PAD);
  const { lines, measure } = useLines(title);
  return (
    <View
      accessibilityLabel={[title, `${place} · ${code}`, meta].join(', ')}
      accessibilityRole="header"
      accessible
      style={{ borderRadius: theme.radius.card, minHeight: BAND_HEIGHT * (large ? 1 : Math.max(1, fontScale)), overflow: 'hidden' }}
    >
      {cover && !large && lines === null ? (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.color.navy }]} testID="band-waiting" />
      ) : (
        <DestinationCover photo={cover} shade={large || (lines ?? 1) > 1 ? 'whole' : 'foot'} />
      )}
      {/* It grows from its own height: a plain `flex: 1` counts as none, and large words ran off the band's top. */}
      <View style={{ flexGrow: 1, gap: 2, justifyContent: 'flex-end', padding: BAND_PAD }}>
        {/* Never cut, and clear of the night poster's planes. */}
        {large && title === code ? (
          <CodeTitle code={code} inset={BAND_PAD} tone="onNavy" variant="section" />
        ) : (
          <Text onTextLayout={(event) => measure(event.nativeEvent.lines.length)} style={{ paddingRight: inset }} tone="onNavy" variant="section">
            {title}
          </Text>
        )}
        <PlaceLine code={code} inset={BAND_PAD} place={place} tone="onNavy" />
        <Text numberOfLines={large ? undefined : 1} tone="onNavy" variant="secondary">
          {meta}
        </Text>
      </View>
    </View>
  );
}
