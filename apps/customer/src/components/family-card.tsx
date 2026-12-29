import type { ConsentState, TripDetail } from '@citius/backend/customer';
import { Banner, Button, Icon, space, StatusPill, Surface, Text, useAppTheme, useLargeText } from '@citius/ui';
import { useEffect, useRef } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import { useCustomerSession } from '@/features/session/session';
import { type ConsentAction, consentRow, isHeld } from '@/features/trips/consent-row';
import { chooseConsent, consentKey, forgetConsent, useConsentChanges } from '@/features/trips/consent-send';
import { useI18n } from '@/i18n/i18n';
import type { MessageKey } from '@/i18n/locales/en';
import { useAnnounce } from '@/lib/use-announce';

type Minor = TripDetail['minors'][number];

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
  const large = useLargeText();
  useAnnounce(offline ? t('trip.consentOffline') : null);
  const changes = useConsentChanges();
  // The question can still be open when the network drops or the traveller is signed out (the card is then gone), so
  // its button asks how things are at that moment.
  const canChoose = useRef(false);
  useEffect(() => {
    canChoose.current = !offline;
    return () => {
      canChoose.current = false;
    };
  }, [offline]);
  useEffect(() => {
    for (const { consent, travellerId } of detail.minors) {
      const key = consentKey(tripId, travellerId);
      if (isHeld(changes[key], consent)) forgetConsent(key);
    }
  }, [changes, detail.minors, tripId]);
  const choose = (minor: Minor, action: ConsentAction) => {
    if (canChoose.current) chooseConsent({ action, minorTravellerId: minor.travellerId, tripId });
  };
  // Consent is recorded against the wording the traveller saw, so both directions show it first:
  // giving shows the same statement the invite asks them to tick.
  const ask = (minor: Minor) => {
    const name = minor.fullName.split(' ')[0] ?? minor.fullName;
    if (minor.consent === 'granted') {
      Alert.alert(t('trip.withdrawTitle', { name }), t('trip.withdrawBody', { name }), [
        { style: 'cancel', text: t('common.cancel') },
        { onPress: () => choose(minor, 'withdrawn'), style: 'destructive', text: t('trip.withdrawConsent') },
      ]);
    } else {
      Alert.alert(t('trip.giveTitle', { name }), t('invite.consentLabel', { name }), [
        { style: 'cancel', text: t('common.cancel') },
        { onPress: () => choose(minor, 'granted'), text: t('trip.giveConsent') },
      ]);
    }
  };
  return (
    <Surface style={{ gap: space.md }}>
      <Text accessibilityRole="header" variant="section">
        {t('trip.family')}
      </Text>
      {offline ? (
        <View accessibilityLiveRegion="polite" accessible style={styles.offline}>
          <Icon color={theme.color.now} ios="wifi.slash" md="wifi_off" scaleWithText size={16} />
          <Text style={styles.offlineText} tone="now" variant="secondary">
            {t('trip.consentOffline')}
          </Text>
        </View>
      ) : null}
      {detail.minors.map((minor) => {
        const change = changes[consentKey(tripId, minor.travellerId)];
        const row = consentRow(change, minor.consent);
        return (
          <View key={minor.travellerId} style={{ gap: space.sm }}>
            <View style={large ? styles.nameStack : styles.nameRow}>
              <Text style={styles.name} variant="bodyStrong">
                {minor.fullName}
              </Text>
              <StatusPill kind={minor.consent === 'granted' ? 'good' : 'attention'} label={t(CONSENT_LABEL[minor.consent])} />
            </View>
            <Button
              // Sent without an answer, the server may hold the choice: it stays on its way until the trip has been read anew.
              busy={row === 'sending' || row === 'unanswered'}
              disabled={offline}
              label={minor.consent === 'granted' ? t('trip.withdrawConsent') : t('trip.giveConsent')}
              onPress={() => ask(minor)}
              variant="secondary"
            />
            {row === 'failed' ? (
              <Banner tone="danger">
                <Text accessibilityLiveRegion="polite" variant="secondary">
                  {t(change?.action === 'withdrawn' ? 'trip.consentNotWithdrawn' : 'trip.consentFailed')}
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
  // The name takes the line's width beside its pill; at a large text size the pill goes under it,
  // so the name keeps the full line and is never squeezed into a letter per line ("g/u/e/s/t").
  // (A wrapping row does not do it: Yoga shrinks the name before it wraps the pill.)
  name: { flexShrink: 1 },
  nameRow: { alignItems: 'center', flexDirection: 'row', gap: space.sm, justifyContent: 'space-between' },
  nameStack: { alignItems: 'flex-start', gap: space.xs },
  offline: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  offlineText: { flex: 1 },
});
