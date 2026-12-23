import { Avatar, Icon, space, Text, useAppTheme } from '@citius/ui';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { corners } from '@/components/corners';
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
  onHeight,
  photo,
  scrollY,
}: {
  email: string | null;
  /** Its height at rest; it grows past it when large text needs the room. */
  height: number;
  name: string;
  /** Its laid-out height, once it is drawn (taller than `height` at a large text size). */
  onHeight?: (height: number) => void;
  photo: MeCoverPhoto | null;
  scrollY: SharedValue<number>;
}) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const place = photo ? (photo.place ?? t(HALLSTATT.place)) : null;
  return (
    // At least `height`, and taller when large text needs it, so the name never sits under the page.
    <View onLayout={(event) => onHeight?.(event.nativeEvent.layout.height)} style={{ backgroundColor: theme.color.navy, minHeight: height }}>
      {photo ? <HeroPhoto fallback={HALLSTATT.source} height={height} photo={photo.trip?.cover ?? null} scrollY={scrollY} /> : null}
      {/* Darkens the photo's top so the status bar's light icons and the title read on a bright sky. */}
      <LinearGradient
        colors={[theme.color.scrimTitle, theme.color.scrimTitle, theme.color.scrimClear]}
        locations={[0, (insets.top + TITLE_FOOT) / (insets.top + TOP_FADE), 1]}
        pointerEvents="none"
        style={[styles.topFade, { height: insets.top + TOP_FADE }]}
      />
      <View style={[styles.body, { paddingBottom: theme.radius.card + space.lg, paddingHorizontal: theme.frame, paddingTop: insets.top + space.md }]}>
        <Text accessibilityRole="header" tone="onNavy" variant="display">
          {t('me.title')}
        </Text>
        <View style={{ gap: space.md }}>
          <View style={[styles.ring, { borderColor: theme.color.glassEdge }]}>
            <Avatar name={name} size={64} tone="dark" />
          </View>
          <View accessible style={{ gap: space.xs }}>
            {/* The cover grows with its words, so the name and the address wrap whole at a large text
                size rather than losing their ends ("Signed in as…"). */}
            <Text tone="onNavy" variant="title">
              {name}
            </Text>
            {email ? (
              <Text style={{ color: theme.color.onPhotoMuted }} variant="secondary">
                {t('me.signedInAs', { email })}
              </Text>
            ) : null}
          </View>
          {place ? (
            <View importantForAccessibility="no-hide-descendants" style={styles.place}>
              <Icon color={theme.color.onPhotoMuted} ios="mappin" md="location_on" size={14} />
              <Text numberOfLines={1} style={{ color: theme.color.onPhotoMuted, flexShrink: 1 }} variant="meta">
                {place}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}

/** How far below the status bar the top darkening reaches: past the page title. */
const TOP_FADE = 144;
/** The page title's foot below the status bar at the largest text; down to it, white reads at 4.5:1 on any photo. */
const TITLE_FOOT = 80;

const styles = StyleSheet.create({
  body: { flex: 1, justifyContent: 'space-between' },
  place: { alignItems: 'center', flexDirection: 'row', gap: space.xs },
  ring: { alignSelf: 'flex-start', borderRadius: corners.pill, borderWidth: 2, padding: 2 },
  topFade: { left: 0, position: 'absolute', right: 0, top: 0 },
});
