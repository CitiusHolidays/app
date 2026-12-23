import { useToday } from '@citius/core/clock';
import { Banner, Button, EASE_OUT, motion, space, StatusPill, Text, WrappingTitle } from '@citius/ui';
import { View } from 'react-native';
import Animated, { FadeIn, FadeOut, LayoutAnimationConfig, ReduceMotion } from 'react-native-reanimated';

import { useUndoable } from '@/lib/undo';

import { syncedLabel, type SyncItem, syncSummary } from './queue';

/**
 * "Waiting to sync" giving way to "Synced" (CH13): both start at once in the same slot, the old pill
 * out in 100 ms, the new in over 150. Opacity only, so reduced motion keeps the crossfade.
 */
const SETTLE_IN = FadeIn.duration(motion.quick).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);
const SETTLE_OUT = FadeOut.duration(motion.swapOut).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);

/**
 * The office copy, in one small line: "Synced to office 07:12" or "Waiting to sync". A refusal
 * says why and offers a retry, or to stop sending; a partial record says who the office left out.
 *
 * Stop sending asks nothing: the refusal leaves at once and a toast offers Undo for 5 s; the
 * update is given up only when that toast goes without Undo (F7).
 */
export function SyncLine({
  holdRoom = false,
  ignoredNote,
  items,
  onDiscard,
  onRetry,
}: {
  /**
   * Keep the pill's room while there is nothing to say yet, so the first change sent does not push
   * what is under the line down (headcount: the list being tapped).
   */
  holdRoom?: boolean;
  /** Words for "the office left out N travellers", which differ between a count and a checklist. */
  ignoredNote: (count: number) => string;
  items: SyncItem[];
  onDiscard: (keys: string[]) => void;
  onRetry: (keys: string[]) => void;
}) {
  // "Synced to office 07:12" adds the date once the sync is from an earlier day.
  const today = useToday();
  const { offer, pending } = useUndoable<string>();
  const summary = syncSummary(items);
  // The same pill, unseen and out of reach, so the room matches at any text size.
  const held = holdRoom ? (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none" style={{ opacity: 0 }}>
      <StatusPill kind="neutral" label="Waiting to sync" />
    </View>
  ) : null;
  if (summary.kind === 'none') return held;
  if (summary.kind === 'problem') {
    const key = summary.keys.join('|');
    // Stopped, behind its Undo: the room it will have once given up, so the list does not move
    // again when the Undo goes.
    if (pending.has(key)) return held;
    const keys = summary.keys;
    const stop = () =>
      offer(key, {
        commit: () => onDiscard(keys),
        detail: 'It stays on this phone. If you change it later, the app tries again.',
        text: 'Stopped sending',
      });
    return (
      <Banner tone="danger">
        <WrappingTitle>Not synced to the office</WrappingTitle>
        <Text accessibilityLiveRegion="polite" variant="secondary">
          {summary.problem}
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.sm }}>
          <Button label="Try again" onPress={() => onRetry(summary.keys)} variant="secondary" />
          <Button label="Stop sending" onPress={stop} variant="secondary" />
        </View>
      </Banner>
    );
  }
  const waiting = summary.kind === 'waiting';
  return (
    <View style={{ gap: space.xs + 2 }}>
      {/* One wrapper for both states: opening the screen shows the pill still, and the change from
          "Waiting to sync" to "Synced" crossfades the two pills in one slot. */}
      <LayoutAnimationConfig skipEntering>
        <Animated.View entering={SETTLE_IN} exiting={SETTLE_OUT} key={waiting ? 'waiting' : 'synced'} style={{ alignSelf: 'flex-start' }}>
          {waiting ? <StatusPill kind="neutral" label="Waiting to sync" /> : <StatusPill kind="good" label={syncedLabel(summary.at, today)} />}
        </Animated.View>
      </LayoutAnimationConfig>
      {!waiting && summary.newerOnServer ? (
        <Text tone="quiet" variant="secondary">
          The office already had a later update from another phone, so it kept that one.
        </Text>
      ) : null}
      {!waiting && summary.ignored > 0 ? (
        <Text tone="now" variant="secondary">
          {ignoredNote(summary.ignored)}
        </Text>
      ) : null}
    </View>
  );
}
