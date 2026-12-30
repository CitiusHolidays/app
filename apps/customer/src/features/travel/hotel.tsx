import type { TripStay } from '@citius/backend/customer';
import { Button, Icon, ICON_TEXT_SCALE_MAX, NOTICE_IN, NOTICE_OUT, NoticeRoom, PressableScale, space, Text, useAppTheme, useLargeText, wholeWordScale } from '@citius/ui';
import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Animated, { LayoutAnimationConfig } from 'react-native-reanimated';

import { useCardRoom, WholeText } from '@/features/checklist/whole-text';
import { openHotel, type PlaceToOpen } from '@/features/map/links';
import { useHotelSearch } from '@/features/map/search';
import { useI18n } from '@/i18n/i18n';
import { openUrl } from '@/lib/open-url';

import { NowMark } from './flight-lines';
import { dialled } from './phone-number';
import { isStayTonight, localDay } from './travel';
import { stayWords, written } from './words';

/** What the chevron and its gap take beside a hotel's name, at its largest. */
const CHEVRON_ROOM = Math.round(18 * ICON_TEXT_SCALE_MAX) + space.md;

/** What a hotel opens to. */
function hotelParts(stay: TripStay, map: PlaceToOpen | null) {
  const phone = written(stay.phone);
  const number = phone && dialled(phone);
  return { address: written(stay.address), map, note: written(stay.note), number, /** A number the phone cannot dial is still there to read. */ phone: number ? null : phone };
}

/** Map and Call, side by side; at a large text size each on a line. */
function HotelActions({ map, name, number }: { map: PlaceToOpen | null; name: string; number: string | null }) {
  const theme = useAppTheme();
  const { t } = useI18n();
  const large = useLargeText();
  return (
    <View style={large ? styles.actionsLarge : styles.actions}>
      {map ? (
        <View style={large ? null : styles.action}>
          <Button accessibilityLabel={t(Platform.OS === 'ios' ? 'travel.googleMapLabel' : 'plan.mapLabel', { place: name })} icon={<Icon color={theme.color.link} ios="map" md="map" scaleWithText />} label={t('plan.map')} onPress={() => openHotel(map)} variant="secondary" />
        </View>
      ) : null}
      {number ? (
        <View style={large ? null : styles.action}>
          <Button accessibilityLabel={t('common.call', { name })} icon={<Icon color={theme.color.link} ios="phone" md="call" scaleWithText />} label={t('trip.actionCall')} onPress={() => openUrl(`tel:${number}`)} variant="secondary" />
        </View>
      ) : null}
    </View>
  );
}

/** The address in reading size, to show a driver, what Citius wrote, then Map and Call. */
function HotelDetails({ name, parts }: { name: string; parts: ReturnType<typeof hotelParts> }) {
  const theme = useAppTheme();
  const { address, map, note, number, phone } = parts;
  return (
    <View style={styles.details}>
      {address ? <WholeText selectable>{address}</WholeText> : null}
      {phone ? (
        <Text selectable tabular tone="quiet" variant="secondary">
          {phone}
        </Text>
      ) : null}
      {note ? (
        <View style={{ backgroundColor: theme.color.fill, borderRadius: theme.radius.inner, padding: space.md }}>
          <WholeText taken={space.md * 2} variant="secondary">
            {note}
          </WholeText>
        </View>
      ) : null}
      {map || number ? <HotelActions map={map} name={name} number={number} /> : null}
    </View>
  );
}

/**
 * One hotel: its name, place and dates, and under them the address, a map and a call. Tonight's is
 * open from the start; any other opens with a tap, the rows under it sliding to make room.
 */
export function Hotel({ destination, stay, today }: { destination: string; stay: TripStay; today: number }) {
  const theme = useAppTheme();
  const i18n = useI18n();
  const tonight = isStayTonight(stay, today);
  /** The traveller's own choice, once made. */
  const [chosen, setChosen] = useState<boolean | null>(null);
  const { section } = theme.type;
  // The largest size its longest word fits the row at, a hyphen being a place to break. A longer one is drawn smaller, but never under the size of the page's own words: past that it breaks.
  const fits = wholeWordScale(stay.name.replace(/[-\u2010]/g, '$& '), useCardRoom(CHEVRON_ROOM), 1);
  const nameSize = Math.max(theme.type.body.fontSize, Math.min(section.fontSize, fits));
  const nameScale = Math.max(1, Math.min(section.maxFontSizeMultiplier ?? fits, fits / nameSize));
  const map = useHotelSearch({ destination, query: stay.mapPlace ?? '', said: [stay.city, stay.address] });
  const parts = hotelParts(stay, map);
  const opens = Object.values(parts).some(Boolean);
  const open = opens && (chosen ?? tonight);
  const over = (localDay(stay.checkOutDate) ?? Infinity) < today;
  const line = stayWords(i18n, stay);
  const label = [tonight ? i18n.t('travel.tonight') : null, stay.name, line].filter(Boolean).join(', ');
  const words = (
    <View style={styles.words}>
      {tonight ? <NowMark>{i18n.t('travel.tonight')}</NowMark> : null}
      <Text maxFontSizeMultiplier={nameScale} style={{ fontSize: nameSize }} tone={over ? 'quiet' : 'ink'} variant="section">
        {stay.name}
      </Text>
      {line ? (
        <WholeText taken={CHEVRON_ROOM} tone="quiet" variant="secondary">
          {line}
        </WholeText>
      ) : null}
    </View>
  );
  if (!opens) {
    return (
      <View accessibilityLabel={label} accessible style={styles.row}>
        {words}
      </View>
    );
  }
  return (
    <View>
      <PressableScale accessibilityLabel={label} accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setChosen(!open)} style={[styles.row, { minHeight: theme.minTarget }]}>
        {words}
        <Icon color={theme.color.quiet} ios={open ? 'chevron.up' : 'chevron.down'} md={open ? 'expand_less' : 'expand_more'} scaleWithText size={18} />
      </PressableScale>
      <NoticeRoom shown={open}>
        <LayoutAnimationConfig skipEntering>
          {open ? (
            <Animated.View entering={NOTICE_IN} exiting={NOTICE_OUT}>
              <HotelDetails name={stay.name} parts={parts} />
            </Animated.View>
          ) : null}
        </LayoutAnimationConfig>
      </NoticeRoom>
    </View>
  );
}

const styles = StyleSheet.create({
  action: { flex: 1 },
  actions: { flexDirection: 'row', gap: space.sm },
  // At a large text size each button takes a line, so its word is never broken.
  actionsLarge: { gap: space.sm },
  details: { gap: space.md, paddingBottom: space.lg },
  row: { alignItems: 'center', flexDirection: 'row', gap: space.md, paddingVertical: space.md },
  words: { flex: 1, gap: 2 },
});
