import { Chip, ChipRow, space, Surface, Text, useAppTheme } from '@citius/ui';
import { useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { Screen } from '@/components/kit';
import { SeatMark } from '@/components/shapes';

import { CoachPicture } from './coach-picture';
import { barWords, barWorth, coachLength, coachWords } from './coach-picture-layout';

/** The sizes the picture must be right at: none, one, either side of the short coach, of three rows' ends, and full. */
const SIZES = [0, 1, 30, 31, 37, 38, 41, 42];
/** Drawn as bars: just too many for a coach, and the two big groups of the 300 trip. */
const BIG = [43, 140, 160];

const LIT = {
  all: { label: 'All here', of: (total: number) => total },
  most: { label: 'Most', of: (total: number) => Math.max(0, total - 4) },
  none: { label: 'None', of: () => 0 },
  one: { label: 'One', of: (total: number) => Math.min(1, total) },
  some: { label: 'Some', of: (total: number) => Math.ceil(total * 0.42) },
};
type Lit = keyof typeof LIT;
const LITS: Lit[] = ['none', 'one', 'some', 'most', 'all'];

/** Every size of the coach picture on the panels it is drawn on, standing and lying (`/dev/coaches`). */
export function CoachPictureSample() {
  const theme = useAppTheme();
  const { width } = useWindowDimensions();
  const [lit, setLit] = useState<Lit>('most');
  const here = LIT[lit].of;
  const panel = { backgroundColor: theme.color.panel, borderRadius: theme.radius.card };
  const quiet = { color: theme.color.onNavyQuiet };
  const lying = Math.min(120, ((width - 80) / coachLength(42, 40)) * 40);
  const per = barWorth(BIG);
  const words = barWords(per);
  const caption = (total: number) => (
    <Text style={[quiet, styles.centred]} tabular variant="label">
      {coachWords({ here: here(total), total })}
    </Text>
  );
  return (
    <Screen kicker="Specimens" tabBar={false} title="Coaches">
      <ChipRow label="How many are here" showLabel>
        {LITS.map((option) => (
          <Chip key={option} label={LIT[option].label} onPress={() => setLit(option)} selected={lit === option} />
        ))}
      </ChipRow>
      <View style={[styles.panel, styles.grid, panel]}>
        {SIZES.map((total) => (
          <View key={total} style={styles.standing}>
            {caption(total)}
            <CoachPicture here={here(total)} silent total={total} width={90} />
          </View>
        ))}
      </View>
      <View style={[styles.panel, panel]}>
        {SIZES.map((total) => (
          <View key={total} style={styles.lying}>
            {caption(total)}
            <CoachPicture here={here(total)} lying silent total={total} width={lying} />
          </View>
        ))}
      </View>
      <View style={[styles.panel, panel]}>
        <View style={styles.grid}>
          {BIG.map((total) => (
            <View key={total} style={styles.standing}>
              {caption(total)}
              <CoachPicture here={here(total)} per={per} silent total={total} width={90} />
            </View>
          ))}
        </View>
        {words ? (
          <Text style={[quiet, styles.centred]} variant="label">
            {words}
          </Text>
        ) : null}
      </View>
      <View style={[styles.panel, panel]}>
        <Text style={quiet} variant="label">
          No bus, 6 people
        </Text>
        <CoachPicture here={here(6)} noCoach total={6} width={90} />
        <Text style={quiet} variant="label">
          No coaches on the trip, 34 people
        </Text>
        <CoachPicture bars={{ height: 64, width: width - 76 }} here={here(34)} lying noCoach per={1} total={34} width={90} />
      </View>
      <Surface style={styles.marks}>
        <SeatMark here={false} />
        <SeatMark here />
        <SeatMark here={false} size={38} />
        <SeatMark here size={38} />
      </Surface>
    </Screen>
  );
}

const styles = StyleSheet.create({
  centred: { textAlign: 'center' },
  grid: { columnGap: space.md, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-evenly', rowGap: space.xl },
  lying: { alignItems: 'center', gap: space.xs },
  marks: { alignItems: 'center', flexDirection: 'row', gap: space.lg },
  panel: { gap: space.lg, paddingHorizontal: space.md, paddingVertical: space.lg },
  standing: { alignItems: 'center', gap: space.sm, maxWidth: '100%' },
});
