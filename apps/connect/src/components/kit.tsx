import { EASE_OUT, haptic, Icon, motion, PageTitle, RoundButton, space, Spacer, TAB_BAR_CLEARANCE, useAppTheme, usePop, useReducedMotion, useReducedTransparency } from '@citius/ui';
import { FlashList, type FlashListRef, type ListRenderItem } from '@shopify/flash-list';
import { type ComponentProps, type ComponentRef, type ReactNode, type Ref, useEffect, useState } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { Linking, Platform, RefreshControl, type ScrollViewProps, StyleSheet, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import Animated, { LayoutAnimationConfig, type SharedValue, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { clearOf } from '@/lib/clear';
import { round } from '@/lib/round';
import { logEvent } from '@/lib/safe-log';
import { guessBarTop } from '@/features/trips/accessory-metrics';
import { useToastRoom } from '@/lib/toast';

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
export const SCREEN_GAP = space.lg + 4;

/**
 * How far below the status bar its backdrop fades out: no more than the room above a tab screen's
 * first block (8pt on iOS, 12 on Android), so at rest the backdrop covers only empty ground.
 */
const BACKDROP_FADE = space.sm;

/**
 * The ground behind the status bar on the tab screens, which run edge to edge: content scrolling
 * up passes under it, not under the clock and icons. Solid under the status bar, fading out just
 * below it so cards slide under a soft edge, not a line. At rest it covers only empty ground, so
 * it is simply always there: nothing runs per frame, and it works the same over a plain scroll
 * view and a FlashList. The scheme's ground, so it follows dark mode. Stack screens need none:
 * their opaque header covers the status bar. Under Reduce Transparency (A1) it is solid ground
 * with no fading edge.
 */
export function StatusBarBackdrop() {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const solid = useReducedTransparency();
  if (insets.top === 0) return null;
  const height = insets.top + BACKDROP_FADE;
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[styles.backdrop, { height }, solid ? { backgroundColor: theme.color.paper } : null]}
      testID="status-bar-backdrop"
    >
      {solid ? null : (
        <LinearGradient
          colors={[theme.color.paper, theme.color.paper, clearOf(theme.color.paper)]}
          locations={[0, insets.top / height, 1]}
          style={StyleSheet.absoluteFill}
        />
      )}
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
    <View style={[styles.clip, { backgroundColor: theme.color.paper }]}>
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
  /** The content's slide as the island's room changes (`useIslandRoom().shift`). */
  shift?: SharedValue<number>;
  /** False for stack screens without the tab bar underneath. */
  tabBar?: boolean;
  title?: string;
}

/**
 * What every scrolling screen shares, a plain one or a long list: the scroll view's props, the
 * room above and below the content, and the opening (title or custom header).
 */
interface DockRoom {
  /**
   * Room past the content's end for what floats over the screen's bottom (the tab accessory, the
   * orb pill), so the last block scrolls clear of it. It eases shut with the rest of the room.
   */
  dockRoom?: number;
}

/** Room above a tab screen's first block, in its scrolling content (iOS adds the status bar's by itself). */
export function useTabScreenTop() {
  const insets = useSafeAreaInsets();
  return Platform.OS === 'ios' ? space.sm : insets.top + space.md;
}

function useScreenChrome({ dockRoom = 0, header, kicker, onRefresh, refreshing, tabBar = true, title }: ScreenChrome & DockRoom) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const toastRoom = useToastRoom();
  const opens = Boolean(title || header);
  // iOS tab screens let the system inset the content for the status bar ('automatic');
  // Android tab screens and header-less stack screens make room for it themselves.
  const underTabs = useTabScreenTop();
  const top = tabBar ? underTabs : opens ? insets.top + space.lg : space.sm;
  const scroll = {
    contentContainerStyle: { paddingHorizontal: theme.frame },
    contentInsetAdjustmentBehavior: tabBar ? 'automatic' : 'never',
    // Dragging the page pulls the keyboard down with the finger (iOS); Android closes it on drag.
    keyboardDismissMode: Platform.OS === 'ios' ? 'interactive' : 'on-drag',
    keyboardShouldPersistTaps: 'handled',
    refreshControl: onRefresh ? (
      <RefreshControl
        // The spinner in the scheme's colours: Android draws it on a disc that is white by default.
        colors={[theme.color.link]}
        onRefresh={() => {
          // A light tap as the pull commits, on the same frame the spinner starts.
          haptic('pull');
          onRefresh();
        }}
        progressBackgroundColor={theme.color.raised}
        refreshing={Boolean(refreshing)}
        tintColor={theme.color.quiet}
      />
    ) : undefined,
    style: { backgroundColor: theme.color.paper },
  } satisfies ScrollViewProps;
  // iOS tab screens: the system insets the content for the tab bar and its native accessory
  // ('automatic'), so the content already ends where the bar starts; below it there is a gap, and
  // while a toast shows, room up to the toast's top (which `toastRoom` gives from the screen's
  // bottom edge, so the bar is taken off). The bar is at least its pre-26 height over the home
  // indicator on every iPhone, so the room is never short. Elsewhere the screen keeps the room
  // itself: clear of the tab bar (or the home indicator), and while a toast shows, clear of it.
  const bottom =
    tabBar && Platform.OS === 'ios'
      ? Math.max(space.lg + dockRoom, toastRoom - guessBarTop('ios', insets.bottom))
      : Math.max(insets.bottom + (tabBar ? TAB_BAR_CLEARANCE : space.xxl) + dockRoom, toastRoom);
  return {
    bottom,
    opening: header ?? (title ? <PageTitle kicker={kicker} title={title} /> : null),
    scroll,
    top,
  };
}

/** The bottom room closing as a toast leaves: with the toast's exit (200 ms, ease-out). */
const ROOM_CLOSE = { duration: motion.toastOut, easing: EASE_OUT };

/**
 * The room below a screen's content. It grows at once (a toast arriving needs it straight away, and
 * growing below the content moves nothing on screen), and shrinks with the toast's exit: scrolled
 * to the end, the content then glides down into the room it gives back instead of jumping. It has
 * no children, so animating its height lays out only itself.
 */
function BottomRoom({ height }: { height: number }) {
  const size = useSharedValue(height);
  useEffect(() => {
    size.set(height < size.get() ? withTiming(height, ROOM_CLOSE) : height);
  }, [height, size]);
  const style = useAnimatedStyle(() => ({ height: size.get() }));
  return <Animated.View importantForAccessibility="no-hide-descendants" pointerEvents="none" style={style} testID="bottom-room" />;
}

/** A `Screen`'s scroll view, for a screen that scrolls a block into view (`useBringIntoView`). */
export type ScreenScroll = ComponentRef<typeof KeyboardAwareScrollView>;

/**
 * A scrolling screen on the page's paper. A titled screen opens with a serif title over an optional
 * quiet line (date line, Job Card code); `header` replaces both for custom openings.
 * `ref` reaches the scroll view.
 */
export function Screen({
  children,
  dockRoom,
  header,
  kicker,
  onRefresh,
  ref,
  refreshing,
  shift,
  tabBar = true,
  title,
  ...rest
}: ScrollViewProps & ScreenChrome & DockRoom & { children: ReactNode; ref?: Ref<ScreenScroll> }) {
  const { bottom, opening, scroll, top } = useScreenChrome({ dockRoom, header, kicker, onRefresh, refreshing, tabBar, title });
  // Keyboard-aware: a focused field (headcount's next stop, an expense's description) scrolls clear
  // of the keyboard with room for the row under it, in step with the keyboard itself.
  return (
    <WithBackdrop shift={shift} tabBar={tabBar}>
      <KeyboardAwareScrollView bottomOffset={KEYBOARD_CLEARANCE} ref={ref} {...scroll} {...rest}>
        <Spacer height={top} />
        {/* Whatever is on screen as it opens shows at once; blocks that arrive later (an <Arrive>
            replacing a placeholder) fade in. */}
        <LayoutAnimationConfig skipEntering>
          <View style={{ gap: SCREEN_GAP }}>
            {opening}
            {children}
          </View>
        </LayoutAnimationConfig>
        <BottomRoom height={bottom} />
      </KeyboardAwareScrollView>
    </WithBackdrop>
  );
}

/** The keyboard-aware scroll view, as the scroll component of a list. */
function KeyboardListScroll(props: ScrollViewProps & { ref?: Ref<ScreenScroll> }) {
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
  ref,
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
  /** Reaches the list (its measured layout). */
  ref?: Ref<FlashListRef<T>>;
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
            <BottomRoom height={bottom} />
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
        ref={ref}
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
  seal: { ...round(32), alignItems: 'center', alignSelf: 'center', justifyContent: 'center' },
});
