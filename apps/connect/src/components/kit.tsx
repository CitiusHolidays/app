import { haptic, Icon, motion, PageTitle, RoundButton, space, Spacer, TAB_BAR_CLEARANCE, useAppTheme, usePop } from '@citius/ui';
import { FlashList, type ListRenderItem } from '@shopify/flash-list';
import { type ComponentProps, type ComponentRef, type ReactNode, type Ref, useState } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { Linking, Platform, RefreshControl, type ScrollViewProps, StyleSheet, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import Animated, { LayoutAnimationConfig, type SharedValue, useAnimatedStyle, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { logEvent } from '@/lib/safe-log';

/**
 * Connect's own pieces: the scrolling screens (keyboard-aware, with a virtualized list), the
 * headcount's tick strip, count and seal, and the Call button that opens the phone app. The shared
 * kit (rows, fields, chips, icons, states, placeholders) lives in `@citius/ui`.
 */

/**
 * Room kept between a focused field and the keyboard: a line of helper text and the form's button
 * under it (headcount's "Start new stop", an expense's "Save expense"), so the next tap is in view.
 */
const KEYBOARD_CLEARANCE = 152;

/** Space between the blocks of a screen. */
const SCREEN_GAP = space.lg + 4;

/**
 * How far below the status bar its backdrop fades out: no more than the room above a tab screen's
 * first block (8pt on iOS, 12 on Android), so at rest the backdrop covers only empty ground.
 */
const BACKDROP_FADE = space.sm;

/** A colour with no alpha, for a gradient's clear end (a plain `transparent` greys the fade on Android). */
export function clearOf(colour: string) {
  return /^#[0-9a-f]{6}$/i.test(colour) ? `${colour}00` : 'transparent';
}

/**
 * The ground behind the status bar on the tab screens, which run edge to edge: content scrolling
 * up passes under it, not under the clock and icons. Solid under the status bar, fading out just
 * below it so cards slide under a soft edge, not a line. At rest it covers only empty ground, so
 * it is simply always there: nothing runs per frame, and it works the same over a plain scroll
 * view and a FlashList. The scheme's ground, so it follows dark mode. Stack screens need none:
 * their opaque header covers the status bar.
 */
export function StatusBarBackdrop() {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  if (insets.top === 0) return null;
  const height = insets.top + BACKDROP_FADE;
  return (
    <View importantForAccessibility="no-hide-descendants" pointerEvents="none" style={[styles.backdrop, { height }]} testID="status-bar-backdrop">
      <LinearGradient
        colors={[theme.color.ground, theme.color.ground, clearOf(theme.color.ground)]}
        locations={[0, insets.top / height, 1]}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

/**
 * The scroll surface sliding into place after something above its content changed size in one
 * frame (the island's room, E1): `shift` starts at minus the change and eases to 0, so the content
 * moves on the compositor and lays out once. Clipped to the screen, so the surface never slides
 * over a stack header; the ground shows in the strip it uncovers for a moment at the bottom.
 */
function Shifted({ children, shift }: { children: ReactNode; shift: SharedValue<number> }) {
  const theme = useAppTheme();
  const slide = useAnimatedStyle(() => ({ transform: [{ translateY: shift.get() }] }));
  return (
    <View style={[styles.clip, { backgroundColor: theme.color.ground }]}>
      <Animated.View style={[styles.fill, slide]}>{children}</Animated.View>
    </View>
  );
}

/** A tab screen's scroll view with the status bar's backdrop over it; a stack screen's as it is. */
function WithBackdrop({ children, shift, tabBar }: { children: ReactNode; shift?: SharedValue<number>; tabBar: boolean }) {
  const scroll = shift ? <Shifted shift={shift}>{children}</Shifted> : children;
  if (!tabBar) return scroll;
  // The scroll view stays the first child (or under first children), where the native tabs look for
  // it (tap the tab to scroll to the top).
  return (
    <View style={styles.fill}>
      {scroll}
      <StatusBarBackdrop />
    </View>
  );
}

interface ScreenChrome {
  header?: ReactNode;
  kicker?: string;
  onRefresh?: () => void;
  refreshing?: boolean;
  /** The content's slide as the island's room changes (`useIslandRoom().shift`); Android only. */
  shift?: SharedValue<number>;
  /** False for stack screens without the tab bar underneath. */
  tabBar?: boolean;
  title?: string;
}

/**
 * What every scrolling screen shares, a plain one or a long list: the scroll view's props, the
 * room above and below the content, and the opening (title or custom header).
 */
function useScreenChrome({ header, kicker, onRefresh, refreshing, tabBar = true, title }: ScreenChrome) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const opens = Boolean(title || header);
  // iOS tab screens let the system inset the content for the status bar ('automatic');
  // Android tab screens and header-less stack screens make room for it themselves.
  const top = !tabBar && opens ? insets.top + space.lg : tabBar && Platform.OS !== 'ios' ? insets.top + space.md : space.sm;
  const scroll = {
    contentContainerStyle: { paddingHorizontal: theme.frame },
    contentInsetAdjustmentBehavior: tabBar ? 'automatic' : 'never',
    // Dragging the page pulls the keyboard down with the finger (iOS); Android closes it on drag.
    keyboardDismissMode: Platform.OS === 'ios' ? 'interactive' : 'on-drag',
    keyboardShouldPersistTaps: 'handled',
    refreshControl: onRefresh ? (
      <RefreshControl
        // The spinner in the scheme's colours: Android draws it on a disc that is white by default.
        colors={[theme.color.primary]}
        onRefresh={() => {
          // A light tap as the pull commits, on the same frame the spinner starts.
          haptic('pull');
          onRefresh();
        }}
        progressBackgroundColor={theme.color.card}
        refreshing={Boolean(refreshing)}
        tintColor={theme.color.muted}
      />
    ) : undefined,
    style: { backgroundColor: theme.color.ground },
  } satisfies ScrollViewProps;
  return {
    bottom: insets.bottom + (tabBar ? TAB_BAR_CLEARANCE : space.xxl),
    opening: header ?? (title ? <PageTitle kicker={kicker} title={title} /> : null),
    scroll,
    top,
  };
}

/**
 * A scrolling screen on the stone ground. A titled screen opens with an optional mono kicker
 * (date line, Job Card code) over a serif title; `header` replaces both for custom openings.
 */
export function Screen({
  children,
  header,
  kicker,
  onRefresh,
  refreshing,
  shift,
  tabBar = true,
  title,
  ...rest
}: ScrollViewProps & ScreenChrome & { children: ReactNode }) {
  const { bottom, opening, scroll, top } = useScreenChrome({ header, kicker, onRefresh, refreshing, tabBar, title });
  // Keyboard-aware: a focused field (headcount's next stop, an expense's description) scrolls clear
  // of the keyboard with room for the row under it, in step with the keyboard itself.
  return (
    <WithBackdrop shift={shift} tabBar={tabBar}>
      <KeyboardAwareScrollView bottomOffset={KEYBOARD_CLEARANCE} {...scroll} {...rest}>
        <Spacer height={top} />
        {/* Whatever is on screen as it opens shows at once; blocks that arrive later (an <Arrive>
            replacing a placeholder) fade in. */}
        <LayoutAnimationConfig skipEntering>
          <View style={{ gap: SCREEN_GAP }}>
            {opening}
            {children}
          </View>
        </LayoutAnimationConfig>
        <Spacer height={bottom} />
      </KeyboardAwareScrollView>
    </WithBackdrop>
  );
}

/** The keyboard-aware scroll view, as the scroll component of a list. */
function KeyboardListScroll(props: ScrollViewProps & { ref?: Ref<ComponentRef<typeof KeyboardAwareScrollView>> }) {
  return <KeyboardAwareScrollView bottomOffset={KEYBOARD_CLEARANCE} {...props} />;
}

/**
 * A `Screen` whose long list is virtualized: only the rows near the screen are mounted, and rows
 * scrolled away are recycled for the ones coming in. It looks and scrolls exactly like `Screen`:
 * `children` are the blocks above the list and `footer` the blocks below it, laid out with the
 * screen's gap; the list's own items set their spacing (see `ListCardCell`).
 */
export function ScreenList<T>({
  children,
  data,
  footer,
  getItemType,
  header,
  keyExtractor,
  kicker,
  onRefresh,
  refreshing,
  renderItem,
  shift,
  tabBar = true,
  title,
}: ScreenChrome & {
  children?: ReactNode;
  data: readonly T[];
  footer?: ReactNode;
  getItemType?: (item: T) => string;
  keyExtractor: (item: T) => string;
  renderItem: ListRenderItem<T>;
}) {
  const { bottom, opening, scroll, top } = useScreenChrome({ header, kicker, onRefresh, refreshing, tabBar, title });
  return (
    <WithBackdrop shift={shift} tabBar={tabBar}>
      <FlashList
        {...scroll}
        ListFooterComponent={
          <>
            {footer ? (
              <LayoutAnimationConfig skipEntering>
                <View style={{ gap: SCREEN_GAP, paddingTop: SCREEN_GAP }}>{footer}</View>
              </LayoutAnimationConfig>
            ) : null}
            <Spacer height={bottom} />
          </>
        }
        ListHeaderComponent={
          <>
            <Spacer height={top} />
            <LayoutAnimationConfig skipEntering>
              <View style={{ gap: SCREEN_GAP, paddingBottom: data.length > 0 ? SCREEN_GAP : 0 }}>
                {opening}
                {children}
              </View>
            </LayoutAnimationConfig>
          </>
        }
        data={data}
        getItemType={getItemType}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        renderScrollComponent={KeyboardListScroll}
      />
    </WithBackdrop>
  );
}

/** A round 44pt call button with a phone glyph; it opens the phone app. */
export function CallButton({ name, phone }: { name: string; phone: string }) {
  return (
    <RoundButton
      accessibilityHint="Opens the phone app"
      accessibilityLabel={`Call ${name}`}
      hitSlop={4}
      icon={{ ios: 'phone.fill', md: 'call' }}
      iconSize={17}
      onPress={() =>
        void Linking.openURL(`tel:${phone.replace(/[^\d+]/g, '')}`).catch((error: unknown) => logEvent('call.open-failed', error))
      }
    />
  );
}

/** The longest the everyone-here sweep across the tick strip may take, first tick to last. */
const TICK_SWEEP_MS = 240;

/**
 * One tick per traveller: filled Citius blue when marked here, stone when not. Reads as one
 * figure to VoiceOver ("9 of 14 marked here").
 */
export function TickStrip({ marked, total }: { marked: number; total: number }) {
  const theme = useAppTheme();
  const reduced = useReducedMotion();
  const shown = Math.min(total, 60);
  const filled = total > shown ? Math.round((marked / total) * shown) : marked;
  // Everyone here: the strip turns green in one quick sweep, the one moment of colour change on the
  // count. The whole sweep stays within TICK_SWEEP_MS however many ticks there are; reduced motion
  // turns them all at once.
  const complete = total > 0 && marked >= total;
  const step = complete && !reduced && shown > 1 ? TICK_SWEEP_MS / (shown - 1) : 0;
  return (
    <View
      accessibilityLabel={`${marked} of ${total} marked here`}
      accessible
      style={{ flexDirection: 'row', gap: shown > 30 ? 2 : 5, height: 24 }}
    >
      {Array.from({ length: shown }, (_, index) => (
        // A Reanimated view runs the colour change as a CSS transition on the UI thread.
        <Animated.View
          key={index}
          style={{
            backgroundColor: index < filled ? (complete ? theme.color.success : theme.color.accent) : theme.color.tickOff,
            borderRadius: 2,
            flex: 1,
            transitionDelay: Math.round(index * step),
            transitionDuration: motion.stateChange,
            transitionProperty: 'backgroundColor',
          }}
        />
      ))}
    </View>
  );
}

/** The seal's mark: a green check on its soft disc. */
function SealMark({ style }: { style?: ComponentProps<typeof Animated.View>['style'] }) {
  const theme = useAppTheme();
  return (
    <Animated.View importantForAccessibility="no-hide-descendants" style={[styles.seal, { backgroundColor: theme.color.successSoft }, style]} testID="everyone-seal">
      <Icon color={theme.color.success} ios="checkmark" md="check" size={16} />
    </Animated.View>
  );
}

/**
 * The seal arriving with the tap that completed the count (CH1, I8): it pops from 0.85 with a
 * slight overshoot over 500 ms (`usePop`, `easePop`), from the frame it mounts. Reduced motion: a
 * 150 ms fade, no scale.
 */
function PoppingSeal() {
  const reduced = useReducedMotion();
  const pop = usePop(0, reduced ? motion.quick : motion.emphasis);
  return <SealMark style={pop} />;
}

/**
 * The everyone-here seal beside "All", the lead of the stop's one moment. Opening a screen where
 * everyone is already marked shows it still, so it only ever celebrates the tap that completed the
 * count; unmarking someone and marking them again celebrates again.
 */
export function EveryoneSeal({ shown }: { shown: boolean }) {
  const [still, setStill] = useState(shown);
  if (still && !shown) setStill(false);
  if (!shown) return null;
  return still ? <SealMark /> : <PoppingSeal />;
}

const styles = StyleSheet.create({
  backdrop: { left: 0, position: 'absolute', right: 0, top: 0 },
  clip: { flex: 1, overflow: 'hidden' },
  fill: { flex: 1 },
  seal: { alignItems: 'center', alignSelf: 'center', borderRadius: 16, height: 32, justifyContent: 'center', width: 32 },
});
