import { Avatar, Icon, space, Text, useAppTheme } from '@citius/ui';
import { StyleSheet, View } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { corners } from '@/components/corners';
import { verticalGradient } from '@/components/gradient';
import { HeroShade } from '@/components/text-scrim';
import { HERO_SHADE, tint } from '@/components/text-scrim-hero';
import { titleTop } from '@/components/title-top';
import { HeroPhoto } from '@/components/trip/hero-photo';
import { HALLSTATT } from '@/features/auth/sign-in-artwork';
import type { MeCoverPhoto } from '@/features/account/me-cover';
import { waterColours } from '@/features/trips/cover';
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
  const cover = photo?.trip?.cover ?? null;
  const water = cover ? waterColours(theme.color, cover) : { foot: theme.color.foot, lake: theme.color.lake };
  const foot = theme.radius.card + space.lg;
  const place = photo ? (photo.place ?? t(HALLSTATT.place)) : null;
  return (
    // At least `height`, and taller when large text needs it, so the name never sits under the page.
    <View onLayout={(event) => onHeight?.(event.nativeEvent.layout.height)} style={{ backgroundColor: theme.color.navy, minHeight: height }}>
      {photo ? <HeroPhoto fallback={HALLSTATT.source} height={height} photo={cover} scrollY={scrollY} shaded /> : null}
      {/* The trip header's own shade at the top, down past the title, so the clock and the title read on a bright sky. */}
      <View
        pointerEvents="none"
        style={[
          styles.topShade,
          { height: insets.top + TOP_FADE },
          verticalGradient([tint(water.lake, TOP_SHADE), tint(water.lake, TOP_SHADE), tint(water.lake, 0)], [0, (insets.top + TITLE_FOOT) / (insets.top + TOP_FADE), 1]),
        ]}
      />
      <View style={[styles.body, { paddingBottom: foot, paddingHorizontal: theme.frame, paddingTop: titleTop(insets.top) }]}>
        <Text accessibilityRole="header" style={styles.title} tone="onNavy" variant="display">
          {t('me.title')}
        </Text>
        <View style={{ gap: space.md }}>
          <View pointerEvents="none" style={styles.shade}>
            <HeroShade bleed={{ bottom: foot, side: theme.frame }} sky={false} water={water} />
          </View>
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
              <Icon color={theme.color.onPhotoMuted} ios="mappin" md="location_on" scaleWithText size={14} />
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

/** How strong the shade behind the title is, as behind the trip's own name, and how far below the status bar it has gone. */
const TOP_SHADE = HERO_SHADE.photo.turn.alpha[1];
const TOP_FADE = 136;
/** The page title's foot below the status bar at the largest text; down to it, the shade holds white at 4.5:1 on any photo. */
const TITLE_FOOT = 72;

const styles = StyleSheet.create({
  body: { flex: 1, justifyContent: 'space-between' },
  place: { alignItems: 'center', flexDirection: 'row', gap: space.xs },
  ring: { alignSelf: 'flex-start', borderRadius: corners.pill, borderWidth: 2, padding: 2 },
  // From behind the avatar, so it is at full strength by the name (38 points down), as in the trip's header.
  shade: { bottom: 0, left: 0, position: 'absolute', right: 0, top: 46 },
  // Over the words' shade, which climbs to it at a large text size.
  title: { zIndex: 1 },
  topShade: { left: 0, position: 'absolute', right: 0, top: 0 },
});
