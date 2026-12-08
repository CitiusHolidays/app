import { Avatar, Icon, space, Text, useAppTheme } from '@citius/ui';
import { StyleSheet, View } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HeroPhoto } from '@/components/trip/hero-photo';
import { HALLSTATT } from '@/features/auth/sign-in-artwork';
import type { MeCoverPhoto } from '@/features/account/me-cover';
import { useI18n } from '@/i18n/i18n';

/**
 * The top of Me (board pick 15): a photo edge to edge under the status bar, the page's title over
 * its top and the traveller's avatar, name and email on its darkened foot, with the place the photo
 * shows. It is the trip hero's photo (`HeroPhoto`): BlurHash first, then the sharp photo at the
 * screen's width, never a smaller one; pinned and stretched on a pull, drifting at half speed as
 * the page scrolls up under it. The cover's foot tucks under the page's paper lip.
 */
export function MeCover({
  email,
  height,
  name,
  photo,
  scrollY,
}: {
  email: string | null;
  height: number;
  name: string;
  photo: MeCoverPhoto | null;
  scrollY: SharedValue<number>;
}) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const place = photo ? (photo.place ?? t(HALLSTATT.place)) : null;
  return (
    <View style={{ backgroundColor: theme.color.photoBase, height }}>
      {photo ? <HeroPhoto fallback={HALLSTATT.source} height={height} photo={photo.trip?.cover ?? null} scrollY={scrollY} /> : null}
      <View style={[styles.body, { paddingBottom: theme.radius.hero + space.lg, paddingHorizontal: theme.frame, paddingTop: insets.top + space.md }]}>
        <Text accessibilityRole="header" tone="onDark" variant="display">
          {t('me.title')}
        </Text>
        <View style={{ gap: space.md }}>
          <View style={[styles.ring, { borderColor: theme.color.glassEdge }]}>
            <Avatar name={name} size={64} tone="dark" />
          </View>
          <View accessible style={{ gap: space.xs }}>
            <Text numberOfLines={2} tone="onDark" variant="title">
              {name}
            </Text>
            {email ? (
              <Text numberOfLines={1} style={{ color: theme.color.onPhotoMuted }} variant="secondary">
                {t('me.signedInAs', { email })}
              </Text>
            ) : null}
          </View>
          {place ? (
            <View importantForAccessibility="no-hide-descendants" style={styles.place}>
              <Icon color={theme.color.onPhotoMuted} ios="mappin" md="location_on" size={14} />
              <Text numberOfLines={1} style={{ color: theme.color.onPhotoMuted, flexShrink: 1 }} variant="mono">
                {place}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, justifyContent: 'space-between' },
  place: { alignItems: 'center', flexDirection: 'row', gap: space.xs },
  ring: { alignSelf: 'flex-start', borderRadius: 36, borderWidth: 2, padding: 2 },
});
