import { CSS_EASE_OUT, EASE_OUT, Icon, MORPH, motion, space, Text, useAppTheme } from '@citius/ui';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { type LayoutChangeEvent, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  type CSSTransitionProperties,
  FadeIn,
  FadeOut,
  ReduceMotion,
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
import { COMPACT_HEIGHT, compactRoom, islandIn, placeRoom, ROOM_GAP, type RoomValues } from './island-motion';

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
/** One corner for the compact capsule and the upload card, so the morph has no radius to jump (I11). */
const ISLAND_RADIUS = 22;
/** The island leaving mirrors its arrival: it fades and shrinks to 0.96 into the top centre, quicker. */
const OUT_TIMING = { duration: motion.stateChange, easing: EASE_OUT };
const ISLAND_OUT = () => {
  'worklet';
  return {
    animations: {
      opacity: withTiming(0, OUT_TIMING),
      transform: [{ scale: withTiming(motion.scale.surface, OUT_TIMING) }],
    },
    initialValues: { opacity: 1, transform: [{ scale: 1 }] },
  };
};
const ISLAND_OUT_REDUCED = FadeOut.duration(motion.exit).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);

/**
 * A state's content inside the morph (CH2): the old leaves at once (100 ms), the new fades in from
 * 80 ms into the 280 ms morph, so it lands before the capsule settles. Opacity only, so reduced
 * motion keeps the crossfade (and drops the morph).
 */
const CONTENT_AFTER = 80;
const CONTENT_IN = FadeIn.duration(motion.stateChange).delay(CONTENT_AFTER).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);

const CONTENT_OUT = FadeOut.duration(motion.swapOut).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);
/** The orb pill arriving and leaving: opacity only, so the same under reduced motion. */
const PILL_IN = FadeIn.duration(motion.contentInsert).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);
/**
 * The connection dropping mid-upload: the island and the pill would change together, two status
 * surfaces moving at once. The pill waits out the island's arrival (RV6). Only its entrance waits;
 * a close never does.
 */
const PILL_IN_AFTER_ISLAND = FadeIn.duration(motion.contentInsert).delay(motion.surfaceIn).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);
const PILL_OUT = FadeOut.duration(motion.exit).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);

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
              animationDuration: motion.spin,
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

/** A step's dot and link fading to their new colour: Reanimated CSS transition, on the UI thread. */
const COLOR_FADE: CSSTransitionProperties = {
  transitionDuration: motion.quick,
  transitionProperty: ['backgroundColor', 'borderColor'],
  transitionTimingFunction: CSS_EASE_OUT,
};

/**
 * A receipt's four steps on the dark layer: done filled, the current one ringed, the rest dim. As
 * a step lands its dot and link fade to their new colour (150 ms, I12) rather than snap; colour,
 * so reduced motion keeps it.
 */
function StepDots({ step, steps }: { step: number; steps: number }) {
  const theme = useAppTheme();
  return (
    <View style={styles.dots}>
      {Array.from({ length: steps }, (_, index) => (
        <View key={index} style={styles.dotPair}>
          {index > 0 ? (
            <Animated.View style={[styles.link, COLOR_FADE, { backgroundColor: index <= step ? theme.color.onDarkSuccess : theme.color.onDarkTrack }]} />
          ) : null}
          <Animated.View
            style={[
              styles.dot,
              COLOR_FADE,
              index < step
                ? { backgroundColor: theme.color.onDarkSuccess, borderColor: theme.color.onDarkSuccess }
                : { backgroundColor: 'transparent', borderColor: index === step ? theme.color.onDarkAccent : theme.color.onDarkTrack },
            ]}
          />
        </View>
      ))}
    </View>
  );
}

/**
 * The island's content for one state; each state crossfades as the capsule morphs around it. The
 * compact capsule keeps its words to one line, as the orb pill does, so at any text size it is the
 * height a kept room holds for it (`compactRoom`); the full words stay its accessibility label.
 */
function IslandContent({ island }: { island: IslandState }) {
  const theme = useAppTheme();
  switch (island.kind) {
    case 'synced':
      return (
        <View style={styles.compact}>
          <Icon color={theme.color.onDarkSuccess} ios="checkmark.circle.fill" md="check_circle" size={16} />
          <Text numberOfLines={1} style={styles.shrink} tabular tone="onDark" variant="label">
            Synced {CLOCK.format(island.at)}
          </Text>
        </View>
      );
    case 'sending':
      return (
        <View style={styles.compact}>
          <Orb kind="busy" size={14} />
          <Text numberOfLines={1} style={styles.shrink} tone="onDark" variant="label">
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
  const roomHeight = room?.height;
  const roomKept = room?.kept ?? false;
  const roomShift = room?.shift;
  // The entrance opens the room itself, from the capsule's size, in the frame it starts (see `islandIn`).
  const entering = useMemo(
    () => islandIn(roomHeight && roomShift ? { height: roomHeight, kept: roomKept, shift: roomShift } : undefined, reduced),
    [reduced, roomHeight, roomKept, roomShift]
  );
  useEffect(() => {
    if (gone && place) place(0);
  }, [gone, place]);
  if (!island) return null;
  // Later changes of size (compact to upload and back) reach the room from layout.
  const measure = place ? (event: LayoutChangeEvent) => place(event.nativeEvent.layout.height + ROOM_GAP) : undefined;
  return (
    <View pointerEvents="box-none" style={[styles.top, { top }]}>
      {/* The lane spans the width and centres the capsule, so it never moves: the morph's
          LinearTransition then carries the capsule's left edge and width together (CH2), rather
          than the capsule jumping to its new centre and spilling past the right edge as it shrinks. */}
      <View onLayout={measure} pointerEvents="box-none" style={styles.lane}>
        <Animated.View
          accessibilityLabel={island.kind === 'synced' ? `Synced ${CLOCK.format(island.at)}` : island.label}
          accessibilityLiveRegion="polite"
          accessible
          entering={entering}
          exiting={reduced ? ISLAND_OUT_REDUCED : ISLAND_OUT}
          layout={reduced ? undefined : MORPH}
          style={[styles.island, { backgroundColor: theme.color.dark, borderColor: theme.color.darkEdge }]}
        >
          <Animated.View entering={CONTENT_IN} exiting={CONTENT_OUT} key={island.kind}>
            <IslandContent island={island} />
          </Animated.View>
        </Animated.View>
      </View>
    </View>
  );
}

/** The orb pill's height; screens leave this much room under their last block. */
export const PILL_HEIGHT = 44;

/** The orb pill, docked at the bottom. */
function OrbPill({ afterIsland, bottom, orb }: { afterIsland: boolean; bottom: number; orb: NonNullable<ReturnType<typeof orbState>> }) {
  const theme = useAppTheme();
  // Reduced motion: the pill only fades; its size snaps as the words change (R7).
  const reduced = useReducedMotion();
  useDockedHeight(PILL_HEIGHT + space.sm, true);
  return (
    <View pointerEvents="box-none" style={[styles.bottom, { bottom }]}>
      {/* A lane that never moves, so a change of words morphs both edges of the pill (as the island's). */}
      <View pointerEvents="box-none" style={styles.lane}>
        <Animated.View
          accessibilityLabel={orb.label}
          accessibilityLiveRegion="polite"
          accessible
          entering={afterIsland ? PILL_IN_AFTER_ISLAND : PILL_IN}
          exiting={PILL_OUT}
          layout={reduced ? undefined : MORPH}
          style={[styles.pill, { backgroundColor: theme.color.dark, borderColor: theme.color.darkEdge, borderRadius: theme.radius.chip, boxShadow: `0 6px 18px ${theme.color.lift}` }]}
        >
          <Orb kind={orb.kind} />
          <Text numberOfLines={1} style={styles.shrink} tone="onDark" variant="label">
            {orb.label}
          </Text>
        </Animated.View>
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
  const afterIsland = useUploadJustShown(island);
  return (
    <>
      <Island island={island} room={room} top={top} />
      {pill ? <OrbPill afterIsland={afterIsland} bottom={bottom} orb={pill} /> : null}
    </>
  );
}

/**
 * Whether the island is in its upload card, or has just left it: the connection dropping mid-send
 * takes the island away in the same change that brings the orb pill, so the pill waits (RV6).
 */
function useUploadJustShown(island: IslandState | null) {
  const kind = island?.kind ?? null;
  const [last, setLast] = useState({ kind, left: null as IslandState['kind'] | null });
  if (last.kind !== kind) setLast({ kind, left: last.kind });
  return kind === 'upload' || last.left === 'upload';
}

/**
 * Where the island hangs: where a tab screen's content starts (as `Screen` lays it out), since the
 * content makes room for it there. iOS insets the scroll content by the status bar itself and adds
 * `space.sm`; Android pads it by the status bar and `space.md`.
 */
export function useIslandTop(tabs: boolean) {
  const insets = useSafeAreaInsets();
  if (!tabs) return space.sm;
  return insets.top + (Platform.OS === 'ios' ? space.sm : space.md);
}

/** The room the island takes at the top of a screen's content, from `useIslandRoom`. */
export interface IslandRoomState extends RoomValues {
  /** The spacer's height: 0 while the island is away (unless kept). It jumps once per change, never timed. */
  height: SharedValue<number>;
  /** The island reports the room it needs here (its height and the gap under it), 0 as it goes. */
  place: (height: number) => void;
  /** The content's slide for `Screen` and `ScreenList`. */
  shift: SharedValue<number>;
}

/**
 * The island's room, kept by the screen. The island takes room at the top of the content on both
 * platforms, the way a Material banner does (R3): the screen's first block moves down while it
 * shows and back up as it goes, so it never covers the trip card's date line.
 *
 * With `kept`, the room is there from the first frame, the compact island's size, and stays while
 * the island is away: for a screen tapped fast while marks sync (headcount), where content moving
 * under the finger turns the next tap into a mark on the wrong row. It grows only if a taller
 * island arrives (a receipt's upload card) or the reader makes text larger, and then stays at that size. Its height changes once per change (no height animation:
 * that would lay out the whole screen every frame), and the content under it slides there as a
 * FLIP (E1): the slide jumps to minus the change, so the content shows where it was, then eases to
 * 0 with the capsule's morph. A change mid-slide starts from where the content is. Reduced motion:
 * the room changes at once, with no slide.
 *
 * The height and the slide are written together on the UI thread, so they reach the screen in the
 * same frame. Set from React instead, the new height landed a frame or two before the slide and the
 * content jumped to its end place and back as the island left.
 */
export function useIslandRoom({ kept = false }: { kept?: boolean } = {}): IslandRoomState {
  const { fontScale } = useWindowDimensions();
  const compact = compactRoom(fontScale);
  const height = useSharedValue(kept ? compact : 0);
  const shift = useSharedValue(0);
  const reduced = useReducedMotion();
  // A kept room follows the reader's text size up (changed in Settings while the screen is open),
  // at once and with no slide: the whole screen is laid out again at the new size anyway.
  useEffect(() => {
    if (!kept) return;
    scheduleOnUI(() => {
      'worklet';
      if (height.get() < compact) height.set(compact);
    });
  }, [compact, height, kept]);
  const place = useCallback(
    (next: number) => {
      scheduleOnUI(() => {
        'worklet';
        placeRoom({ height, kept, shift }, next, reduced);
      });
    },
    [height, kept, reduced, shift]
  );
  return { height, kept, place, shift };
}

/** The island's room, above a screen's first block. */
export function IslandRoom({ room }: { room: IslandRoomState }) {
  // The height jumps to each new room in one frame (see `useIslandRoom`); it is never timed.
  const style = useAnimatedStyle(() => ({ height: room.height.get() }));
  return <Animated.View importantForAccessibility="no-hide-descendants" style={style} testID="island-room" />;
}

const styles = StyleSheet.create({
  bottom: { alignItems: 'center', left: 0, paddingHorizontal: space.lg, position: 'absolute', right: 0 },
  compact: { alignItems: 'center', flexDirection: 'row', gap: space.sm, minHeight: COMPACT_HEIGHT, paddingHorizontal: space.lg },
  dot: { borderRadius: 5, borderWidth: 1.5, height: 10, width: 10 },
  dotPair: { alignItems: 'center', flexDirection: 'row' },
  dots: { alignItems: 'center', flexDirection: 'row' },
  expanded: { alignItems: 'center', flexDirection: 'row', gap: space.md, minHeight: 60, minWidth: 300, paddingHorizontal: space.lg },
  lane: { alignItems: 'center', alignSelf: 'stretch' },
  island: { borderRadius: ISLAND_RADIUS, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden', transformOrigin: 'top' },
  link: { height: 1.5, width: 10 },
  pill: { alignItems: 'center', borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: space.sm, maxWidth: 340, minHeight: PILL_HEIGHT, paddingHorizontal: space.lg },
  // A label that outgrows the capsule's lane shrinks to it and ends in "…", rather than running
  // past the capsule's edge, which clips it mid-letter.
  shrink: { flexShrink: 1 },
  top: { alignItems: 'center', left: 0, paddingHorizontal: space.lg, position: 'absolute', right: 0 },
  words: { flex: 1, gap: 2 },
});
