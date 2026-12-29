import type { TripDetail } from '@citius/backend/customer';
import { useToday } from '@citius/core/clock';
import { SectionTitle, space, StatusPill, Surface, Text, useAppTheme, useLargeText } from '@citius/ui';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { tripStage } from '@/features/trips/model';
import { useI18n } from '@/i18n/i18n';

import { nextRows, rowKey } from './model';
import { LateCitiusRow, OwnRow } from './rows';
import { useChecklist } from './use-checklist';
import { leavingOnText, readyNames, titleFor } from './words';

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
 * Draws nothing when the trip has no list for this traveller, or is over.
 */
export function ChecklistSection({ detail }: { detail: TripDetail }) {
  const i18n = useI18n();
  const large = useLargeText();
  const today = useToday();
  const checklist = useChecklist(detail);
  const stage = tripStage(detail.trip, today);
  if (!checklist || stage.phase === 'past') return null;
  const { people, ready, rows, toggle, total } = checklist;
  const { t, tn } = i18n;
  const all = ready === total;
  const next = nextRows(rows, today);
  const names = readyNames(i18n, checklist);
  const leaving = leavingOnText(i18n, stage, detail.trip.travelStartDate);
  return (
    <View style={{ gap: space.sm }}>
      <SectionTitle action={{ label: t('common.seeAll'), onPress: () => router.push({ params: { id: detail.trip.tripId }, pathname: '/trip/[id]/checklist' }) }}>{t('checklist.title')}</SectionTitle>
      <Surface style={[styles.card, next.length ? WITH_ROWS : null]}>
        <View style={large ? styles.stack : styles.head}>
          <Text style={large ? null : styles.grow} variant="bodyStrong">
            {all && names ? tn('checklist.ready', people.length, { names }) : t('checklist.count', { ready, total })}
          </Text>
          {all ? <StatusPill kind="good" label={t('checklist.allDone', { total })} /> : null}
        </View>
        <ProgressBar ready={ready} total={total} />
        {all && leaving ? (
          <Text tone="quiet" variant="secondary">
            {leaving}
          </Text>
        ) : null}
        {!all && !next.length ? (
          <Text tone="quiet" variant="secondary">
            {t('checklist.citiusNext')}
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
  grow: { flex: 1 },
  head: { alignItems: 'center', columnGap: space.md, flexDirection: 'row' },
  stack: { alignItems: 'flex-start', rowGap: space.xs },
  track: { height: 6, overflow: 'hidden' },
});
