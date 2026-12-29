import type { TripDetail } from '@citius/backend/customer';
import { Avatar, space, StatusPill, Surface, Text, useLargeText } from '@citius/ui';
import { StyleSheet, View } from 'react-native';

import { useI18n } from '@/i18n/i18n';

import { type ChecklistPerson, type ChecklistRow, rowKey } from './model';
import { CitiusPanel, OwnRow } from './rows';
import { personName } from './words';

/** The rows bring their own room above and below. */
const CARD = { paddingBottom: 0, paddingTop: 0 } as const;

/** One traveller's rows under their name: theirs to tick, then what Citius confirms for them. */
export function PersonCard({ detail, onToggle, person, today }: { detail: TripDetail; onToggle: (row: ChecklistRow) => void; person: ChecklistPerson; today: number | null }) {
  const i18n = useI18n();
  const large = useLargeText();
  const { t, tn } = i18n;
  const name = personName(i18n, person);
  return (
    <Surface style={CARD}>
      <View style={[styles.who, large ? styles.whoLarge : null]}>
        <Avatar name={name} size={34} />
        <Text accessibilityRole="header" style={large ? styles.fullLine : styles.grow} variant="bodyStrong">
          {name}
        </Text>
        {person.isChild ? (
          <View>
            <StatusPill kind="neutral" label={t('trip.minor')} />
          </View>
        ) : null}
        <Text tone="quiet" variant="secondary">
          {person.left ? tn('checklist.toGo', person.left) : t('checklist.personReady')}
        </Text>
      </View>
      {person.own.map((row, index) => (
        <OwnRow key={rowKey(row)} last={index === person.own.length - 1} onToggle={onToggle} row={row} today={today} />
      ))}
      <CitiusPanel detail={detail} rows={person.citius} today={today} />
    </Surface>
  );
}

const styles = StyleSheet.create({
  fullLine: { flexBasis: '70%', flexGrow: 1 },
  grow: { flex: 1 },
  who: { alignItems: 'center', columnGap: 10, flexDirection: 'row', paddingBottom: 2, paddingTop: space.md },
  whoLarge: { flexWrap: 'wrap', rowGap: space.xs },
});
