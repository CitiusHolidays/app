import { face, Icon, PressableScale, Text, useAppTheme } from '@citius/ui';
import { StyleSheet, View } from 'react-native';

import { useLargeText } from '@/lib/large-text';
import { round } from '@/lib/round';

import type { SyncWords } from './count-words';

/** The line's own height, always: no name moves when it changes. */
const SLOT = 44;
/** It stays on one row at the largest text, where it says its short words. */
const MOST_GROWTH = 1.7;

/** A mark beside the words: a dot once sent, a ring while it waits, a sign when something is wrong. */
function SlotMark({ kind }: { kind: SyncWords['kind'] }) {
  const { color } = useAppTheme();
  if (kind === 'refused' || kind === 'partial') return <Icon color={color.now} ios="exclamationmark" md="priority_high" scaleWithText size={17} weight="bold" />;
  if (kind === 'offline') return <Icon color={color.quiet} ios="wifi.slash" md="wifi_off" scaleWithText size={17} />;
  return <View style={[styles.dot, kind === 'synced' ? { backgroundColor: color.success } : { borderColor: color.quiet, borderWidth: 1.5 }]} />;
}

/**
 * Where the office's copy stands, in one line of one height, with the one thing to do about it on
 * the right. Empty, it keeps its room.
 */
export function SyncSlot({ action, words }: { action: { disabled?: boolean; label: string; onPress: () => void } | null; words: Pick<SyncWords, 'kind' | 'short' | 'text'> }) {
  const theme = useAppTheme();
  const large = useLargeText();
  const wrong = words.kind === 'refused' || words.kind === 'partial';
  return (
    <View style={styles.slot} testID="sync-slot">
      {words.kind === 'none' ? (
        <View />
      ) : (
        <View accessibilityLabel={words.text} accessibilityLiveRegion="polite" accessible style={styles.words}>
          <SlotMark kind={words.kind} />
          <Text maxFontSizeMultiplier={MOST_GROWTH} numberOfLines={1} style={[styles.shrink, wrong ? face(theme, 'semibold') : null]} tabular tone={wrong ? 'now' : 'quiet'} variant="secondary">
            {large ? words.short : words.text}
          </Text>
        </View>
      )}
      {action ? (
        <PressableScale accessibilityLabel={action.label} accessibilityRole="button" disabled={action.disabled} onPress={action.onPress} style={styles.action}>
          <Text maxFontSizeMultiplier={MOST_GROWTH} numberOfLines={1} style={face(theme, 'semibold')} tone="link" variant="secondary">
            {action.label}
          </Text>
        </PressableScale>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  action: { justifyContent: 'center', minHeight: SLOT, paddingLeft: 20 },
  dot: round(7),
  shrink: { flexShrink: 1 },
  slot: { alignItems: 'center', flexDirection: 'row', height: SLOT, justifyContent: 'space-between' },
  words: { alignItems: 'center', flexDirection: 'row', flexShrink: 1, gap: 8 },
});
