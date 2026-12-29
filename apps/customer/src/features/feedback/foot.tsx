import { Button, BUTTON_MAX_RADIUS, type ButtonProps, EASE_OUT, face, NOTICE_IN, PlaneGlyph, space, Text, useAppTheme, useProblemIn } from '@citius/ui';
import { type ReactNode, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { corners } from '@/components/corners';
import { verticalGradient } from '@/components/gradient';
import { useI18n } from '@/i18n/i18n';

import { along, type Sending } from './draft';
import { FocusRing } from './focus-ring';
import { FADE, FOOT_OVERLAP } from './foot-overlap';
import { Mark } from './mark';
import type { problemShown } from './problems';

const PLANE = 27;
/** How long the plane takes to its next place. */
const FLY_MS = 500;

/**
 * What stands at the foot of the form. Only its fade lies over the page's end; the page itself stops
 * where the rest begins, so whatever scrolls it (a hardware keyboard, a screen reader, the form) brings
 * a field clear of the button. `inPage` puts it
 * after the page's last line instead: at a large text size it would cover the page, and the way back.
 *
 * One piece to Android (`collapsable`): taken apart, its button stands further in than Back, and a hardware
 * keyboard, which goes from left to right among pieces side by side, would come to Back before it.
 */
export function Foot({ children, inPage }: { children: ReactNode; inPage: boolean }) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const paddingBottom = Math.max(insets.bottom, space.lg);
  if (inPage) return <View style={{ paddingBottom, paddingTop: space.xl }}>{children}</View>;
  return (
    <View
      collapsable={false}
      pointerEvents="box-none"
      testID="feedback-foot"
      style={[styles.foot, { paddingBottom, paddingHorizontal: theme.frame, paddingTop: FOOT_OVERLAP }]}
    >
      <View pointerEvents="none" style={[styles.fade, verticalGradient([`${theme.color.paper}00`, theme.color.paper])]} />
      <View pointerEvents="none" style={[styles.ground, { backgroundColor: theme.color.paper }]} />
      {children}
    </View>
  );
}

/** The button at the foot, which shows when a hardware keyboard is on it. */
export function FootButton(props: ButtonProps) {
  return <FocusRing radius={BUTTON_MAX_RADIUS}>{(focus) => <Button {...props} {...focus} />}</FocusRing>;
}

/** The words, then each photo, on their way: which one, and Citius's plane carrying it along the line. */
export function SendingPanel({ sending }: { sending: Exclude<Sending, { step: 'photo' }> }) {
  const theme = useAppTheme();
  const { t } = useI18n();
  const [width, setWidth] = useState(0);
  const at = along(sending);
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.set(withTiming(at, { duration: FLY_MS, easing: EASE_OUT }));
  }, [at, progress]);
  const line = useAnimatedStyle(() => ({ transform: [{ scaleX: progress.get() }] }));
  const plane = useAnimatedStyle(() => ({ transform: [{ translateX: progress.get() * width }] }));
  const photos = sending.step === 'photos';
  return (
    <Animated.View accessibilityLiveRegion="polite" accessible entering={NOTICE_IN} style={[styles.panel, { backgroundColor: theme.color.panel, borderRadius: theme.radius.card, boxShadow: theme.elevation.float }]}>
      <Text style={face(theme, 'semibold')} tone="onNavy">
        {photos ? t('feedback.sendingPhoto', { number: sending.photo, total: sending.of }) : t(sending.step === 'check' ? 'feedback.checking' : 'feedback.sendingWords')}
      </Text>
      {photos ? (
        <Text tone="onNavyQuiet" variant="secondary">
          {t('feedback.wordsArrived')}
        </Text>
      ) : null}
      <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={styles.flight}>
        <View style={[styles.line, { backgroundColor: theme.color.onNavyOff }]} />
        <Animated.View style={[styles.line, styles.flown, { backgroundColor: theme.color.onNavy }, line]} />
        <Animated.View style={[styles.plane, plane]}>
          <PlaneGlyph height={PLANE} />
        </Animated.View>
      </View>
    </Animated.View>
  );
}

/** The words did not go, or it is not known whether they did: why, and what to do. They are still on the page above. */
export function NotSent({ onBack, onRetry, shown }: { onBack: () => void; onRetry: () => void; shown: NonNullable<ReturnType<typeof problemShown>> }) {
  const theme = useAppTheme();
  const { t } = useI18n();
  return (
    <Animated.View entering={useProblemIn()} style={[styles.problem, { backgroundColor: theme.color.raised, borderRadius: theme.radius.card, boxShadow: theme.elevation.float }]}>
      <View accessibilityLiveRegion="assertive" accessibilityRole="alert" accessible style={styles.problemWords}>
        <Mark kind="waiting" />
        <View style={styles.grow}>
          <Text variant="bodyStrong">{t(shown.title)}</Text>
          <Text tone="quiet" variant="secondary">
            {typeof shown.body === 'string' ? t(shown.body) : shown.body.text}
          </Text>
          {shown.kept ? (
            <Text tone="quiet" variant="secondary">
              {t('feedback.keptBody')}
            </Text>
          ) : null}
        </View>
      </View>
      {shown.again ? <FootButton label={t('common.retry')} onPress={onRetry} /> : <FootButton label={t('feedback.backToTrip')} onPress={onBack} variant="secondary" />}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  fade: { height: FADE, left: 0, position: 'absolute', right: 0, top: 0 },
  flight: { height: 30, marginTop: space.sm },
  flown: { transformOrigin: 'left' },
  foot: { marginTop: -FOOT_OVERLAP },
  ground: { bottom: 0, left: 0, position: 'absolute', right: 0, top: FADE },
  grow: { flex: 1 },
  line: { borderRadius: corners.pill, height: 4, left: 0, position: 'absolute', right: 0, top: 16 },
  panel: { paddingBottom: 18, paddingHorizontal: space.lg + 4, paddingTop: space.lg },
  // Its nose is at the end of the line flown.
  plane: { left: -37, position: 'absolute', top: -2 },
  problem: { gap: space.md, padding: space.lg },
  problemWords: { flexDirection: 'row', gap: space.md },
});
