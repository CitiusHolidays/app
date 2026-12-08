import { EASE_OUT, Icon, motion, space, Text, useAppTheme } from '@citius/ui';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, ReduceMotion, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useI18n } from '@/i18n/i18n';
import { type Artwork, HALLSTATT, SHEET_OVERLAP, SIGN_IN_ARTWORK } from '@/features/auth/sign-in-artwork';

/** One artwork per launch, as the website picks one per visit. */
const artwork: Artwork = SIGN_IN_ARTWORK[Math.floor(Math.random() * SIGN_IN_ARTWORK.length)] ?? HALLSTATT;
const planes = require('../../assets/images/splash-icon.png');

/** The photograph's slow settle: it starts this much larger and eases to rest once. */
const DRIFT_SCALE = 1.06;
const DRIFT_MS = 9000;
/**
 * The title leads the screen in: 12pt up over 250 ms from the first frame, with the sheet just
 * behind it (CH3). Reduced motion: a 150 ms fade, no rise.
 */
const TITLE_IN = FadeInDown.duration(motion.fast).easing(EASE_OUT).withInitialValues({ transform: [{ translateY: motion.distance.medium }] });
const TITLE_IN_REDUCED = FadeIn.duration(motion.quick).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);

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
  const drift = useSharedValue(reduced ? 1 : DRIFT_SCALE);
  useEffect(() => {
    if (reduced) return;
    drift.set(withTiming(1, { duration: DRIFT_MS, easing: EASE_OUT }));
  }, [drift, reduced]);
  const driftStyle = useAnimatedStyle(() => ({ transform: [{ scale: drift.get() }] }));
  const heroHeight = Math.min(Math.max(height * 0.56, 400), 600);

  return (
    <View style={{ backgroundColor: theme.color.photoBase, height: heroHeight, overflow: 'hidden' }}>
      <Animated.View importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, driftStyle]}>
        <Image accessible={false} contentFit="cover" priority="high" source={artwork.source} style={StyleSheet.absoluteFill} />
      </Animated.View>
      <LinearGradient
        colors={[theme.color.scrimTop, theme.color.scrimClear, theme.color.scrimSoft, theme.color.scrimFoot]}
        locations={[0, 0.26, 0.55, 1]}
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
      />
      <View
        style={{
          flex: 1,
          justifyContent: 'space-between',
          paddingBottom: SHEET_OVERLAP + space.xl,
          paddingHorizontal: theme.frame + space.xs,
          paddingTop: insets.top + space.md,
        }}
      >
        <Image accessible={false} contentFit="contain" source={planes} style={{ height: 64, marginLeft: -18, width: 100 }} />
        <Animated.View entering={reduced ? TITLE_IN_REDUCED : TITLE_IN} style={{ gap: space.sm }}>
          <Text tone="onDarkMuted" variant="mono">
            {t('signIn.kicker')}
          </Text>
          <Text accessibilityRole="header" tone="onDark" variant="display">
            {t('signIn.title')}
          </Text>
          <Text tone="onDarkMuted">{intro}</Text>
          <View accessible style={{ alignItems: 'center', flexDirection: 'row', gap: space.xs, marginTop: space.xs }}>
            <Icon color={theme.color.onDarkMuted} ios="mappin" md="location_on" size={14} />
            <Text tone="onDarkMuted" variant="mono">
              {t(artwork.place)}
            </Text>
          </View>
        </Animated.View>
      </View>
    </View>
  );
}
