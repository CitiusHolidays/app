import { baselineDrop, face, Icon, space, Text, textScale, Ticker, typeSteps, useAppTheme } from '@citius/ui';
import { type ReactNode, useState } from 'react';
import { type LayoutChangeEvent, type StyleProp, StyleSheet, useWindowDimensions, View, type ViewStyle } from 'react-native';

import { EveryoneSeal } from '@/components/kit';
import { TickBar } from '@/components/tick-bar';
import { captionsFit, layoutTicks } from '@/features/headcount/tick-layout';
import { useLargeText } from '@/lib/large-text';

import { answerRoom, type BusTally, metaLine, metaRoom } from './roster-groups';

/** The card's label row: what is counted where, and the group glyph. At large text the label wraps. */
export function CountLabel({ night = false, text }: { night?: boolean; text: string }) {
  const theme = useAppTheme();
  const large = useLargeText();
  return (
    <View style={styles.label}>
      <Text numberOfLines={large ? undefined : 1} style={[styles.shrink, night ? { color: theme.color.onGlassMuted } : null]} tone="quiet" variant="label">
        {text}
      </Text>
      <Icon color={night ? theme.color.onGlassMuted : theme.color.quiet} ios="person.3" md="groups" size={18} />
    </View>
  );
}

/**
 * The count at a stop, as on the board's mockup A: the number large ("9 of 14 here", or "All 14
 * here" with the seal), the tick bar split by bus, and each bus's count under it. One accessible
 * figure, the answer; `live` makes screen readers hear it change.
 */
export function CountBlock({
  answer,
  holdRoom = false,
  live,
  night = false,
  tallies,
  updatedAt,
}: {
  answer: string;
  /**
   * Keep the room of the card's widest state, so no mark grows or shrinks it (headcount: the list
   * under it being tapped). Each changing line lays out its widest state unseen (`Unseen`), and the
   * real line is drawn over it.
   */
  holdRoom?: boolean;
  live?: boolean;
  /** On the night poster or a photo (Direction A): white words, white ticks. */
  night?: boolean;
  tallies: readonly BusTally[];
  /** When the stop last changed, shown at the end of the bus line once someone is marked. */
  updatedAt?: number;
}) {
  const large = useLargeText();
  const [width, setWidth] = useState(0);
  const present = tallies.reduce((sum, tally) => sum + tally.here, 0);
  const expected = tallies.reduce((sum, tally) => sum + tally.total, 0);
  const everyone = answer.startsWith('All');
  const groups = tallies.map((tally) => ({ marked: tally.here, total: tally.total }));
  // Each bus's count under its own run of ticks (mockup A), where they fit; else in the line under the bar.
  const captioned = !holdRoom && !large && tallies.length > 1 && captionsFit(layoutTicks(groups, width));
  const line = metaLine(tallies, updatedAt, { buses: !captioned });
  return (
    <View
      accessibilityLabel={answer}
      accessibilityLiveRegion={live ? 'polite' : undefined}
      accessible
      onLayout={(event) => setWidth(Math.floor(event.nativeEvent.layout.width))}
      style={{ gap: space.md }}
    >
      {holdRoom ? (
        <HeldAnswer everyone={everyone} expected={expected} night={night} present={present} />
      ) : (
        <View style={styles.answer}>
          <AnswerParts everyone={everyone} expected={expected} night={night} present={present} serif={night} />
        </View>
      )}
      <TickBar captions={captioned ? tallies.map((tally) => `${tally.label} · ${tally.here} of ${tally.total}`) : undefined} groups={groups} night={night} />
      {holdRoom ? (
        <View>
          <Unseen>
            <MetaText testID="count-meta-room" text={metaRoom(tallies)} />
          </Unseen>
          {line ? <MetaText night={night} style={styles.over} testID="count-meta" text={line} /> : null}
        </View>
      ) : line ? (
        <MetaText night={night} text={line} />
      ) : null}
    </View>
  );
}

/**
 * Held room: laid out, never drawn, read or reached. Hidden by the view's opacity, never by a clear
 * text colour: Android takes `transparent` (0) as no colour at all and draws the text in its
 * default black.
 */
function Unseen({ children, style, testID }: { children: ReactNode; style?: StyleProp<ViewStyle>; testID?: string }) {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none" style={[style, styles.unseen]} testID={testID}>
      {children}
    </View>
  );
}

function MetaText({ night = false, style, testID, text }: { night?: boolean; style?: object; testID?: string; text: string }) {
  const theme = useAppTheme();
  return (
    <Text numberOfLines={2} style={[style, night ? { color: theme.color.onGlassMuted } : null]} tabular testID={testID} tone="quiet" variant="meta">
      {text}
    </Text>
  );
}

/**
 * How far words beside the large number go up to sit on its baseline: both are laid out bottom to
 * bottom and the words are raised by the difference in their baselines (Yoga's own baseline does
 * not reach through the ticker's rolling views).
 */
export function useWordsRaise(serif = false) {
  const theme = useAppTheme();
  const { fontScale } = useWindowDimensions();
  const figure = serif ? { ...theme.type.figure, ...typeSteps.bandCount } : theme.type.figure;
  const words = theme.type.secondary;
  const figureScale = textScale(fontScale, theme.type.figure.maxFontSizeMultiplier);
  const wordsScale = textScale(fontScale, words.maxFontSizeMultiplier);
  return Math.max(
    0,
    Math.round(
      baselineDrop(serif ? 'display' : 'figure', figure.fontSize * figureScale, figure.lineHeight * figureScale) -
        baselineDrop('sans', words.fontSize * wordsScale, words.lineHeight * wordsScale)
    )
  );
}

/**
 * The large number, its words, and the seal once everyone is here. `stacked` puts the words and the
 * seal on a line of their own under the number. `serif` sets the number in the title face, as on
 * mockup A's band: only where the count is read, not tapped, since its figures are not all one width.
 * The words sit on the number's baseline (`useWordsRaise`).
 */
function AnswerParts({
  everyone,
  expected,
  night = false,
  present,
  serif = false,
  stacked = false,
}: {
  everyone: boolean;
  expected: number;
  night?: boolean;
  present: number;
  serif?: boolean;
  stacked?: boolean;
}) {
  const theme = useAppTheme();
  const lift = useWordsRaise(serif);
  const raise = stacked ? 0 : lift;
  const rest = (
    <>
      <AnswerWords night={night} raise={raise} text={everyone ? `${expected} here` : `of ${expected} here`} />
      <EveryoneSeal shown={everyone} />
    </>
  );
  return (
    <>
      <Ticker
        accessible={false}
        preset="frequent"
        style={[serif ? [face(theme, 'display'), typeSteps.bandCount] : null, night ? { color: theme.color.onGlass } : null]}
        value={everyone ? 'All' : String(present)}
        variant="figure"
      />
      {stacked ? <View style={styles.answer}>{rest}</View> : rest}
    </>
  );
}

/** "of 300 here" beside the number, in body text (mockup A), `raise` above the row's foot. */
export function AnswerWords({ night = false, onLayout, raise = 0, text }: { night?: boolean; onLayout?: (event: LayoutChangeEvent) => void; raise?: number; text: string }) {
  const theme = useAppTheme();
  return (
    <Text onLayout={onLayout} style={[{ paddingBottom: raise }, night ? { color: theme.color.onGlassMuted } : null]} tabular testID="count-words" tone="quiet" variant="secondary">
      {text}
    </Text>
  );
}

/**
 * The answer over its two widest states, laid out unseen side by side at the full width, so the
 * room is the taller of them: as many figures as the largest count short of the total with "of 300
 * here", and "All 300 here" with the seal. A count gaining a figure, or reaching "All", never moves its words to a new
 * line or back. Where a state's words go under its number (large text), the real words go there
 * too, so the answer reads as that state does instead of leaving the line empty.
 */
function HeldAnswer({ everyone, expected, night, present }: { everyone: boolean; expected: number; night: boolean; present: number }) {
  const room = answerRoom(expected);
  const [placed, setPlaced] = useState({ allFigures: 0, allWords: 0, figures: 0, words: 0 });
  const place = (key: keyof typeof placed) => (value: number) => setPlaced((was) => (was[key] === value ? was : { ...was, [key]: value }));
  // The words sit on the number's line (baseline-aligned, so a little below its top) until they
  // start at or under its bottom.
  const stacked = everyone ? placed.allFigures > 0 && placed.allWords >= placed.allFigures : placed.figures > 0 && placed.words >= placed.figures;
  return (
    <View>
      <Unseen style={styles.rooms} testID="count-answer-room">
        <AnswerRoom figures={room.figures} onFigures={place('figures')} onWords={place('words')} words={room.words} />
        <AnswerRoom figures="All" onFigures={place('allFigures')} onWords={place('allWords')} seal words={`${expected} here`} />
      </Unseen>
      <View style={[styles.over, stacked ? styles.stacked : styles.answer]} testID="count-answer">
        <AnswerParts everyone={everyone} expected={expected} night={night} present={present} stacked={stacked} />
      </View>
    </View>
  );
}

/**
 * One widest state of the answer, inside the unseen room: it reports its number's height and
 * where its words start.
 * Its figures are a `Ticker`, as the real count's are, so they take the real count's width.
 */
function AnswerRoom({
  figures,
  onFigures,
  onWords,
  seal = false,
  words,
}: {
  figures: string;
  onFigures: (height: number) => void;
  onWords: (top: number) => void;
  seal?: boolean;
  words: string;
}) {
  return (
    <View style={[styles.answer, styles.room]}>
      <Ticker accessible={false} onLayout={(event: LayoutChangeEvent) => onFigures(event.nativeEvent.layout.height)} preset="frequent" value={figures} variant="figure" />
      <AnswerWords onLayout={(event: LayoutChangeEvent) => onWords(event.nativeEvent.layout.y)} text={words} />
      {seal ? <View style={styles.sealRoom} /> : null}
    </View>
  );
}

const ANSWER_GAP = 6;

const styles = StyleSheet.create({
  answer: { alignItems: 'flex-end', flexDirection: 'row', flexWrap: 'wrap', gap: ANSWER_GAP },
  label: { alignItems: 'center', flexDirection: 'row', gap: space.sm, justifyContent: 'space-between' },
  over: { bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 },
  // Each held state at the full width; the second runs past the edge, clipped, and only its height counts.
  room: { flexShrink: 0, width: '100%' },
  rooms: { alignItems: 'flex-start', flexDirection: 'row', overflow: 'hidden' },
  // The seal's size, and its place in the row (see `EveryoneSeal`).
  sealRoom: { alignSelf: 'center', height: 32, width: 32 },
  shrink: { flexShrink: 1 },
  stacked: { gap: ANSWER_GAP },
  unseen: { opacity: 0 },
});
