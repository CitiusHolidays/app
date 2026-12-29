import { space, Text, type TextProps, textScale, useAppTheme } from '@citius/ui';
import { useState } from 'react';
import { type LayoutChangeEvent, StyleSheet, useWindowDimensions, View } from 'react-native';

import { useLargeText } from '@/lib/large-text';

/** How wide each code came out at the phone's own text size, by code, role and size: one seen before opens right at once. */
const seenWidths = new Map<string, number>();
/** Until it is measured, the average capital, figure or hyphen of a job code, in ems. */
const LETTER = 0.66;
/** A hair less than the room, since a phone lays text out on whole pixels. */
const SNUG = 0.98;

interface CodeProps {
  code: string;
  /** Points the code may take, on a line of its own. */
  room: number;
  testID?: string;
  tone: TextProps['tone'];
  variant: 'secondary' | 'section' | 'title';
}

/**
 * A job code, in one piece: a phone breaks a long word at its hyphens and then anywhere ("JC-" /
 * "DEVAPP-00" / "2"). It keeps to one line and steps down in size until that line holds it, never
 * under its normal size. Its width is measured unseen, on a line longer than any phone.
 */
function Code({ code, room, testID, tone, variant }: CodeProps) {
  const role = useAppTheme().type[variant];
  const { fontScale } = useWindowDimensions();
  const full = textScale(fontScale, role.maxFontSizeMultiplier);
  const key = `${variant}|${fontScale}|${code}`;
  const [measured, setMeasured] = useState<{ key: string; width: number } | null>(null);
  const width = (measured?.key === key ? measured.width : seenWidths.get(key)) ?? code.length * LETTER * role.fontSize * full;
  const scale = Math.max(1, Math.min(full, (full * room * SNUG) / width));
  const measure = (event: LayoutChangeEvent) => {
    const next = event.nativeEvent.layout.width;
    seenWidths.set(key, next);
    setMeasured({ key, width: next });
  };
  return (
    <>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none" style={styles.unseen}>
        <View onLayout={measure} style={styles.natural}>
          <Text numberOfLines={1} variant={variant}>
            {code}
          </Text>
        </View>
      </View>
      <Text maxFontSizeMultiplier={scale} numberOfLines={1} testID={testID} tone={tone} variant={variant}>
        {code}
      </Text>
    </>
  );
}

/** The width a line has to itself: the phone's, less `inset`, until it is laid out. */
function useRoom(inset: number) {
  const { frame } = useAppTheme();
  const { width } = useWindowDimensions();
  const [laid, setLaid] = useState<number | null>(null);
  return { onLayout: (event: LayoutChangeEvent) => setLaid(event.nativeEvent.layout.width), room: laid ?? width - (frame + inset) * 2 };
}

/**
 * Where a trip goes and its job code, on a card with `inset` points of its own margin. One line at
 * normal text ("Kashmir · JC-DEVAPP-002"). At large text the place wraps between words and the code
 * takes a line of its own when it does not fit beside it.
 */
export function PlaceLine({ code, inset, place, tone }: { code: string; inset: number; place: string; tone: TextProps['tone'] }) {
  const large = useLargeText();
  const { onLayout, room } = useRoom(inset);
  if (!large) {
    return (
      <Text numberOfLines={1} tone={tone} variant="secondary">
        {`${place} · ${code}`}
      </Text>
    );
  }
  return (
    <View onLayout={onLayout} style={styles.line} testID="place-line">
      <Text style={styles.place} tone={tone} variant="secondary">
        {`${place} ·`}
      </Text>
      <Code code={code} room={room} tone={tone} variant="secondary" />
    </View>
  );
}

/** A job code standing where a trip has no client's name, at large text. */
export function CodeTitle({ inset, testID, ...code }: Omit<CodeProps, 'room'> & { inset: number }) {
  const { onLayout, room } = useRoom(inset);
  return (
    <View onLayout={onLayout}>
      <Code room={room} testID={testID} {...code} />
    </View>
  );
}

const styles = StyleSheet.create({
  line: { columnGap: space.xs + 2, flexDirection: 'row', flexWrap: 'wrap' },
  natural: { alignSelf: 'flex-start' },
  place: { flexShrink: 1, maxWidth: '100%' },
  unseen: { height: 0, left: 0, opacity: 0, overflow: 'hidden', position: 'absolute', top: 0, width: 2000 },
});
