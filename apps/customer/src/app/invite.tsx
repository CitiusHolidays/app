import { customerApi, PARENTAL_CONSENT_TEXT_VERSION } from '@citius/backend/customer';
import { Banner, Button, haptic, Icon, MessageScreen, motion, PressableScale, QuietState, SkeletonReveal, space, Surface, SurfaceIn, Text, useAppTheme, useProblemIn, useSkeletonSeen } from '@citius/ui';
import { useMutation, useQuery } from 'convex/react';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { corners } from '@/components/corners';
import { AddedMoment } from '@/components/invite-added';
import { StatusBarBackdrop, useScrollY } from '@/components/journeys/top-backdrop';
import { TripPass } from '@/components/journeys/trip-pass';
import { OwnInsets } from '@/components/own-insets';
import { RoundBackButton } from '@/components/round-button';
import { InviteSkeleton } from '@/components/skeletons';
import { statusVeilRange, veilIn } from '@/components/status-veil';
import { PENDING_INVITE_KEY, useCustomerSession } from '@/features/session/session';
import { inviteErrorMessage } from '@/features/trips/errors';
import { added, type AcceptState, inviteView, READY, type ValidInvite } from '@/features/trips/invite-flow';
import { parseInviteToken } from '@/features/trips/model';
import { useReferenceNow } from '@/features/trips/reference-now';
import { useI18n } from '@/i18n/i18n';
import type { MessageKey } from '@/i18n/locales/en';
import { useStoredValue } from '@/lib/app-store';
import { backToJourneys } from '@/lib/navigation';
import { logEvent } from '@/lib/safe-log';

export { ScreenError as ErrorBoundary } from '@/components/error-boundary';

function Checkbox({ checked, label, onToggle }: { checked: boolean; label: string; onToggle: () => void }) {
  const theme = useAppTheme();
  return (
    <PressableScale
      accessibilityLabel={label}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      onPress={onToggle}
      style={[styles.check, { minHeight: theme.minTarget }]}
    >
      {/* The box fills (150ms) with the tick in it; unticking just clears (transitions.dev check). */}
      <Animated.View
        style={[
          styles.box,
          {
            backgroundColor: checked ? theme.color.action : theme.color.raised,
            borderColor: checked ? theme.color.action : theme.color.controlBorder,
            transitionDuration: motion.quick,
            transitionProperty: ['backgroundColor', 'borderColor'],
          },
        ]}
      >
        {checked ? <Icon color={theme.color.onAction} ios="checkmark" md="check" size={15} /> : null}
      </Animated.View>
      <Text style={styles.fill}>{label}</Text>
    </PressableScale>
  );
}

function Refusal({ body, title }: { body: MessageKey; title: MessageKey }) {
  const { t } = useI18n();
  const { gate } = useCustomerSession();
  return (
    <MessageScreen
      actions={
        <Button label={t('common.close')} onPress={() => (gate.kind === 'signedIn' ? backToJourneys() : router.replace('/sign-in'))} variant="secondary" />
      }
      icon={{ ios: 'link.badge.plus', md: 'link_off' }}
      kicker={t('invite.kicker')}
      text={t(body)}
      title={t(title)}
    />
  );
}

const REFUSAL: Record<'expired' | 'used' | 'invalid', { body: MessageKey; title: MessageKey }> = {
  expired: { body: 'invite.expiredBody', title: 'invite.expiredTitle' },
  invalid: { body: 'invite.invalidBody', title: 'invite.invalidTitle' },
  used: { body: 'invite.usedBody', title: 'invite.usedTitle' },
};

/** Where the page starts: under the round Close button (8pt down, 48pt tall) with room to breathe. */
const BELOW_CLOSE = space.sm + 48 + space.lg;

/** Leaves the invite for later from any state: back, or Journeys after a cold start from the link. */
function CloseCorner() {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  return (
    <View testID="invite-close" style={[styles.corner, { left: theme.frame, top: insets.top + space.sm }]}>
      <RoundBackButton close onPaper />
    </View>
  );
}

/** One consent tick per child the guardian is accepting for. */
function GuardianConsent({
  consents,
  minors,
  onToggle,
}: {
  consents: ReadonlySet<string>;
  minors: ValidInvite['minors'];
  onToggle: (travellerId: string) => void;
}) {
  const { t } = useI18n();
  return (
    <Surface style={styles.consent}>
      <Text accessibilityRole="header" variant="section">
        {t('invite.minorsTitle')}
      </Text>
      <Text tone="quiet" variant="secondary">
        {t('invite.minorsBody')}
      </Text>
      {minors.map((minor) => (
        <Checkbox
          checked={consents.has(minor.travellerId)}
          key={minor.travellerId}
          label={t('invite.consentLabel', { name: minor.firstName })}
          onToggle={() => {
            haptic('selection');
            onToggle(minor.travellerId);
          }}
        />
      ))}
      <Text tone="quiet" variant="label">
        {t('invite.consentNote')}
      </Text>
    </Surface>
  );
}

/**
 * Which account the trip goes to, before the traveller commits (a link forwarded by someone else
 * must not attach their trip to the wrong account). `email` is undefined while the profile loads.
 */
function AcceptingAs({ email, offline }: { email: string | null | undefined; offline: boolean }) {
  const { t } = useI18n();
  let text = t('invite.noEmail');
  if (email) text = t('invite.acceptingAs', { email });
  else if (email === undefined) text = t(offline ? 'invite.offline' : 'common.loading');
  return (
    <Text accessibilityLiveRegion="polite" tone="quiet">
      {text}
    </Text>
  );
}

type PageStyle = { padding: number; paddingBottom: number; paddingTop: number };

/**
 * The invite itself: the greeting, the pass, the guardian's consent ticks, and Accept. `seen` says
 * whether its pass-shaped placeholder was on screen: if it was, the page crossfades in over it and
 * the pass is simply where its placeholder stood; if the invite beat it, the pass settles in.
 */
function InviteDetails({
  accepting,
  consents,
  invite,
  onAccepted,
  onConsentsChange,
  pagePadding,
  problem,
  seen,
  token,
}: {
  accepting: boolean;
  consents: ReadonlySet<string>;
  invite: ValidInvite;
  onAccepted: (next: AcceptState) => void;
  onConsentsChange: (update: (current: Set<string>) => Set<string>) => void;
  pagePadding: PageStyle;
  problem: MessageKey | null;
  seen: boolean;
  token: string;
}) {
  const { t } = useI18n();
  const { live, offline, signOut } = useCustomerSession();
  const claim = useMutation(customerApi.claimInvite.ref);
  const profile = useQuery(customerApi.getMyProfile.ref, live ? {} : 'skip');
  const [, setPending] = useStoredValue<string | null>(PENDING_INVITE_KEY, null);
  const { onScroll, scrollY } = useScrollY();
  const problemIn = useProblemIn();
  const pass = <TripPass trip={invite.trip} />;

  const acceptInvite = async () => {
    onAccepted({ invite, kind: 'accepting' });
    const minorTravellerIds = invite.minors.map((minor) => minor.travellerId).filter((id) => consents.has(id));
    try {
      const result = await claim({
        ...(minorTravellerIds.length ? { consent: { minorTravellerIds, textVersion: PARENTAL_CONSENT_TEXT_VERSION } } : {}),
        token,
      });
      // The success haptic fires with the badge's first frame (AddedMoment).
      onAccepted(added(invite, result.tripId));
    } catch (error) {
      logEvent('invite.claim-failed', error);
      haptic('error');
      onAccepted({ kind: 'ready', problem: inviteErrorMessage(error) });
    }
  };

  return (
    <>
      <Animated.ScrollView contentContainerStyle={[styles.page, pagePadding]} onScroll={onScroll} scrollEventThrottle={16}>
        <View accessible accessibilityRole="header" style={styles.header}>
          <Text variant="display">{t('invite.greeting', { name: invite.firstName })}</Text>
          <Text tone="quiet" variant="secondary">
            {t('invite.kicker')}
          </Text>
        </View>
        {/* The pass leads the screen in (CH12: settling from 96% over 250 ms) unless it replaces its
            placeholder; the consent and the buttons are there from the first frame. */}
        {seen ? pass : <SurfaceIn>{pass}</SurfaceIn>}
        {invite.minors.length > 0 ? (
          <GuardianConsent
            consents={consents}
            minors={invite.minors}
            onToggle={(travellerId) =>
              onConsentsChange((current) => {
                const next = new Set(current);
                if (next.has(travellerId)) next.delete(travellerId);
                else next.add(travellerId);
                return next;
              })
            }
          />
        ) : null}
        {problem ? (
          <Animated.View entering={problemIn} key={problem}>
            <Banner tone="danger">
              <Text accessibilityLiveRegion="polite" variant="secondary">
                {t(problem)}
              </Text>
            </Banner>
          </Animated.View>
        ) : null}
        <AcceptingAs email={profile === undefined ? undefined : (profile?.email ?? null)} offline={offline} />
        <Button busy={accepting} disabled={!profile?.email} label={t('invite.accept')} onPress={() => void acceptInvite()} />
        <Button
          label={t('invite.notYou')}
          onPress={() => {
            // Keep the link so the right person can accept it after signing in.
            void setPending(token).then(signOut);
          }}
          variant="secondary"
        />
      </Animated.ScrollView>
      {/* No header bar: the page scrolls up under the clock, so the ground's veil comes in behind it. */}
      <StatusBarBackdrop scrollY={scrollY} stops={veilIn(statusVeilRange(BELOW_CLOSE))} />
    </>
  );
}

/** Signed in: what the invite is for, the guardian's consent ticks, and Accept. */
function InviteForAccount({ token }: { token: string }) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const referenceNow = useReferenceNow();
  const { live, offline } = useCustomerSession();
  // Both answers depend on who is asking ("claimed by you", the account's email), so they wait for
  // the traveller's token: asked anonymously, a claimed invite would read as used.
  const preview = useQuery(customerApi.previewInvite.ref, live ? { referenceNow, token } : 'skip');
  const [, setPending] = useStoredValue<string | null>(PENDING_INVITE_KEY, null);
  // Held here, not in the invite's page, so ticks survive the page going back to loading.
  const [consents, setConsents] = useState<Set<string>>(() => new Set());
  const [accept, setAccept] = useState<AcceptState>(READY);
  // The page starts under the round Close button, loading or not. The ground behind it is the
  // stack's own (app-shell).
  const pagePadding = { padding: theme.frame, paddingBottom: insets.bottom + space.xxl, paddingTop: insets.top + BELOW_CLOSE };

  useEffect(() => {
    // The invite is in hand now; a later sign-in should not reopen it.
    void setPending(null);
  }, [setPending]);

  const view = inviteView(preview, accept);
  // Offline there is nothing on the way: the offline note is an answer, shown at once, not a skeleton.
  const loading = view.kind === 'loading' && !offline;
  const seen = useSkeletonSeen(loading);
  if (view.kind === 'added') {
    return <AddedMoment destination={view.destination} tripId={view.tripId} />;
  }
  if (view.kind === 'yours') {
    return <Redirect href={{ params: { id: view.tripId }, pathname: '/trip/[id]' }} />;
  }
  if (view.kind === 'refused') {
    const { body, title } = REFUSAL[view.reason];
    return <Refusal body={body} title={title} />;
  }
  return (
    <View style={styles.fill}>
      {/* The invite crossfades in over its pass-shaped placeholder when it lands after the screen
          opened (F1); an answer inside 300 ms is simply there. */}
      <SkeletonReveal
        loading={loading}
        skeleton={
          <View style={[styles.fill, pagePadding]}>
            <InviteSkeleton label={t('common.loading')} />
          </View>
        }
        style={styles.fill}
      >
        {view.kind === 'invite' ? (
          <InviteDetails
            accepting={view.accepting}
            consents={consents}
            invite={view.invite}
            onAccepted={setAccept}
            onConsentsChange={setConsents}
            pagePadding={pagePadding}
            problem={view.problem}
            seen={seen}
            token={token}
          />
        ) : (
          // Still waiting on the preview, but not loading: offline, so nothing is on the way.
          <View style={[styles.fill, pagePadding]}>
            <QuietState text={t('invite.offline')} />
          </View>
        )}
      </SkeletonReveal>
      <CloseCorner />
    </View>
  );
}

/**
 * Where an invite link lands (`citius://invite?token=…`). Signed out, the token is kept on the
 * phone and the traveller signs in first; signed in, they see what the invite is for and accept it.
 */
export default function Invite() {
  return (
    <OwnInsets>
      <InviteLink />
    </OwnInsets>
  );
}

function InviteLink() {
  const { t } = useI18n();
  const { gate } = useCustomerSession();
  const params = useLocalSearchParams<{ token?: string }>();
  const token = params.token ? parseInviteToken(params.token) : null;
  const [, setPending] = useStoredValue<string | null>(PENDING_INVITE_KEY, null);
  if (!token) {
    return <Refusal body="invite.invalidBody" title="invite.invalidTitle" />;
  }
  if (gate.kind === 'signedIn') {
    return <InviteForAccount token={token} />;
  }
  return (
    <MessageScreen
      actions={
        <Button
          label={t('invite.signIn')}
          onPress={() => {
            void setPending(token).then(() => router.replace('/sign-in'));
          }}
        />
      }
      icon={{ ios: 'airplane', md: 'flight' }}
      kicker={t('invite.kicker')}
      text={t('invite.signedOutBody')}
      title={t('invite.signedOutTitle')}
    />
  );
}

const styles = StyleSheet.create({
  box: {
    alignItems: 'center',
    borderRadius: corners.small,
    borderWidth: 2,
    height: 26,
    justifyContent: 'center',
    marginTop: 1,
    width: 26,
  },
  check: { alignItems: 'flex-start', flexDirection: 'row', gap: space.md, paddingVertical: space.sm },
  consent: { gap: space.sm },
  corner: { position: 'absolute', zIndex: 1 },
  fill: { flex: 1 },
  header: { gap: 2 },
  page: { gap: space.xl },
});
