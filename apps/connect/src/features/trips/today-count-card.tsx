import { Avatar, Button, Icon, space, Surface, Text, useAppTheme, useAvatarSize } from '@citius/ui';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { MarkShape } from '@/components/shapes';
import { WholeWordButton } from '@/components/whole-word-button';
import { CountBlock, CountLabel } from '@/features/headcount/count-block';
import { PARTIAL_ROSTER_NOTICE } from '@/features/headcount/headcount';
import { useLargeText } from '@/lib/large-text';
import { round } from '@/lib/round';

import type { TodayCount } from './use-today-count';

/**
 * Today's headcount card, the tick bar (board pick 20, mockup A): the count large, one tick per
 * traveller split by bus, who is still to mark, and the two actions. It ends in the all-clear
 * state (pick 24) when everyone is marked.
 */

const MISSING_SHOWN = 5;
/** A face's avatar at the default text size, and the column it sits in (the name under it is cut to fit). */
const FACE = 40;
const FACE_WIDTH = 48;
/** The `hero` card's own padding (`Surface`). */
const CARD_PADDING = space.xl - 4;
/** At large text sizes each face takes its name's width, so fewer fit: the rest are in "+n". */
const MISSING_SHOWN_LARGE = 3;

/** Everyone is marked (pick 24): a pale green wash, a check chip, one quiet sentence. */
function AllClear({ stopLabel }: { stopLabel: string }) {
  const theme = useAppTheme();
  const corner = theme.radius.small;
  const sheet = { backgroundColor: theme.color.fill, borderBottomLeftRadius: corner, borderBottomRightRadius: corner, borderColor: theme.color.line };
  return (
    <View>
      <View style={[styles.allClear, { backgroundColor: theme.color.fill, borderColor: theme.color.line, borderRadius: theme.radius.inner }]}>
        <LinearGradient colors={[theme.color.successSoft, theme.color.fill]} style={StyleSheet.absoluteFill} />
        <View style={[styles.checkChip, { backgroundColor: theme.color.raised }]}>
          <Icon color={theme.color.success} ios="checkmark" md="check" size={16} />
        </View>
        <Text style={styles.centered} tone="quiet" variant="secondary">
          {`Everyone is marked here at ${stopLabel}.`}
        </Text>
      </View>
      {/* The stacked edges under the card, as in the reference: two thinner sheets behind it. */}
      <View style={[styles.sheet, sheet, { marginHorizontal: space.md }]} />
      <View style={[styles.sheet, sheet, { marginHorizontal: space.xl }]} />
    </View>
  );
}

/**
 * Who is still to mark: the first faces, then "+n". At large text sizes there are fewer faces, each
 * as wide as its first name, and they wrap onto a second line rather than squeeze the names.
 */
function StillToMark({ count }: { count: TodayCount }) {
  const theme = useAppTheme();
  const large = useLargeText();
  // Each face is at least as wide as its avatar, which grows with the text (40 up to 56), so
  // neighbours never overlap below the large-text size either (iOS xxL draws the avatar at 49).
  const faceWidth = Math.max(FACE_WIDTH, useAvatarSize(FACE));
  const shown = count.missing.slice(0, large ? MISSING_SHOWN_LARGE : MISSING_SHOWN);
  const more = count.missing.length - shown.length;
  return (
    // Outlined on the card's own white, not filled: a face is a pale-blue disc, the colour of a note's fill.
    <Surface style={[styles.missing, { backgroundColor: theme.color.raised, borderColor: theme.color.line }]} variant="inset">
      <Text tabular tone="quiet" variant="label">
        Still to mark · {count.missing.length}
      </Text>
      <View accessibilityLabel={`Not marked yet: ${count.missing.map((entry) => entry.name).join(', ')}`} accessible style={large ? styles.facesLarge : styles.faces}>
        {shown.map((entry) => (
          <View key={entry.id} style={large ? [styles.faceLarge, { minWidth: faceWidth }] : [styles.face, { width: faceWidth }]}>
            <View>
              <Avatar name={entry.name} size={FACE} />
              {/* The panel's colour knocks the dashed ring out of the avatar's edge, so the two read apart. */}
              <View style={[styles.faceShape, { backgroundColor: theme.color.raised }]}>
                <MarkShape here={false} size={16} />
              </View>
            </View>
            <Text numberOfLines={1} tone="quiet" variant="label">
              {entry.name.split(' ')[0]}
            </Text>
          </View>
        ))}
        {more > 0 ? (
          // As wide as its disc at any size, never the faces' fixed 48, which would break "+295" in two.
          <View style={styles.faceLarge}>
            {/* As wide as its figure: "+295" at any text size, never clipped by a fixed disc. */}
            <View style={[styles.more, { borderColor: theme.color.line, borderRadius: theme.radius.pill }]}>
              <Text tabular variant="label">
                +{more}
              </Text>
            </View>
          </View>
        ) : null}
      </View>
    </Surface>
  );
}

/**
 * The two actions side by side while both labels fit on one line; when they do not (large text, a
 * narrow phone), Announce wraps under Take headcount and each takes the whole width, so no word
 * breaks; past the size where "headcount" fills the button, its words stop growing.
 */
function Actions({ started }: { started: boolean }) {
  const theme = useAppTheme();
  return (
    <View style={styles.actions}>
      <View style={styles.primaryAction}>
        <WholeWordButton inset={theme.frame + CARD_PADDING} label="Take headcount" onPress={() => router.push('/headcount')} accessibilityHint={started ? 'Carries on with this stop' : undefined} />
      </View>
      <View style={styles.secondaryAction}>
        <Button label="Announce" onPress={() => router.push('/announce')} variant="secondary" />
      </View>
    </View>
  );
}

function PartialNote({ complete }: { complete: boolean }) {
  if (complete) return null;
  return (
    <Text tone="now" variant="secondary">
      {PARTIAL_ROSTER_NOTICE}
    </Text>
  );
}

/** The tick bar card. */
export function TickBarCard({ complete, count }: { complete: boolean; count: TodayCount }) {
  return (
    <Surface style={{ gap: space.lg }} variant="hero">
      <CountLabel text={`Headcount · ${count.stopLabel}`} />
      <CountBlock answer={count.answer} tallies={count.tallies} updatedAt={count.updatedAt} />
      <PartialNote complete={complete} />
      {count.missing.length > 0 ? <StillToMark count={count} /> : <AllClear stopLabel={count.stopLabel} />}
      <Actions started={count.present > 0} />
    </Surface>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  allClear: { alignItems: 'center', borderWidth: StyleSheet.hairlineWidth, gap: space.sm, overflow: 'hidden', paddingHorizontal: space.lg, paddingVertical: space.lg + 4 },
  centered: { textAlign: 'center' },
  checkChip: { ...round(36), alignItems: 'center', justifyContent: 'center' },
  face: { alignItems: 'center', gap: 6 },
  faceLarge: { alignItems: 'center', gap: 6, minWidth: 48 },
  faceShape: { ...round(20), bottom: -4, padding: 2, position: 'absolute', right: -4 },
  faces: { flexDirection: 'row', justifyContent: 'space-between' },
  facesLarge: { columnGap: space.md, flexDirection: 'row', flexWrap: 'wrap', rowGap: space.sm },
  missing: { borderWidth: 1, gap: space.md },
  more: { alignItems: 'center', borderWidth: 1, justifyContent: 'center', minHeight: 40, minWidth: 40, paddingHorizontal: space.sm },
  // Each starts at its label's width and grows into the room left, the primary a little more.
  primaryAction: { flexBasis: 'auto', flexGrow: 1.3 },
  secondaryAction: { flexBasis: 'auto', flexGrow: 1 },
  sheet: { borderBottomWidth: StyleSheet.hairlineWidth, borderLeftWidth: StyleSheet.hairlineWidth, borderRightWidth: StyleSheet.hairlineWidth, height: 5 },
});
