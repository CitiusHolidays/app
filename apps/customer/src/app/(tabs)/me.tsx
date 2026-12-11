import { customerApi } from '@citius/backend/customer';
import { useToday } from '@citius/core/clock';
import { Icon, ListCard, Row, SectionTitle, space, TAB_BAR_CLEARANCE, Text, useAppTheme } from '@citius/ui';
import Constants from 'expo-constants';
import { useState } from 'react';
import { router } from 'expo-router';
import { useQuery } from 'convex/react';
import { Alert, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { StatusBarBackdrop, useJourneysScroll } from '@/components/journeys/top-backdrop';
import { CallButton } from '@/components/kit';
import { MeCover } from '@/components/me-cover';
import { photoBand, veilIn } from '@/components/status-veil';
import { meCoverHeight, meCoverPhoto } from '@/features/account/me-cover';
import { useCustomerSession } from '@/features/session/session';
import { CITIUS_EMAIL, CITIUS_OFFICES, PRIVACY_URL, TERMS_URL } from '@/features/support/contacts';
import { featuredTrip } from '@/features/trips/model';
import { useTrips } from '@/features/trips/use-trips';
import { useI18n } from '@/i18n/i18n';
import { openUrl } from '@/lib/open-url';

/**
 * The account, language, help and legal links, sign-out and account deletion, under a cover: the
 * next (or current) trip's destination with the traveller's name on it (`MeCover`). The status
 * icons are light while the photo is under them and follow the paper once its lip reaches them.
 */
export default function Me() {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { height: screenHeight } = useWindowDimensions();
  const { language, t } = useI18n();
  const { live, signOut } = useCustomerSession();
  const profile = useQuery(customerApi.getMyProfile.ref, live ? {} : 'skip');
  const trips = useTrips();
  // The cover follows the calendar day: the trip under way, else the next one.
  const today = useToday();
  const travellerName = trips.data?.find((trip) => trip.travellerName)?.travellerName ?? null;
  // An email-link account has no name of its own, so Citius's record of the traveller comes first.
  const name = travellerName || profile?.name?.trim() || t('me.traveller');
  const photo = meCoverPhoto(featuredTrip(trips.data ?? [], today), trips.status === 'loading');
  const restHeight = meCoverHeight(screenHeight);
  // The cover grows past its rest height at a large text size; the status bar follows its real edge.
  const [laidOut, setLaidOut] = useState<number | null>(null);
  const cover = laidOut ?? restHeight;
  // Where the paper lip reaches the status bar: light icons over the photo above it (Journeys' cover does the same).
  const edge = cover - insets.top - theme.radius.hero;
  const { onScroll, scrollY } = useJourneysScroll(edge);
  const confirmSignOut = () =>
    Alert.alert(t('me.signOutConfirmTitle'), t('me.signOutConfirmBody'), [
      { style: 'cancel', text: t('common.cancel') },
      { onPress: () => void signOut(), style: 'destructive', text: t('me.signOut') },
    ]);
  return (
    <View style={{ backgroundColor: theme.color.ground, flex: 1 }}>
      <Animated.ScrollView contentInsetAdjustmentBehavior="never" onScroll={onScroll} scrollEventThrottle={16} style={{ backgroundColor: theme.color.ground }}>
        <MeCover email={profile?.email ?? null} height={restHeight} name={name} onHeight={setLaidOut} photo={photo} scrollY={scrollY} />
        <View
          style={{
            backgroundColor: theme.color.ground,
            borderTopLeftRadius: theme.radius.hero,
            borderTopRightRadius: theme.radius.hero,
            gap: space.lg + 4,
            marginTop: -theme.radius.hero,
            paddingBottom: insets.bottom + TAB_BAR_CLEARANCE,
            paddingHorizontal: theme.frame,
            paddingTop: space.xl,
          }}
        >
          <ListCard>
            <Row
              chevron
              last
              leading={<Icon color={theme.color.primary} ios="globe" md="language" />}
              onPress={() => router.push('/language')}
              subtitle={language.nativeName}
              title={t('me.language')}
            />
          </ListCard>

          <View style={{ gap: space.sm }}>
            <SectionTitle>{t('me.help')}</SectionTitle>
            <ListCard>
              {CITIUS_OFFICES.map((office) => (
                <Row
                  key={office.city}
                  leading={<Icon color={theme.color.primary} ios="building.2" md="apartment" />}
                  subtitle={office.displayPhone}
                  title={t('trip.office', { city: office.city })}
                  trailing={<CallButton label={t('common.call', { name: t('trip.office', { city: office.city }) })} phone={office.dialPhone} />}
                />
              ))}
              <Row
                chevron
                last
                leading={<Icon color={theme.color.primary} ios="envelope" md="mail" />}
                onPress={() => openUrl(`mailto:${CITIUS_EMAIL}`)}
                subtitle={CITIUS_EMAIL}
                title={t('trip.officeEmail')}
              />
            </ListCard>
          </View>

          <ListCard>
            <Row chevron leading={<Icon color={theme.color.muted} ios="hand.raised" md="privacy_tip" />} onPress={() => openUrl(PRIVACY_URL)} title={t('me.privacy')} />
            <Row chevron leading={<Icon color={theme.color.muted} ios="doc.text" md="description" />} onPress={() => openUrl(TERMS_URL)} title={t('me.terms')} />
            <Row chevron last leading={<Icon color={theme.color.muted} ios="textformat" md="text_fields" />} onPress={() => router.push('/licences')} title={t('me.licences')} />
          </ListCard>

          <ListCard>
            <Row chevron leading={<Icon color={theme.color.ink} ios="rectangle.portrait.and.arrow.right" md="logout" />} onPress={confirmSignOut} title={t('me.signOut')} />
            <Row
              chevron
              last
              leading={<Icon color={theme.color.danger} ios="trash" md="delete" />}
              onPress={() => router.push('/delete-account')}
              title={t('me.delete')}
            />
          </ListCard>

          <Text style={{ textAlign: 'center' }} tone="muted" variant="label">
            {t('me.version', { version: Constants.expoConfig?.version ?? '1.0.0' })}
          </Text>
        </View>
      </Animated.ScrollView>
      {/* Over the cover, the photo's own night under the clock as the title nears it; the ground's
          veil takes over as the paper lip reaches the bar, and the photo's band goes. */}
      <StatusBarBackdrop colour={theme.color.photoBase} scrollY={scrollY} stops={photoBand(space.md, edge)} />
      <StatusBarBackdrop scrollY={scrollY} stops={veilIn([edge - space.md, edge])} />
    </View>
  );
}
