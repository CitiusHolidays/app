import { useClock } from '@citius/core/clock';
import { usePerfMark } from '@citius/core/perf';
import { Banner, Button, EASE_OUT, face, haptic, Icon, type IconNames, motion, PressableScale, space, Surface, Text, TextField, useAppTheme, useLargeText, useProblemIn, useShake } from '@citius/ui';
import { Redirect, router, Stack, useLocalSearchParams, useNavigation, useRoute } from 'expo-router';
import { useCallback, useEffect, useEffectEvent, useReducer, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, type NativeScrollEvent, type NativeSyntheticEvent, ScrollView, View } from 'react-native';
import Animated, { FadeIn, FadeOut, LayoutAnimationConfig, ReduceMotion, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useLaunchEntrance } from '@/components/launch-entrance';
import { StatusBarBackdrop } from '@/components/journeys/top-backdrop';
import { OwnInsets } from '@/components/own-insets';
import { SignInHero } from '@/components/sign-in-hero';
import { photoBand, statusBarStyleOver, veilIn } from '@/components/status-veil';
import { SHEET_OVERLAP } from '@/features/auth/sign-in-artwork';
import { isEmail, requestEmailLink, type RequestResult, SIGN_IN_METHODS, type SignInMethodId, verifyEmailLink } from '@/features/auth/methods';
import { initialSignIn, type SendProblem, signInBody, signInReducer } from '@/features/auth/sign-in-flow';
import { afterSignIn, currentReturnTo } from '@/features/session/after-sign-in';
import { PENDING_INVITE_KEY, RETURN_TO_KEY, SERVER_STALL_MS, useCustomerSession } from '@/features/session/session';
import { useI18n } from '@/i18n/i18n';
import { useStoredValue } from '@/lib/app-store';
import { logEvent } from '@/lib/safe-log';
import { useAnnounce } from '@/lib/use-announce';
import { useRevealEndOnKeyboard } from '@/lib/use-reveal-end-on-keyboard';

const RESEND_AFTER_MS = 30_000;

/**
 * Between the form, "check your email" and a failed link: a quick crossfade, no movement, the old
 * state leaving faster than the new one arrives. Opacity only, so it stays under reduced motion.
 */
const stateEntering = FadeIn.duration(motion.contentInsert).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);
const stateExiting = FadeOut.duration(motion.swapOut).reduceMotion(ReduceMotion.Never);

/** A sign-in method as a pill: filled when chosen, outlined with "Coming soon" when not yet open. */
function MethodPill({
  hint,
  icon,
  label,
  onPress,
  selected,
  soon,
}: {
  hint: string;
  icon: IconNames;
  label: string;
  onPress: () => void;
  selected: boolean;
  soon?: string;
}) {
  const theme = useAppTheme();
  const large = useLargeText();
  const ink = selected ? theme.color.onAction : soon ? theme.color.quiet : theme.color.ink;
  // Not on offer yet: the off look of the kit's own buttons, no ground, a thin edge, quiet words in the regular weight.
  const weight = soon ? face(theme, 'regular') : null;
  const look = {
    alignItems: 'center',
    backgroundColor: selected ? theme.color.action : 'transparent',
    borderColor: selected ? theme.color.action : soon ? theme.color.line : theme.color.controlBorder,
    // At large text the words wrap inside the screen, in a block instead of a pill (as the kit's button does).
    borderRadius: large ? theme.radius.inner : theme.radius.pill,
    borderWidth: 1,
    flexDirection: 'row',
    flexWrap: large ? 'wrap' : 'nowrap',
    gap: space.sm,
    maxWidth: '100%',
    minHeight: theme.minTarget,
    paddingHorizontal: space.lg,
    paddingVertical: large ? space.sm : 0,
  } as const;
  const words = (
    <>
      <View style={{ alignItems: 'center', flexDirection: 'row', flexShrink: 1, gap: space.sm }}>
        <Icon color={ink} ios={icon.ios} md={icon.md} scaleWithText size={17} />
        <Text style={[{ color: ink, flexShrink: 1 }, weight]} variant="bodyStrong">
          {label}
        </Text>
      </View>
      {soon ? (
        <Text style={weight} tone="quiet" variant="label">
          {soon}
        </Text>
      ) : null}
    </>
  );
  const spoken = {
    accessibilityHint: hint,
    accessibilityLabel: [label, soon].filter(Boolean).join(', '),
    accessibilityRole: 'radio',
    accessibilityState: { checked: selected, disabled: Boolean(soon) },
  } as const;
  // Not a button yet, so it takes no press.
  if (soon) {
    return (
      <View accessible {...spoken} style={look}>
        {words}
      </View>
    );
  }
  return (
    <PressableScale {...spoken} onPress={onPress} style={look}>
      {words}
    </PressableScale>
  );
}

/** Opening the link. If the session has not come through after a while, says so and offers a way back. */
function VerifyingLink({ onStartAgain }: { onStartAgain: () => void }) {
  const theme = useAppTheme();
  const { t } = useI18n();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SERVER_STALL_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <View accessibilityLiveRegion="polite" style={{ alignItems: 'center', gap: space.md, paddingVertical: space.xl }}>
      <ActivityIndicator color={theme.color.link} />
      <Text>{t('signIn.verifying')}</Text>
      {slow ? (
        <Animated.View entering={stateEntering} style={{ alignItems: 'center', alignSelf: 'stretch', gap: space.md }}>
          <Text style={{ textAlign: 'center' }} tone="quiet" variant="secondary">
            {t('signIn.slow')}
          </Text>
          <Button label={t('signIn.startAgain')} onPress={onStartAgain} variant="secondary" />
        </Animated.View>
      ) : null}
    </View>
  );
}

/** A link that did not work: a dropped connection can be retried, a refused link cannot. */
function LinkFailed({ onNewLink, onRetry, reason }: { onNewLink: () => void; onRetry: () => void; reason: 'network' | 'refused' }) {
  const { t } = useI18n();
  return (
    <View style={{ gap: space.lg }}>
      <Banner tone="danger">
        <Text variant="secondary">{t(reason === 'network' ? 'signIn.network' : 'signIn.linkFailed')}</Text>
      </Banner>
      {reason === 'network' ? <Button label={t('common.retry')} onPress={onRetry} /> : null}
      <Button label={t('signIn.newLink')} onPress={onNewLink} variant={reason === 'network' ? 'secondary' : 'primary'} />
    </View>
  );
}

/** Why the last request for a link did not go out; it rises in as it appears (F3). */
function SendProblemBanner({ problem }: { problem: SendProblem | null }) {
  const { t } = useI18n();
  const entering = useProblemIn();
  if (!problem) return null;
  return (
    <Animated.View entering={entering} key={problem}>
      <Banner tone="danger">
        <Text accessibilityLiveRegion="polite" variant="secondary">
          {t(problem)}
        </Text>
      </Banner>
    </Animated.View>
  );
}

/** Whole seconds until another link may be sent; 0 once it may. */
const secondsUntilResend = (sentAt: number, now: number) => Math.max(0, Math.ceil((sentAt + RESEND_AFTER_MS - now) / 1000));

/**
 * "Send again in 26 s", then "Send it again". The only part of the screen that reads the
 * per-second clock, so the rest (hero, sheet, fields) does not re-render every second.
 */
function ResendButton({ busy, onResend, sentAt }: { busy: boolean; onResend: () => void; sentAt: number }) {
  const { t } = useI18n();
  const seconds = useClock('second', (now) => secondsUntilResend(sentAt, now));
  return (
    <Button
      disabled={seconds > 0 || busy}
      busy={busy}
      label={seconds > 0 ? t('signIn.resendIn', { seconds }) : t('signIn.resend')}
      onPress={onResend}
      variant="secondary"
    />
  );
}

function LinkSent({
  busy,
  onResend,
  onUseOther,
  problem,
  sentAt,
  sentTo,
}: {
  busy: boolean;
  onResend: () => void;
  onUseOther: () => void;
  problem: SendProblem | null;
  sentAt: number;
  sentTo: string;
}) {
  const theme = useAppTheme();
  const { t } = useI18n();
  return (
    <View style={{ gap: space.lg }}>
      <View style={{ alignItems: 'center', gap: space.sm }}>
        <Icon color={theme.color.link} ios="envelope.open" md="mark_email_read" size={34} />
        <Text accessibilityRole="header" style={{ textAlign: 'center' }} variant="section">
          {t('signIn.sentTitle')}
        </Text>
        <Text style={{ textAlign: 'center' }} tone="quiet">
          {t('signIn.sentBody', { email: sentTo })}
        </Text>
      </View>
      <SendProblemBanner problem={problem} />
      <ResendButton busy={busy} onResend={onResend} sentAt={sentAt} />
      <Button label={t('signIn.useOther')} onPress={onUseOther} variant="secondary" />
    </View>
  );
}

function EmailForm({
  busy,
  email,
  fieldStyle,
  method,
  onChangeEmail,
  onMethod,
  onSend,
  problem,
}: {
  busy: boolean;
  email: string;
  /** The field's shake when the address is refused. */
  fieldStyle: ReturnType<typeof useShake>['style'];
  method: SignInMethodId;
  onChangeEmail: (value: string) => void;
  onMethod: (method: SignInMethodId) => void;
  onSend: () => void;
  problem: SendProblem | null;
}) {
  const { t } = useI18n();
  return (
    <View style={{ gap: space.lg }}>
      <View style={{ gap: space.sm }}>
        <Text accessibilityRole="header" variant="bodyStrong">
          {t('signIn.methodLabel')}
        </Text>
        <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {SIGN_IN_METHODS.map((option) =>
            option.id === 'email' ? (
              <MethodPill
                hint={t('signIn.method.emailHint')}
                icon={{ ios: 'envelope', md: 'mail' }}
                key={option.id}
                label={t('signIn.method.email')}
                onPress={() => {
                  if (method !== 'email') haptic('selection');
                  onMethod('email');
                }}
                selected={method === 'email'}
              />
            ) : (
              <MethodPill
                hint={t('signIn.method.smsHint')}
                icon={{ ios: 'message', md: 'sms' }}
                key={option.id}
                label={t('signIn.method.sms')}
                onPress={() => onMethod('sms')}
                selected={method === 'sms'}
                soon={option.available ? undefined : t('common.comingSoon')}
              />
            )
          )}
        </View>
        <Text tone="quiet" variant="label">
          {t('signIn.method.emailHint')}
        </Text>
      </View>
      <Animated.View style={fieldStyle}>
        <TextField
          autoCapitalize="none"
          autoComplete="email"
          autoCorrect={false}
          inputMode="email"
          keyboardType="email-address"
          label={t('signIn.emailLabel')}
          onChangeText={onChangeEmail}
          onSubmitEditing={onSend}
          returnKeyType="send"
          textContentType="emailAddress"
          value={email}
        />
      </Animated.View>
      <SendProblemBanner problem={problem} />
      <Button busy={busy} label={t('signIn.send')} onPress={onSend} />
      <Text style={{ textAlign: 'center' }} tone="quiet" variant="label">
        {t('signIn.help')}
      </Text>
    </View>
  );
}

/**
 * Sign-in by email link. The link opens the website's `/app/sign-in` page, which hands the token to
 * this screen as `citius://sign-in?token=…`; the app then verifies it itself. The same screen
 * handles a link that arrives while signed in (confirming it's you before deleting the account).
 */
export default function SignIn() {
  return (
    <OwnInsets>
      <SignInPage />
    </OwnInsets>
  );
}

/**
 * What stands behind the clock as sign-in scrolls: the photo's own night over the photo, from the
 * first points, so its title never runs under the clock; then the sheet's ground, once the sheet is
 * there, with the icons that suit it. `edge` is the scroll at which the sheet reaches the clock.
 */
function useClockGround(topInset: number) {
  const scrollY = useSharedValue(0);
  const [hero, setHero] = useState<number | null>(null);
  const [onSheet, setOnSheet] = useState(false);
  const edge = hero === null ? null : Math.max(space.xl, hero - SHEET_OVERLAP - topInset);
  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { y } = event.nativeEvent.contentOffset;
    scrollY.set(y);
    setOnSheet(edge !== null && y >= edge);
  };
  return { edge, onScroll, onSheet, scrollY, setHero };
}

/**
 * Tells of the same link coming in again. Its token has not changed, so nothing on the page would
 * notice: only the route's parameters are given anew, which the router's hooks do not tell.
 */
function useSameLinkAgain(token: string | undefined, onAgain: (token: string) => void) {
  const navigation = useNavigation();
  const { key } = useRoute();
  const again = useEffectEvent(onAgain);
  useEffect(() => {
    if (!token) return;
    const asked = () => navigation.getState()?.routes.find((route) => route.key === key)?.params as { token?: string } | undefined;
    let last = asked();
    const heard = () => {
      const now = asked();
      if (!now || now === last) return;
      last = now;
      if (now.token === token) again(token);
    };
    navigation.addListener('state', heard);
    return () => navigation.removeListener('state', heard);
  }, [key, navigation, token]);
}

function SignInPage() {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const { gate } = useCustomerSession();
  const { token } = useLocalSearchParams<{ token?: string }>();
  const [pendingInvite] = useStoredValue<string | null>(PENDING_INVITE_KEY, null);
  const [storedReturnTo] = useStoredValue<unknown>(RETURN_TO_KEY, null);
  const [method, setMethod] = useState<SignInMethodId>('email');
  const [email, setEmail] = useState('');
  // The link being opened and the request for one, as one state (sign-in-flow.ts).
  const [state, dispatch] = useReducer(signInReducer, Boolean(token), initialSignIn);
  const { link, send: request } = state;
  const verifiedToken = useRef<string | null>(null);
  /** The link arrived while the traveller was already in the app, on top of another screen. */
  const openedSignedIn = useRef(false);
  const { props: reveal } = useRevealEndOnKeyboard();
  const clock = useClockGround(insets.top);
  usePerfMark('customer', 'sign-in-visible', true);
  // The sheet rises 8pt just behind the photograph's title (CH3: 40 to 290 ms after the launch
  // screen leaves), so the form can be used by 290 ms. Reduced motion: a 150 ms fade.
  const sheetStyle = useLaunchEntrance(1, motion.rise);
  // A mistyped or missing address shakes the field, with the error haptic on its first frame (F3).
  const { shake, style: fieldStyle } = useShake();
  useAnnounce(request.problem ? t(request.problem) : null);

  const signedIn = gate.kind === 'signedIn';

  const open = useCallback((value: string, alreadySignedIn: boolean) => {
    openedSignedIn.current = alreadySignedIn;
    dispatch({ link: { kind: 'opening' }, type: 'link' });
    void verifyEmailLink(value, { signedIn: alreadySignedIn }).then((result) => {
      if (result.ok) return dispatch({ link: { kind: 'opened' }, type: 'link' });
      logEvent(result.reason === 'network' ? 'auth.link-unreachable' : 'auth.link-refused');
      haptic('error');
      dispatch({ link: { kind: 'failed', reason: result.reason === 'network' ? 'network' : 'refused' }, type: 'link' });
    });
  }, []);

  useEffect(() => {
    if (!token || verifiedToken.current === token) return;
    verifiedToken.current = token;
    open(token, signedIn);
  }, [open, signedIn, token]);

  // Tapped again while the page says it could not reach Citius Holidays, the link does what "Try again" does.
  useSameLinkAgain(token, (value) => {
    if (link.kind === 'failed' && link.reason === 'network') open(value, signedIn);
  });

  // Once the session is live, go where the traveller was heading (after-sign-in.ts).
  useEffect(() => {
    // The return note expires; it is read as it stands when the session goes live.
    const returnTo = currentReturnTo(storedReturnTo, Date.now());
    const next = afterSignIn({ canGoBack: openedSignedIn.current && router.canGoBack(), link, pendingInvite, returnTo, signedIn });
    if (next.kind === 'return') router.dismissTo(next.path);
    else if (next.kind === 'invite') router.replace({ params: { token: next.token }, pathname: '/invite' });
    else if (next.kind === 'back') router.back();
    else if (next.kind === 'home' && link.kind === 'opened') router.replace('/');
  }, [link, pendingInvite, signedIn, storedReturnTo]);

  const startAgain = () => {
    dispatch({ link: { kind: 'none' }, type: 'link' });
    router.setParams({ token: undefined });
  };

  if (signedIn && !token && !pendingInvite) {
    return <Redirect href="/" />;
  }

  const send = async () => {
    if (request.sending) return;
    // "Send it again" goes to the address the link went to; the form sends what is typed.
    const address = request.kind === 'sent' ? request.to : email;
    if (!address.trim() || !isEmail(address)) {
      shake();
      return dispatch({ problem: address.trim() ? 'signIn.emailInvalid' : 'signIn.emailRequired', type: 'refused-input' });
    }
    dispatch({ type: 'sending' });
    // It answers failures itself; a throw is treated as a dropped connection so the screen never sticks on sending.
    const result = await requestEmailLink(address, pendingInvite).catch((): RequestResult => ({ ok: false, reason: 'network' }));
    if (result.ok) {
      haptic('success');
      dispatch({ at: Date.now(), to: address.trim().toLowerCase(), type: 'sent' });
    } else {
      haptic('error');
      dispatch({ problem: result.reason === 'rate-limited' ? 'signIn.tooMany' : 'signIn.network', type: 'send-failed' });
    }
  };

  const bodyKey = signInBody(state, signedIn);
  let body;
  if (bodyKey === 'verifying') {
    body = <VerifyingLink onStartAgain={startAgain} />;
  } else if (link.kind === 'failed') {
    body = <LinkFailed onNewLink={startAgain} onRetry={() => token && open(token, signedIn)} reason={link.reason} />;
  } else if (request.kind === 'sent') {
    body = (
      <LinkSent
        busy={request.sending}
        onResend={() => void send()}
        onUseOther={() => {
          dispatch({ type: 'use-other' });
          setEmail('');
        }}
        problem={request.problem}
        sentAt={request.at}
        sentTo={request.to}
      />
    );
  } else {
    body = (
      <EmailForm
        busy={request.sending}
        email={email}
        fieldStyle={fieldStyle}
        method={method}
        onChangeEmail={(value) => {
          setEmail(value);
          dispatch({ type: 'edited' });
        }}
        onMethod={setMethod}
        onSend={() => void send()}
        problem={request.problem}
      />
    );
  }

  return (
    <KeyboardAvoidingView behavior="padding" style={{ backgroundColor: theme.color.paper, flex: 1 }}>
      <ScrollView
        bounces={false}
        contentContainerStyle={{ flexGrow: 1 }}
        contentInsetAdjustmentBehavior="never"
        keyboardShouldPersistTaps="handled"
        overScrollMode="never"
        {...reveal}
        onScroll={(event) => {
          reveal.onScroll(event);
          clock.onScroll(event);
        }}
        scrollEventThrottle={16}
      >
        <View onLayout={(event) => clock.setHero(event.nativeEvent.layout.height)}>
          <SignInHero intro={pendingInvite ? t('signIn.inviteWaiting') : t('signIn.intro')} />
        </View>
        <Surface
          style={{
            flexGrow: 1,
            marginTop: -SHEET_OVERLAP,
            padding: theme.frame,
            paddingBottom: insets.bottom + space.xxl,
            paddingTop: space.xl,
          }}
          variant="sheet"
        >
          <Animated.View style={sheetStyle}>
            {/* The sheet's rise is the entrance; the crossfade is for the states that follow. */}
            <LayoutAnimationConfig skipEntering>
              <Animated.View entering={stateEntering} exiting={stateExiting} key={bodyKey}>
                {body}
              </Animated.View>
            </LayoutAnimationConfig>
          </Animated.View>
        </Surface>
      </ScrollView>
      <Stack.Screen options={{ statusBarStyle: statusBarStyleOver(clock.onSheet ? 'paper' : 'photo', theme.scheme) }} />
      {clock.edge === null ? null : (
        <>
          <StatusBarBackdrop colour={theme.color.navy} scrollY={clock.scrollY} stops={photoBand(space.md, clock.edge)} />
          <StatusBarBackdrop colour={theme.scheme === 'dark' ? theme.color.raised : theme.color.paper} scrollY={clock.scrollY} stops={veilIn([clock.edge - space.md, clock.edge])} />
        </>
      )}
    </KeyboardAvoidingView>
  );
}
