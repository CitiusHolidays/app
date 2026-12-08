import type { ScheduleStep } from '@citius/core/src/schedule';
import { ListCard, space, Text, useAppTheme } from '@citius/ui';
import { StyleSheet, View } from 'react-native';

import { dayNumber } from '@/features/trips/model';
import { useI18n } from '@/i18n/i18n';

/**
 * The day plan as rows (variant B): the next three days, each with its number and date in a
 * column and the day's text beside it; today's number in the attention colour.
 */
export function DayList({ steps }: { steps: ScheduleStep[] }) {
  const theme = useAppTheme();
  const { date } = useI18n();
  return (
    <ListCard>
      {steps.map((step, index) => (
        <View
          accessible
          key={step.key}
          style={[styles.row, { borderBottomColor: theme.color.rule, borderBottomWidth: index === steps.length - 1 ? 0 : StyleSheet.hairlineWidth }]}
        >
          <View style={styles.day}>
            <Text tabular tone={step.state === 'current' ? 'warning' : 'primary'} variant="bodyStrong">
              {dayNumber(step.dayLabel) ?? '•'}
            </Text>
            {step.date ? (
              <Text tone="muted" variant="label">
                {date(step.date)}
              </Text>
            ) : null}
          </View>
          <Text numberOfLines={3} style={styles.text}>
            {step.text}
          </Text>
        </View>
      ))}
    </ListCard>
  );
}

const styles = StyleSheet.create({
  day: { alignItems: 'center', width: 56 },
  row: { flexDirection: 'row', gap: space.md, paddingVertical: space.md },
  text: { flex: 1 },
});
