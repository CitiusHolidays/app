import { useAppTheme, useLargeText } from '@citius/ui';
import { Image } from 'expo-image';
import { type ComponentRef, type ReactNode, type Ref, useRef, useState } from 'react';
import { type StyleProp, StyleSheet, useWindowDimensions, View, type ViewStyle } from 'react-native';

import { Sky } from '@/components/sky';
import { SKY_SIZE } from '@/components/sky-picture';

import { windowSizes } from './sizes';
import { GLASS, SHADE_TRAVEL, WINDOW, WINDOW_ART, windowLight, type WindowSize } from './window-art';

/** The drawn sky in the glass, in units: a little wider than it, the picture's own shape. */
const SKY_WIDTH = 33.28;

/** How far in from the glass's edges a plain rectangle stays inside its round corners, as a share of the corner. */
const INSIDE = 0.3;

/**
 * One layer of the window. A large window is drawn from the small picture until every large one
 * is on screen, then all of them change in one frame, so it is never seen half drawn. The small
 * picture stays under the large one, clear, so a window going back to it has it at once.
 */
function Piece({ large, onShown, onSmallShown, ready, small, style }: { large: number | null; onShown: () => void; onSmallShown: () => void; ready: boolean; small: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[StyleSheet.absoluteFill, style]}>
      <Image
        accessible={false}
        contentFit="fill"
        onDisplay={onSmallShown}
        onError={onSmallShown}
        priority="high"
        source={small}
        style={[StyleSheet.absoluteFill, large !== null && ready ? styles.waiting : null]}
        testID="window-small"
        transition={0}
      />
      {large === null ? null : (
        <Image
          accessible={false}
          contentFit="fill"
          onDisplay={onShown}
          onError={onShown}
          priority="high"
          source={large}
          style={[StyleSheet.absoluteFill, ready ? null : styles.waiting]}
          testID="window-large"
          transition={0}
        />
      )}
    </View>
  );
}

/** How many pictures a window is made of. */
const LAYERS = 3;

/**
 * Which pictures have come on screen, by layer. All three small ones, or large ones, make the
 * window `drawn`: until then nothing of it shows, never its bare glass. All three large ones make it `ready`.
 */
function useArtReady(size: WindowSize, onReady?: () => void) {
  const arrived = useRef(new Set<string>());
  const small = useRef(new Set<string>());
  const [drawn, setDrawn] = useState(false);
  const [ready, setReady] = useState(false);
  // A window going back to its small pictures starts over the next time it is large.
  if (size === 'small' && ready) setReady(false);
  const shown = (layer: string) => () => {
    if (ready || size === 'small') return;
    arrived.current.add(layer);
    if (arrived.current.size < LAYERS) return;
    arrived.current.clear();
    setReady(true);
    setDrawn(true);
    onReady?.();
  };
  const smallShown = (layer: string) => () => {
    small.current.add(layer);
    if (small.current.size === LAYERS) setDrawn(true);
  };
  return { drawn, ready, shown, smallShown };
}

export interface TripWindowProps {
  /** What is seen through the glass, from its top left; the drawn sky when there is nothing else. Left out while the shade is shut. */
  children?: ReactNode;
  /** A plain rectangle inside the glass, for a trip to grow out of. */
  frame?: Ref<ComponentRef<typeof View>>;
  /** Every large picture is on screen. */
  onReady?: () => void;
  size: WindowSize;
  /** How far down the drawn sky starts, in units: further down shows its first light under a low shade. */
  skyTop?: number;
  style?: StyleProp<ViewStyle>;
  unit: number;
  /** How far up the shade is, 0 shut to 1. */
  up: number;
}

/**
 * A plane window onto a place, with the shade pulled down over it. A picture: what it shows is said by the words beside it.
 */
export function TripWindow({ children, frame, onReady, size, skyTop = 0, style, unit, up }: TripWindowProps) {
  const theme = useAppTheme();
  const { drawn, ready, shown, smallShown } = useArtReady(size, onReady);
  const art = WINDOW_ART[theme.scheme];
  const large = size === 'large' ? art.large : null;
  const light = windowLight(up);
  const whole = { height: WINDOW.height * unit, width: WINDOW.width * unit };
  const glass: ViewStyle = { borderRadius: GLASS.radius * unit, height: GLASS.height * unit, left: GLASS.left * unit, top: GLASS.top * unit, width: GLASS.width * unit };
  const skyWidth = SKY_WIDTH * unit;
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none" style={[whole, style, drawn ? null : styles.waiting]}>
      <View style={[styles.glass, glass, { backgroundColor: theme.color.cloud }]}>
        {/* Shut, there is nothing to see and nothing to load. */}
        {up > 0 ? (
          <View style={StyleSheet.absoluteFill}>
            {children ?? (
              <Sky style={{ height: (skyWidth * SKY_SIZE.height) / SKY_SIZE.width, left: (GLASS.width * unit - skyWidth) / 2, position: 'absolute', top: skyTop * unit, width: skyWidth }} />
            )}
          </View>
        ) : null}
        {frame ? <View collapsable={false} ref={frame} style={[styles.inside, { bottom: 18 * INSIDE * unit, left: GLASS.radius * INSIDE * unit, right: GLASS.radius * INSIDE * unit, top: 18 * INSIDE * unit }]} /> : null}
      </View>
      <Piece large={large?.back ?? null} onShown={shown('back')} onSmallShown={smallShown('back')} ready={ready} small={art.small.back} />
      <View style={[styles.glass, glass]}>
        <Piece
          large={large?.shade ?? null}
          onShown={shown('shade')}
          onSmallShown={smallShown('shade')}
          ready={ready}
          small={art.small.shade}
          style={{ ...whole, bottom: undefined, left: -GLASS.left * unit, right: undefined, top: -GLASS.top * unit, transform: [{ translateY: -up * SHADE_TRAVEL * unit }] }}
        />
      </View>
      <Piece large={large?.frame[light] ?? null} onShown={shown('frame')} onSmallShown={smallShown('frame')} ready={ready} small={art.small.frame[light]} />
    </View>
  );
}

/** The wall carrying on: a shut window beside the last one, never a stop of its own. */
export function WallWindow({ size }: { size: WindowSize | null }) {
  const { height, width } = useWindowDimensions();
  const sizes = windowSizes({ height, large: useLargeText(), width });
  if (!size) return null;
  return <TripWindow size={size} style={[styles.wall, { left: sizes.pitch - sizes.outset }]} unit={sizes.unit} up={0} />;
}

const styles = StyleSheet.create({
  glass: { overflow: 'hidden', position: 'absolute' },
  inside: { position: 'absolute' },
  waiting: { opacity: 0 },
  wall: { position: 'absolute', top: 0 },
});
