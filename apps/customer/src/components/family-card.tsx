import type { ConsentState, TripDetail } from '@citius/backend/customer';
import { useLiveCollection } from '@citius/data';
import { Banner, Button, Icon, space, StatusPill, Surface, Text, useAppTheme, useLargeText } from '@citius/ui';
import { useEffect, useRef } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import { useLineInSight } from '@/components/trip/line-in-sight';
import { useCustomerSession } from '@/features/session/session';
import { CITIUS_EMAIL } from '@/features/support/contacts';
import { chooseConsentAtTurn, forgetMissed } from '@/features/trips/consent-choice';
import {
  CONSENT_PREFIX,
  type ConsentAction,
  type ConsentChange,
  consentLine,
  consentRow,
  consentRowKey,
  isHeld,
  isOpen,
  type SavedConsent,
  type ShownConsent,
  shownConsent,
  toldOf,
} from '@/features/trips/consent-row';
import { chooseConsent, consentKey, forgetConsent, useConsentChanges } from '@/features/trips/consent-send';
import { useI18n } from '@/i18n/i18n';
import type { MessageKey } from '@/i18n/locales/en';
import { useAppStore } from '@/lib/app-store';
import { openUrl } from '@/lib/open-url';
import { useAnnounce } from '@/lib/use-announce';

type Minor = TripDetail['minors'][number];

const CONSENT_LABEL: Record<ConsentState, MessageKey> = {
  granted: 'trip.consentGiven',
  none: 'trip.consentNone',
  withdrawn: 'trip.consentWithdrawn',
};

interface ChildProps {
  change: ConsentChange | undefined;
  minor: Minor;
  offline: boolean;
  onAsk: () => void;
  saved: SavedConsent | undefined;
  shown: ShownConsent;
  /** Not known yet whether a choice for this child is open, or at which turn a new one would be made. */
  waits: boolean;
}

/** One child: their consent, the button that changes it, and what became of the last choice when there is something to say. */
function ChildConsent({ change, minor, offline, onAsk, saved, shown, waits }: ChildProps) {
  const { t } = useI18n();
  const large = useLargeText();
  const { consent } = shown;
  const row = consentRow(change, consent);
  const line = consentLine(change, saved, shown);
  useAnnounce(line ? t(line) : null);
  const lineBox = useLineInSight(line);
  return (
    <View style={{ gap: space.sm }}>
      <View style={large ? styles.nameStack : styles.nameRow}>
        <Text style={styles.name} variant="bodyStrong">
          {minor.fullName}
        </Text>
        <StatusPill kind={consent === 'granted' ? 'good' : 'attention'} label={t(CONSENT_LABEL[consent])} />
      </View>
      {line === 'trip.consentContact' ? (
        // Withdrawing in the app cannot work now, so the way to Citius stands in its place.
        <Button label={t('trip.officeEmail')} onPress={() => openUrl(`mailto:${CITIUS_EMAIL}`)} variant="secondary" />
      ) : (
        <Button
          // Sent without an answer, the server may hold the choice: it stays on its way until the trip has been read anew.
          busy={row === 'sending' || row === 'unanswered'}
          disabled={offline || waits || isOpen(saved)}
          label={consent === 'granted' ? t('trip.withdrawConsent') : t('trip.giveConsent')}
          onPress={onAsk}
          variant="secondary"
        />
      )}
      {line ? (
        // Not knowing yet is no failure, so it is not red.
        <View collapsable={false} ref={lineBox}>
          <Banner tone={line === 'trip.consentUnknown' ? 'neutral' : 'danger'}>
            <Text accessibilityLiveRegion="polite" variant="secondary">
              {t(line)}
            </Text>
          </Banner>
        </View>
      ) : null}
    </View>
  );
}

/**
 * The children the traveller guards, with their own consent and a way to give or withdraw it.
 *
 * @param live the trip is the server's own answer, not the copy saved on the phone
 */
export function FamilyCard({ detail, live, tripId }: { detail: TripDetail; live: boolean; tripId: string }) {
  const theme = useAppTheme();
  const { t } = useI18n();
  const { offline } = useCustomerSession();
  const { live: store } = useAppStore();
  useAnnounce(offline ? t('trip.consentOffline') : null);
  const changes = useConsentChanges();
  const [rows, loaded] = useLiveCollection<SavedConsent>(store, CONSENT_PREFIX);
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
    for (const minor of detail.minors) {
      const { travellerId } = minor;
      const saved = rows.get(consentRowKey(tripId, travellerId));
      const shown = shownConsent(minor, saved, live);
      const key = consentKey(tripId, travellerId);
      // One the phone has saved ends with the server's answer to it.
      if (!isOpen(saved) && isHeld(changes[key], shown.consent)) forgetConsent(key);
      if (saved?.kind === 'settled' && saved.missed && !toldOf(saved, shown)) forgetMissed(store, tripId, travellerId);
    }
  }, [changes, detail.minors, live, rows, store, tripId]);
  // Consent is recorded against the wording the traveller saw, so both directions show it first:
  // giving shows the same statement the invite asks them to tick.
  const ask = ({ fullName, travellerId: minorTravellerId }: Minor, { consent, turn }: ShownConsent) => {
    const name = fullName.split(' ')[0] ?? fullName;
    const choose = (action: ConsentAction) => {
      if (!canChoose.current) return;
      if (turn === undefined) chooseConsent({ action, minorTravellerId, tripId });
      else void chooseConsentAtTurn(store, { action, minorTravellerId, seenTurn: turn, tripId });
    };
    if (consent === 'granted') {
      Alert.alert(t('trip.withdrawTitle', { name }), t('trip.withdrawBody', { name }), [
        { style: 'cancel', text: t('common.cancel') },
        { onPress: () => choose('withdrawn'), style: 'destructive', text: t('trip.withdrawConsent') },
      ]);
    } else {
      Alert.alert(t('trip.giveTitle', { name }), t('invite.consentLabel', { name }), [
        { style: 'cancel', text: t('common.cancel') },
        { onPress: () => choose('granted'), text: t('trip.giveConsent') },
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
        const saved = rows.get(consentRowKey(tripId, minor.travellerId));
        const shown = shownConsent(minor, saved, live);
        return (
          <ChildConsent
            change={changes[consentKey(tripId, minor.travellerId)]}
            key={minor.travellerId}
            minor={minor}
            offline={offline}
            onAsk={() => ask(minor, shown)}
            saved={saved}
            shown={shown}
            waits={shown.waits || (!loaded && shown.turn !== undefined)}
          />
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
