import { useAppTheme } from '@citius/ui';
import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

import { flightMotion } from './flight';
import { type Course, nearerAbout, span, undone, wallAt, WALL_HOLE } from './flight-geometry';
import { SHADE_TRAVEL, WINDOW, WINDOW_ART, windowLight } from './window-art';

const { progress, wall } = flightMotion;

/** How far the wall runs on past its window, in points: beyond any phone's edge from anywhere on it. */
const WALL = 2400;
/** Two pieces of wall lie this far over each other, so no line shows between them. */
const OVER = 1;

const holeOf = (unit: number) => ({ height: (WALL_HOLE.bottom - WALL_HOLE.top) * unit, left: WALL_HOLE.left * unit, top: WALL_HOLE.top * unit, width: (WALL_HOLE.right - WALL_HOLE.left) * unit });

/**
 * The bare wall around the window, over all that really stands on it. It comes as the window sets
 * off and goes on the way back as soon as Journeys is there again, so the title, the other windows,
 * the words and the rows fade in their own places.
 */
function PlainWall({ unit }: { unit: number }) {
  const { paper } = useAppTheme().color;
  const { height, left, top, width } = holeOf(unit);
  const across = { backgroundColor: paper, height: WALL, left: -WALL, width: 2 * WALL };
  const upright = { backgroundColor: paper, height: height + 2 * OVER, top: top - OVER, width: WALL };
  const there = useAnimatedStyle(() => ({ opacity: wall.get() }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, there]} testID="flight-wall">
      <View style={[styles.piece, across, { top: top - WALL }]} />
      <View style={[styles.piece, across, { top: top + height }]} />
      <View style={[styles.piece, upright, { left: left - WALL }]} />
      <View style={[styles.piece, upright, { left: left + width }]} />
    </Animated.View>
  );
}

/**
 * How far down the window's picture Journeys' title reaches, in units (`windowSizes`, `lift`): it
 * stands in front of the moulding's soft edge there.
 */
const UNDER_TITLE = 7;

/**
 * The moulding. The strip of it that the title stands in front of comes and goes with the wall:
 * without the wall it is Journeys' own that is seen, with the title over it.
 */
function Moulding({ children, unit }: { children: (part: 'edge' | 'whole') => ReactNode; unit: number }) {
  const [height, width, edge] = [WINDOW.height * unit, WINDOW.width * unit, UNDER_TITLE * unit];
  const there = useAnimatedStyle(() => ({ opacity: wall.get() }));
  return (
    <>
      <Animated.View style={[styles.piece, styles.clip, { height: edge + OVER, width }, there]}>
        <View style={{ height, width }}>{children('edge')}</View>
      </Animated.View>
      <View style={[styles.piece, styles.clip, { height: height - edge, top: edge, width }]}>
        <View style={[styles.piece, { height, top: -edge, width }]}>{children('whole')}</View>
      </View>
    </>
  );
}

/** What is seen of its children through the window's hole. A plain rectangle, which costs nothing to clip. */
function Through({ children, unit }: { children: ReactNode; unit: number }) {
  const hole = holeOf(unit);
  return (
    <View style={[styles.piece, styles.clip, hole]}>
      <View style={[styles.piece, { height: WINDOW.height * unit, left: -hole.left, top: -hole.top, width: WINDOW.width * unit }]}>{children}</View>
    </View>
  );
}

/**
 * The tapped window coming nearer (`flight-geometry.ts`), and the place (`children`, drawn where it
 * is on the screen) behind it. The same pictures as the window on Journeys, in the same place and
 * order, there from the first frame to the last. Its shade goes up first. All else on Journeys is
 * Journeys itself, which comes nearer with it.
 */
export function FlightWindow({ children, course, onShown, up }: { children: ReactNode; course: Course; onShown: (part: string) => void; up: number }) {
  const theme = useAppTheme();
  const { screen, unit } = course;
  const art = WINDOW_ART[theme.scheme].large;
  const frame = art.frame[windowLight(up)];
  const size = { height: WINDOW.height * unit, width: WINDOW.width * unit };
  const at = { left: course.centre.x - size.width / 2, top: course.centre.y - size.height / 2 };
  const nearer = useAnimatedStyle(() => {
    const { scale, x, y } = wallAt(course, progress.get());
    return { transform: [{ translateX: x }, { translateY: y }, { scale }] };
  });
  const still = useAnimatedStyle(() => {
    const { scale, x, y } = undone(nearerAbout(course, progress.get(), { x: screen.width / 2, y: screen.height / 2 }));
    return { transform: [{ translateX: x }, { translateY: y }, { scale }] };
  });
  const lifted = useAnimatedStyle(() => ({ transform: [{ translateY: -(up + (1.1 - up) * span(progress.get(), 0, 0.3)) * SHADE_TRAVEL * unit }] }));
  const piece = (part: string, source: number) => (
    <Image accessible={false} contentFit="fill" onDisplay={() => onShown(part)} onError={() => onShown(part)} priority="high" source={source} style={StyleSheet.absoluteFill} testID={`flight-${part}`} transition={0} />
  );
  return (
    <Animated.View style={[styles.piece, size, at, nearer]} testID="flight-window">
      <Through unit={unit}>
        <Animated.View style={[styles.piece, { height: screen.height, left: -at.left, top: -at.top, width: screen.width }, still]}>{children}</Animated.View>
      </Through>
      {piece('back', art.back)}
      <Through unit={unit}>
        <Animated.View style={[StyleSheet.absoluteFill, lifted]}>{piece('shade', art.shade)}</Animated.View>
      </Through>
      <PlainWall unit={unit} />
      <Moulding unit={unit}>{(part) => (part === 'edge' ? <Image accessible={false} contentFit="fill" priority="high" source={frame} style={StyleSheet.absoluteFill} transition={0} /> : piece('frame', frame))}</Moulding>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  piece: { position: 'absolute' },
});
