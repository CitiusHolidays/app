import { EASE_IN_OUT, EASE_OUT, Icon, MORPH, motion, space, Text, useAppTheme } from '@citius/ui';
import { useCallback, useEffect, useState } from 'react';
import { type LayoutChangeEvent, Platform, StyleSheet, View } from 'react-native';
import Animated, {
  FadeIn,
  FadeOut,
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnUI } from 'react-native-worklets';

import { useOutbox } from '@/features/expenses/outbox-context';
import { useStaffSession } from '@/features/gate/session';
import { canReachServer } from '@/features/gate/reach';
import { type FakeOf, useFake } from '@/features/specimens/fakes';
import { useTrips } from '@/features/trips/trips-context';
import { useDockedHeight } from '@/lib/bottom-chrome';
import { APP_LOCALE, CLOCK_OPTIONS } from '@/lib/dates';

import { type FieldStatus, fieldStatus, type IslandState, islandState, orbState } from './field-status';
import { useFieldSync } from './field-sync-context';

/**
 * Where the phone stands with the office, as floating status:
 * - the island (board pick 05), a dark capsule at the top that grows into a card for a receipt's
 *   steps, stays a pill for a send under way, and shrinks to "Synced" before it goes;
 * - the orb pill (pick 06), a dark capsule at the bottom with a turning orb while connecting and a
 *   still one offline.
 */

const CLOCK = new Intl.DateTimeFormat(APP_LOCALE, CLOCK_OPTIONS);
/** How long "Synced" stays after a send lands. */
const SYNCED_MS = 2400;
/** The island arrives from a slightly smaller capsule, fading in: never from nothing. */
const ISLAND_IN = () => {
  'worklet';
  return {
    animations: {
      opacity: withTiming(1, { duration: motion.contentInsert, easing: EASE_OUT }),
      transform: [{ scale: withTiming(1, { duration: motion.surfaceIn, easing: EASE_OUT }) }],
    },
    initialValues: { opacity: 0, transform: [{ scale: 0.92 }] },
  };
};
const CONTENT_IN = FadeIn.duration(motion.stateChange).delay(80);
/** The content making room slides with the capsule's morph: on screen, so ease-in-out. */
const ROOM_TIMING = { duration: motion.morph, easing: EASE_IN_OUT };

/**
 * Android has no camera island for the capsule to hang from, so there it takes its own room at
 * the top of the content, the way a Material banner does: the screen's first block moves down
 * while it shows and back up as it goes, so it never covers the trip card. iOS hangs it over the
 * content, from the top of the screen like the system's own.
 */
const islandTakesRoom = () => Platform.OS === 'android';
/** Between the island and the first block under it, when it takes room. */
const ROOM_GAP = space.md;
const CONTENT_OUT = FadeOut.duration(motion.swapOut);
const ISLAND_OUT = FadeOut.duration(motion.stateChange);
/** The orb pill arriving and leaving. */
const PILL_IN = FadeIn.duration(motion.contentInsert);
const PILL_OUT = FadeOut.duration(motion.quick);

const FAKE_STATUS: Record<Exclude<FakeOf<'island'>, 'real'>, IslandState> = {
  sending: { kind: 'sending', label: 'Sending 3 to the office' },
  synced: { at: Date.now(), kind: 'synced' },
  upload: { kind: 'upload', label: 'Sending receipt', step: 2, steps: 4 },
};

/** This trip's link to the office, with any faked state from the specimen screen applied. */
export function useFieldStatus() {
  const { gate, online } = useStaffSession('gate', 'online');
  const sync = useFieldSync();
  const outbox = useOutbox();
  const { selected } = useTrips('selected');
  const fakeConnection = useFake('connection');
  const fakeIsland = useFake('island');
  const reachable = canReachServer(gate, online);
  const real = fieldStatus({ expenses: outbox.items, jobCardId: selected?.id ?? null, online, reachable, sync: sync.items });
  const status: FieldStatus =
    fakeConnection === 'real' ? real : { ...real, connection: fakeConnection === 'offline' ? 'offline' : 'connecting', upload: null };
  const island = fakeIsland === 'real' ? islandState(status) : FAKE_STATUS[fakeIsland];
  return { faked: fakeIsland !== 'real', island, orb: orbState(status), status };
}

/**
 * A synced island only for a moment after a send lands: a landing already there when the screen
 * opened is old news. Other states show as long as they hold.
 */
function useTransientSynced(island: IslandState | null) {
  const syncedAt = island?.kind === 'synced' ? island.at : null;
  const [seen, setSeen] = useState(syncedAt);
  useEffect(() => {
    if (syncedAt === null || syncedAt === seen) return;
    const timer = setTimeout(() => setSeen(syncedAt), SYNCED_MS);
    return () => clearTimeout(timer);
  }, [seen, syncedAt]);
  return island?.kind === 'synced' && island.at === seen ? null : island;
}

/** The orb: still while offline, turning while it reaches for the office. */
export function Orb({ kind, size = 18 }: { kind: 'offline' | 'connecting' | 'busy'; size?: number }) {
  const theme = useAppTheme();
  const reduced = useReducedMotion();
  const turning = kind !== 'offline' && !reduced;
  return (
    <View importantForAccessibility="no-hide-descendants" style={{ height: size, width: size }}>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.color.darkRaised, borderColor: theme.color.onDarkTrack, borderRadius: size / 2, borderWidth: 1 }]} />
      <View
        style={{
          backgroundColor: kind === 'offline' ? theme.color.onDarkMuted : theme.color.onDarkAccent,
          borderRadius: size / 4,
          height: size / 2,
          left: size / 4,
          opacity: kind === 'offline' ? 0.7 : 1,
          position: 'absolute',
          top: size / 4,
          width: size / 2,
        }}
      />
      {kind === 'offline' ? null : (
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            {
              animationDuration: motion.shipped.orbSpin,
              animationIterationCount: 'infinite',
              animationName: SPIN,
              animationPlayState: turning ? 'running' : 'paused',
              animationTimingFunction: 'linear',
              borderBottomColor: 'transparent',
              borderColor: theme.color.onDarkAccent,
              borderLeftColor: 'transparent',
              borderRadius: size / 2,
              borderWidth: 1.5,
            },
          ]}
        />
      )}
    </View>
  );
}

const SPIN = { from: { transform: [{ rotate: '0deg' }] }, to: { transform: [{ rotate: '360deg' }] } };

/** A receipt's four steps on the dark layer: done filled, the current one ringed, the rest dim. */
function StepDots({ step, steps }: { step: number; steps: number }) {
  const theme = useAppTheme();
  return (
    <View style={styles.dots}>
      {Array.from({ length: steps }, (_, index) => (
        <View key={index} style={styles.dotPair}>
          {index > 0 ? <View style={[styles.link, { backgroundColor: index <= step ? theme.color.onDarkSuccess : theme.color.onDarkTrack }]} /> : null}
          <View
            style={[
              styles.dot,
              index < step
                ? { backgroundColor: theme.color.onDarkSuccess, borderColor: theme.color.onDarkSuccess }
                : { borderColor: index === step ? theme.color.onDarkAccent : theme.color.onDarkTrack },
            ]}
          />
        </View>
      ))}
    </View>
  );
}

/** The island's content for one state; each state crossfades as the capsule morphs around it. */
function IslandContent({ island }: { island: IslandState }) {
  const theme = useAppTheme();
  switch (island.kind) {
    case 'synced':
      return (
        <View style={styles.compact}>
          <Icon color={theme.color.onDarkSuccess} ios="checkmark.circle.fill" md="check_circle" size={16} />
          <Text tabular tone="onDark" variant="label">
            Synced {CLOCK.format(island.at)}
          </Text>
        </View>
      );
    case 'sending':
      return (
        <View style={styles.compact}>
          <Orb kind="busy" size={14} />
          <Text tone="onDark" variant="label">
            {island.label}
          </Text>
        </View>
      );
    case 'upload':
      return (
        <View style={styles.expanded}>
          <View style={styles.words}>
            <Text tone="onDark" variant="bodyStrong">
              {island.label}
            </Text>
            <Text tabular style={{ color: theme.color.onDarkAccent }} variant="meta">
              Step {Math.min(island.step + 1, island.steps)} of {island.steps}
            </Text>
          </View>
          <StepDots step={island.step} steps={island.steps} />
        </View>
      );
  }
}

/** The island, at the top of the screen. It reports its height to `room` where it takes room. */
function Island({ island, room, top }: { island: IslandState | null; room?: IslandRoomState; top: number }) {
  const theme = useAppTheme();
  const reduced = useReducedMotion();
  const gone = !island;
  const place = room?.place;
  useEffect(() => {
    if (gone && place) place(0);
  }, [gone, place]);
  if (!island) return null;
  const measure = place ? (event: LayoutChangeEvent) => place(event.nativeEvent.layout.height + ROOM_GAP) : undefined;
  const capsule = (
    <Animated.View
      entering={reduced ? FadeIn : ISLAND_IN}
      exiting={ISLAND_OUT}
      layout={reduced ? undefined : MORPH}
      style={[styles.island, { backgroundColor: theme.color.dark, borderColor: theme.color.darkEdge, borderRadius: island.kind === 'upload' ? 26 : 20 }]}
    >
      <Animated.View entering={CONTENT_IN} exiting={CONTENT_OUT} key={island.kind}>
        <IslandContent island={island} />
      </Animated.View>
    </Animated.View>
  );
  return (
    <View pointerEvents="box-none" style={[styles.top, { top }]}>
      <View accessibilityLabel={island.kind === 'synced' ? `Synced ${CLOCK.format(island.at)}` : island.label} accessibilityLiveRegion="polite" accessible onLayout={measure}>
        {capsule}
      </View>
    </View>
  );
}

/** The orb pill's height; screens leave this much room under their last block. */
export const PILL_HEIGHT = 44;

/** The orb pill, docked at the bottom. */
function OrbPill({ bottom, orb }: { bottom: number; orb: NonNullable<ReturnType<typeof orbState>> }) {
  const theme = useAppTheme();
  // Reduced motion: the pill only fades; its size snaps as the words change (R7).
  const reduced = useReducedMotion();
  useDockedHeight(PILL_HEIGHT + space.sm, true);
  const pill = (
    <Animated.View
      entering={PILL_IN}
      exiting={PILL_OUT}
      layout={reduced ? undefined : MORPH}
      style={[styles.pill, { backgroundColor: theme.color.dark, borderColor: theme.color.darkEdge, borderRadius: theme.radius.chip, boxShadow: `0 6px 18px ${theme.color.lift}` }]}
    >
      <Orb kind={orb.kind} />
      <Text numberOfLines={1} tone="onDark" variant="label">
        {orb.label}
      </Text>
    </Animated.View>
  );
  return (
    <View pointerEvents="box-none" style={[styles.bottom, { bottom }]}>
      <View accessibilityLabel={orb.label} accessibilityLiveRegion="polite" accessible>
        {pill}
      </View>
    </View>
  );
}

/**
 * The status surfaces over one screen. `top` is where the island hangs, which is where the
 * screen's content starts; `bottom` is where the orb pill docks. With `orbHosted` the tab
 * accessory already shows the connection, so no pill. `room` comes from `useIslandRoom`, and the
 * screen puts its `IslandRoom` above its first block.
 */
export function StatusLayer({ bottom, orbHosted = false, room, top }: { bottom: number; orbHosted?: boolean; room?: IslandRoomState; top: number }) {
  const { faked, island: raw, orb } = useFieldStatus();
  const transient = useTransientSynced(raw);
  const island = faked ? raw : transient;
  const pill = orbHosted ? null : orb;
  return (
    <>
      <Island island={island} room={islandTakesRoom() ? room : undefined} top={top} />
      {pill ? <OrbPill bottom={bottom} orb={pill} /> : null}
    </>
  );
}

/**
 * Where the island hangs: on iOS just under the status bar; on Android where the screen's content
 * starts (as `Screen` lays it out), since there the content makes room for it.
 */
export function useIslandTop(tabs: boolean) {
  const insets = useSafeAreaInsets();
  if (!tabs) return space.sm;
  return islandTakesRoom() ? insets.top + space.md : insets.top + space.xs;
}

/** The room the island takes at the top of a screen's content, from `useIslandRoom`. */
export interface IslandRoomState {
  /** The spacer's height: 0 on iOS and while the island is away. It jumps once per change, never timed. */
  height: SharedValue<number>;
  /** The island reports the room it needs here (its height and the gap under it), 0 as it goes. */
  place: (height: number) => void;
  /** The content's slide for `Screen` and `ScreenList`; undefined on iOS, where nothing moves. */
  shift: SharedValue<number> | undefined;
}

/**
 * The island's room, kept by the screen. Its height changes once per change (no height animation:
 * that would lay out the whole screen every frame), and the content under it slides there as a
 * FLIP (E1): the slide jumps to minus the change, so the content shows where it was, then eases to
 * 0 with the capsule's morph. A change mid-slide starts from where the content is. Reduced motion:
 * the room changes at once, with no slide.
 *
 * The height and the slide are written together on the UI thread, so they reach the screen in the
 * same frame. Set from React instead, the new height landed a frame or two before the slide and the
 * content jumped to its end place and back as the island left.
 */
export function useIslandRoom(): IslandRoomState {
  const height = useSharedValue(0);
  const shift = useSharedValue(0);
  const reduced = useReducedMotion();
  const place = useCallback(
    (next: number) => {
      const target = Math.round(next);
      scheduleOnUI(() => {
        'worklet';
        const change = target - height.get();
        if (change === 0) return;
        height.set(target);
        if (reduced) {
          shift.set(0);
          return;
        }
        shift.set(shift.get() - change);
        shift.set(withTiming(0, ROOM_TIMING));
      });
    },
    [height, reduced, shift]
  );
  return { height, place, shift: islandTakesRoom() ? shift : undefined };
}

/** The island's room, above a screen's first block. Nothing on iOS, where the island hangs over the content. */
export function IslandRoom({ room }: { room: IslandRoomState }) {
  // The height jumps to each new room in one frame (see `useIslandRoom`); it is never timed.
  const style = useAnimatedStyle(() => ({ height: room.height.get() }));
  if (!islandTakesRoom()) return null;
  return <Animated.View importantForAccessibility="no-hide-descendants" style={style} testID="island-room" />;
}

const styles = StyleSheet.create({
  bottom: { alignItems: 'center', left: 0, paddingHorizontal: space.lg, position: 'absolute', right: 0 },
  compact: { alignItems: 'center', flexDirection: 'row', gap: space.sm, minHeight: 36, paddingHorizontal: space.lg },
  dot: { borderRadius: 5, borderWidth: 1.5, height: 10, width: 10 },
  dotPair: { alignItems: 'center', flexDirection: 'row' },
  dots: { alignItems: 'center', flexDirection: 'row' },
  expanded: { alignItems: 'center', flexDirection: 'row', gap: space.md, minHeight: 60, minWidth: 300, paddingHorizontal: space.lg },
  island: { borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  link: { height: 1.5, width: 10 },
  pill: { alignItems: 'center', borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: space.sm, maxWidth: 340, minHeight: PILL_HEIGHT, paddingHorizontal: space.lg },
  top: { alignItems: 'center', left: 0, paddingHorizontal: space.lg, position: 'absolute', right: 0 },
  words: { flex: 1, gap: 2 },
});
