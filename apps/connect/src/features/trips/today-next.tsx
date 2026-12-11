import { useClock, useToday } from '@citius/core/clock';
import { Avatar, Icon, PressableScale, space, Surface, Text, useAppTheme, useAvatarSize } from '@citius/ui';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import type { TripPack } from '@/features/trip-pack/trip-pack';
import { useLargeText } from '@/lib/large-text';

import { countdownLabel, type DayPlan, dayPlan, minutesUntil, upcomingTime, withoutLeadingTime } from './day-plan';
import { phaseLabel } from './trips';
import { useTrips } from './trips-context';
import { type TodayCount, useTodayCount } from './use-today-count';

/**
 * What is next today, as the up-next card (board pick 23): the time as the hero, today's programme
 * line, who is still to mark as a stack of faces, and a way into the schedule.
 */

const openSchedule = () => router.push({ params: { view: 'schedule' }, pathname: '/trip' });

/** The hero line: today's next time when the programme or the note gives one, else the day. */
function heroOf(plan: DayPlan, time: string | null, phase: string) {
  if (time) return { big: time, small: null };
  if (plan.day && plan.totalDays) return { big: `Day ${plan.day}`, small: `of ${plan.totalDays}` };
  return { big: phase, small: null };
}

/**
 * Today's next time and its countdown ("in 24 min"), moving on as each one passes. Once every time
 * has passed it is the last one, done. Re-renders once a minute, and only while the words change.
 */
function useNextTime(times: readonly string[]) {
  const upcoming = useClock('minute', (now) => upcomingTime(times, now));
  const time = upcoming ?? times.at(-1) ?? null;
  const countdown = useClock('minute', (now) => {
    if (!upcoming) return time ? 'done' : null;
    const minutes = minutesUntil(upcoming, now);
    return minutes === null ? null : countdownLabel(minutes);
  });
  return { countdown, time };
}

/**
 * The line under the time. Without a programme line it leads with what the tour manager can use:
 * the reporting note, else a calm word that nothing is timed (the hero already says which day).
 * A line that opens with the hero's time does not say it twice.
 */
function headlineOf(plan: DayPlan, fallback: string, time: string | null) {
  const line = plan.title ?? plan.note;
  return line ? withoutLeadingTime(line, time) : plan.day ? 'No timed stops today' : fallback;
}

/** Up to three faces of who is still to mark, overlapping, or the all-here chip. */
/** The stacked faces' size at the default text size; each tucks a third of itself under the one before. */
const STACK_FACE = 30;

function FaceStack({ count }: { count: TodayCount }) {
  const theme = useAppTheme();
  // The faces grow with the text (Avatar), so the overlap grows with them: -10 at the default size.
  const overlap = Math.round(useAvatarSize(STACK_FACE) / 3);
  if (count.missing.length === 0) {
    return (
      <View style={[styles.hereChip, { backgroundColor: theme.color.successSoft, borderRadius: theme.radius.chip }]}>
        <Icon color={theme.color.success} ios="checkmark" md="check" size={13} />
        <Text tone="success" variant="label">
          Everyone here
        </Text>
      </View>
    );
  }
  const shown = count.missing.slice(0, 3);
  return (
    <View accessibilityLabel={`${count.missing.length} still to mark`} accessible style={styles.stack}>
      {shown.map((entry, index) => (
        <View key={entry.id} style={[styles.stackFace, { borderColor: theme.color.card, marginLeft: index === 0 ? 0 : -overlap }]}>
          <Avatar name={entry.name} size={STACK_FACE} />
        </View>
      ))}
      <Text tabular tone="muted" variant="label">
        {count.missing.length} to mark
      </Text>
    </View>
  );
}

function UpNextCard({ count, pack, phase, plan }: { count: TodayCount | null; pack: TripPack; phase: string; plan: DayPlan }) {
  const theme = useAppTheme();
  // At large text the headline and its note show every word: the card grows instead.
  const large = useLargeText();
  const { countdown, time } = useNextTime(plan.times);
  const hero = heroOf(plan, time, phase);
  const headline = headlineOf(plan, pack.destination || 'Programme', time);
  const meta = [plan.day && plan.totalDays && time ? `Day ${plan.day} of ${plan.totalDays}` : null, plan.note && plan.title ? plan.note : null]
    .filter(Boolean)
    .join(' · ');
  return (
    <Surface style={[styles.upNext, { borderRadius: theme.radius.hero }]}>
      <View style={styles.head}>
        <Text variant="bodyStrong">Up next</Text>
        <Icon color={theme.color.muted} ios="clock" md="schedule" size={18} />
      </View>
      <View accessibilityLabel={[hero.big, hero.small, countdown].filter(Boolean).join(' ')} accessible style={styles.heroLine}>
        <Text tabular variant="answer">
          {hero.big}
        </Text>
        {hero.small || countdown ? (
          <Text tabular tone="muted" variant="bodyStrong">
            {hero.small ?? countdown}
          </Text>
        ) : null}
      </View>
      <View style={styles.words}>
        <Text numberOfLines={large ? undefined : 2} variant="rowTitle">
          {headline}
        </Text>
        {meta ? (
          <Text numberOfLines={large ? undefined : 2} tone="muted" variant="secondary">
            {meta}
          </Text>
        ) : null}
      </View>
      <View style={styles.foot}>
        {count ? <FaceStack count={count} /> : <View />}
        <PressableScale
          accessibilityLabel="Open schedule"
          accessibilityRole="button"
          onPress={openSchedule}
          style={[styles.pill, { backgroundColor: theme.color.inset, borderColor: theme.color.border, borderRadius: theme.radius.chip }]}
        >
          <Icon color={theme.color.ink} ios="location.north.line" md="near_me" size={14} />
          <Text variant="label">Schedule</Text>
        </PressableScale>
      </View>
    </Surface>
  );
}

/** What is next today for the trip on show. Nothing without a pack. */
export function TodayNext() {
  const { pack, selected } = useTrips('pack', 'selected');
  // The plan and the phase follow the calendar day.
  const today = useToday();
  const count = useTodayCount(pack, selected?.id ?? null);
  if (!pack || !selected) return null;
  const plan = dayPlan(pack, today);
  const phase = phaseLabel(selected, today);
  return <UpNextCard count={count} pack={pack} phase={phase} plan={plan} />;
}

const styles = StyleSheet.create({
  // Faces and the Schedule button share a line while they fit; at large text sizes the button wraps
  // under the faces instead of running off the card.
  foot: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: space.md, justifyContent: 'space-between' },
  head: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  hereChip: { alignItems: 'center', flexDirection: 'row', gap: 6, minHeight: 30, paddingHorizontal: space.md },
  heroLine: { alignItems: 'baseline', flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  pill: { alignItems: 'center', borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: 6, minHeight: 44, paddingHorizontal: space.lg },
  stack: { alignItems: 'center', flexDirection: 'row', flexShrink: 1, flexWrap: 'wrap', gap: space.sm },
  // Round at any size: the face inside grows with the text (up to 1.4×), and a fixed radius would square it off.
  stackFace: { borderRadius: 999, borderWidth: 2 },
  upNext: { gap: space.md, padding: space.xl },
  words: { gap: 2 },
});
