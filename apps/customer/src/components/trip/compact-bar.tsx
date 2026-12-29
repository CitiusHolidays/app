import { space, Text, useAppTheme, useReducedMotion } from '@citius/ui';
import { StyleSheet, View } from 'react-native';
import Animated, { type SharedValue, useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RoundBackButton } from '@/components/round-button';

import { backSolid, barIn, HERO_TOP_GAP } from './hero-size';

interface OverPhoto {
  /** There is a bar to come in: not before the trip is known. */
  bar: boolean;
  onSheet: boolean;
  paper?: false;
  scrollY: SharedValue<number>;
  sheetTop: SharedValue<number>;
  /** How far down the header its words start, 0 until they are laid out. */
  wordsTop: SharedValue<number>;
}
interface OnPaper {
  paper: true;
  scrollY: SharedValue<number>;
  sheetTop: SharedValue<number>;
}

/**
 * The page's one Back, in one place at the top of the screen however far the page has gone up under
 * it. Every page with a `CompactBar` has one, a page whose header is on paper the `paper` kind.
 */
export function PinnedBack(props: OnPaper | OverPhoto) {
  return props.paper ? <BackOnPaper {...props} /> : <BackOverPhoto {...props} />;
}

/** Up to where the bar has room for Back, as the bar comes. */
function useBackPlace(bar: boolean, scrollY: SharedValue<number>, sheetTop: SharedValue<number>) {
  return useAnimatedStyle(() => ({ transform: [{ translateY: bar ? (space.xs - HERO_TOP_GAP) * barIn(scrollY.get(), sheetTop.get()) : 0 }] }));
}

/** The bar's own look all the way: its disc is solid, so what goes up under it does not show through. */
function BackOnPaper({ scrollY, sheetTop }: OnPaper) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const place = useBackPlace(true, scrollY, sheetTop);
  return (
    <Animated.View pointerEvents="box-none" style={[styles.pinned, { left: theme.frame, top: insets.top + HERO_TOP_GAP }, place]} testID="pinned-back">
      <RoundBackButton onPaper />
    </Animated.View>
  );
}

/**
 * Over the photo it is glass; under it anything of the header's words, its disc is solid, as
 * glass would let them show through (Android draws no blur at all). When the compact bar is half in
 * it takes the bar's look, from one frame to the next: there are never two arrows.
 */
function BackOverPhoto({ bar, onSheet, scrollY, sheetTop, wordsTop }: OverPhoto) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const top = insets.top + HERO_TOP_GAP;
  const foot = top + theme.minTarget;
  const place = useBackPlace(bar, scrollY, sheetTop);
  const disc = useAnimatedStyle(() => ({ opacity: backSolid(scrollY.get(), wordsTop.get(), foot) }));
  const onPhoto = useAnimatedStyle(() => ({ opacity: bar && barIn(scrollY.get(), sheetTop.get()) >= 0.5 ? 0 : 1 }));
  const onBar = useAnimatedStyle(() => ({ opacity: barIn(scrollY.get(), sheetTop.get()) >= 0.5 ? 1 : 0 }));
  const turned = bar && onSheet;
  // The look not taken is out of the way of touches and of the screen reader.
  const away = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants', pointerEvents: 'none' } as const;
  return (
    <Animated.View pointerEvents="box-none" style={[styles.pinned, { left: theme.frame, top }, place]} testID="pinned-back">
      <Animated.View {...(turned ? away : { pointerEvents: 'box-none' as const })} style={onPhoto}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: theme.color.navy, borderRadius: theme.minTarget / 2 }, disc]} testID="back-disc" />
        <RoundBackButton />
      </Animated.View>
      {bar ? (
        <Animated.View {...(turned ? { pointerEvents: 'box-none' as const } : away)} style={[StyleSheet.absoluteFill, onBar]}>
          <RoundBackButton onPaper />
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

/**
 * Wayfinding once the photo has scrolled away: a bar of the page's paper, with the destination centred in the serif (Direction A) and room for the way back. It fades in
 * as the sheet reaches the top (scroll-linked on the UI thread, so it tracks the finger and
 * reverses with it). Reduced motion keeps the fade and drops the 6pt drop-in.
 */
export function CompactBar({ onSheet, scrollY, sheetTop, title }: { onSheet: boolean; scrollY: SharedValue<number>; sheetTop: SharedValue<number>; title: string }) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const barStyle = useAnimatedStyle(() => {
    const shown = barIn(scrollY.get(), sheetTop.get());
    return { opacity: shown, transform: [{ translateY: reduced ? 0 : (1 - shown) * -6 }] };
  });
  return (
    <Animated.View
      // Out of the screen reader's way while it is faded out over the photo.
      accessibilityElementsHidden={!onSheet}
      importantForAccessibility={onSheet ? 'auto' : 'no-hide-descendants'}
      pointerEvents={onSheet ? 'box-none' : 'none'}
      style={[
        styles.bar,
        { backgroundColor: theme.color.paper, borderBottomColor: theme.color.line, paddingHorizontal: theme.frame, paddingTop: insets.top + space.xs },
        barStyle,
      ]}
    >
      {/* The page's Back stands here, over the bar (`PinnedBack`). */}
      <View style={{ height: theme.minTarget, width: theme.minTarget }} />
      {/* A long name shrinks before it is cut. */}
      <Text accessibilityRole="header" adjustsFontSizeToFit minimumFontScale={0.7} numberOfLines={1} style={styles.title} variant="section">
        {title}
      </Text>
      {/* As wide as the back button, so the title sits in the middle of the screen. */}
      <View style={{ width: theme.minTarget }} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bar: {
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: space.md,
    left: 0,
    paddingBottom: space.sm,
    position: 'absolute',
    right: 0,
    top: 0,
  },
  // First to a screen reader, and still over the page.
  pinned: { position: 'absolute', zIndex: 1 },
  // Title roles stretch to their parent; in this row that put the name above the back button's middle.
  title: { alignSelf: 'center', flex: 1, textAlign: 'center' },
});
