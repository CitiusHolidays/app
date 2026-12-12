import { useAppTheme } from '@citius/ui';
import { StyleSheet, View } from 'react-native';

import { verticalGradient } from '@/components/gradient';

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

const styles = StyleSheet.create({
  fade: { height: TEXT_SCRIM_FADE, position: 'absolute', top: -TEXT_SCRIM_FADE },
  under: { position: 'absolute', top: 0 },
});
