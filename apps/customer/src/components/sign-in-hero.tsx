import { EASE_OUT, Icon, motion, space, Text, useAppTheme, useReducedMotion } from '@citius/ui';
import { Image } from 'expo-image';
import { useEffect } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { verticalGradient } from '@/components/gradient';
import { useLaunchPainted, useLaunchShown } from '@/components/launch-curtain';
import { useLaunchEntrance } from '@/components/launch-entrance';
import { TextScrim } from '@/components/text-scrim';
import { useI18n } from '@/i18n/i18n';
import { type Artwork, HALLSTATT, SHEET_OVERLAP, SIGN_IN_ARTWORK } from '@/features/auth/sign-in-artwork';

/** One artwork per launch, as the website picks one per visit. */
const artwork: Artwork = SIGN_IN_ARTWORK[Math.floor(Math.random() * SIGN_IN_ARTWORK.length)] ?? HALLSTATT;
const planes = require('../../assets/images/splash-icon.png');

/** The photograph's slow settle: it starts this much larger and eases to rest once (decoration). */
const DRIFT_SCALE = 1.06;
const DRIFT_MS = 9000;

/**
 * The sign-in's header, after the website's sign-in and the owner's "Places" reference: a
 * destination fills the top of the screen edge to edge, with the planes, the serif title and the
 * place's name on its darkened foot.
 */
export function SignInHero({ intro }: { intro: string }) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { t } = useI18n();
  const reduced = useReducedMotion();
  const shown = useLaunchShown();
  const painted = useLaunchPainted();
  // CH3, from the moment the launch screen leaves (the photograph is already drawn under it, F14):
  // the drift starts, and the title leads in, 12 pt over 250 ms; the sheet follows 40 ms behind.
  // Reduced motion: no drift, and the title fades in over 150 ms.
  const drift = useSharedValue(reduced ? 1 : DRIFT_SCALE);
  useEffect(() => {
    if (reduced || !shown) return;
    drift.set(withTiming(1, { duration: DRIFT_MS, easing: EASE_OUT }));
  }, [drift, reduced, shown]);
  const driftStyle = useAnimatedStyle(() => ({ transform: [{ scale: drift.get() }] }));
  const titleStyle = useLaunchEntrance(0, motion.distance.medium);
  const onPhoto = { color: theme.color.onPhotoMuted };
  const heroHeight = Math.min(Math.max(height * 0.56, 400), 600);

  return (
    <View style={{ backgroundColor: theme.color.navy, minHeight: heroHeight, overflow: 'hidden' }}>
      <Animated.View importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, driftStyle]}>
        <Image accessible={false} contentFit="cover" onDisplay={painted} priority="high" source={artwork.source} style={StyleSheet.absoluteFill} />
      </Animated.View>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, verticalGradient([theme.color.scrimTop, theme.color.scrimClear], [0, 0.26])]} />
      <View
        style={{
          // Grows, not `flex: 1`: at large text the words are taller than the header, which then grows with them.
          flexGrow: 1,
          justifyContent: 'space-between',
          paddingBottom: SHEET_OVERLAP + space.xl,
          paddingHorizontal: theme.frame,
          paddingTop: insets.top + space.md,
        }}
      >
        <Image accessible={false} contentFit="contain" source={planes} style={styles.planes} />
        <View>
          {/* Sized by the words, so it reaches the first of them on any photo, at any text size;
              there from the first frame, only the words come in. */}
          <TextScrim bleed={{ bottom: SHEET_OVERLAP + space.xl, side: theme.frame }} />
          <Animated.View style={[styles.title, titleStyle]}>
            <Text accessibilityRole="header" tone="onNavy" variant="display">
              {t('signIn.title')}
            </Text>
            <Text style={onPhoto} variant="secondary">
              {t('signIn.kicker')}
            </Text>
            <Text style={onPhoto}>{intro}</Text>
            <View accessible style={{ alignItems: 'center', flexDirection: 'row', gap: space.xs, marginTop: space.xs }}>
              <Icon color={theme.color.onPhotoMuted} ios="mappin" md="location_on" scaleWithText size={14} />
              <Text style={[onPhoto, styles.place]} variant="meta">
                {t(artwork.place)}
              </Text>
            </View>
          </Animated.View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Wraps at the page's margin at a large text size, rather than running to the screen's edge.
  place: { flexShrink: 1 },
  // Above the words' darkening, which reaches it on a small phone or at large text.
  planes: { height: 64, marginLeft: -26, width: 100, zIndex: 1 },
  title: { gap: space.sm },
});
