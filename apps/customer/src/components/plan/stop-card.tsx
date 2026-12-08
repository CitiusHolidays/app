import { ActionPill, Icon, PressableScale, space, Text, useAppTheme } from '@citius/ui';
import { memo, type ReactNode } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { mapUrl, type PlanStop, type StopState } from '@/features/plan/day-plan';
import { useI18n } from '@/i18n/i18n';
import { openUrl } from '@/lib/open-url';

/**
 * One stop of the day plan, in the anatomy of board pick 12: the time, the place, the office's
 * note, and the way to it in the maps app. A hotel stop (a check-in, a check-out, a night) says
 * so with a bed. Every part comes from the plan's own words and is left out when it has none.
 * The stop happening now and the next stop (board pick 23) lead: "Now" or "Up next" with a live
 * dot, the time as the figure, and a Citius-blue edge. Stops already done are muted. With
 * `onShow`, the card's words are a button that brings the stop to the map pager above.
 */
export const StopCard = memo(function StopCard({ onShow, row, state, stop }: { onShow?: (row: number) => void; row?: number; state: StopState; stop: PlanStop }) {
  const show = onShow && row !== undefined ? () => onShow(row) : undefined;
  if (state === 'now' || state === 'next') return <LeadStopCard now={state === 'now'} onShow={show} stop={stop} />;
  return <PlainStopCard done={state === 'done'} onShow={show} stop={stop} />;
});

/** The card's words: a button showing the stop on the map pager when there is one, else one line for a screen reader. */
function WordsArea({ children, onShow }: { children: ReactNode; onShow?: () => void }) {
  const { t } = useI18n();
  if (!onShow) {
    return (
      <View accessible style={styles.words}>
        {children}
      </View>
    );
  }
  return (
    <PressableScale accessibilityHint={t('plan.showOnMap')} accessibilityRole="button" onPress={onShow} style={styles.words}>
      {children}
    </PressableScale>
  );
}

function PlainStopCard({ done, onShow, stop }: { done: boolean; onShow?: () => void; stop: PlanStop }) {
  const theme = useAppTheme();
  const head = stop.time || stop.stay;
  return (
    <View style={[styles.card, { backgroundColor: theme.color.card, borderColor: theme.color.border, borderRadius: theme.radius.surface }]}>
      <WordsArea onShow={onShow}>
        {head ? (
          <View style={styles.head}>
            {stop.time ? (
              <Text tabular tone={done ? 'muted' : 'ink'} variant="bodyStrong">
                {stop.time}
              </Text>
            ) : null}
            {stop.stay ? <StayMark /> : null}
          </View>
        ) : null}
        <Words done={done} stop={stop} />
      </WordsArea>
      <MapAction stop={stop} />
    </View>
  );
}

function LeadStopCard({ now, onShow, stop }: { now: boolean; onShow?: () => void; stop: PlanStop }) {
  const theme = useAppTheme();
  const { t } = useI18n();
  return (
    <View style={[styles.card, styles.next, { backgroundColor: theme.color.card, borderColor: theme.color.primary, borderRadius: theme.radius.hero }]}>
      <WordsArea onShow={onShow}>
        <View style={styles.head}>
          <View style={[styles.dot, { backgroundColor: theme.color.live }]} />
          <Text style={styles.grow} tone="warning" variant="bodyStrong">
            {t(now ? 'plan.now' : 'trip.upNext')}
          </Text>
          {stop.stay ? <StayMark /> : null}
        </View>
        {stop.time ? (
          <Text tabular variant="answer">
            {stop.time}
          </Text>
        ) : null}
        <Words done={false} stop={stop} />
      </WordsArea>
      <MapAction stop={stop} />
    </View>
  );
}

/** The place and the office's note. */
function Words({ done, stop }: { done: boolean; stop: PlanStop }) {
  return (
    <>
      <Text tone={done ? 'muted' : 'ink'} variant="rowTitle">
        {stop.place}
      </Text>
      {stop.note ? (
        <Text tone="muted" variant="secondary">
          {stop.note}
        </Text>
      ) : null}
    </>
  );
}

/** A bed and "Stay": this stop is the night's hotel. */
function StayMark() {
  const theme = useAppTheme();
  const { t } = useI18n();
  return (
    <View style={[styles.stay, { backgroundColor: theme.color.accentSoft, borderRadius: theme.radius.chip }]}>
      <Icon color={theme.color.accent} ios="bed.double.fill" md="hotel" size={13} />
      <Text tone="accent" variant="label">
        {t('plan.stay')}
      </Text>
    </View>
  );
}

/** The maps app, searching for the place: only when the place names somewhere. */
function MapAction({ stop }: { stop: PlanStop }) {
  const { t } = useI18n();
  const query = stop.mapQuery;
  if (!query) return null;
  return (
    <View style={styles.action}>
      <ActionPill
        accessibilityLabel={t('plan.mapLabel', { place: stop.place })}
        icon={{ ios: 'map', md: 'map' }}
        label={t('plan.map')}
        onPress={() => openUrl(mapUrl(Platform.OS, query))}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  action: { alignItems: 'flex-start', paddingTop: space.sm },
  card: { borderWidth: 1, padding: space.lg },
  dot: { borderRadius: 5, height: 9, width: 9 },
  grow: { flexShrink: 1 },
  head: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingBottom: 2 },
  next: { borderWidth: 1.5, padding: space.xl },
  stay: { alignItems: 'center', flexDirection: 'row', gap: space.xs, paddingHorizontal: space.sm, paddingVertical: 3 },
  words: { gap: space.xs },
});
