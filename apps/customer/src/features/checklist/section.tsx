import type { TripDetail } from '@citius/backend/customer';
import { useToday } from '@citius/core/clock';
import { SectionTitle, space, Surface, Text, useAppTheme } from '@citius/ui';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useI18n } from '@/i18n/i18n';

import { isReady, NEXT_SHOWN, nextRows, rowKey } from './model';
import { LateCitiusRow, OwnRow } from './rows';
import { useOpenChecklist } from './use-checklist';
import { titleFor } from './words';

/** The rows bring their own room below. */
const WITH_ROWS = { gap: space.sm, paddingBottom: 3 } as const;

function ProgressBar({ ready, total }: { ready: number; total: number }) {
  const theme = useAppTheme();
  return (
    <View style={[styles.track, { backgroundColor: theme.color.fill, borderRadius: theme.radius.pill }]}>
      <View style={[styles.track, { backgroundColor: theme.color.success, borderRadius: theme.radius.pill, width: `${(ready / total) * 100}%` }]} />
    </View>
  );
}

/**
 * The checklist on the trip page: how much is ready and the next few things to do, ticked right here.
 * Draws nothing when the trip has no list for this traveller or is over, or has begun with nothing left open.
 */
export function ChecklistSection({ detail }: { detail: TripDetail }) {
  const i18n = useI18n();
  const today = useToday();
  const checklist = useOpenChecklist(detail);
  if (!checklist) return null;
  const { begun, people, ready, rows, toggle, total } = checklist;
  const { t } = i18n;
  const all = ready === total;
  const mine = nextRows(rows, today);
  // Once the trip has begun, what is open is named, also when only Citius can close it.
  const theirs = begun && !mine.length ? rows.filter((row) => !isReady(row)).slice(0, NEXT_SHOWN) : [];
  const next = mine.length ? mine : theirs;
  return (
    <View style={{ gap: space.sm }}>
      <SectionTitle action={{ label: t('common.seeAll'), onPress: () => router.push({ params: { id: detail.trip.tripId }, pathname: '/trip/[id]/checklist' }) }}>{t(begun ? 'checklist.stillToDo' : 'checklist.title')}</SectionTitle>
      <Surface style={[styles.card, next.length ? WITH_ROWS : null]}>
        <Text variant="bodyStrong">{t('checklist.count', { ready, total })}</Text>
        <ProgressBar ready={ready} total={total} />
        {!all && !next.length ? (
          <Text tone="quiet" variant="secondary">
            {t('checklist.citiusNext')}
          </Text>
        ) : null}
        {theirs.length ? (
          <Text tone="quiet" variant="secondary">
            {t('checklist.citiusConfirms')}
          </Text>
        ) : null}
        {next.length ? (
          <View>
            {next.map((row, index) => {
              const shared = { last: index === next.length - 1, row, title: titleFor(i18n, row, people), today };
              return row.kind === 'traveller' ? <OwnRow key={rowKey(row)} onToggle={toggle} {...shared} /> : <LateCitiusRow detail={detail} key={rowKey(row)} {...shared} />;
            })}
          </View>
        ) : null}
      </Surface>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.md },
  track: { height: 6, overflow: 'hidden' },
});
