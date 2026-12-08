import type { ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import Animated from "react-native-reanimated";

import { ARRIVE, usePop, useRiseIn, useSurfaceIn } from "./entrances";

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
