import type { TripSummary } from '@citius/backend/customer';
import { Icon, PressableScale, Text, useAppTheme, useLargeText } from '@citius/ui';
import { StyleSheet, View } from 'react-native';

import { wholeWord } from '@/components/one-line';
import { tripSpoken, windowDates } from '@/features/trips/labels';
import { tripStage } from '@/features/trips/model';
import { useI18n } from '@/i18n/i18n';

import { TripWindow } from './trip-window';

/** The unit of a row's little window: 59 by 79 points. */
export const ROW_WINDOW = 1.13;

/** A trip that is over: a small window with its shade down, its name and its dates. The whole row opens it. */
export function PastRow({ now, onOpen, onPressIn, trip }: { now: number; onOpen: (trip: TripSummary) => void; onPressIn: (trip: TripSummary) => void; trip: TripSummary }) {
  const theme = useAppTheme();
  const i18n = useI18n();
  const large = useLargeText();
  const stage = tripStage(trip, now);
  const dates = windowDates(i18n, trip, stage);
  return (
    <PressableScale accessibilityLabel={tripSpoken(i18n, trip, stage)} accessibilityRole="button" onPress={() => onOpen(trip)} onPressIn={() => onPressIn(trip)} style={[styles.row, { marginHorizontal: theme.frame }, large && styles.rowLarge]}>
      {large ? null : <TripWindow size="small" style={styles.window} unit={ROW_WINDOW} up={0} />}
      <View style={styles.words}>
        <Text {...wholeWord(trip.destination)} variant="title">
          {trip.destination}
        </Text>
        <Text tone="quiet" variant="secondary">
          {dates}
        </Text>
      </View>
      <Icon color={theme.color.quiet} ios="chevron.right" md="chevron_right" size={24} />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  row: { alignItems: 'center', flexDirection: 'row', gap: 14, minHeight: 68 },
  rowLarge: { alignItems: 'flex-start', paddingVertical: 12 },
  window: { marginBottom: -7, marginLeft: -8, marginRight: -6, marginTop: -7 },
  words: { flex: 1 },
});
