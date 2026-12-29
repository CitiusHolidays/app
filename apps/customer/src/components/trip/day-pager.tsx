import type { ScheduleStep } from '@citius/core/src/schedule';
import { DarkGlass, space, Text, textScale, useAppTheme, useLargeText, wholeWordScale } from '@citius/ui';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { corners } from '@/components/corners';
import { dayAndDate } from '@/features/trips/card-text';
import { stepTitle } from '@/features/trips/up-next';
import { useI18n } from '@/i18n/i18n';

import { fitWords } from './fit-words';
import { CARD_MAX_SCALE, cardTitle } from './map-card';
import { MapPager, type RouteStop } from './map-pager';
import { stopForPage } from './pager-dots';

/**
 * The trip's days as a card pager on the map palette (`MapPager`): the trip's days as stops on the
 * route (today's in Citius orange), and over it one navy card per line of the plan
 * (Direction A): its first line in the serif, the day and date in small, a bright Today pill, and
 * the rest of the day. It opens on
 * today, or the next day to come.
 */
export function DayPager({ initialIndex, steps }: { initialIndex: number; steps: ScheduleStep[] }) {
  const i18n = useI18n();
  const dated = steps.filter((step) => step.dayLabel);
  const current = dated.findIndex((step) => step.state === 'current');
  const stops = dated.map((step): RouteStop => ({ key: step.key, look: step.state === 'current' ? 'live' : step.state === 'done' ? 'done' : 'ahead' }));
  return (
    <MapPager
      initialIndex={initialIndex}
      pageKey={stepKey}
      pageStops={stopForPage(steps)}
      pages={steps}
      renderCard={renderDayCard}
      routeLabel={current >= 0 ? i18n.t('trip.dayCard', { day: current + 1, total: dated.length }) : undefined}
      stops={stops}
    />
  );
}

function stepKey(step: ScheduleStep) {
  return step.key;
}

function renderDayCard(step: ScheduleStep, width: number) {
  return <DayCard step={step} width={width} />;
}

/** How many lines the title and the rest of the day may take at a large text size. */
const LARGE_LINES = 3;
/** The text face's letters are up to this much wider than the title's, which `fitWords` counts in. */
const TEXT_WIDER = 1.25;

/**
 * A card's words as they are drawn. At a large text size what does not fit is left out by whole words, and no word is
 * larger than its line; at any other the phone cuts the last line itself.
 */
function useCardWords(words: string, variant: 'secondary', room: number) {
  const theme = useAppTheme();
  const { fontScale } = useWindowDimensions();
  const large = useLargeText();
  if (!large) return { props: { numberOfLines: 2 }, words };
  const { fontSize, maxFontSizeMultiplier } = theme.type[variant];
  const cap = Math.min(maxFontSizeMultiplier ?? CARD_MAX_SCALE, CARD_MAX_SCALE, wholeWordScale(words, room, fontSize));
  const ems = room / (fontSize * textScale(fontScale, cap));
  return { props: { maxFontSizeMultiplier: cap, numberOfLines: undefined }, words: fitWords(words, LARGE_LINES, ems, TEXT_WIDER) };
}

/** A card's title, the same way, in the size at which its longest word is whole (`cardTitle`). */
function useTitleWords(words: string, room: number) {
  const type = useAppTheme().type.section;
  const { fontScale } = useWindowDimensions();
  const large = useLargeText();
  const props = cardTitle(words, { large, room, type });
  if (!large) return { props, words };
  const ems = room / (props.style.fontSize * textScale(fontScale, props.maxFontSizeMultiplier));
  return { props: { ...props, numberOfLines: undefined }, words: fitWords(words, LARGE_LINES, ems) };
}

function DayCard({ step, width }: { step: ScheduleStep; width: number }) {
  const theme = useAppTheme();
  const i18n = useI18n();
  const [, ...lines] = step.text.split('\n');
  const room = width - space.lg * 2;
  const wholeTitle = stepTitle(step) || (step.date ? i18n.weekday(step.date) : '');
  const title = useTitleWords(wholeTitle, room);
  const rest = useCardWords(lines.join(' '), 'secondary', room);
  const kicker = dayAndDate(i18n, step);
  // At a large text size the date takes more lines rather than losing its month.
  const large = useLargeText();
  return (
    <DarkGlass
      // A screen reader hears the whole day, also what the card has no room for.
      accessibilityLabel={[wholeTitle, kicker, step.state === 'current' ? i18n.t('trip.today') : null, ...lines].filter(Boolean).join(', ')}
      accessible
      style={[styles.card, { width }]}
    >
      <Text {...title.props} tone="onNavy" variant="section">
        {title.words}
      </Text>
      {/* The day and its date, with Today beside them on the same line (it wraps under at a large size). */}
      <View style={styles.dayLine}>
        <Text maxFontSizeMultiplier={CARD_MAX_SCALE} numberOfLines={large ? undefined : 1} style={styles.shrink} tone="onNavyQuiet" variant="meta">
          {kicker}
        </Text>
        {step.state === 'current' ? (
          <View style={[styles.today, { backgroundColor: theme.color.light, borderRadius: theme.radius.pill }]} testID="day-today">
            <View style={[styles.dot, { backgroundColor: theme.color.nowMark }]} />
            <Text maxFontSizeMultiplier={CARD_MAX_SCALE} style={{ color: theme.color.nowOnLight }} variant="label">
              {i18n.t('trip.today')}
            </Text>
          </View>
        ) : null}
      </View>
      {rest.words ? (
        <Text {...rest.props} tone="onNavyQuiet" variant="secondary">
          {rest.words}
        </Text>
      ) : null}
    </DarkGlass>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.sm, minHeight: 150 },
  dayLine: { alignItems: 'center', columnGap: space.sm, flexDirection: 'row', flexWrap: 'wrap', rowGap: space.xs },
  dot: { borderRadius: corners.pill, height: 8, width: 8 },
  shrink: { flexShrink: 1 },
  today: { alignItems: 'center', flexDirection: 'row', gap: 6, paddingHorizontal: 10, paddingVertical: 4 },
});
