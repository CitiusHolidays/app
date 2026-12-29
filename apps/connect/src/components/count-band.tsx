import { Icon, PressableScale, space, Text, useAppTheme } from '@citius/ui';
import { memo, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { EveryoneSeal } from '@/components/kit';
import { type CoachGroup, coachGroups, tripSum } from '@/features/headcount/coach-groups';
import { CoachPicture } from '@/features/headcount/coach-picture';
import { barWords, barWorth, drawnAsBars } from '@/features/headcount/coach-picture-layout';
import type { TripPack } from '@/features/trip-pack/trip-pack';
import { namedGroups } from '@/features/trips/plan-groups-names';
import type { TodayCount } from '@/features/trips/use-today-count';
import { useLargeText } from '@/lib/large-text';

/** The most bars a group takes in this band. */
const MOST_BARS = 10;
/** A lying coach is this many times as long as it is wide. */
const COACH_SHAPE = 2.8;
const BARS_TALLEST = 56;

/** "all here", "38/42". With a roster that came down only in part, always the number. */
const groupCount = ({ here, left, total }: CoachGroup, complete: boolean) => (total > 0 && left === 0 && complete ? 'all here' : `${here}/${total}`);

/**
 * Today's count at the stop, on navy: the stop, how many are here, and every coach lying down with
 * its own count, the same groups and numbers as Today and headcount. One tap opens Headcount.
 * Memoized, so the list's other changes never redraw its coaches.
 */
export const CountBand = memo(function CountBand({ count, onPress, pack }: { count: Pick<TodayCount, 'answer' | 'presentIds' | 'stopLabel'>; onPress: () => void; pack: Pick<TripPack, 'batches' | 'complete' | 'roster'> }) {
  const theme = useAppTheme();
  const large = useLargeText();
  const window = useWindowDimensions();
  const [width, setWidth] = useState(window.width - theme.frame * 2);
  const names = new Map(namedGroups(pack).map(({ id, name }) => [id, name]));
  const groups = coachGroups(pack, count.presentIds).filter((group) => group.total > 0);
  const trip = tripSum(groups);
  const everyone = count.answer.startsWith('All');
  const columns = Math.max(1, Math.min(large ? 2 : 4, groups.length));
  const gap = columns > 3 ? 10 : 14;
  const length = (width - space.lg * 2 - gap * (columns - 1)) / columns;
  const asBars = groups.filter((group) => drawnAsBars(group.total, group.kind !== 'coach'));
  // One bar is worth the same in every group, and the line under them says how much.
  const per = barWorth(asBars.map((group) => group.total), MOST_BARS);
  const worth = asBars.length > 0 ? barWords(per) : null;
  const counts = groups.map((group) => ({ group, name: names.get(group.value) ?? group.label, words: groupCount(group, pack.complete) }));
  return (
    <PressableScale
      accessibilityHint="Opens Headcount"
      // Each coach's count is heard from its own caption in the roster below.
      accessibilityLabel={`${count.stopLabel}. ${count.answer}`}
      accessibilityRole="button"
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      onPress={onPress}
      style={[styles.band, { backgroundColor: theme.color.panel, borderRadius: theme.radius.card }]}
    >
      <View style={styles.top}>
        <Text style={styles.shrink} tone="onNavy" variant="section">
          {count.stopLabel}
        </Text>
        <Icon color={theme.color.onNavyQuiet} ios="chevron.right" md="chevron_right" scaleWithText size={20} />
      </View>
      <View style={styles.answer}>
        <Text tabular tone="onNavy" variant="figure">
          {everyone ? 'All' : trip.here}
        </Text>
        <Text tabular tone="onNavyQuiet" variant="secondary">
          {everyone ? `${trip.total} here` : `of ${trip.total} here`}
        </Text>
        <EveryoneSeal shown={everyone} />
      </View>
      <View style={[styles.coaches, { columnGap: gap }]}>
        {counts.map(({ group, name, words }) => (
          <View key={group.value} style={[styles.coach, { width: length }]} testID="band-coach">
            <CoachPicture
              bars={{ height: Math.min(length / COACH_SHAPE, BARS_TALLEST), width: length }}
              here={group.here}
              lying
              noCoach={group.kind !== 'coach'}
              per={per}
              silent
              total={group.total}
              width={length / COACH_SHAPE}
            />
            <Text tabular tone="onNavyQuiet" variant="label">
              <Text tone="onNavy" variant="label">
                {name}
              </Text>
              {` ${words}`}
            </Text>
          </View>
        ))}
      </View>
      {worth ? (
        <Text style={styles.worth} tabular tone="onNavyQuiet" variant="label">
          {worth}
        </Text>
      ) : null}
    </PressableScale>
  );
});

const styles = StyleSheet.create({
  answer: { alignItems: 'baseline', columnGap: space.sm, flexDirection: 'row', flexWrap: 'wrap', marginTop: space.md },
  band: { padding: space.lg, paddingBottom: 22 },
  // Coaches of one row keep their words on one line, whatever the lengths of the coaches.
  coach: { gap: space.sm, justifyContent: 'flex-end' },
  coaches: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 14, rowGap: space.lg },
  shrink: { flexShrink: 1 },
  top: { alignItems: 'center', flexDirection: 'row', gap: space.sm, justifyContent: 'space-between' },
  worth: { marginTop: 14, textAlign: 'center' },
});
