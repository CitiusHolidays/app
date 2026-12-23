import { EASE_OUT, haptic, Icon, motion, PressableScale, ProblemBanner, space, staggerDelay, Text, TextField, useAppTheme, useHeldEntrance, useShake } from '@citius/ui';
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { canSignIn, signInWithEmail } from '@/features/gate/sign-in';
import { revealApp, useLaunchGone } from '@/lib/launch';
import { OPEN_TIMEOUT_MS, type SignInState } from '@/features/gate/sign-in-state';
import { useLargeText } from '@/lib/large-text';
import { useAnnounce } from '@/lib/use-announce';

/** The website's sign-in artwork (Udaipur), bundled so the screen opens complete with no network. */
const artwork = require('@/assets/images/sign-in-udaipur.webp');
const mark = require('@/assets/images/icon.png');

/**
 * One entrance as the screen opens, never again (CH4), from the moment it can be seen (on a cold
 * start, once the launch splash has gone): the photo fades in (0–350 ms, decoration, no scale);
 * the mark leads, rising 12 pt over 250 ms ease-out from 0; the form follows 40 ms behind it, so
 * it is in place by 290 ms (and can be used from the first frame). Reduced motion: the three fade
 * over 150 ms, with no rise.
 */
const PHOTO_IN = { duration: motion.imageReveal, reducedDuration: motion.imagePreview };
const MARK_IN = { delay: staggerDelay(0) ?? 0, rise: motion.distance.medium };
const SHEET_IN = { delay: staggerDelay(1) ?? 0, rise: motion.distance.medium };
const PROBLEM_IN = FadeIn.duration(motion.contentInsert).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);
/**
 * Room kept under the focused field. Typing the email, the password field and the Sign in button
 * stay in view below it; typing the password, the button does.
 */
const SIGN_IN_CLEARANCE = 200;
const NOTHING_FLAGGED = { email: false, password: false };

/** Staff sign in with their existing email and password. There is no sign-up in this app. */
export default function SignIn() {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const large = useLargeText();
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [reveal, setReveal] = useState(false);
  const [state, setState] = useState<SignInState>({ kind: 'idle' });
  // The fields a refusal points at draw a danger border (I21) until the person edits them or sends
  // again: each try starts clear, and only a new refusal flags them.
  const [flagged, setFlagged] = useState(NOTHING_FLAGGED);
  const busy = state.kind === 'submitting' || state.kind === 'done';
  const problem = state.kind === 'refused' || state.kind === 'error' ? state.message : null;
  useAnnounce(problem);
  useEffect(() => {
    if (state.kind !== 'done') return;
    const timer = setTimeout(
      () => setState({ kind: 'error', message: 'Signed in, but Citius did not open. Try again.' }),
      OPEN_TIMEOUT_MS
    );
    return () => clearTimeout(timer);
  }, [state.kind]);
  const shown = useLaunchGone();
  const photoIn = useHeldEntrance(shown, PHOTO_IN);
  const markIn = useHeldEntrance(shown, MARK_IN);
  const sheetIn = useHeldEntrance(shown, SHEET_IN);
  // A refused sign-in shakes the fields with the shared shake (8, -6, 4, 0 pt, 240 ms) on the same
  // frame as the error buzz (I21), and their borders go danger. Reduced motion: no shake; the
  // borders still go danger and the message still fades in.
  const { shake: refuse, style: shakeStyle } = useShake();

  const submit = async () => {
    if (!canSignIn || busy) return;
    if (!email.trim() || !password) {
      setState({ kind: 'refused', message: 'Enter your work email and password.' });
      setFlagged({ email: !email.trim(), password: !password });
      refuse();
      return;
    }
    setState({ kind: 'submitting' });
    setFlagged(NOTHING_FLAGGED);
    const next = await signInWithEmail(email.trim(), password);
    // Only the person's own mistake shakes the fields; anything else just buzzes.
    if (next.kind === 'done') haptic('success');
    else if (next.kind === 'refused') {
      setFlagged({ email: true, password: true });
      refuse();
    } else haptic('error');
    setState(next);
  };

  const photoHeight = Math.round(height * 0.56);
  return (
    <View style={{ backgroundColor: theme.color.navy, flex: 1 }}>
      {/* White status bar over the photo. Mounting pushes it and leaving pops it, so the app's dark
          bar comes back on the next screen. */}
      <StatusBar style="light" />
      <Animated.View
        importantForAccessibility="no-hide-descendants"
        pointerEvents="none"
        style={[{ height: photoHeight, left: 0, position: 'absolute', right: 0, top: 0 }, photoIn]}
      >
        {/* Drawn means the screen is really on show: on a cold start the splash goes then (or at
            once if the photo cannot be drawn). */}
        <Image contentFit="cover" onDisplay={revealApp} onError={revealApp} source={artwork} style={StyleSheet.absoluteFill} />
        <LinearGradient
          // Large text pushes the words up onto the bright buildings, so the shade starts above them.
          colors={large ? [theme.color.scrimTop, theme.color.scrimTitle, theme.color.scrimFoot, theme.color.navy] : [theme.color.scrimTop, theme.color.scrimClear, theme.color.scrimTitle, theme.color.navy]}
          locations={[0, 0.3, 0.72, 1]}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
      {/* Follows the keyboard on both platforms: the focused field lifts clear with the Sign in
          button still in view under it (Android had no keyboard handling here before). */}
      <KeyboardAwareScrollView
        bottomOffset={SIGN_IN_CLEARANCE}
        bounces={false}
        contentContainerStyle={{ flexGrow: 1, justifyContent: 'flex-end' }}
        contentInsetAdjustmentBehavior="never"
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ minHeight: photoHeight - 64, justifyContent: 'flex-end', paddingBottom: space.xl, paddingHorizontal: theme.frame + space.xs, paddingTop: insets.top + space.xl }}>
          <Animated.View accessibilityRole="header" accessible style={[{ gap: space.md }, markIn]}>
            <Image accessibilityIgnoresInvertColors source={mark} style={{ borderRadius: theme.radius.inner, height: 56, width: 56 }} />
            <View style={{ gap: space.xs }}>
              <Text style={{ color: theme.color.onGlass }} variant="display">
                Citius Connect
              </Text>
              <Text style={{ color: theme.color.onNavyQuiet }} variant="secondary">
                For Citius Holidays tour managers, on the road with a group.
              </Text>
            </View>
          </Animated.View>
        </View>
        <Animated.View
          style={[
            {
              backgroundColor: theme.color.paper,
              borderTopLeftRadius: theme.radius.card,
              borderTopRightRadius: theme.radius.card,
              gap: space.lg,
              paddingBottom: insets.bottom + space.xl,
              paddingHorizontal: theme.frame + space.xs,
              paddingTop: space.xl,
            },
            sheetIn,
          ]}
        >
          <View style={{ gap: space.xs }}>
            <Text variant="display">Welcome back</Text>
            <Text tone="quiet" variant="secondary">
              Sign in with your Citius staff account.
            </Text>
          </View>
          <Animated.View style={[{ gap: space.md }, shakeStyle]}>
            <TextField
              autoCapitalize="none"
              autoComplete="email"
              autoCorrect={false}
              icon={{ ios: 'envelope', md: 'mail' }}
              inputMode="email"
              keyboardType="email-address"
              invalid={flagged.email}
              label="Work email"
              onChangeText={(text) => {
                setEmail(text);
                setFlagged((was) => (was.email ? { ...was, email: false } : was));
              }}
              placeholder="name@citiusholidays.com"
              onSubmitEditing={() => passwordRef.current?.focus()}
              returnKeyType="next"
              submitBehavior="submit"
              textContentType="username"
              value={email}
            />
            <TextField
              autoCapitalize="none"
              autoComplete="current-password"
              icon={{ ios: 'lock', md: 'lock' }}
              invalid={flagged.password}
              label="Password"
              onChangeText={(text) => {
                setPassword(text);
                setFlagged((was) => (was.password ? { ...was, password: false } : was));
              }}
              onSubmitEditing={() => void submit()}
              ref={passwordRef}
              returnKeyType="go"
              secureTextEntry={!reveal}
              textContentType="password"
              trailing={
                <PressableScale
                  accessibilityLabel={reveal ? 'Hide password' : 'Show password'}
                  accessibilityRole="button"
                  hitSlop={8}
                  onPress={() => setReveal((value) => !value)}
                  style={{ alignItems: 'center', height: 44, justifyContent: 'center', width: 44 }}
                >
                  <Icon color={theme.color.quiet} ios={reveal ? 'eye.slash' : 'eye'} md={reveal ? 'visibility_off' : 'visibility'} size={19} />
                </PressableScale>
              }
              value={password}
            />
          </Animated.View>
          {problem ? (
            <Animated.View entering={PROBLEM_IN}>
              <ProblemBanner text={problem} />
            </Animated.View>
          ) : null}
          <PressableScale
            accessibilityLabel="Sign in"
            accessibilityRole="button"
            accessibilityState={{ busy, disabled: busy }}
            disabled={busy}
            onPress={() => void submit()}
            style={{
              alignItems: 'center',
              backgroundColor: theme.color.action,
              borderRadius: theme.radius.pill,
              flexDirection: 'row',
              gap: space.sm,
              justifyContent: 'center',
              minHeight: 54,
            }}
          >
            {busy ? (
              <ActivityIndicator color={theme.color.onAction} />
            ) : (
              <>
                <Text tone="onAction" variant="bodyStrong">
                  Sign in
                </Text>
                <Icon color={theme.color.onAction} ios="arrow.right" md="arrow_forward" size={17} />
              </>
            )}
          </PressableScale>
          <Text style={{ textAlign: 'center' }} tone="quiet" variant="secondary">
            Citius Holidays sets up staff accounts. If you cannot sign in, contact HR or your manager.
          </Text>
        </Animated.View>
      </KeyboardAwareScrollView>
    </View>
  );
}
