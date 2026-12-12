import { CSS_EASE_IN_OUT, CSS_EASE_OUT, motion, useAppTheme, useReducedMotion } from '@citius/ui';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { layoutTicks, TICK_LINE_GAP, type TickGroup, type TickRun } from '@/features/headcount/tick-layout';
import { clearOf } from '@/lib/clear';

const SWEEP_WIDTH = 48;
/** How strongly the sheen lightens the ticks it crosses, at its middle. */
const SWEEP_STRENGTH = 0.8;
/** A tick's colour moving to on, where ticking is occasional (F13); nothing moves. */
const TICK_FADE = { transitionDuration: motion.quick, transitionProperty: 'backgroundColor', transitionTimingFunction: CSS_EASE_OUT } as const;

/**
 * Every tick of each line, keyed by its place in the whole bar, so a tap that marks one traveller
 * changes one tick's colour and nothing remounts. Plain views, nothing animated: 300 ticks cost 300
 * still views.
 */
function placed(lines: readonly TickRun[][]) {
  let place = 0;
  return lines.map((line) => {
    const start = place;
    const ticks = line.flatMap((run) =>
      Array.from({ length: run.count }, (_, offset) => {
        const tick = { lead: offset === 0 ? run.lead : null, on: run.on, place };
        place += 1;
        return tick;
      })
    );
    return { start, ticks };
  });
}

/**
 * The tick bar (board pick 20): one thin tick per traveller, split by bus, marked first in each
 * bus. Ticks keep a fixed width and the bar reads from the left like a ruler; a big group takes
 * thinner ticks and then more lines (see `layoutTicks`). Everyone here: the marked ticks turn
 * success and one sheen crosses the bar once, from `motion.sheenAt` after the tap, so the stop's
 * moment ends by 600 ms (CH1, I23: a single view, translateX only, none under reduced motion).
 * Ticks change colour at once by default: the headcount marks 100+ a day (R8). `animate` moves
 * the colour over 150 ms, for a bar ticked now and then (an announcement's acknowledgements, F13).
 * Screen readers hear it as one figure.
 */
export function TickBar({
  animate = false,
  groups,
  height = 34,
  label = 'marked here',
  night = false,
}: {
  animate?: boolean;
  groups: readonly TickGroup[];
  height?: number;
  /** What the count is, after "9 of 14" for screen readers. */
  label?: string;
  /** On the night poster or a photo (Direction A): lime ticks on a faint white track. */
  night?: boolean;
}) {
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
  const on = complete ? (night ? theme.color.onDarkSuccess : theme.color.success) : night ? theme.color.progressOnPhoto : theme.color.accent;
  const off = night ? theme.color.progressTrackOnPhoto : theme.color.tickOff;
  const sheen = night ? theme.color.onGlass : theme.color.card;
  return (
    <View
      accessibilityLabel={`${marked} of ${total} ${label}`}
      accessible
      onLayout={(event) => setWidth(Math.floor(event.nativeEvent.layout.width))}
      style={[styles.bar, { height: barHeight }]}
    >
      {placed(layout.lines).map(({ start, ticks }) => (
        <View key={start} style={[styles.line, { height: layout.lineHeight, marginTop: start === 0 ? 0 : TICK_LINE_GAP }]}>
          {ticks.map((tick) => {
            const style = {
              backgroundColor: tick.on ? on : off,
              borderRadius: Math.min(2, layout.tick / 2),
              marginLeft: tick.lead ?? layout.gap,
              width: layout.tick,
            };
            return animate ? <Animated.View key={tick.place} style={[style, TICK_FADE]} /> : <View key={tick.place} style={style} />;
          })}
        </View>
      ))}
      {sweeps > 0 && !reduced && width > 0 ? (
        <Animated.View
          key={sweeps}
          pointerEvents="none"
          style={[
            styles.sheen,
            {
              animationDelay: motion.sheenAt,
              animationDuration: motion.sheen,
              animationFillMode: 'forwards',
              animationName: { from: { transform: [{ translateX: -SWEEP_WIDTH }] }, to: { transform: [{ translateX: width }] } },
              animationTimingFunction: CSS_EASE_IN_OUT,
            },
          ]}
          testID="tick-sheen"
        >
          <LinearGradient
            colors={[clearOf(sheen), sheen, clearOf(sheen)]}
            end={{ x: 1, y: 0.5 }}
            start={{ x: 0, y: 0.5 }}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { overflow: 'hidden' },
  line: { flexDirection: 'row' },
  // Parked off the bar's left edge (the bar clips it) until its delay runs out.
  sheen: { bottom: 0, left: 0, opacity: SWEEP_STRENGTH, position: 'absolute', top: 0, transform: [{ translateX: -SWEEP_WIDTH }], width: SWEEP_WIDTH },
});
