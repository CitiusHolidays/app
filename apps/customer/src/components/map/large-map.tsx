import { Button, haptic, PressableScale, RoundButton, space, Text, useAppTheme } from '@citius/ui';
import { usePathname } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Modal, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { corners } from '@/components/corners';
import { tilesOf } from '@/features/map/camera';
import { openPlace, type PlaceToOpen } from '@/features/map/links';
import { whenMapsAnswer } from '@/features/map/maps-answer';
import { MAP_CREDIT, MAP_CREDIT_URL } from '@/features/map/style';
import { keptView, onePerSpot, viewOf } from '@/features/map/trip-map';
import type { TripMap } from '@/features/map/use-trip-map';
import { useI18n } from '@/i18n/i18n';
import { openUrl } from '@/lib/open-url';

import { ClockBand } from './clock-band';
import { LazyMap } from './lazy-map';
import { NeedsInternet, useSheet } from './needs-internet';
import type { MapStop } from './stop-map';

export interface LargeMapStop extends MapStop {
  /** The stop as read out: "Stop 2 of 5: Hawa Mahal". */
  label: string;
  /** What the maps app opens for it; null: it has no button (`offered`). */
  open: PlaceToOpen | null;
  title: string;
}

/** How long the network has to draw the first streets, where the phone may have its own. */
const NETWORK_WAIT = 5000;
const stopKey = (stop: LargeMapStop) => stop.key;

/** Whether the map is to come from the network: while there is any, and it has not failed to bring the streets. */
function useNetwork(online: boolean) {
  // A phone can say it is on wifi with nothing behind it: streets that do not come from there are taken from the phone's copy.
  const [stuck, setStuck] = useState(false);
  const [came, setCame] = useState(false);
  // Seen to answer, the network has the map again, and all the time it needs. Twice, so that it never goes to and fro.
  const [backs, setBacks] = useState(0);
  const back = useCallback(() => {
    setStuck(false);
    setCame(true);
    setBacks((times) => times + 1);
  }, []);
  const waits = online && stuck && backs < 2;
  useEffect(() => (waits ? whenMapsAnswer(back) : undefined), [back, waits]);
  useEffect(() => {
    if (!online || came) return;
    const timer = setTimeout(() => setStuck(true), NETWORK_WAIT);
    return () => clearTimeout(timer);
  }, [came, online]);
  return { network: online && !stuck, setCame, setStuck };
}

/**
 * The map over the whole screen: moved and zoomed by hand, with every stop as a numbered button in order (the way
 * through it for a screen reader, which is told nothing of the map itself) and one button for the maps app.
 *
 * It draws from the network while there is any. Without, each stop has the map the phone holds around it, which can be
 * moved and brought closer, and stops where that ends.
 */
export function LargeMap({ initial, map, onClose, stops }: { initial: string; map: TripMap; /** With the stop it was left on. */ onClose: (stop: string) => void; stops: readonly LargeMapStop[] }) {
  const theme = useAppTheme();
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const [key, setKey] = useState(initial);
  const [size, setSize] = useState<{ height: number; width: number } | null>(null);
  const [panel, setPanel] = useState(0);
  const [first, setFirst] = useState(false);
  const stop = stops.find((item) => item.key === key) ?? stops[0];
  const { keptAt, online } = map;
  const { network, setCame, setStuck } = useNetwork(online);
  // Read anew as a copy comes to the phone, but not under a map that does without: it would go back to its stop.
  const read = network ? null : keptAt;
  const shown = useMemo(() => {
    if (!stop || !size || !panel) return null;
    const room = { height: size.height, open: size.height - panel, width: size.width };
    const kept = read && keptView(stop, stops, room, (tiles) => read(tiles) !== null);
    if (!kept || !read) return { from: null, view: viewOf(stop, stops, room) };
    return { bounds: kept.bounds, deepest: kept.deepest, from: read(tilesOf(kept.view, 1, 1, kept.deepest)), view: kept.view };
  }, [panel, read, size, stop, stops]);
  const kept = Boolean(shown?.from);
  const sight = useMemo(() => (size ? { height: size.height, open: size.height - panel, width: size.width } : undefined), [panel, size]);
  const { bare, onBlank, turn } = useSheet({ at: stop?.key ?? '', kept, line: map.line, online, setStuck });
  const tell = useCallback(
    (blank: boolean, idle: boolean) => {
      // Its ground is there, though it may still wait for more.
      if (!blank) setCame(true);
      onBlank(blank, idle);
    },
    [onBlank, setCame],
  );
  // A link or a notification opens its page under a window of the phone's own, where nobody sees it: this one makes way.
  const path = usePathname();
  const [opened] = useState(path);
  const leave = useRef(() => onClose(key));
  useEffect(() => {
    leave.current = () => onClose(key);
  }, [key, onClose]);
  useEffect(() => {
    if (path !== opened) leave.current();
  }, [opened, path]);
  const pick = (next: string) => {
    if (next !== key) haptic('selection');
    setKey(next);
  };
  if (!stop) return null;
  return (
    // Over the page, not in its place: an iPhone tells the app that it turned dark or light through the page's own view, and
    // not at all while that is out of the window (RCTSurfaceHostingView).
    <Modal animationType="slide" onRequestClose={() => onClose(key)} presentationStyle="overFullScreen" statusBarTranslucent navigationBarTranslucent visible>
      <View testID="large-map" onLayout={({ nativeEvent: { layout } }) => setSize({ height: layout.height, width: layout.width })} style={[styles.fill, { backgroundColor: theme.color.mapGround }]}>
        {shown ? (
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
            <LazyMap {...shown} at={stop.key} bare={bare} free onBlank={kept ? undefined : tell} onDrawn={() => setCame(true)} onFirst={first ? undefined : () => setFirst(true)} onLost={() => setFirst(false)} onStop={pick} sight={sight} stops={onePerSpot([stop, ...stops])} turn={turn} />
            {/* Android shows black for a map with no picture yet. */}
            {first ? null : <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: theme.color.mapGround }]} testID="large-map-cover" />}
          </View>
        ) : null}
        <ClockBand />
        <View pointerEvents="box-none" style={[styles.top, { paddingHorizontal: theme.frame, paddingTop: insets.top + space.sm }]}>
          <RoundButton accessibilityLabel={t('common.close')} hitSlop={8} icon={{ ios: 'xmark', md: 'close' }} onPress={() => onClose(key)} />
          <NeedsInternet shown={bare} />
        </View>
        <View testID="large-map-words" onLayout={(event) => setPanel(event.nativeEvent.layout.height)} style={styles.bottom}>
          <PressableScale accessibilityRole="link" hitSlop={{ top: 16 }} onPress={() => openUrl(MAP_CREDIT_URL)} style={[styles.credit, { backgroundColor: theme.color.mapGround }]}>
            <Text maxFontSizeMultiplier={1.4} tone="quiet" variant="label">
              {MAP_CREDIT}
            </Text>
          </PressableScale>
          <View style={[styles.card, { backgroundColor: theme.color.paper, borderTopLeftRadius: theme.radius.card, borderTopRightRadius: theme.radius.card, paddingBottom: insets.bottom + space.lg }]}>
            <FlatList
              contentContainerStyle={[styles.numbers, { paddingHorizontal: theme.frame }]}
              data={stops}
              extraData={stop.key}
              horizontal
              keyExtractor={stopKey}
              renderItem={({ item }) => {
                const on = item.key === stop.key;
                return (
                  <PressableScale
                    accessibilityLabel={item.label}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    onPress={() => pick(item.key)}
                    style={[styles.number, { backgroundColor: on ? theme.color.action : theme.color.fill, height: theme.minTarget, minWidth: theme.minTarget }]}
                  >
                    <Text maxFontSizeMultiplier={1.4} style={{ color: on ? theme.color.onAction : theme.color.ink }} tabular variant="bodyStrong">
                      {String(item.number)}
                    </Text>
                  </PressableScale>
                );
              }}
              showsHorizontalScrollIndicator={false}
            />
            <View style={[styles.words, { paddingHorizontal: theme.frame }]}>
              <Text numberOfLines={2} variant="section">
                {stop.title}
              </Text>
              {/* Its place is kept, so that the map does not move from stop to stop. */}
              <View accessibilityElementsHidden={!stop.open} importantForAccessibility={stop.open ? 'auto' : 'no-hide-descendants'} pointerEvents={stop.open ? 'auto' : 'none'} style={stop.open ? null : styles.held}>
                <Button label={t('about.openMaps')} onPress={() => (stop.open ? openPlace(stop.open) : undefined)} />
              </View>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  bottom: { bottom: 0, left: 0, position: 'absolute', right: 0 },
  card: { gap: space.md, paddingTop: space.lg },
  credit: { alignSelf: 'flex-start', borderTopRightRadius: corners.small, paddingHorizontal: space.sm, paddingVertical: 3 },
  fill: { flex: 1 },
  held: { opacity: 0 },
  number: { alignItems: 'center', borderRadius: corners.pill, justifyContent: 'center', paddingHorizontal: space.sm },
  numbers: { gap: space.sm },
  top: { alignItems: 'flex-start', flexDirection: 'row', gap: space.sm, left: 0, position: 'absolute', right: 0, top: 0 },
  words: { gap: space.md },
});
