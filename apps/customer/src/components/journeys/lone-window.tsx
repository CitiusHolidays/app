import { Button, Text, useLargeText } from '@citius/ui';
import type { ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { useI18n } from '@/i18n/i18n';

import { INVITE_SHADE } from './shade';
import { windowSizes } from './sizes';
import { TripWindow, WallWindow } from './trip-window';
import { FIRST_LIGHT } from './window-art';
import { WindowWords } from './window-words';

/** One window with nobody's trip behind it, the wall carrying on beside it, and words in their usual place. */
function LoneWindow({ children, name, up = 0 }: { children: ReactNode; name: string; up?: number }) {
  const { height, width } = useWindowDimensions();
  const sizes = windowSizes({ height, large: useLargeText(), width });
  return (
    <View style={styles.wall}>
      <TripWindow size="large" skyTop={FIRST_LIGHT} style={{ marginLeft: -sizes.outset }} unit={sizes.unit} up={up} />
      <WallWindow size="large" />
      <WindowWords name={name}>{children}</WindowWords>
    </View>
  );
}

/** First run: a real window, shut, and how a trip gets here. */
export function NoTrips() {
  const { t } = useI18n();
  return (
    <LoneWindow name={t('journeys.emptyTitle')}>
      <Text tone="quiet" variant="secondary">
        {t('journeys.emptyBody')}
      </Text>
    </LoneWindow>
  );
}

/** Offline (or signed out) with no trips saved on this phone. */
export function TripsNotSaved() {
  const { t } = useI18n();
  return (
    <LoneWindow name={t('journeys.notSavedTitle')}>
      <Text tone="quiet" variant="secondary">
        {t('common.notSaved')}
      </Text>
    </LoneWindow>
  );
}

/** An invite and no trips yet: first light under the shade, and the way in. */
export function InviteWindow({ onPress }: { onPress: () => void }) {
  const { t } = useI18n();
  return (
    <LoneWindow name={t('pass.waitingTitle')} up={INVITE_SHADE}>
      <Text tone="quiet" variant="secondary">
        {t('pass.waitingMeta')}
      </Text>
      <Button label={t('pass.waitingAction')} onPress={onPress} outerStyle={styles.button} />
    </LoneWindow>
  );
}

const styles = StyleSheet.create({
  button: { marginTop: 14 },
  wall: { overflow: 'hidden' },
});
