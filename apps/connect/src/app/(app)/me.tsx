import { Avatar, Banner, Button, ListCard, Row, SectionTitle, space, StatusPill, Tag, Text, useAppTheme } from '@citius/ui';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Platform, View } from 'react-native';

import { FieldRow } from '@/components/field-row';
import { Screen } from '@/components/kit';
import { useOutbox } from '@/features/expenses/outbox-context';
import { useFieldSync } from '@/features/field-sync/field-sync-context';
import { useCanReachServer } from '@/features/gate/reach';
import { useStaff, useStaffSession } from '@/features/gate/session';
import { signOutWarning, syncStatus, unsentWork } from '@/features/gate/unsent';
import { TRIP_PACK_TTL_DAYS } from '@/features/trip-pack/trip-pack';
import { useAppStore } from '@/lib/app-store';
import { useLargeText } from '@/lib/large-text';

/** The tour manager's own card, the phone's saved data, and sign out. */
export default function Me() {
  const theme = useAppTheme();
  // At large text the name wraps in full instead of being cut at two lines.
  const large = useLargeText();
  const staff = useStaff();
  const { signOut } = useStaffSession('signOut');
  const { persistent } = useAppStore();
  const outbox = useOutbox();
  const fieldSync = useFieldSync();
  const [busy, setBusy] = useState(false);
  const unsent = unsentWork(fieldSync.items, outbox.items);
  const sync = syncStatus(unsent);
  // The same rule as the freshness notice: no network, or a server that stopped answering.
  const offline = !useCanReachServer();
  const version = Constants.expoConfig?.version ?? 'Unknown';

  const doSignOut = () => {
    setBusy(true);
    void signOut().finally(() => setBusy(false));
  };
  const confirmSignOut = () => {
    const warning = signOutWarning(unsent);
    if (Platform.OS === 'web') {
      doSignOut();
      return;
    }
    Alert.alert('Sign out?', warning, [
      { style: 'cancel', text: 'Cancel' },
      { onPress: doSignOut, style: 'destructive', text: 'Sign out' },
    ]);
  };

  return (
    <Screen title="Me">
      <View
        accessible
        accessibilityLabel={`${staff.name}, ${staff.roles.join(', ') || 'No role yet'}`}
        style={{ backgroundColor: theme.color.dark, borderRadius: theme.radius.surface, gap: space.lg, padding: space.xl - 4 }}
      >
        <Avatar name={staff.name} size={64} tone="dark" />
        <View style={{ gap: space.md }}>
          <Text numberOfLines={large ? undefined : 2} tone="onDark" variant="section">
            {staff.name}
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {staff.roles.length > 0 ? (
              staff.roles.map((role) => <Tag key={role} label={role} tone="dark" />)
            ) : (
              <Tag label="No role yet" tone="dark" />
            )}
          </View>
        </View>
      </View>
      {offline ? (
        <Banner tone="attention">
          <Text variant="secondary">Offline. Your access is checked again when you reconnect.</Text>
        </Banner>
      ) : null}
      <View style={{ gap: space.md }}>
        <SectionTitle>On this phone</SectionTitle>
        <ListCard>
          <FieldRow
            // A soft hyphen in "announcements": at the largest text sizes it is wider than the card.
            subtitle={
              persistent
                ? `Trip packs, headcounts, announce\u00ADments and unsent expenses are stored encrypted, on this phone only: they are left out of phone backups. Trip packs are deleted ${TRIP_PACK_TTL_DAYS} days after the trip ends.`
                : 'This build cannot encrypt saved data, so nothing is kept after the app closes and offline use is off.'
            }
            subtitleLines={0}
            title="Offline data"
            trailing={<StatusPill kind={persistent ? 'good' : 'attention'} label={persistent ? 'Encrypted' : 'Off'} />}
          />
          <Row
            last
            subtitle="Receipt photos stay on this phone, left out of phone backups, until the expense is sent for approval, and are deleted then. Passports are never saved: a PDF scan is held in a temporary cache file only while it is on screen, and deleted when you close it or leave the app."
            subtitleLines={0}
            title="Receipts and documents"
          />
        </ListCard>
      </View>
      <View style={{ gap: space.md }}>
        <SectionTitle>App</SectionTitle>
        <ListCard>
          <FieldRow subtitle={sync.text} subtitleLines={0} title="Sync to the office" trailing={<StatusPill kind={sync.kind} label={sync.label} />} />
          <Row chevron onPress={() => router.push('/licences')} subtitle="The typefaces in this app" title="Licences" />
          <FieldRow
            accessibilityLabel={`App version, ${version}`}
            last
            title="App version"
            trailing={
              <Text accessibilityElementsHidden importantForAccessibility="no" tabular tone="muted" variant="secondary">
                {version}
              </Text>
            }
          />
        </ListCard>
      </View>
      <Button busy={busy} label="Sign out" onPress={confirmSignOut} variant="secondary" />
    </Screen>
  );
}
