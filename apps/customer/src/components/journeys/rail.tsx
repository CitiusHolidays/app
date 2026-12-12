import type { TripSummary } from '@citius/backend/customer';
import { SectionTitle, space, useAppTheme } from '@citius/ui';
import { FlashList } from '@shopify/flash-list';
import { useWindowDimensions, View } from 'react-native';

import { useI18n } from '@/i18n/i18n';

import type { CardOpen } from './photo-card';
import { PhotoCard } from './photo-card';
import type { Rail } from './rails';
import { SECTION_TITLE } from './section-titles';
import { cardSizes } from './sizes';

/**
 * One section as a rail of photo cards (board pick 10): its heading (none on the first rail, under
 * the screen's title), then the cards side by side,
 * each narrower than the screen so the next one shows at the edge and says "swipe". A section
 * with one trip draws it at full width. The rail snaps card by card and is virtualised, so a long
 * past-trips rail mounts only the cards near the screen.
 */
export function JourneyRail({
  firstOrdinal,
  now,
  onOpen,
  onPressIn,
  rail,
}: {
  /** The place of the rail's first card among Journeys' cards (the lead is 0). */
  firstOrdinal: number;
  now: number;
  onOpen: (open: CardOpen) => void;
  onPressIn: (trip: TripSummary) => void;
  rail: Rail;
}) {
  const theme = useAppTheme();
  const { t } = useI18n();
  const { fontScale, height, width } = useWindowDimensions();
  const column = width - theme.frame * 2;
  const sizes = cardSizes(column, height, fontScale);
  const cardHeight = sizes.rail;
  const single = rail.trips.length === 1;
  const cardWidth = single ? column : sizes.peek;
  return (
    <View style={{ gap: space.md, paddingBottom: space.lg }}>
      {rail.headless ? null : (
        <View style={{ paddingHorizontal: theme.frame }}>
          <SectionTitle>{t(SECTION_TITLE[rail.section])}</SectionTitle>
        </View>
      )}
      {single ? (
        <View style={{ paddingHorizontal: theme.frame }}>
          <PhotoCard height={cardHeight} lead={rail.headless} now={now} onOpen={onOpen} onPressIn={onPressIn} ordinal={firstOrdinal} trip={rail.trips[0]!} width={cardWidth} />
        </View>
      ) : (
        <FlashList
          ItemSeparatorComponent={RailGap}
          contentContainerStyle={{ paddingHorizontal: theme.frame }}
          data={rail.trips}
          decelerationRate="fast"
          disableIntervalMomentum
          horizontal
          keyExtractor={(trip) => trip.tripId}
          renderItem={({ index, item }) => (
            <PhotoCard
              height={cardHeight}
              lead={rail.headless && index === 0}
              now={now}
              onOpen={onOpen}
              onPressIn={onPressIn}
              ordinal={firstOrdinal + index}
              trip={item}
              width={cardWidth}
            />
          )}
          showsHorizontalScrollIndicator={false}
          snapToAlignment="start"
          snapToInterval={cardWidth + space.md}
          style={{ height: cardHeight }}
        />
      )}
    </View>
  );
}

function RailGap() {
  return <View style={{ width: space.md }} />;
}
