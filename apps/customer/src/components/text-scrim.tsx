import { useAppTheme } from '@citius/ui';
import { StyleSheet, View } from 'react-native';

import { verticalGradient } from '@/components/gradient';
import { HERO_SHADE, RISE, tint, TURN } from '@/components/text-scrim-hero';

/** How far above its block of type the darkening starts to fade in, in points. */
export const TEXT_SCRIM_FADE = 72;

/**
 * The darkening under a block of white type on a photo. It is drawn by the block itself, so it
 * grows with the type: at the largest text sizes the title climbs into the sky and the darkening
 * climbs with it. A fade above the block, then from the block's first line down at least
 * `scrimTitle`, where white reads at 4.5:1 even over a white picture, deepening to `scrimFoot`.
 * `bleed` carries it past the block's padding to the photo's edges; the photo clips it.
 */
export function TextScrim({ bleed }: { bleed: { bottom: number; side: number } }) {
  const { scrimClear, scrimFoot, scrimTitle } = useAppTheme().color;
  const sides = { left: -bleed.side, right: -bleed.side };
  return (
    <>
      <View pointerEvents="none" style={[styles.fade, sides, verticalGradient([scrimClear, scrimTitle])]} testID="text-scrim-fade" />
      <View pointerEvents="none" style={[styles.under, sides, { bottom: -bleed.bottom }, verticalGradient([scrimTitle, scrimFoot])]} testID="text-scrim" />
    </>
  );
}

/**
 * The shade behind the trip header's words: the photo going down into deep water. Drawn by the
 * words, like `TextScrim`, so it climbs with them at large text; `water` is the photo's own pair
 * of colours. One shade serves every photo, as nothing says how white a photo is under the words.
 */
export function HeroShade({ bleed, sky, water }: { bleed: { bottom: number; side: number }; sky: boolean; water: { foot: string; lake: string } }) {
  const { rise, turn } = HERO_SHADE[sky ? 'sky' : 'photo'];
  const last = turn.alpha.length - 1;
  const sides = { left: -bleed.side, right: -bleed.side };
  return (
    <>
      <View
        pointerEvents="none"
        style={[styles.rise, sides, verticalGradient(rise.alpha.map((alpha) => tint(water.lake, alpha)), rise.at)]}
        testID="text-scrim-fade"
      />
      <View
        pointerEvents="none"
        style={[styles.turn, sides, verticalGradient(turn.alpha.map((alpha, index) => tint(index === last ? water.foot : water.lake, alpha)), turn.at)]}
        testID="text-scrim"
      />
      <View
        pointerEvents="none"
        style={[styles.foot, sides, { bottom: -bleed.bottom }, verticalGradient([tint(water.foot, turn.alpha[last]!), tint(water.foot, 1)])]}
      />
    </>
  );
}

/** The shade under the clock, over a photo: strong behind the status bar, `clock` points tall, then gone. */
export function ClockShade({ clock, colour }: { clock: number; colour: string }) {
  const { alpha, fade } = HERO_SHADE.clock;
  const height = clock + fade[2];
  // The clock's figures end about a fifth of the bar above its foot.
  const stops = [0, clock * 0.78, clock + fade[0], clock + fade[1], height].map((stop) => stop / height);
  return <View pointerEvents="none" style={[styles.clock, { height }, verticalGradient(alpha.map((strength) => tint(colour, strength)), stops)]} />;
}

const styles = StyleSheet.create({
  clock: { left: 0, position: 'absolute', right: 0, top: 0 },
  foot: { position: 'absolute', top: TURN },
  rise: { height: RISE, position: 'absolute', top: -RISE },
  turn: { height: TURN, position: 'absolute', top: 0 },
  fade: { height: TEXT_SCRIM_FADE, position: 'absolute', top: -TEXT_SCRIM_FADE },
  under: { position: 'absolute', top: 0 },
});
