import { useAppTheme } from '@citius/ui';
import { StyleSheet, View } from 'react-native';

import { corners } from '@/components/corners';
import type { TripTiming } from '@/features/trips/model';

import { DAY, DAY_GAP, daysThatFit } from './sizes';

/**
 * The days of a trip under way as a row of little windows: gone filled, today orange, still to come
 * in outline. A trip with more days than fit is one line, today at its end. A picture: the day is
 * said in words beside it.
 */
export function DayWindows({ room, timing }: { room: number; timing: TripTiming }) {
  const theme = useAppTheme();
  if (timing.kind !== 'progress') return null;
  const { nowMark, quiet } = theme.color;
  if (timing.total > daysThatFit(room)) {
    return (
      <View style={[styles.line, { borderColor: quiet, borderRadius: corners.pill }]} testID="day-line">
        <View style={[styles.gone, { backgroundColor: quiet, width: `${Math.round((timing.day / timing.total) * 100)}%` }]}>
          <View style={[styles.today, { backgroundColor: nowMark }]} />
        </View>
      </View>
    );
  }
  return (
    <View style={styles.row} testID="day-windows">
      {Array.from({ length: timing.total }, (_, index) => index + 1).map((day) => (
        <View key={day} style={[styles.day, day === timing.day ? { backgroundColor: nowMark } : [styles.other, { borderColor: quiet }, day < timing.day ? { backgroundColor: quiet } : null]]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  day: { borderRadius: DAY / 2, height: 12, width: DAY },
  gone: { alignItems: 'flex-end', height: '100%' },
  line: { borderWidth: 1.2, height: 8, overflow: 'hidden', width: 88 },
  other: { borderWidth: 1.2, opacity: 0.75 },
  row: { flexDirection: 'row', gap: DAY_GAP },
  today: { height: '100%', width: 10 },
});
