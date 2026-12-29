import { Icon, PressableScale, QuietState, REST_OF_ROW, space, Surface, Text, useAppTheme } from '@citius/ui';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useLargeText } from '@/lib/large-text';

import { type DayPlanDay, type DayPlanStop, dayWords, type PlanItem } from './plan-days';

/** The rows of Trip's day-by-day plan. `PlanItem` decides which; nothing here chooses words. */

/** The heading, and under it whose plan it is and what changed. */
export function PlanTitle({ notes, title }: { notes: readonly string[]; title: string }) {
  return (
    <View style={styles.title}>
      <Text accessibilityRole="header" variant="section">
        {title}
      </Text>
      <Notes notes={notes} />
    </View>
  );
}

function Notes({ notes }: { notes: readonly string[] }) {
  return notes.map((note) => (
    <Text key={note} tabular tone="quiet" variant="secondary">
      {note}
    </Text>
  ));
}

/** The words before a stop's details, for a screen reader: its times, and whether it is over. */
const STATE_WORDS = { done: 'done', later: null, next: 'next' } as const;

/** A stop with no time keeps its column empty beside the others; stacked, there is no column. */
function StopTime({ large, stop: { endTime, state, time } }: { large: boolean; stop: DayPlanStop }) {
  if (large && !time) return null;
  const done = state === 'done';
  return (
    <View style={large ? null : styles.time} testID="plan-time">
      {time ? (
        <Text tabular tone={state === 'next' ? 'now' : done ? 'quiet' : 'ink'} variant={done ? 'secondary' : 'bodyStrong'}>
          {time}
        </Text>
      ) : null}
      {endTime ? (
        <Text tabular tone="quiet" variant="label">
          {`to ${endTime}`}
        </Text>
      ) : null}
    </View>
  );
}

function Stop({ stop }: { stop: DayPlanStop }) {
  const theme = useAppTheme();
  const large = useLargeText();
  const next = stop.state === 'next';
  const done = stop.state === 'done';
  const label = [stop.time, stop.endTime && `to ${stop.endTime}`, stop.state && STATE_WORDS[stop.state], stop.place, ...stop.details].filter(Boolean).join(', ');
  return (
    <View accessibilityLabel={label} accessible style={[large ? styles.stopStacked : styles.stop, { borderTopColor: theme.color.line }]} testID="plan-stop">
      <StopTime large={large} stop={stop} />
      <View style={large ? null : styles.beside}>
        <Text tone={done ? 'quiet' : 'ink'} variant={next ? 'bodyStrong' : 'secondary'}>
          {stop.place}
        </Text>
        {stop.details.map((detail) => (
          <Text key={detail} tone="quiet" variant="secondary">
            {detail}
          </Text>
        ))}
      </View>
    </View>
  );
}

const Stops = ({ day }: { day: DayPlanDay }) => day.stops.map((stop) => <Stop key={stop.key} stop={stop} />);

/** Today, open on a card. */
function TodayCard({ day }: { day: DayPlanDay }) {
  const { line, title } = dayWords(day, false);
  return (
    <Surface style={styles.today} testID="plan-today">
      <View accessibilityLabel={['Today', line, title].filter(Boolean).join(', ')} accessibilityRole="header" accessible style={styles.todayWords}>
        {/* At large text "Today" wraps over the day instead of running off the screen. */}
        <View style={styles.todayLine}>
          <Text tone="now" variant="bodyStrong">
            Today
          </Text>
          <Text style={styles.shrink} tabular tone="quiet" variant="secondary">
            {line}
          </Text>
        </View>
        {title ? <Text variant={day.title ? 'section' : 'secondary'}>{title}</Text> : null}
      </View>
      <Stops day={day} />
    </Surface>
  );
}

/** A quiet line over the day's words, with a rule above; a chevron when there is more to open. */
function FoldRow({ children, line, onPress, open, quiet, title }: { children?: ReactNode; line: string; onPress?: () => void; open: boolean; quiet: boolean; title: string }) {
  const theme = useAppTheme();
  const words = (
    <View style={styles.fill}>
      {line ? (
        <Text tabular tone="quiet" variant="secondary">
          {line}
        </Text>
      ) : null}
      {title ? (
        <Text selectable={!onPress} tone={quiet ? 'quiet' : 'ink'} variant={quiet || !line ? 'secondary' : 'bodyStrong'}>
          {title}
        </Text>
      ) : null}
    </View>
  );
  const label = [line, title].filter(Boolean).join(', ');
  return (
    <View style={{ borderTopColor: theme.color.line, borderTopWidth: StyleSheet.hairlineWidth }}>
      {onPress ? (
        <PressableScale accessibilityLabel={label} accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={onPress} style={styles.row}>
          {words}
          <Icon color={theme.color.quiet} ios={open ? 'chevron.up' : 'chevron.down'} md={open ? 'expand_less' : 'expand_more'} scaleWithText size={18} />
        </PressableScale>
      ) : (
        <View accessibilityLabel={label} accessible style={styles.row}>
          {words}
        </View>
      )}
      {children}
    </View>
  );
}

function DayRow({ day, onToggle, open }: { day: DayPlanDay; onToggle: (key: string) => void; open: boolean }) {
  const { line, title } = dayWords(day, !open);
  const opens = day.stops.length > 0;
  return (
    <FoldRow line={line} onPress={opens ? () => onToggle(day.key) : undefined} open={open} quiet={day.state === 'done'} title={title}>
      {opens && open ? (
        <View style={styles.opened}>
          <Stops day={day} />
        </View>
      ) : null}
    </FoldRow>
  );
}

/** One row of the plan. */
export function PlanRow({ item, onToggle }: { item: PlanItem; onToggle: (key: string) => void }) {
  switch (item.kind) {
    case 'planTitle':
      return <PlanTitle notes={item.notes} title={item.title} />;
    case 'planNotes':
      return (
        <View style={styles.notes}>
          <Notes notes={item.notes} />
        </View>
      );
    case 'planSummary':
      return (
        <View style={styles.summary}>
          <Text selectable variant="body">
            {item.text}
          </Text>
          <Text tone="quiet" variant="secondary">
            The day-by-day plan is on the proposal. These are the days of the trip.
          </Text>
        </View>
      );
    case 'planPast':
      return <FoldRow line={item.line} onPress={() => onToggle(item.key)} open={item.open} quiet title={item.title} />;
    case 'planToday':
      return <TodayCard day={item.day} />;
    case 'planDay':
      return <DayRow day={item.day} onToggle={onToggle} open={item.open} />;
    case 'planEmpty':
      return (
        <Surface>
          <QuietState text="No itinerary text is on the Job Card’s proposal yet." />
        </Surface>
      );
    case 'planSource':
      return (
        <Surface style={styles.source} variant="inset">
          <Text tone="quiet" variant="label">
            From proposal
          </Text>
          <Text tabular variant="label">
            {item.code}
          </Text>
        </Surface>
      );
  }
}

/** "13:00" and the room after it. */
const TIME_WIDTH = 62;

const styles = StyleSheet.create({
  beside: REST_OF_ROW,
  fill: { flex: 1 },
  notes: { paddingBottom: space.md },
  opened: { paddingBottom: space.sm },
  row: { alignItems: 'center', flexDirection: 'row', gap: space.md, minHeight: 62, paddingVertical: 9 },
  shrink: { flexShrink: 1 },
  source: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.md },
  stop: { borderTopWidth: StyleSheet.hairlineWidth, flexDirection: 'row', paddingVertical: 9 },
  stopStacked: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 14 },
  summary: { gap: space.xs, paddingBottom: space.md },
  time: { width: TIME_WIDTH },
  title: { gap: 2, paddingBottom: space.md },
  today: { marginBottom: space.md, paddingBottom: space.sm, paddingTop: 14 },
  todayLine: { columnGap: space.sm, flexDirection: 'row', flexWrap: 'wrap' },
  todayWords: { gap: 2, paddingBottom: space.sm },
});
