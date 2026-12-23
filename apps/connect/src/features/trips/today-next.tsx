import { useClock, useToday } from '@citius/core/clock';
import { face, Icon, Raised, space, StateShape, type StateShapeKind, Text, UpNextCard, useAppTheme } from '@citius/ui';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { WrappingTitle } from '@/components/wrapping-title';
import type { TripPack } from '@/features/trip-pack/trip-pack';
import { useLargeText } from '@/lib/large-text';

import { countdownLabel, type DayPlan, dayPlan, dayRun, minutesUntil, type RunStop, upcomingTime, withoutLeadingTime } from './day-plan';
import { phaseLabel } from './trips';
import { useTrips } from './trips-context';
import { type TodayCount, useTodayCount } from './use-today-count';

/**
 * What is next today, as the up-next card (board pick 23): the time as
 * the hero, today's programme line, who is still to mark as a stack of faces, and a way into the
 * schedule.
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
  return { countdown, time, upcoming };
}

/**
 * The line under the time. Without a programme line it leads with what the tour manager can use:
 * the reporting note, else a calm word that nothing is timed (the hero already says which day).
 * A line that opens with the hero's time does not say it twice.
 */
function headlineOf(plan: DayPlan, fallback: string, time: string | null, run: readonly RunStop[]) {
  const stop = run.find((entry) => entry.time === time);
  if (stop) return stop.what;
  const line = plan.title ?? plan.note;
  return line ? withoutLeadingTime(line, time) : plan.day ? 'No timed stops today' : fallback;
}

/**
 * Where a stop of the day stands: passed (by its own time against the clock, so a line whose times
 * are out of order never marks a later stop done), the next one, or later.
 */
function stateOf(stop: RunStop, upcoming: string | null, now: number): StateShapeKind {
  if (minutesUntil(stop.time, now) === null) return 'done';
  return stop.time === upcoming ? 'now' : 'todo';
}

const STATE_WORD: Record<StateShapeKind, string> = {
  done: 'done',
  now: 'next',
  todo: 'later',
};

/**
 * The day's run (Direction A): each timed stop as a row, its state as a shape, its time in even figures,
 * and what happens then. Passed stops are struck through and quiet; the next one is set heavier, its time in the orange of now.
 */
function DayRun({ run, upcoming }: { run: readonly RunStop[]; upcoming: string | null }) {
  const theme = useAppTheme();
  // At large text the time sits over its line: beside it, the time leaves the words too
  // narrow a column and breaks them mid-word.
  const large = useLargeText();
  // Re-renders only when a stop's state changes, read once a minute.
  const states = useClock('minute', (now) => run.map((stop) => stateOf(stop, upcoming, now)).join(' ')).split(' ') as StateShapeKind[];
  return (
    <Raised padding={space.lg + 4} style={styles.run} testID="day-run">
      {run.map((stop, index) => {
        const state = states[index] ?? 'todo';
        return (
          <View accessibilityLabel={`${stop.time} ${stop.what}, ${STATE_WORD[state]}`} accessible key={`${stop.time}-${stop.what}`} style={styles.runRow}>
            <StateShape kind={state} size={22} />
            <View style={large ? styles.runStack : styles.runLine} testID={large ? 'day-run-stack' : undefined}>
              <Text style={large ? null : styles.runTime} tabular tone={state === 'done' ? 'quiet' : state === 'now' ? 'now' : 'ink'} variant="bodyStrong">
                {stop.time}
              </Text>
              <Text
                style={[
                  large ? null : styles.runWhat,
                  state === 'done'
                    ? {
                        color: theme.color.quiet,
                        textDecorationLine: 'line-through',
                      }
                    : null,
                  state === 'now' ? face(theme, 'semibold') : null,
                ]}
                variant="secondary"
              >
                {stop.what}
              </Text>
            </View>
          </View>
        );
      })}
    </Raised>
  );
}

/** All here: a quiet success line in place of the faces. */
function EveryoneHere() {
  const theme = useAppTheme();
  return (
    <View
      style={[
        styles.hereChip,
        {
          backgroundColor: theme.color.successSoft,
          borderRadius: theme.radius.pill,
        },
      ]}
    >
      <Icon color={theme.color.success} ios="checkmark" md="check" size={13} />
      <Text tone="success" variant="label">
        Everyone here
      </Text>
    </View>
  );
}

/**
 * Who is still to mark, as up to three faces and the count, read as one ("3 still to mark"). Only
 * while the trip is under way today: a trip not started or finished has nobody to mark, and "300 to
 * mark" there would read as 300 people missing.
 */
function peopleOf(count: TodayCount | null, underway: boolean) {
  if (!underway || !count || count.missing.length === 0) return { allHere: underway && count !== null, people: undefined };
  const missing = count.missing.length;
  return {
    allHere: false,
    people: {
      label: `${missing} still to mark`,
      more: `${missing} to mark`,
      names: count.missing.slice(0, 3).map((entry) => entry.name),
    },
  };
}

/** The muted line under the headline: the trip day beside a time, and the reporting note beside a programme line. */
function metaOf(plan: DayPlan, time: string | null) {
  const day = plan.day && plan.totalDays && time ? `Day ${plan.day} of ${plan.totalDays}` : null;
  return [day, plan.title ? plan.note : null].filter(Boolean).join(' · ');
}

function TodayUpNext({ count, pack, phase, plan }: { count: TodayCount | null; pack: TripPack; phase: string; plan: DayPlan }) {
  // At large text the headline and its note show every word: the card grows instead.
  const large = useLargeText();
  const { countdown, time, upcoming } = useNextTime(plan.times);
  const run = dayRun(plan.title);
  const hero = heroOf(plan, time, phase);
  // Under way today (today is one of the trip's days): only then is anyone to mark.
  const { allHere, people } = peopleOf(count, Boolean(plan.day));
  const headline = headlineOf(plan, pack.destination || 'Programme', time, run);
  const meta = metaOf(plan, time);
  return (
    <>
      <UpNextCard
        action={{
          icon: { ios: 'calendar', md: 'calendar_today' },
          label: 'Schedule',
          onPress: openSchedule,
        }}
        figure={hero.big}
        figureNote={hero.small ?? countdown}
        label="Up next"
        people={people}
        testID="up-next"
      >
        <WrappingTitle numberOfLines={large ? undefined : 2}>{headline}</WrappingTitle>
        {meta ? (
          <Text numberOfLines={large ? undefined : 2} tone="quiet" variant="secondary">
            {meta}
          </Text>
        ) : null}
        {allHere ? <EveryoneHere /> : null}
      </UpNextCard>
      {run.length > 0 ? <DayRun run={run} upcoming={upcoming} /> : null}
    </>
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
  return <TodayUpNext count={count} pack={pack} phase={phase} plan={plan} />;
}

const styles = StyleSheet.create({
  run: { paddingVertical: space.xs + 2 },
  runRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space.md,
    minHeight: 42,
    paddingVertical: space.xs,
  },
  runLine: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: space.md },
  runStack: { flex: 1, gap: 2 },
  runTime: { minWidth: 46 },
  runWhat: { flex: 1 },
  hereChip: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    flexDirection: 'row',
    gap: 6,
    marginTop: space.sm,
    minHeight: 30,
    paddingHorizontal: space.md,
  },
});
