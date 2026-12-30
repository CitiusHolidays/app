import type { TripDetail } from '@citius/backend/customer';
import { ListCard, SectionTitle, space, useAppTheme } from '@citius/ui';
import { StyleSheet, View } from 'react-native';

import { useI18n } from '@/i18n/i18n';

import { FlightLines } from './flight-lines';
import { Hotel } from './hotel';
import { hasLeft, localDay, travelRows } from './travel';
import { useLastLeft } from './use-left';
import { flightWords } from './words';

/** The trip's flights and hotels as one list, in the order of the trip. Nothing at all when there are none. */
export function TravelSection({ detail, today }: { detail: Pick<TripDetail, 'flights' | 'stays'> & { trip: Pick<TripDetail['trip'], 'destination'> }; today: number }) {
  const theme = useAppTheme();
  const i18n = useI18n();
  const { flights, stays } = detail;
  const lastLeft = useLastLeft(flights, today);
  const rows = travelRows(flights, stays);
  if (!rows.length) return null;
  return (
    <View style={styles.section}>
      <SectionTitle>{i18n.t(!stays?.length ? 'travel.flights' : !flights?.length ? 'travel.hotels' : 'travel.title')}</SectionTitle>
      <ListCard>
        {rows.map((row, index) => {
          const rule = index ? { borderTopColor: theme.color.line, borderTopWidth: StyleSheet.hairlineWidth } : null;
          if (row.kind === 'stay') {
            return (
              <View key={row.key} style={rule}>
                <Hotel destination={detail.trip.destination} stay={row.stay} today={today} />
              </View>
            );
          }
          const words = flightWords(i18n, row.flight);
          const isToday = localDay(row.flight.date) === today;
          return (
            <View key={row.key} style={[styles.flight, rule]}>
              <FlightLines day={isToday ? i18n.t('trip.today') : words.date} left={hasLeft(row.flight, today, lastLeft)} today={isToday} words={words} />
            </View>
          );
        })}
      </ListCard>
    </View>
  );
}

const styles = StyleSheet.create({
  flight: { paddingVertical: space.md },
  section: { gap: space.sm },
});
