import { face, space, Text, Ticker, useAppTheme } from '@citius/ui';
import { memo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { CoachGroup } from './coach-groups';
import { CoachPicture } from './coach-picture';
import { barWords, barWorth, coachWords, drawnAsBars } from './coach-picture-layout';
import { ofGroup } from './count-words';
import { barsRoom, coachWidth, PANEL_TOP, PANEL_WIDTH } from './headcount-layout';

/** The most bars before each stands for more people. */
const MOST_BARS = { lying: 30, standing: 20 };
/** The coach lying in the strip, and the box bars fill there. */
const LYING_WIDTH = 74;
const LYING_BARS = { height: 58, width: 190 };
/** The strip stays a strip at the largest text. */
const STRIP_GROWTH = 1.7;

/** Two lines of what a bar is worth, with their gap. */
const PER_ROOM = 48;

/** What a bar is worth, once for the picture and for the words under it. */
function barsOf(group: CoachGroup, most: number) {
  const noCoach = group.kind !== 'coach';
  const per = barWorth([group.total], most);
  return { noCoach, per, words: drawnAsBars(group.total, noCoach) ? barWords(per) : null };
}

const spoken = (group: CoachGroup) => `${group.label}, ${coachWords(group)}`;

/** The chosen coach beside the names: a seat for everyone, lit as they are marked, over the count. */
export const StandingCoach = memo(function StandingCoach({ group }: { group: CoachGroup }) {
  const theme = useAppTheme();
  const [height, setHeight] = useState(0);
  const [wordsHeight, setWordsHeight] = useState(0);
  const { noCoach, per, words } = barsOf(group, MOST_BARS.standing);
  return (
    <View
      accessibilityLabel={spoken(group)}
      accessibilityRole="image"
      accessible
      onLayout={(event) => setHeight(event.nativeEvent.layout.height)}
      style={[styles.standing, { backgroundColor: theme.color.panel, borderRadius: theme.radius.card }]}
      testID="coach-panel"
    >
      <CoachPicture bars={barsRoom(height, wordsHeight + (words ? PER_ROOM : 0))} here={group.here} noCoach={noCoach} per={per} silent total={group.total} width={coachWidth(group.total, height, wordsHeight)} />
      {words ? (
        <Text style={styles.per} tone="onNavyQuiet" variant="meta">
          {words}
        </Text>
      ) : null}
      <View onLayout={(event) => setWordsHeight(event.nativeEvent.layout.height)} style={styles.foot}>
        <Ticker accessible={false} preset="frequent" style={{ color: theme.color.onNavy }} value={String(group.here)} variant="figure" />
        <Text style={styles.centred} tabular tone="onNavyQuiet" variant="secondary">
          {ofGroup(group)}
        </Text>
      </View>
    </View>
  );
});

/** The same on a narrow phone and at large text: the coach on its side above the names. */
export const LyingCoach = memo(function LyingCoach({ group }: { group: CoachGroup }) {
  const theme = useAppTheme();
  const { noCoach, per, words } = barsOf(group, MOST_BARS.lying);
  const { fontSize, lineHeight } = theme.type.section;
  return (
    <View accessibilityLabel={spoken(group)} accessibilityRole="image" accessible style={[styles.strip, { backgroundColor: theme.color.panel, borderRadius: theme.radius.card }]} testID="coach-panel">
      <View style={styles.lying}>
        <CoachPicture bars={LYING_BARS} here={group.here} lying noCoach={noCoach} per={per} silent total={group.total} width={LYING_WIDTH} />
        <View style={styles.beside}>
          <Text maxFontSizeMultiplier={STRIP_GROWTH} style={[face(theme, 'figure'), { fontSize, lineHeight }]} tabular tone="onNavy" variant="figure">
            {group.here}
          </Text>
          <Text maxFontSizeMultiplier={STRIP_GROWTH} tabular tone="onNavyQuiet" variant="secondary">
            {`of ${group.total}`}
          </Text>
        </View>
      </View>
      {words ? (
        <Text maxFontSizeMultiplier={STRIP_GROWTH} tone="onNavyQuiet" variant="meta">
          {words}
        </Text>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  beside: { alignItems: 'flex-end', flex: 1, paddingRight: space.xs },
  centred: { textAlign: 'center' },
  foot: { alignItems: 'center', bottom: 0, left: 0, paddingBottom: space.lg + 2, paddingHorizontal: space.xs + 2, position: 'absolute', right: 0 },
  lying: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  per: { paddingHorizontal: space.sm + 2, paddingTop: space.md, textAlign: 'center' },
  standing: { alignItems: 'center', overflow: 'hidden', paddingTop: PANEL_TOP, width: PANEL_WIDTH },
  strip: { gap: space.sm, justifyContent: 'center', minHeight: 94, paddingHorizontal: space.md, paddingVertical: 10 },
});
