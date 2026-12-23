import { Icon, PressableScale, space, Text, useAppTheme, useRowStyle, WrappingTitle } from '@citius/ui';
import { type ReactNode, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useLargeText } from '@/lib/large-text';

/**
 * Connect's list row: the kit's `Row` (same frame, type and rule), with two things the field app
 * needs.
 *
 * - **Controls under the text stay reachable** (`actions`: a Passport button, a Delete). They sit
 *   outside the element a screen reader reads the row as, so VoiceOver and TalkBack reach each one.
 *   On the same line, `detail` (a status pill) is drawn but left out of the reading: the row's
 *   `accessibilityLabel` must say it.
 * - **Large text stacks the row** (`useLargeText`): the trailing value (a time, an amount, a pill)
 *   goes under the title instead of beside it, so the title keeps the whole width and no word breaks.
 *
 * With `onPress` the whole row is one button, and takes no `actions`.
 */
interface FieldRowProps {
  accessibilityLabel?: string;
  /** Buttons under the text (a Passport button), each reachable on its own. Not with `onPress`. */
  actions?: ReactNode;
  chevron?: boolean;
  /** Shown under the subtitle (a status pill). The row's label must say what it shows. */
  detail?: ReactNode;
  last?: boolean;
  leading?: ReactNode;
  onPress?: () => void;
  subtitle?: string;
  /** What the subtitle says when it does not fit on one line: this wraps, and is never cut. */
  subtitleShort?: string;
  /** Lines before the subtitle truncates; 0 shows it all, and so does large text. */
  subtitleLines?: number;
  /** A dense list's row (the roster, mockup A): less padding, still the theme's row height. */
  tight?: boolean;
  title: string;
  trailing?: ReactNode;
}

/**
 * A subtitle with a shorter form for when it does not fit beside the row's trailing value. Its width
 * is taken unseen, on a line of its own; until it is known the shorter form shows, so no word is ever
 * cut in half.
 */
function FittingSubtitle({ short, text }: { short: string; text: string }) {
  const [room, setRoom] = useState(0);
  const [wanted, setWanted] = useState(Infinity);
  return (
    <View onLayout={(event) => setRoom(event.nativeEvent.layout.width)} testID="fitting-subtitle">
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none" style={styles.ruler}>
        <Text numberOfLines={1} onLayout={(event) => setWanted(Math.ceil(event.nativeEvent.layout.width))} tone="quiet" variant="secondary">
          {text}
        </Text>
      </View>
      <Text tone="quiet" variant="secondary">
        {wanted <= room ? text : short}
      </Text>
    </View>
  );
}

/**
 * Title and subtitle, at the kit Row's type. At large text neither is cut short: the row grows to
 * show every word ("Expense rejected by manager", not "Expense rejected…").
 */
function Words({ large, subtitle, subtitleLines = 2, subtitleShort, title }: Pick<FieldRowProps, 'subtitle' | 'subtitleLines' | 'subtitleShort' | 'title'> & { large: boolean }) {
  return (
    <>
      <WrappingTitle numberOfLines={large ? undefined : 2}>{title}</WrappingTitle>
      {!subtitle ? null : subtitleShort && !large ? (
        <FittingSubtitle short={subtitleShort} text={subtitle} />
      ) : (
        <Text numberOfLines={large ? undefined : subtitleLines || undefined} tone="quiet" variant="secondary">
          {subtitle}
        </Text>
      )}
    </>
  );
}

/** The row's right edge: the trailing value beside the text (not at large text), then the chevron. */
function End({ chevron, large, trailing }: { chevron?: boolean; large: boolean; trailing?: ReactNode }) {
  const theme = useAppTheme();
  return (
    <>
      {large ? null : trailing}
      {chevron ? <Icon color={theme.color.quiet} ios="chevron.right" md="chevron_right" size={14} /> : null}
    </>
  );
}

/** At large text, the trailing value under the text. */
function Under({ large, trailing }: { large: boolean; trailing?: ReactNode }) {
  return large && trailing ? <View style={styles.under}>{trailing}</View> : null;
}

/**
 * The text a screen reader reads as one element, and the line under it. With `actions`, that line
 * sits outside the element so each action is reached on its own; the detail beside them is drawn
 * but not read (the label says it).
 */
function TextColumn({ actions, detail, label, words }: { actions?: ReactNode; detail?: ReactNode; label: string; words: ReactNode }) {
  if (!actions) {
    return (
      <View accessibilityLabel={label} accessible style={styles.group}>
        {words}
        {detail ? <View style={styles.detail}>{detail}</View> : null}
      </View>
    );
  }
  return (
    <>
      <View accessibilityLabel={label} accessible style={styles.group}>
        {words}
      </View>
      <View style={styles.detail}>
        {detail ? (
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {detail}
          </View>
        ) : null}
        {actions}
      </View>
    </>
  );
}

/** The words as heard: soft hyphens (line-break hints for large text) are not read out. */
const spoken = (words: string) => words.replaceAll('\u00AD', '');

export function FieldRow({ accessibilityLabel, actions, chevron, detail, last, leading, onPress, subtitle, subtitleLines, subtitleShort, tight = false, title, trailing }: FieldRowProps) {
  const rowStyle = [useRowStyle(last), tight ? styles.tight : null];
  const large = useLargeText();
  const words = <Words large={large} subtitle={subtitle} subtitleLines={subtitleLines} subtitleShort={subtitleShort} title={title} />;
  if (onPress) {
    return (
      <PressableScale accessibilityLabel={accessibilityLabel ?? title} accessibilityRole="button" onPress={onPress}>
        <View style={rowStyle}>
          {leading}
          <View style={styles.column}>
            {words}
            {detail ? <View style={styles.detail}>{detail}</View> : null}
            <Under large={large} trailing={trailing} />
          </View>
          <End chevron={chevron} large={large} trailing={trailing} />
        </View>
      </PressableScale>
    );
  }
  return (
    <View style={rowStyle}>
      {leading}
      <View style={styles.column}>
        <TextColumn actions={actions} detail={detail} label={accessibilityLabel ?? spoken([title, subtitle].filter(Boolean).join(', '))} words={words} />
        <Under large={large} trailing={trailing} />
      </View>
      <End chevron={chevron} large={large} trailing={trailing} />
    </View>
  );
}

const styles = StyleSheet.create({
  column: { flex: 1, gap: 2 },
  detail: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingTop: space.xs },
  group: { gap: 2 },
  // Wider than any line, so the text in it is as wide as its words.
  ruler: { alignItems: 'flex-start', left: 0, opacity: 0, position: 'absolute', top: 0, width: 2000 },
  tight: { paddingVertical: space.sm },
  under: { alignItems: 'flex-start', paddingTop: space.xs },
});
