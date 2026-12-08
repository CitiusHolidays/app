import { EASE_OUT, Icon, motion, space, Text, useAppTheme } from '@citius/ui';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useLaunchPainted, useLaunchShown } from '@/components/launch-curtain';
import { useLaunchEntrance } from '@/components/launch-entrance';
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
  const heroHeight = Math.min(Math.max(height * 0.56, 400), 600);

  return (
    <View style={{ backgroundColor: theme.color.photoBase, height: heroHeight, overflow: 'hidden' }}>
      <Animated.View importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, driftStyle]}>
        <Image accessible={false} contentFit="cover" onDisplay={painted} priority="high" source={artwork.source} style={StyleSheet.absoluteFill} />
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
        <Animated.View style={[styles.title, titleStyle]}>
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

const styles = StyleSheet.create({ title: { gap: space.sm } });
