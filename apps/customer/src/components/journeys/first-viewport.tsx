import { EASE_OUT, motion, staggerDelay, useReducedMotion } from '@citius/ui';
import { createContext, type ReactNode, use, useEffect, useState } from 'react';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

/**
 * CH7, an experiment behind a dev flag (`/dev/specimen`), for the owner to compare on a device:
 * the first time this Journeys shows trips, the lead cover and the next two cards rise 8 pt in,
 * 0, 40 and 70 ms apart, over 250 ms; every other card is simply there. Never on a refresh, and
 * never on a recycled card: each card decides once, as it mounts, and only inside the first
 * viewport's short window. Reduced motion: those cards fade in together, no rise.
 */
const FirstViewport = createContext(false);

/** How many cards rise: the lead cover and the two after it. */
const RISING = 3;

/**
 * Whether the trips on screen now are this Journeys' first: true from the render the first trips
 * arrive in until their entrance has had time to start, then false for good.
 */
export function useFirstViewport(on: boolean, hasTrips: boolean) {
  const [stage, setStage] = useState<'waiting' | 'now' | 'past'>('waiting');
  // Set while rendering (React's "adjust state on a prop change" pattern), so the first cards
  // mount already knowing.
  if (stage === 'waiting' && hasTrips) setStage(on ? 'now' : 'past');
  useEffect(() => {
    if (stage !== 'now') return;
    const timer = setTimeout(() => setStage('past'), motion.fast);
    return () => clearTimeout(timer);
  }, [stage]);
  return stage === 'now';
}

export function FirstViewportProvider({ children, value }: { children: ReactNode; value: boolean }) {
  return <FirstViewport value={value}>{children}</FirstViewport>;
}

function Rising({ children, delay, distance }: { children: ReactNode; delay: number; distance: number }) {
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.set(withDelay(delay, withTiming(1, { duration: motion.fast, easing: EASE_OUT })));
  }, [delay, progress]);
  const style = useAnimatedStyle(() => {
    const p = progress.get();
    return { opacity: p, transform: [{ translateY: (1 - p) * distance }] };
  });
  return <Animated.View style={style}>{children}</Animated.View>;
}

/** The `ordinal`-th card of Journeys (the lead cover is 0), rising in when CH7's experiment is on. */
export function FirstViewportRise({ children, ordinal }: { children: ReactNode; ordinal: number }) {
  const first = use(FirstViewport);
  const reduced = useReducedMotion();
  // Decided once, as the card mounts: a recycled card keeps its first answer.
  const [plan] = useState(() => (first && ordinal < RISING ? { delay: reduced ? 0 : (staggerDelay(ordinal) ?? 0), distance: reduced ? 0 : motion.rise } : null));
  if (!plan) return children;
  return (
    <Rising delay={plan.delay} distance={plan.distance}>
      {children}
    </Rising>
  );
}
