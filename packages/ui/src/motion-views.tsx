import type { ReactNode } from "react";
import type { StyleProp, TextStyle, ViewStyle } from "react-native";
import Animated, { FadeIn, FadeOut, LayoutAnimationConfig, ReduceMotion } from "react-native-reanimated";

import { ARRIVE, EASE_OUT, TEXT_SWAP_IN, TEXT_SWAP_OUT, usePop, useRiseIn, useSurfaceIn } from "./entrances";
import { Text, type TextProps } from "./primitives";
import { useReducedMotion } from "./reduced-motion";
import { motion } from "./tokens";

/** One line of a short group arriving together; `index` places it in the stagger (past the fifth, it is simply there). */
export function Rise({ children, delay, index = 0, style }: { children: ReactNode; delay?: number; index?: number; style?: StyleProp<ViewStyle> }) {
  const entering = useRiseIn(index, delay);
  return (
    <Animated.View entering={entering} style={style}>
      {children}
    </Animated.View>
  );
}

/** A surface arriving whole, settling from 96%; `index` places it among others arriving with it. */
export function SurfaceIn({ children, index = 0, style }: { children: ReactNode; index?: number; style?: StyleProp<ViewStyle> }) {
  const entering = useSurfaceIn(index);
  return (
    <Animated.View entering={entering} style={style}>
      {children}
    </Animated.View>
  );
}

/** A rare moment's mark (a success badge, an empty state's icon) popping into place once; `rotate` opts in to a turn. */
export function Pop({
  children,
  delay,
  duration,
  rotate,
  style,
}: {
  children: ReactNode;
  delay?: number;
  duration?: number;
  rotate?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const pop = usePop(delay, duration, rotate);
  return <Animated.View style={[style, pop]}>{children}</Animated.View>;
}

/**
 * Wraps content that replaces a placeholder inside a screen: it fades in (250 ms ease-out) when it
 * arrives after loading, and shows at once when it was already there as the screen opened (the
 * screen wraps its blocks in `LayoutAnimationConfig skipEntering`).
 */
export function Arrive({ children, gap }: { children: ReactNode; gap?: number }) {
  return (
    <Animated.View entering={ARRIVE} style={gap === undefined ? undefined : { gap }}>
      {children}
    </Animated.View>
  );
}

/** Reduced motion: the words cross-fade in place, with no rise (120 ms each way). */
const SWAP_FADE_IN = FadeIn.duration(motion.colorChange).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);
const SWAP_FADE_OUT = FadeOut.duration(motion.colorChange).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);

/**
 * A line of words that swaps in place when they change (F4: "Bus 07:30" becoming "Bus 09:00", a
 * stop's name): the new words rise 4 pt as they fade in (150 ms) while the old leave up 4 pt (100
 * ms). The first words are simply there, and nothing plays as the line goes. Reduced motion: a
 * 120 ms cross-fade, no rise. `style` goes on the line's box (`{ flexShrink: 1 }` in a row), and
 * `textStyle` on the words (`useOneLine`, in a bar).
 */
export function SwapText({
  children,
  style,
  textStyle,
  ...text
}: Omit<TextProps, "children" | "style"> & { children: string; style?: StyleProp<ViewStyle>; textStyle?: StyleProp<TextStyle> }) {
  const reduced = useReducedMotion();
  return (
    <LayoutAnimationConfig skipEntering skipExiting>
      <Animated.View entering={reduced ? SWAP_FADE_IN : TEXT_SWAP_IN} exiting={reduced ? SWAP_FADE_OUT : TEXT_SWAP_OUT} key={children} style={style}>
        <Text {...text} style={textStyle}>
          {children}
        </Text>
      </Animated.View>
    </LayoutAnimationConfig>
  );
}
