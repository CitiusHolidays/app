import { useClock, useToday } from '@citius/core/clock';
import { Avatar, Icon, PressableScale, space, Surface, Text, useAppTheme } from '@citius/ui';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { useVariant } from '@/features/specimens/variants';
import type { TripPack } from '@/features/trip-pack/trip-pack';

import { countdownLabel, type DayPlan, dayPlan, minutesUntil, upcomingTime, withoutLeadingTime } from './day-plan';
import { phaseLabel } from './trips';
import { useTrips } from './trips-context';
import { type TodayCount, useTodayCount } from './use-today-count';

/**
 * What is next today, two takes (Phase 3 specimens; the loser goes with its half of this file):
 * - A, the up-next card (board pick 23): the time as the hero, today's programme line, who is
 *   still to mark as a stack of faces, and a way into the schedule.
 * - B, the departure widget (pick 39, in-app; no OS widget): a dark panel with the next time,
 *   a countdown, each bus's progress as a segment, and three figures.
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
function FaceStack({ count }: { count: TodayCount }) {
  const theme = useAppTheme();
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
        <View key={entry.id} style={[styles.stackFace, { borderColor: theme.color.card, marginLeft: index === 0 ? 0 : -10 }]}>
          <Avatar name={entry.name} size={30} />
        </View>
      ))}
      <Text tabular tone="muted" variant="label">
        {count.missing.length} to mark
      </Text>
    </View>
  );
}

/** Take A: the up-next card. */
function UpNextCard({ count, pack, phase, plan }: { count: TodayCount | null; pack: TripPack; phase: string; plan: DayPlan }) {
  const theme = useAppTheme();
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
        <Text numberOfLines={2} variant="rowTitle">
          {headline}
        </Text>
        {meta ? (
          <Text numberOfLines={2} tone="muted" variant="secondary">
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

/** One figure under the widget's rule. */
function Figure({ align, label, value }: { align: 'flex-start' | 'center' | 'flex-end'; label: string; value: string }) {
  return (
    <View style={{ alignItems: align, flex: 1, gap: 2 }}>
      <Text tabular tone="onDark" variant="bodyStrong">
        {value}
      </Text>
      <Text tone="onDarkMuted" variant="mono">
        {label}
      </Text>
    </View>
  );
}

/** Take B: the departure widget. */
function DepartureWidget({ count, phase, plan }: { count: TodayCount | null; phase: string; plan: DayPlan }) {
  const theme = useAppTheme();
  const { countdown, time } = useNextTime(plan.times);
  const hero = heroOf(plan, time, phase);
  // The chip already names the day, so the line under the hero only says what the day holds.
  const headline = plan.day ? headlineOf(plan, '', time) : plan.title && withoutLeadingTime(plan.title, time);
  const chip = plan.day && plan.totalDays ? `Day ${plan.day} of ${plan.totalDays}` : phase;
  return (
    <View style={[styles.widget, { backgroundColor: theme.color.dark, borderColor: theme.color.darkEdge }]}>
      <View style={[styles.chip, { backgroundColor: theme.color.darkRaised, borderRadius: theme.radius.chip }]}>
        <Text tabular tone="onDarkMuted" variant="label">
          {chip}
        </Text>
      </View>
      <View style={styles.widgetActions}>
        <PressableScale
          accessibilityRole="button"
          onPress={() => router.push('/headcount')}
          style={[styles.lightPill, { backgroundColor: theme.color.onDark, borderRadius: theme.radius.chip }]}
        >
          <Icon color={theme.color.dark} ios="person.3.fill" md="groups" size={15} />
          <Text style={{ color: theme.color.dark }} variant="bodyStrong">
            Count now
          </Text>
        </PressableScale>
        <PressableScale
          accessibilityLabel="Open schedule"
          accessibilityRole="button"
          onPress={openSchedule}
          style={[styles.round, { backgroundColor: theme.color.darkRaised, borderColor: theme.color.darkEdge }]}
        >
          <Icon color={theme.color.onDark} ios="calendar" md="calendar_today" size={17} />
        </PressableScale>
      </View>
      <View style={[styles.panel, { backgroundColor: theme.color.darkRaised, borderColor: theme.color.darkEdge }]}>
        <View accessibilityLabel={['Next departure', hero.big, hero.small, countdown, headline].filter(Boolean).join(', ')} accessible style={styles.panelHead}>
          <Text tone="onDarkMuted" variant="mono">
            Next departure
          </Text>
          <Text style={styles.centered} tabular tone="onDark" variant="answer">
            {hero.big}
          </Text>
          {countdown || hero.small ? (
            <Text style={[styles.centered, { color: theme.color.onDarkAccent }]} tabular variant="bodyStrong">
              {countdown ?? hero.small}
            </Text>
          ) : null}
          {headline ? (
            <Text numberOfLines={2} style={styles.centered} tone="onDarkMuted" variant="secondary">
              {headline}
            </Text>
          ) : null}
        </View>
        {count ? (
          <>
            <View importantForAccessibility="no-hide-descendants" style={styles.segments}>
              {count.tallies.map((tally) => (
                <View key={tally.id || 'none'} style={[styles.segment, { backgroundColor: theme.color.onDarkTrack }]}>
                  <Animated.View
                    style={[
                      styles.segmentFill,
                      {
                        backgroundColor: tally.here >= tally.total ? theme.color.onDarkSuccess : theme.color.onDark,
                        transitionDuration: 200,
                        transitionProperty: 'width',
                        width: `${tally.total > 0 ? Math.round((tally.here / tally.total) * 100) : 0}%`,
                      },
                    ]}
                  />
                </View>
              ))}
            </View>
            <View style={[styles.rule, { backgroundColor: theme.color.onDarkTrack }]} />
            <View accessibilityLabel={`${count.answer}, ${count.missing.length} to mark, ${count.tallies.length} buses`} accessible style={styles.figures}>
              <Figure align="flex-start" label="Here" value={`${count.present}/${count.expected}`} />
              <Figure align="center" label="To mark" value={String(count.missing.length)} />
              <Figure align="flex-end" label={count.tallies.length === 1 ? 'Bus' : 'Buses'} value={String(count.tallies.length)} />
            </View>
          </>
        ) : null}
      </View>
    </View>
  );
}

/** What is next today for the trip on show, in the take this build shows. Nothing without a pack. */
export function TodayNext() {
  const { pack, selected } = useTrips('pack', 'selected');
  const variant = useVariant('todayNext');
  // The plan and the phase follow the calendar day.
  const today = useToday();
  const count = useTodayCount(pack, selected?.id ?? null);
  if (!pack || !selected) return null;
  const plan = dayPlan(pack, today);
  const phase = phaseLabel(selected, today);
  return variant === 'B' ? <DepartureWidget count={count} phase={phase} plan={plan} /> : <UpNextCard count={count} pack={pack} phase={phase} plan={plan} />;
}

const styles = StyleSheet.create({
  centered: { textAlign: 'center' },
  chip: { alignSelf: 'center', justifyContent: 'center', minHeight: 28, paddingHorizontal: space.md },
  figures: { flexDirection: 'row' },
  foot: { alignItems: 'center', flexDirection: 'row', gap: space.md, justifyContent: 'space-between' },
  head: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  hereChip: { alignItems: 'center', flexDirection: 'row', gap: 6, minHeight: 30, paddingHorizontal: space.md },
  heroLine: { alignItems: 'baseline', flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  lightPill: { alignItems: 'center', flexDirection: 'row', gap: space.sm, minHeight: 48, paddingHorizontal: space.xl },
  panel: { borderRadius: 22, borderWidth: StyleSheet.hairlineWidth, gap: space.lg, padding: space.lg + 4 },
  panelHead: { alignItems: 'center', gap: space.xs },
  pill: { alignItems: 'center', borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: 6, minHeight: 44, paddingHorizontal: space.lg },
  round: { alignItems: 'center', borderRadius: 24, borderWidth: StyleSheet.hairlineWidth, height: 48, justifyContent: 'center', width: 48 },
  rule: { height: StyleSheet.hairlineWidth },
  segment: { borderRadius: 2, flex: 1, height: 4, overflow: 'hidden' },
  segmentFill: { borderRadius: 2, bottom: 0, left: 0, position: 'absolute', top: 0 },
  segments: { flexDirection: 'row', gap: 6 },
  stack: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  stackFace: { borderRadius: 17, borderWidth: 2 },
  upNext: { gap: space.md, padding: space.xl },
  widget: { borderRadius: 28, borderWidth: StyleSheet.hairlineWidth, gap: space.md, padding: space.md + 2 },
  widgetActions: { alignItems: 'center', flexDirection: 'row', gap: space.sm, justifyContent: 'center' },
  words: { gap: 2 },
});
