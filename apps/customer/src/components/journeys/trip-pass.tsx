import type { InvitePreview } from '@citius/backend/customer';
import { space, Text, useAppTheme } from '@citius/ui';
import { StyleSheet, View } from 'react-native';

import { DestinationCover } from '@/components/destination-cover';
import { DESTINATION_TYPE } from '@/components/destination-type';
import { wholeWord } from '@/components/one-line';
import { datesAndNights } from '@/features/trips/labels';
import { useI18n } from '@/i18n/i18n';

import { PassChips, PassPaper, PassRule } from './invite-pass';
import { TRIP_PASS_WINDOW } from './sizes';

/** The trip an invite is for: null while Citius Holidays has not opened it in the app yet. */
export type InviteTrip = Extract<InvitePreview, { status: 'valid' }>['trip'];

/**
 * The trip an invite is for, drawn as a pass before the traveller accepts it (board pick 14,
 * SCREENS C11): the Journeys pass's paper, slot and blue ink, with the destination's photo in a
 * window as on the Journeys cards (its BlurHash at once, then the sharp photo, never a smaller
 * one in its place), the destination in the serif on its darkened foot, then the dates and the
 * group's code as small chips, a dotted rule, and what accepting gives. A trip not open in the app
 * yet shows the poster and says so.
 */
export function TripPass({ trip }: { trip: InviteTrip }) {
  const theme = useAppTheme();
  const i18n = useI18n();
  const { t } = i18n;
  const chips = trip ? [datesAndNights(i18n, trip), trip.groupCode ? t('trip.group', { code: trip.groupCode }) : null].filter((chip) => chip !== null) : [];
  return (
    <PassPaper>
      <View style={[styles.window, { backgroundColor: theme.color.navy, borderRadius: theme.radius.inner }]}>
        <DestinationCover photo={trip?.cover ?? null} priority="high" />
        <View style={styles.foot}>
          {trip ? (
            <Text {...wholeWord(trip.destination)} style={DESTINATION_TYPE.invite} tone="onNavy" variant="display">
              {trip.destination}
            </Text>
          ) : (
            <Text tone="onNavy">{t('invite.tripHidden')}</Text>
          )}
        </View>
      </View>
      <View style={styles.lines}>
        <Text tone="link" variant="meta">
          {t('pass.kicker')}
        </Text>
        {chips.length ? <PassChips labels={chips} /> : null}
      </View>
      <PassRule />
      <Text tone="quiet" variant="secondary">
        {t('invite.body')}
      </Text>
    </PassPaper>
  );
}

const styles = StyleSheet.create({
  foot: { flex: 1, justifyContent: 'flex-end', padding: space.lg },
  lines: { gap: space.md },
  window: { height: TRIP_PASS_WINDOW, overflow: 'hidden' },
});
