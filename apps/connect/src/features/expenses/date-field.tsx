import { Icon, PressableScale, space, Text, useAppTheme } from '@citius/ui';
import DateTimePicker, { DateTimePickerAndroid, type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { Platform, StyleSheet, View } from 'react-native';

import { localDay } from '@/features/headcount/headcount';
import { APP_LOCALE, parseDay } from '@/lib/dates';

import { dayLabel, nearDay } from './day-label';

/**
 * The day an expense was paid, from the platform's own date picker: on iOS the compact picker in
 * the field (a tap opens the calendar over the form), on Android the Material date dialog. Days
 * after `today` cannot be chosen. `value` and `onChange` speak `YYYY-MM-DD`, the phone's local day.
 */
export function DateField({ label, onChange, today, value }: { label: string; onChange: (day: string) => void; today: string; value: string }) {
  const theme = useAppTheme();
  const date = parseDay(value) ?? parseDay(today) ?? new Date();
  const latest = parseDay(today) ?? undefined;
  const choose = (event: DateTimePickerEvent, chosen?: Date) => {
    if (event.type === 'set' && chosen) onChange(localDay(chosen.getTime()));
  };
  const shown = dayLabel(value, today);
  const field = [styles.field, { backgroundColor: theme.color.surface, borderColor: theme.color.controlBorder, borderRadius: theme.radius.control, minHeight: theme.density.field }];

  if (Platform.OS === 'ios') {
    return (
      <View style={styles.stack}>
        <Text accessibilityElementsHidden importantForAccessibility="no" variant="label">
          {label}
        </Text>
        {/* The compact picker draws the date itself, as a pill that opens the calendar. */}
        <View style={field}>
          <Icon color={theme.color.muted} ios="calendar" md="calendar_today" size={18} />
          <Text style={styles.grow} tone="muted" variant="body">
            {nearDay(value, today) ?? 'Paid on'}
          </Text>
          <DateTimePicker
            accentColor={theme.color.accent}
            accessibilityLabel={`${label}, ${shown}`}
            display="compact"
            // The pill says the day the way the rest of the app does ("8 Dec 2026"), not the phone's way.
            locale={APP_LOCALE}
            maximumDate={latest}
            mode="date"
            onChange={choose}
            testID="expense-date"
            themeVariant={theme.scheme}
            value={date}
          />
        </View>
      </View>
    );
  }

  const open = () =>
    DateTimePickerAndroid.open({ maximumDate: latest, mode: 'date', onChange: choose, title: label, value: date });
  return (
    <View style={styles.stack}>
      <Text accessibilityElementsHidden importantForAccessibility="no" variant="label">
        {label}
      </Text>
      <PressableScale accessibilityHint="Opens a calendar" accessibilityLabel={`${label}, ${shown}`} accessibilityRole="button" onPress={open} style={field}>
        <Icon color={theme.color.muted} ios="calendar" md="calendar_today" size={18} />
        <Text style={styles.grow} variant="body">
          {shown}
        </Text>
      </PressableScale>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { alignItems: 'center', borderWidth: 1, flexDirection: 'row', gap: space.sm + 2, paddingHorizontal: space.md },
  grow: { flex: 1 },
  stack: { gap: space.xs + 2 },
});
