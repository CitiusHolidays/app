import { Icon, motion, space, Text, useAppTheme } from '@citius/ui';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeOut, LinearTransition, useReducedMotion, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useOutbox } from '@/features/expenses/outbox-context';
import { useStaffSession } from '@/features/gate/session';
import { canReachServer } from '@/features/gate/reach';
import { type FakeOf, useFake, useVariant } from '@/features/specimens/variants';
import { useTrips } from '@/features/trips/trips-context';
import { useDockedHeight } from '@/lib/bottom-chrome';
import { APP_LOCALE, CLOCK_OPTIONS } from '@/lib/dates';
import { EASE_OUT } from '@/lib/motion';

import { type FieldStatus, fieldStatus, type IslandState, islandState, orbState } from './field-status';
import { useFieldSync } from './field-sync-context';

/**
 * Where the phone stands with the office, as floating status (Phase 3 specimens):
 * - the island (board pick 05), a dark capsule at the top that grows into a card for a receipt's
 *   steps, stays a pill for a send under way, and shrinks to "Synced" before it goes;
 * - the orb pill (pick 06), a dark capsule at the bottom with a turning orb while connecting and a
 *   still one offline.
 * Take A uses both, each for its own job; take B puts everything in the orb pill.
 */

const CLOCK = new Intl.DateTimeFormat(APP_LOCALE, CLOCK_OPTIONS);
/** How long "Synced" stays after a send lands. */
const SYNCED_MS = 2400;
const MORPH = LinearTransition.duration(280).easing(Easing.bezier(...motion.easeInOut));
/** The island arrives from a slightly smaller capsule, fading in: never from nothing. */
const ISLAND_IN = () => {
  'worklet';
  return {
    animations: {
      opacity: withTiming(1, { duration: 200, easing: EASE_OUT }),
      transform: [{ scale: withTiming(1, { duration: 260, easing: EASE_OUT }) }],
    },
    initialValues: { opacity: 0, transform: [{ scale: 0.92 }] },
  };
};
const CONTENT_IN = FadeIn.duration(160).delay(80);
const CONTENT_OUT = FadeOut.duration(100);
const ISLAND_OUT = FadeOut.duration(160);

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
              animationDuration: 1200,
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

/** Take A's island, at the top of the screen. */
function Island({ island, top }: { island: IslandState | null; top: number }) {
  const theme = useAppTheme();
  const reduced = useReducedMotion();
  if (!island) return null;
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
      <View accessibilityLabel={island.kind === 'synced' ? `Synced ${CLOCK.format(island.at)}` : island.label} accessibilityLiveRegion="polite" accessible>
        {capsule}
      </View>
    </View>
  );
}

/** What the orb pill says: the connection, or in take B whatever the island would have said. */
function pillContent(orb: ReturnType<typeof orbState>, island: IslandState | null, all: boolean) {
  if (orb) return { glyph: orb.kind, label: orb.label };
  if (!all || !island) return null;
  switch (island.kind) {
    case 'upload':
      return { glyph: 'busy' as const, label: `${island.label} · ${Math.min(island.step + 1, island.steps)}/${island.steps}` };
    case 'sending':
      return { glyph: 'busy' as const, label: island.label };
    case 'synced':
      return { glyph: 'synced' as const, label: `Synced ${CLOCK.format(island.at)}` };
  }
}

/** The orb pill's height; screens leave this much room under their last block. */
export const PILL_HEIGHT = 44;

/** The orb pill, docked at the bottom. */
function OrbPill({ bottom, content }: { bottom: number; content: NonNullable<ReturnType<typeof pillContent>> }) {
  const theme = useAppTheme();
  useDockedHeight(PILL_HEIGHT + space.sm, true);
  const pill = (
    <Animated.View
      entering={FadeIn.duration(200)}
      exiting={FadeOut.duration(150)}
      layout={MORPH}
      style={[styles.pill, { backgroundColor: theme.color.dark, borderColor: theme.color.darkEdge, borderRadius: theme.radius.chip, boxShadow: `0 6px 18px ${theme.color.lift}` }]}
    >
      {content.glyph === 'synced' ? (
        <Icon color={theme.color.onDarkSuccess} ios="checkmark.circle.fill" md="check_circle" size={18} />
      ) : (
        <Orb kind={content.glyph} />
      )}
      <Text numberOfLines={1} tone="onDark" variant="label">
        {content.label}
      </Text>
    </Animated.View>
  );
  return (
    <View pointerEvents="box-none" style={[styles.bottom, { bottom }]}>
      <View accessibilityLabel={content.label} accessibilityLiveRegion="polite" accessible>
        {pill}
      </View>
    </View>
  );
}

/**
 * The status surfaces over one screen. `top` is where the island hangs; `bottom` is where the orb
 * pill docks. With `orbHosted` the tab accessory already shows the connection, so the pill only
 * carries what take B moves into it.
 */
export function StatusLayer({ bottom, orbHosted = false, top }: { bottom: number; orbHosted?: boolean; top: number }) {
  const variant = useVariant('status');
  const { faked, island: raw, orb } = useFieldStatus();
  const transient = useTransientSynced(raw);
  const island = faked ? raw : transient;
  const all = variant === 'B';
  const content = pillContent(orbHosted ? null : orb, island, all);
  return (
    <>
      {all ? null : <Island island={island} top={top} />}
      {content ? <OrbPill bottom={bottom} content={content} /> : null}
    </>
  );
}

/** The top of a tab screen's content, under the status bar, for the island. */
export function useIslandTop(tabs: boolean) {
  const insets = useSafeAreaInsets();
  return tabs ? insets.top + space.xs : space.sm;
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
