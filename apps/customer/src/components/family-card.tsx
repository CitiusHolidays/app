import { customerApi, type ConsentState, PARENTAL_CONSENT_TEXT_VERSION, type TripDetail } from '@citius/backend/customer';
import { Banner, Button, Icon, space, StatusPill, Surface, Text, useAppTheme } from '@citius/ui';
import { useMutation } from 'convex/react';
import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import { useCustomerSession } from '@/features/session/session';
import { useI18n } from '@/i18n/i18n';
import type { MessageKey } from '@/i18n/locales/en';
import { haptic } from '@/lib/haptic';
import { logEvent } from '@/lib/safe-log';

type Minor = TripDetail['minors'][number];

/**
 * A consent change for one child: on its way to the server, or refused. Each child has its own, so
 * saving one child's consent never clears another's spinner or hides another's failure.
 */
type ConsentChange = { kind: 'saving' } | { kind: 'failed' };

/**
 * What one child's row shows. Convex holds a change made offline and sends it when the phone is
 * back online, so a change on its way while offline is `queued` (a calm note, nothing spinning),
 * and `sending` once the phone is online and the change is actually out; it ends when the server
 * answers.
 */
export function consentRow(change: ConsentChange | undefined, offline: boolean): 'idle' | 'queued' | 'sending' | 'failed' {
  if (!change) return 'idle';
  if (change.kind === 'failed') return 'failed';
  return offline ? 'queued' : 'sending';
}

const CONSENT_LABEL: Record<ConsentState, MessageKey> = {
  granted: 'trip.consentGiven',
  none: 'trip.consentNone',
  withdrawn: 'trip.consentWithdrawn',
};

/** The children the traveller guards, with their own consent and a way to give or withdraw it. */
export function FamilyCard({ detail, tripId }: { detail: TripDetail; tripId: string }) {
  const theme = useAppTheme();
  const { t } = useI18n();
  const { offline } = useCustomerSession();
  const setConsent = useMutation(customerApi.setParentalConsent.ref);
  const [changes, setChanges] = useState<Readonly<Partial<Record<string, ConsentChange>>>>({});
  const settle = (travellerId: string, change: ConsentChange | null) =>
    setChanges((current) => {
      const next = { ...current };
      if (change) next[travellerId] = change;
      else delete next[travellerId];
      return next;
    });
  const change = async (minor: Minor, action: 'granted' | 'withdrawn') => {
    settle(minor.travellerId, { kind: 'saving' });
    try {
      await setConsent({ action, minorTravellerId: minor.travellerId, textVersion: PARENTAL_CONSENT_TEXT_VERSION, tripId });
      haptic('success');
      settle(minor.travellerId, null);
    } catch (error) {
      logEvent('trip.consent-failed', error);
      settle(minor.travellerId, { kind: 'failed' });
    }
  };
  // Consent is recorded against the wording the traveller saw, so both directions show it first:
  // giving shows the same statement the invite asks them to tick.
  const ask = (minor: Minor) => {
    const name = minor.fullName.split(' ')[0] ?? minor.fullName;
    if (minor.consent === 'granted') {
      Alert.alert(t('trip.withdrawTitle', { name }), t('trip.withdrawBody', { name }), [
        { style: 'cancel', text: t('common.cancel') },
        { onPress: () => void change(minor, 'withdrawn'), style: 'destructive', text: t('trip.withdrawConsent') },
      ]);
    } else {
      Alert.alert(t('trip.giveTitle', { name }), t('invite.consentLabel', { name }), [
        { style: 'cancel', text: t('common.cancel') },
        { onPress: () => void change(minor, 'granted'), text: t('trip.giveConsent') },
      ]);
    }
  };
  return (
    <Surface style={{ gap: space.md }}>
      <Text accessibilityRole="header" variant="section">
        {t('trip.family')}
      </Text>
      {detail.minors.map((minor) => {
        const row = consentRow(changes[minor.travellerId], offline);
        return (
          <View key={minor.travellerId} style={{ gap: space.sm }}>
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: space.sm }}>
              <Text style={{ flex: 1 }} variant="bodyStrong">
                {minor.fullName}
              </Text>
              <StatusPill kind={minor.consent === 'granted' ? 'good' : 'attention'} label={t(CONSENT_LABEL[minor.consent])} />
            </View>
            <Button
              busy={row === 'sending'}
              // Waiting to send: a second tap would only queue the same change again.
              disabled={row === 'queued'}
              label={minor.consent === 'granted' ? t('trip.withdrawConsent') : t('trip.giveConsent')}
              onPress={() => ask(minor)}
              variant="secondary"
            />
            {row === 'queued' ? (
              <View accessibilityLiveRegion="polite" accessible style={styles.queued}>
                <Icon color={theme.color.warning} ios="icloud.and.arrow.up" md="cloud_upload" size={16} />
                <Text style={styles.queuedText} tone="warning" variant="secondary">
                  {t('trip.consentQueued')}
                </Text>
              </View>
            ) : null}
            {row === 'failed' ? (
              <Banner tone="danger">
                <Text accessibilityLiveRegion="polite" variant="secondary">
                  {t('trip.consentFailed')}
                </Text>
              </Banner>
            ) : null}
          </View>
        );
      })}
    </Surface>
  );
}

const styles = StyleSheet.create({
  queued: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  queuedText: { flex: 1 },
});
