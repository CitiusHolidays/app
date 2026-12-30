import type { ScheduleStep } from '@citius/core/src/schedule';
import { PressableScale, space, Text, textScale, useAppTheme, useDarkGlass, useLargeText } from '@citius/ui';
import { type Ref, useCallback } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { corners } from '@/components/corners';
import { CARD_MAX_SCALE, cardTitle, thirdLine } from '@/components/trip/map-card';
import type { StopLook } from '@/components/map/stop-map';
import { MapPager, type MapPagerHandle } from '@/components/trip/map-pager';
import type { TripMap } from '@/features/map/use-trip-map';
import { openingOf, placeOfStop, townSaid } from '@/features/map/trip-map';
import type { StopState } from '@/features/plan/day-plan';
import type { PagerStop } from '@/features/plan/stop-pager';
import { meetingLine } from '@/features/plan/up-next-words';
import { useI18n } from '@/i18n/i18n';

const LOOK: Record<StopState, StopLook> = { ahead: 'ahead', done: 'done', next: 'ahead', now: 'live' };

/**
 * One day's stops over the real map (board picks 16 and 17): a numbered pin where each stop is, the one
 * happening now in Citius orange (23), and a navy card per stop to page through. A pin pages to its
 * card; a card shows its stop in the list below. `day` is the day's place in the plan, `step` the day itself.
 */
export function StopPager({
  day,
  every,
  initialIndex,
  map,
  onShowRow,
  ref,
  step,
  stops,
}: {
  day: number;
  /** The stops of every day. */
  every: readonly PagerStop[];
  initialIndex: number;
  /** The trip's map; null: there is none, and the cards stand alone. */
  map: TripMap | null;
  onShowRow: (row: number) => void;
  ref?: Ref<MapPagerHandle>;
  step: ScheduleStep;
  stops: readonly PagerStop[];
}) {
  const { t } = useI18n();
  const low = useLargeText();
  const dayName = t('plan.day', { day: day + 1 });
  const renderCard = useCallback(
    (stop: PagerStop, width: number) => <StopPagerCard dayName={dayName} onShowRow={onShowRow} stop={stop} width={width} />,
    [dayName, onShowRow],
  );
  return (
    <MapPager
      bodyKey={step.key}
      everyPage={every}
      initialIndex={initialIndex}
      low={low}
      map={map}
      pageKey={pagerStopKey}
      pageStops={stops.map((_, index) => index)}
      pages={stops}
      ref={ref}
      renderCard={renderCard}
      stops={stops.map(({ state, stop }, index) => ({
        at: map ? placeOfStop(step, stop, map.places) : null,
        key: stop.key,
        label: t('plan.stopOf', { place: stop.place, stop: index + 1, total: stops.length }),
        look: LOOK[state],
        open: openingOf(stop, map && townSaid(stop, map.places)),
        title: stop.place,
      }))}
    />
  );
}

function pagerStopKey(stop: PagerStop) {
  return stop.stop.key;
}

/** Now, with the orange dot, or Up next, with its ring. */
function LeadPill({ now }: { now: boolean }) {
  const theme = useAppTheme();
  const { t } = useI18n();
  return (
    <View style={[styles.pill, { backgroundColor: theme.color.light, borderRadius: theme.radius.pill }]}>
      <View style={[styles.dot, now ? { backgroundColor: theme.color.nowMark } : { borderColor: theme.color.nowMark, borderWidth: 2 }]} />
      <Text maxFontSizeMultiplier={CARD_MAX_SCALE} style={{ color: theme.color.nowOnLight }} variant="label">
        {t(now ? 'plan.now' : 'trip.upNext')}
      </Text>
    </View>
  );
}

/** Under a stop's day and time, at the usual text sizes: Now or Up next, where to meet, and the office's note. */
function StopFacts({ stop: { state, stop } }: { stop: PagerStop }) {
  const meeting = meetingLine(useI18n(), stop);
  const lead = state === 'now' || state === 'next';
  return (
    <>
      {lead ? <LeadPill now={state === 'now'} /> : null}
      {meeting ? (
        <Text maxFontSizeMultiplier={CARD_MAX_SCALE} numberOfLines={1} tone={state === 'done' ? 'onNavyQuiet' : 'onNavy'} variant="secondary">
          {meeting}
        </Text>
      ) : null}
      {stop.note ? (
        <Text maxFontSizeMultiplier={CARD_MAX_SCALE} numberOfLines={lead || meeting ? 1 : 2} tone="onNavyQuiet" variant="secondary">
          {stop.note}
        </Text>
      ) : null}
    </>
  );
}

/** A stop's name as it is set on its card, with the closer setting that its third line needs, where only its time stands under it. */
function useStopTitle({ state, stop }: PagerStop, { large, width }: { large: boolean; width: number }) {
  const i18n = useI18n();
  const { meta, section } = useAppTheme().type;
  const { fontScale, height } = useWindowDimensions();
  const room = width - 2 * (large ? space.md : space.lg);
  const title = cardTitle(stop.place, { large, most: large ? 1 : CARD_MAX_SCALE, room, type: section });
  const facts = state === 'now' || state === 'next' || stop.note || meetingLine(i18n, stop);
  // The list keeps half the screen, and has the whole name.
  if (large && height < THREE_LINES_FROM) return { close: null, title: { ...title, numberOfLines: 2 } };
  if (large || facts) return { close: null, title };
  const below = stop.time ? meta.lineHeight * textScale(fontScale, CARD_MAX_SCALE) : 0;
  const close = thirdLine(stop.place, title, { below, fontScale, height: CARD_HEIGHT, room, type: section });
  return { close, title: close ? { ...title, numberOfLines: 3 } : title };
}

/** The place in the serif, its time, Now or Up next, and the office's note. The bar over the plan names the day; read out, the card does. */
function StopPagerCard({ dayName, onShowRow, stop, width }: { dayName: string; onShowRow: (row: number) => void; stop: PagerStop; width: number }) {
  const i18n = useI18n();
  const { t } = i18n;
  const { state } = stop;
  const done = state === 'done';
  const glass = useDarkGlass();
  // At a large text size the card is the place and its time: it never scrolls away, and the list
  // under it, which has every word at full size, needs the room.
  const large = useLargeText();
  const theme = useAppTheme();
  const lead = state === 'now' ? t('plan.now') : state === 'next' ? t('trip.upNext') : null;
  const spoken = [stop.stop.place, dayName, stop.stop.time, ...(large ? [] : [lead, meetingLine(i18n, stop.stop), stop.stop.note])].filter(Boolean).join(', ');
  const { close, title } = useStopTitle(stop, { large, width });
  return (
    <PressableScale
      accessibilityHint={t('plan.showNext')}
      accessibilityLabel={spoken}
      accessibilityRole="button"
      onPress={() => onShowRow(stop.row)}
      // Solid: the map's own words would show through the glass, among the card's.
      style={[glass, large ? styles.low : styles.card, close, { backgroundColor: theme.color.navy, width }]}
    >
      <Text {...title} tone={done ? 'onNavyQuiet' : 'onNavy'} variant="section">
        {stop.stop.place}
      </Text>
      {stop.stop.time ? (
        <Text maxFontSizeMultiplier={CARD_MAX_SCALE} numberOfLines={1} tabular tone="onNavyQuiet" variant="meta">
          {stop.stop.time}
        </Text>
      ) : null}
      {large ? null : <StopFacts stop={stop} />}
    </PressableScale>
  );
}

const CARD_HEIGHT = 148;
/** The least height of a screen that has room for three lines of a name at a large text size, over half a screen of list. */
const THREE_LINES_FROM = 870;

const styles = StyleSheet.create({
  card: { gap: space.sm, minHeight: CARD_HEIGHT },
  dot: { borderRadius: corners.pill, height: 8, width: 8 },
  low: { gap: space.xs, paddingHorizontal: space.md, paddingVertical: space.sm },
  pill: { alignItems: 'center', alignSelf: 'flex-start', flexDirection: 'row', gap: 6, paddingHorizontal: 10, paddingVertical: 4 },
});
