import { FADE_IN, Text, useAppTheme, useReducedMotion } from '@citius/ui';
import { Fragment, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import type { MapStop } from '@/components/map/stop-map';
import { type View as MapView, moveOf, onScreen } from '@/features/map/camera';
import { wordsOf } from '@/features/map/trip-map';

const NUMBER = 26;
/** The pin and the ring as the map draws them, their edge of 2 included. */
const DOT = 30;
const RING = 40;

/**
 * The numbers and names of the pager's pins, written by the app over the resting map. On an iPhone the map's own words
 * can stay away after it has come to rest (a ring with no number and no name), so what a pin says never waits for them.
 * While the map moves they are away, and come back once it is there.
 */
export function PinWords({ height, low, still, stops, view, width }: { height: number; low: boolean; /** No streets move under them. */ still: boolean; stops: readonly MapStop[]; view: MapView; width: number }) {
  const { color } = useAppTheme();
  const reduced = useReducedMotion();
  const [rest, setRest] = useState({ after: 0, view });
  if (rest.view !== view) setRest({ after: reduced || still ? 0 : moveOf(rest.view, view).ms, view });
  const ink = { ahead: color.ink, done: color.quiet, live: color.onNowMark };
  const inks = new Map(stops.map((stop) => [stop.key, ink[stop.look]]));
  return (
    <Animated.View
      accessibilityElementsHidden
      entering={rest.after ? FADE_IN.delay(rest.after) : undefined}
      importantForAccessibility="no-hide-descendants"
      key={`${view.lat} ${view.lng} ${view.zoom}`}
      pointerEvents="none"
      style={[styles.all, { height }]}
      testID="pin-words"
    >
      {wordsOf(stops, view, { height, low, width }).map(({ key, name, number, x, y }) => (
        <View key={key} style={styles.pin}>
          <View style={[styles.number, { left: x - NUMBER / 2, top: y - NUMBER / 2 }]}>
            <Text allowFontScaling={false} style={{ color: inks.get(key) }} tabular variant="label">
              {number}
            </Text>
          </View>
          {name ? (
            <Text
              allowFontScaling={false}
              numberOfLines={2}
              style={[styles.name, { left: name.left, textAlign: low ? 'left' : 'center', textShadowColor: color.mapGround, top: name.top, width: name.width }]}
              variant="label"
            >
              {name.text}
            </Text>
          ) : null}
        </View>
      ))}
    </Animated.View>
  );
}

/** The pins and the ring themselves, for as long as there is no map to draw them. */
export function PinDots({ at, height, stops, view, width }: { at: string | null; height: number; stops: readonly MapStop[]; view: MapView; width: number }) {
  const { color } = useAppTheme();
  const look = { ahead: [color.paper, color.mapPinEdge], done: [color.mapBlock, color.mapPinEdge], live: [color.nowMark, color.nowMark] } as const;
  const disc = ({ x, y }: { x: number; y: number }, size: number, [backgroundColor, borderColor]: readonly [string, string]) => ({ backgroundColor, borderColor, borderRadius: size / 2, height: size, left: x - size / 2, top: y - size / 2, width: size });
  // The page's own over the others.
  const dots = [...stops].reverse().map((stop) => {
    const spot = onScreen(stop, view, width, height);
    return (
      <Fragment key={stop.key}>
        {stop.key === at ? <View style={[styles.disc, disc(spot, RING, [color.paper, color.ink])]} testID="pin-ring" /> : null}
        <View style={[styles.disc, disc(spot, DOT, look[stop.look])]} testID="pin-dot" />
      </Fragment>
    );
  });
  return <>{dots}</>;
}

const styles = StyleSheet.create({
  disc: { borderWidth: 2, position: 'absolute' },
  all: { left: 0, position: 'absolute', right: 0, top: 0 },
  name: { position: 'absolute', textShadowRadius: 3 },
  number: { alignItems: 'center', height: NUMBER, justifyContent: 'center', position: 'absolute', width: NUMBER },
  pin: StyleSheet.absoluteFill,
});
