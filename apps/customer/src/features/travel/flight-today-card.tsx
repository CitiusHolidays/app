import type { TripFlight } from '@citius/backend/customer';
import { useClock } from '@citius/core/clock';
import { ActionPill, AvatarStack, face, Icon, Raised, space, Text, useAppTheme, useLargeText, useOneLine } from '@citius/ui';
import { StyleSheet, View } from 'react-native';

import { WholeText } from '@/features/checklist/whole-text';
import { minuteOfDay, type PlanStep } from '@/features/plan/day-plan';
import { type UpNextWords, upNextWords } from '@/features/plan/up-next-words';
import type { UpNext } from '@/features/trips/up-next';
import { useI18n } from '@/i18n/i18n';

import { FlightLines } from './flight-lines';
import { hasLeft } from './travel';
import { flightWords } from './words';

/** Up next's own padding, and what it takes over a list's, both sides. */
const CARD_PAD = space.xl + 3;
const WIDER_PAD = (CARD_PAD - space.lg) * 2;

/** "Day 1: Fly to Tokyo", "10:15 Gulmarg gondola"; a day read out of its text already says its time. */
function dayLine({ day, figure, title }: UpNextWords, ownStops: boolean) {
  if (day) return [figure, title].filter(Boolean).join(': ');
  return [ownStops ? figure : null, title].filter(Boolean).join(' ');
}

/** What the plan says of the day, as Up next would, in small lines under the flights. */
function DayWords({ choice }: { choice: UpNext<PlanStep> }) {
  const i18n = useI18n();
  const large = useLargeText();
  const ownStops = choice.step.stops !== undefined;
  const timed = choice.kind === 'today' && ownStops;
  const minutes = useClock('minute', (now) => (timed ? minuteOfDay(now) : 0));
  const words = upNextWords(i18n, choice, minutes);
  // A day still to come says how far off it is.
  const when = choice.kind === 'next' ? (words.day ? words.meta : words.figureNote) : null;
  const lines = { numberOfLines: large ? undefined : 2, taken: WIDER_PAD, variant: 'secondary' } as const;
  return (
    <View accessible style={styles.day}>
      {when ? (
        <WholeText taken={WIDER_PAD} tone="quiet" variant="secondary">
          {when}
        </WholeText>
      ) : null}
      <WholeText {...lines}>{dayLine(words, ownStops)}</WholeText>
      {words.meeting ? <WholeText taken={WIDER_PAD} variant="secondary">
          {words.meeting}
        </WholeText> : null}
      {words.rest ? <WholeText {...lines}>{words.rest}</WholeText> : null}
      {words.after ? (
        <WholeText {...lines} tone="quiet">
          {words.after}
        </WholeText>
      ) : null}
    </View>
  );
}

/**
 * In Up next's place on a day with a flight, until the last one has left: every flight of the day in
 * order, the next to leave as the hero, then what the plan says of the day. The times are the ones
 * Citius recorded, so it says once that they are not live.
 */
export function FlightTodayCard({
  choice,
  flights,
  lastLeft,
  onSeeDay,
  party,
  today,
}: {
  /** What Up next would lead with; null when the plan has nothing to say. */
  choice: UpNext<PlanStep> | null;
  /** Today's, in order. */
  flights: readonly TripFlight[];
  lastLeft: number;
  onSeeDay: () => void;
  party: readonly string[];
  today: number;
}) {
  const theme = useAppTheme();
  const i18n = useI18n();
  const large = useLargeText();
  const oneLine = useOneLine('body');
  const lead = flights.find((flight) => !hasLeft(flight, today, lastLeft));
  const rule = { borderTopColor: theme.color.line, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space.md };
  return (
    <Raised padding={CARD_PAD} testID="flight-today">
      <View style={styles.head}>
        <View style={styles.label}>
          <View style={[styles.dot, { backgroundColor: theme.color.nowMark }]} />
          <Text accessibilityRole="header" style={[oneLine, face(theme, 'semibold'), styles.shrink]} tone="now" variant="secondary">
            {i18n.t(flights.length > 1 ? 'travel.flightsToday' : 'travel.flightToday')}
          </Text>
        </View>
        <Icon color={theme.color.quiet} ios="clock" md="schedule" size={20} />
      </View>
      <View style={styles.flights}>
        {flights.map((flight, index) => (
          <View key={flight.id} style={index ? rule : null}>
            <FlightLines lead={flight === lead} left={hasLeft(flight, today, lastLeft)} taken={WIDER_PAD} words={flightWords(i18n, flight)} />
          </View>
        ))}
        <WholeText taken={WIDER_PAD} tone="quiet" variant="label">
          {i18n.t('travel.notLive')}
        </WholeText>
        {choice ? (
          <View style={rule}>
            <DayWords choice={choice} />
          </View>
        ) : null}
      </View>
      {choice ? (
        <View style={[styles.foot, large ? styles.footLarge : null]}>
          {party.length ? <AvatarStack names={party.slice(0, 4)} /> : <View />}
          <View style={styles.action}>
            <ActionPill icon={{ ios: 'calendar', md: 'calendar_month' }} label={i18n.t('trip.seeDay')} onPress={onSeeDay} />
          </View>
        </View>
      ) : null}
    </Raised>
  );
}

const styles = StyleSheet.create({
  action: { maxWidth: '100%' },
  day: { gap: 2 },
  dot: { borderRadius: space.xs, height: 8, width: 8 },
  flights: { gap: space.md, paddingTop: space.xs },
  foot: { alignItems: 'center', flexDirection: 'row', gap: space.md, justifyContent: 'space-between', paddingTop: space.md + 2 },
  footLarge: { alignItems: 'flex-start', flexDirection: 'column' },
  head: { alignItems: 'center', flexDirection: 'row', gap: space.sm, justifyContent: 'space-between' },
  label: { alignItems: 'center', flexDirection: 'row', flexShrink: 1, gap: space.sm },
  shrink: { flexShrink: 1 },
});
