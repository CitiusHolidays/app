import { ActionPill, Icon, PressableScale, space, Text, useAppTheme } from '@citius/ui';
import { memo, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { corners } from '@/components/corners';
import { openPlace } from '@/features/map/links';
import type { Placed } from '@/features/map/place';
import { openingOf } from '@/features/map/trip-map';
import type { PlanStop, StopState } from '@/features/plan/day-plan';
import { meetingLine } from '@/features/plan/up-next-words';
import { useI18n } from '@/i18n/i18n';

/** Where a stop is, as far as it is known. */
interface Where {
  at?: Placed | null;
  /** Its places were not known when it was drawn: it keeps the place of a map button where it could have one, and takes no other. */
  holds?: boolean;
}

/**
 * One stop of the day plan, in the anatomy of board pick 12: the time, the place, the office's
 * note, and the way to it in the maps app. A hotel stop (a check-in, a check-out, a night) says
 * so with a bed. Every part comes from the plan's own words and is left out when it has none.
 * The stop happening now and the next stop (board pick 23) lead: "Now" or "Up next" in
 * orange with its dot, the time as the figure, and a Citius-blue edge. Stops already done are muted. With
 * `onShow`, the card's words are a button that brings the stop to the map pager above.
 */
export const StopCard = memo(function StopCard({ at, holds, onShow, row, state, stop }: Where & { onShow?: (row: number) => void; row?: number; state: StopState; stop: PlanStop }) {
  const show = onShow && row !== undefined ? () => onShow(row) : undefined;
  if (state === 'now' || state === 'next') return <LeadStopCard at={at} holds={holds} now={state === 'now'} onShow={show} stop={stop} />;
  return <PlainStopCard at={at} holds={holds} done={state === 'done'} onShow={show} stop={stop} />;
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

function PlainStopCard({ done, onShow, stop, ...where }: Where & { done: boolean; onShow?: () => void; stop: PlanStop }) {
  const theme = useAppTheme();
  const head = stop.time || stop.stay;
  return (
    <View style={[styles.card, { backgroundColor: theme.color.raised, borderRadius: theme.radius.card, boxShadow: theme.elevation.rest }]}>
      <WordsArea onShow={onShow}>
        {head ? (
          <View style={styles.head}>
            {stop.time ? (
              <Text tabular tone={done ? 'quiet' : 'ink'} variant="bodyStrong">
                {stop.time}
              </Text>
            ) : null}
            {stop.stay ? <StayMark /> : null}
          </View>
        ) : null}
        <Words done={done} stop={stop} />
      </WordsArea>
      <MapAction {...where} stop={stop} />
    </View>
  );
}

function LeadStopCard({ now, onShow, stop, ...where }: Where & { now: boolean; onShow?: () => void; stop: PlanStop }) {
  const theme = useAppTheme();
  const { t } = useI18n();
  return (
    <View style={[styles.card, styles.next, { backgroundColor: theme.color.raised, borderColor: theme.color.link, borderRadius: theme.radius.card }]}>
      <WordsArea onShow={onShow}>
        <View style={styles.head}>
          <View style={[styles.dot, { backgroundColor: theme.color.nowMark }]} />
          <Text style={styles.grow} tone="now" variant="bodyStrong">
            {t(now ? 'plan.now' : 'trip.upNext')}
          </Text>
          {stop.stay ? <StayMark /> : null}
        </View>
        {stop.time ? (
          <Text tabular variant="figure">
            {stop.time}
          </Text>
        ) : null}
        <Words done={false} stop={stop} />
      </WordsArea>
      <MapAction {...where} stop={stop} />
    </View>
  );
}

/** The place, where to meet, and the office's note. */
function Words({ done, stop }: { done: boolean; stop: PlanStop }) {
  const meeting = meetingLine(useI18n(), stop);
  return (
    <>
      <Text tone={done ? 'quiet' : 'ink'} variant="rowTitle">
        {stop.place}
      </Text>
      {meeting ? (
        <Text tone={done ? 'quiet' : 'ink'} variant="secondary">
          {meeting}
        </Text>
      ) : null}
      {stop.note ? (
        <Text tone="quiet" variant="secondary">
          {stop.note}
        </Text>
      ) : null}
    </>
  );
}

/** A bed and "Stay": this line is about the hotel, a check-in, a check-out or a night there. */
function StayMark() {
  const theme = useAppTheme();
  const { t } = useI18n();
  return (
    <View style={[styles.stay, { backgroundColor: theme.color.fill, borderRadius: theme.radius.pill }]}>
      <Icon color={theme.color.link} ios="bed.double.fill" md="hotel" size={13} />
      <Text tone="link" variant="label">
        {t('plan.stay')}
      </Text>
    </View>
  );
}

/** The maps app at the place, or searching for it: only when the place names somewhere. */
function MapAction({ at, holds = false, stop }: Where & { stop: PlanStop }) {
  const { t } = useI18n();
  const place = openingOf(stop, at);
  // Found only now, a button that had no place kept for it would push what is under it: it is there the next time.
  if (holds ? !stop.mapQuery : !place) return null;
  return (
    <View accessibilityElementsHidden={!place} importantForAccessibility={place ? 'auto' : 'no-hide-descendants'} pointerEvents={place ? 'auto' : 'none'} style={[styles.action, place ? null : styles.held]}>
      <ActionPill
        accessibilityLabel={t('plan.mapLabel', { place: stop.place })}
        icon={{ ios: 'map', md: 'map' }}
        label={t('plan.map')}
        onPress={() => (place ? openPlace(place) : undefined)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  held: { opacity: 0 },
  action: { alignItems: 'flex-start', paddingTop: space.sm },
  card: { padding: space.lg },
  dot: { borderRadius: corners.pill, height: 9, width: 9 },
  grow: { flexShrink: 1 },
  head: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingBottom: 2 },
  next: { borderWidth: 1.5, padding: space.xl },
  stay: { alignItems: 'center', flexDirection: 'row', gap: space.xs, paddingHorizontal: space.sm, paddingVertical: 3 },
  words: { gap: space.xs },
});
