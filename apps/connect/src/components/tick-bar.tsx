import { motion, useAppTheme } from '@citius/ui';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { cubicBezier, useReducedMotion } from 'react-native-reanimated';

import { layoutTicks, TICK_LINE_GAP, type TickGroup, type TickRun } from '@/features/headcount/tick-layout';

const SWEEP_EASE = cubicBezier(...motion.easeInOut);
const SWEEP_WIDTH = 48;

/** One run of ticks: plain views, nothing animated, so 300 ticks cost 300 still views. */
function Run({ color, gap, run, tick }: { color: string; gap: number; run: TickRun; tick: number }) {
  return Array.from({ length: run.count }, (_, index) => (
    <View
      key={index}
      style={{ backgroundColor: color, borderRadius: Math.min(2, tick / 2), marginLeft: index === 0 ? run.lead : gap, width: tick }}
    />
  ));
}

/**
 * The tick bar (board pick 20): one thin tick per traveller, split by bus, marked first in each
 * bus. Ticks keep a fixed width and the bar reads from the left like a ruler; a big group takes
 * thinner ticks and then more lines (see `layoutTicks`). Everyone here: the marked ticks turn
 * success and one sheen crosses the bar once (a single view, transform and opacity only). Screen
 * readers hear it as one figure.
 */
export function TickBar({ groups, height = 34 }: { groups: readonly TickGroup[]; height?: number }) {
  const theme = useAppTheme();
  const reduced = useReducedMotion();
  const [width, setWidth] = useState(0);
  const marked = groups.reduce((sum, group) => sum + Math.min(group.marked, group.total), 0);
  const total = groups.reduce((sum, group) => sum + group.total, 0);
  const complete = total > 0 && marked >= total;
  // The sheen plays when the count becomes complete, not when a complete count opens.
  const [wasComplete, setWasComplete] = useState(complete);
  const [sweeps, setSweeps] = useState(0);
  if (wasComplete !== complete) {
    setWasComplete(complete);
    if (complete) setSweeps((count) => count + 1);
  }
  const layout = layoutTicks(groups, width, height);
  const barHeight = layout.lines.length > 1 ? layout.lines.length * layout.lineHeight + (layout.lines.length - 1) * TICK_LINE_GAP : height;
  const on = complete ? theme.color.success : theme.color.accent;
  return (
    <View
      accessibilityLabel={`${marked} of ${total} marked here`}
      accessible
      onLayout={(event) => setWidth(Math.floor(event.nativeEvent.layout.width))}
      style={[styles.bar, { height: barHeight }]}
    >
      {layout.lines.map((line, index) => (
        <View key={index} style={[styles.line, { height: layout.lineHeight, marginTop: index === 0 ? 0 : TICK_LINE_GAP }]}>
          {line.map((run, runIndex) => (
            <Run color={run.on ? on : theme.color.tickOff} gap={layout.gap} key={runIndex} run={run} tick={layout.tick} />
          ))}
        </View>
      ))}
      {sweeps > 0 && !reduced && width > 0 ? (
        <Animated.View
          key={sweeps}
          pointerEvents="none"
          style={[
            styles.sheen,
            {
              animationDuration: 520,
              animationFillMode: 'forwards',
              animationName: {
                from: { opacity: 0.9, transform: [{ translateX: -SWEEP_WIDTH }] },
                to: { opacity: 0, transform: [{ translateX: width }] },
              },
              animationTimingFunction: SWEEP_EASE,
              backgroundColor: theme.color.card,
            },
          ]}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { overflow: 'hidden' },
  line: { flexDirection: 'row' },
  sheen: { bottom: 0, left: 0, opacity: 0, position: 'absolute', top: 0, width: SWEEP_WIDTH },
});
