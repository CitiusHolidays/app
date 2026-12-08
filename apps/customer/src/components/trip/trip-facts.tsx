import type { TripDetail, TripSummary } from '@citius/backend/customer';
import { space, Text, useAppTheme } from '@citius/ui';
import { StyleSheet, View } from 'react-native';

import { tripNights } from '@/features/trips/cover';
import { useI18n } from '@/i18n/i18n';

/**
 * The trip at a glance, as the three-cell strip of board pick 12: nights, travellers (the
 * traveller and their children) and the group code, each figure over its word. A cell with
 * nothing to say is left out rather than shown empty.
 */
export function TripFacts({ detail, trip }: { detail: TripDetail | undefined; trip: TripSummary }) {
  const theme = useAppTheme();
  const { t } = useI18n();
  const nights = tripNights(trip.travelStartDate, trip.travelEndDate);
  const travellers = 1 + (detail ? detail.minors.length : trip.minorCount);
  const group = detail?.me?.groupCode ?? trip.groupCode ?? null;
  const cells = [
    nights ? { label: t('trip.factNights'), value: String(nights) } : null,
    { label: t('trip.factTravellers'), value: String(travellers) },
    group ? { label: t('trip.factGroup'), value: group } : null,
  ].filter((cell): cell is { label: string; value: string } => cell !== null);
  return (
    <View style={[styles.strip, { backgroundColor: theme.color.card, borderColor: theme.color.border, borderRadius: theme.radius.surface }]}>
      {cells.map((cell, index) => (
        <View
          accessible
          accessibilityLabel={`${cell.value} ${cell.label}`}
          key={cell.label}
          style={[styles.cell, index > 0 ? { borderLeftColor: theme.color.rule, borderLeftWidth: StyleSheet.hairlineWidth } : null]}
        >
          <Text numberOfLines={1} tabular variant="section">
            {cell.value}
          </Text>
          <Text numberOfLines={1} tone="muted" variant="label">
            {cell.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  cell: { alignItems: 'center', flex: 1, gap: 2, paddingHorizontal: space.sm, paddingVertical: space.md },
  strip: { borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row' },
});
