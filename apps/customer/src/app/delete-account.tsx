import {
  ACCOUNT_DELETION_CONFIRMATION,
  CUSTOMER_ERRORS,
  customerApi,
} from '@citius/backend/customer';
import { Banner, Button, haptic, Icon, MessageScreen, SKELETON_OUT, space, STEP_IN, Surface, Text, TEXT_SWAP_IN, TextField, useAppTheme } from '@citius/ui';
import { useConvex, useConvexAuth, useMutation, useQuery } from 'convex/react';
import { Stack, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { BackHandler, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { Screen } from '@/components/kit';
import { DeletionStepSkeleton } from '@/components/skeletons';
import {
  type DeletionAction,
  deletionBusy,
  type DeletionCheck,
  deletionLinkSent,
  deletionProblem,
  deletionStep,
  type DeletionStep,
} from '@/features/account/deletion-step';
import { requestEmailLink, type RequestResult } from '@/features/auth/methods';
import { returnToFor } from '@/features/session/after-sign-in';
import { RETURN_TO_KEY, useCustomerSession } from '@/features/session/session';
import { CITIUS_EMAIL } from '@/features/support/contacts';
import { serverCode } from '@/features/trips/errors';
import { useI18n } from '@/i18n/i18n';
import { useStoredValue } from '@/lib/app-store';
import { openUrl } from '@/lib/open-url';
import { logEvent } from '@/lib/safe-log';

export { ScreenError as ErrorBoundary } from '@/components/error-boundary';

/** The website's deletion API may not be deployed yet; a missing function means "not available". */
function isMissingFunction(error: unknown) {
  return error instanceof Error && /Could not find public function/i.test(error.message);
}

function Point({ text }: { text: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: space.xs }}>
      {/* A letter, so it grows with the words and stays level with their first line. */}
      <Text accessibilityElementsHidden importantForAccessibility="no" tone="quiet">
        •
      </Text>
      <Text style={{ flex: 1 }}>{text}</Text>
    </View>
  );
}

type StepProps = {
  busy: boolean;
  email: string;
  linkSent: boolean;
  onConfirm: () => void;
  onRetry: () => void;
  onSendLink: () => void;
  onType: (value: string) => void;
  step: DeletionStep;
  typed: string;
};

function StepBody({ step, ...props }: StepProps) {
  const { t } = useI18n();
  switch (step) {
    case 'offline':
      return <Text tone="quiet">{t('delete.offline')}</Text>;
    case 'loading':
      return <DeletionStepSkeleton label={t('common.loading')} />;
    case 'error':
      return (
        <View style={{ gap: space.md }}>
          <Text>{t('signIn.network')}</Text>
          <Button label={t('common.retry')} onPress={props.onRetry} variant="secondary" />
        </View>
      );
    case 'unavailable':
      return (
        <View style={{ gap: space.md }}>
          <Text>{t('delete.unavailable', { email: CITIUS_EMAIL })}</Text>
          <Button label={t('delete.emailUs')} onPress={() => openUrl(`mailto:${CITIUS_EMAIL}`)} variant="secondary" />
        </View>
      );
    case 'staff':
      return <Text>{t('delete.staff')}</Text>;
    case 'ready':
      return <TypeToConfirm busy={props.busy} onConfirm={props.onConfirm} onType={props.onType} typed={props.typed} />;
    case 'reauth':
      return <ConfirmItsYou busy={props.busy} email={props.email} linkSent={props.linkSent} onSendLink={props.onSendLink} />;
  }
}

function TypeToConfirm({ busy, onConfirm, onType, typed }: Pick<StepProps, 'busy' | 'onConfirm' | 'onType' | 'typed'>) {
  const theme = useAppTheme();
  const { t } = useI18n();
  const off = typed.trim() !== ACCOUNT_DELETION_CONFIRMATION;
  return (
    <View style={{ gap: space.md }}>
      <TextField
        autoCapitalize="characters"
        autoCorrect={false}
        label={t('delete.typeLabel', { word: ACCOUNT_DELETION_CONFIRMATION })}
        onChangeText={onType}
        value={typed}
      />
      <Button
        accessibilityLabel={t('delete.confirm')}
        busy={busy}
        disabled={off}
        icon={<Icon color={off && !busy ? theme.color.quiet : theme.color.onAction} ios="trash" md="delete" size={16} />}
        label={t('delete.confirm')}
        onPress={onConfirm}
        variant="danger"
      />
    </View>
  );
}

function ConfirmItsYou({ busy, email, linkSent, onSendLink }: Pick<StepProps, 'busy' | 'email' | 'linkSent' | 'onSendLink'>) {
  const { t } = useI18n();
  return (
    <View style={{ gap: space.md }}>
      <Text accessibilityRole="header" variant="section">
        {t('delete.reauthTitle')}
      </Text>
      <Text tone="quiet">{t('delete.reauthBody', { email })}</Text>
      {linkSent ? (
        <Animated.View entering={TEXT_SWAP_IN}>
          <Banner tone="good">
            <Text variant="secondary">{t('delete.reauthSent', { email })}</Text>
          </Banner>
        </Animated.View>
      ) : null}
      <Button busy={busy} disabled={!email} label={t('delete.reauthSend')} onPress={onSendLink} variant="secondary" />
    </View>
  );
}

/**
 * Self-service account deletion (App Store 5.1.1(v)), through the website's deletion API: the
 * same rules as the web Account settings. The server wants a recent sign-in, so the traveller
 * confirms by email link first, then types the confirmation word.
 */
export default function DeleteAccount() {
  const { t } = useI18n();
  const convex = useConvex();
  const { forget, live, offline } = useCustomerSession();
  const { isAuthenticated } = useConvexAuth();
  // Asked only with the token in place: an anonymous answer is "no profile", so no email to confirm with.
  const profile = useQuery(customerApi.getMyProfile.ref, live ? {} : 'skip');
  const deleteAccount = useMutation(customerApi.deleteMyAccount.ref);
  const [, setReturnTo] = useStoredValue<unknown>(RETURN_TO_KEY, null);
  const [check, setCheck] = useState<DeletionCheck>({ kind: 'loading' });
  const [typed, setTyped] = useState('');
  const [action, setAction] = useState<DeletionAction>({ kind: 'idle' });
  const done = action.kind === 'deleted' ? action.reference : null;

  // Re-checked whenever the screen comes back into view, on Try again, and when Convex takes up a
  // new session: the confirmation link brings the traveller back here before Convex has swapped
  // to the new session's token, and a check on the old token would still say "confirm it's you".
  // Any answer means the traveller is back here, so a waiting return note is done.
  const runCheck = useCallback(() => {
    if (!isAuthenticated) return;
    let active = true;
    convex
      .query(customerApi.getMyAccountDeletionEligibility.ref, { referenceNow: Date.now() })
      .then((value) => {
        if (!active) return;
        setCheck({ kind: 'answer', value });
        void setReturnTo(null);
      })
      .catch((error: unknown) => {
        if (!active) return;
        logEvent('account.deletion-check-failed', error);
        setCheck(isMissingFunction(error) ? { kind: 'unavailable' } : { kind: 'error' });
      });
    return () => {
      active = false;
    };
  }, [convex, isAuthenticated, setReturnTo]);
  useFocusEffect(runCheck);

  // Android's back button on the last screen does what Close does: the account is gone.
  useEffect(() => {
    if (!done) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      void forget();
      return true;
    });
    return () => subscription.remove();
  }, [done, forget]);

  if (done) {
    return (
      <>
        {/* The account is gone: no way back into its screens. */}
        <Stack.Screen options={{ gestureEnabled: false, headerShown: false }} />
        <MessageScreen
          actions={<Button label={t('common.close')} onPress={() => void forget()} />}
          icon={{ ios: 'checkmark.circle', md: 'check_circle' }}
          text={t('delete.doneBody', { reference: done })}
          title={t('delete.doneTitle')}
        />
      </>
    );
  }

  const step = deletionStep(check, { offline, profileLoaded: profile !== undefined });

  const sendLink = async () => {
    if (!profile?.email) return;
    const email = profile.email;
    const sent = deletionLinkSent(action);
    setAction({ kind: 'sending-link', sent });
    const result = await requestEmailLink(email).catch((): RequestResult => ({ ok: false, reason: 'network' }));
    if (result.ok) {
      // Only a link that went out can bring the traveller back here.
      await setReturnTo(returnToFor('/delete-account', Date.now()));
      setAction({ kind: 'link-sent' });
    } else {
      const problem = result.reason === 'rate-limited' ? 'signIn.tooMany' : 'signIn.network';
      setAction({ kind: 'failed', problem, sent, step: 'reauth' });
    }
  };

  const confirm = async () => {
    setAction({ kind: 'deleting' });
    try {
      const result = await deleteAccount({ confirmation: typed.trim() });
      haptic('success');
      setAction({ kind: 'deleted', reference: result.reference });
    } catch (error) {
      logEvent('account.deletion-failed', error);
      haptic('error');
      const code = serverCode(error);
      if (code === CUSTOMER_ERRORS.deletionReauth) {
        setAction({ kind: 'idle' });
        setCheck({ kind: 'answer', value: { status: 'reauthentication_required' } });
      } else if (code === CUSTOMER_ERRORS.deletionStaff) {
        setAction({ kind: 'idle' });
        setCheck({ kind: 'answer', value: { status: 'staff_account' } });
      } else {
        setAction({ kind: 'failed', problem: 'delete.failed', sent: false, step: 'ready' });
      }
    }
  };
  const problem = deletionProblem(action, step);
  const email = profile?.email ?? '';
  const retry = () => {
    setCheck({ kind: 'loading' });
    runCheck();
  };

  return (
    <Screen contentInsetAdjustmentBehavior="automatic" form tabBar={false}>
      <Surface style={{ gap: space.md }}>
        <Text variant="bodyStrong">{t('delete.intro')}</Text>
        <Point text={t('delete.point1')} />
        <Point text={t('delete.point2')} />
        <Point text={t('delete.point3')} />
        <Text tone="quiet" variant="secondary">
          {t('delete.notUndone')}
        </Text>
      </Surface>
      {/* Each step (confirm it's you, then type the word) takes the last one's place from 8pt
          to the right, so the flow reads as moving forward. */}
      <Surface style={{ gap: space.md }}>
        {/* The placeholder fades out under the first step as that slides in (F1). */}
        <Animated.View entering={step === 'loading' ? undefined : STEP_IN} exiting={step === 'loading' ? SKELETON_OUT : undefined} key={step}>
          <StepBody
            busy={deletionBusy(action)}
            email={email}
            linkSent={deletionLinkSent(action)}
            onConfirm={() => void confirm()}
            onRetry={retry}
            onSendLink={() => void sendLink()}
            onType={setTyped}
            step={step}
            typed={typed}
          />
        </Animated.View>
      </Surface>
      {problem ? (
        <Animated.View entering={TEXT_SWAP_IN}>
          <Banner tone="danger">
            <Text accessibilityLiveRegion="polite" variant="secondary">
              {t(problem)}
            </Text>
          </Banner>
        </Animated.View>
      ) : null}
    </Screen>
  );
}
