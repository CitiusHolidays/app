import { CSS_EASE_IN_OUT, CSS_EASE_OUT, motion, Text, useAppTheme, useReducedMotion } from '@citius/ui';
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { captionsFit, layoutTicks, type TickGroup, type TickLayout, tickFill } from '@/features/headcount/tick-layout';
import { clearOf } from '@/lib/clear';

const SWEEP_WIDTH = 48;
/** How strongly the sheen lightens the ticks it crosses, at its middle. */
const SWEEP_STRENGTH = 0.8;
/** A tick filling, where ticking is occasional (F13): its fill, out of flow and childless, grows. */
const TICK_FILL = { transitionDuration: motion.quick, transitionProperty: 'height', transitionTimingFunction: CSS_EASE_OUT } as const;

/**
 * One bus's run of ticks: a track per tick with its fill from the bottom. Memoized on plain
 * numbers, so a mark redraws only its own bus's run, and a re-render of the screen redraws none.
 * Plain views: 30 ticks at most, two views each.
 */
const RunTicks = memo(function RunTicks({
  animate,
  gap,
  height,
  lead,
  marked,
  off,
  on,
  per,
  tick,
  ticks,
  total,
}: {
  animate: boolean;
  gap: number;
  height: number;
  lead: number;
  marked: number;
  off: string;
  on: string;
  per: number;
  tick: number;
  ticks: number;
  total: number;
}) {
  const radius = Math.min(2, tick / 2);
  return (
    <View style={[styles.run, { height, marginLeft: lead }]}>
      {Array.from({ length: ticks }, (_, index) => {
        const fill = tickFill({ marked, total }, per, index);
        return (
          <View key={index} style={[styles.track, { backgroundColor: off, borderRadius: radius, marginLeft: index === 0 ? 0 : gap, width: tick }]}>
            {animate ? (
              <Animated.View style={[styles.fill, { backgroundColor: on, borderRadius: radius, height: `${fill * 100}%` }, TICK_FILL]} />
            ) : fill > 0 ? (
              <View style={[styles.fill, { backgroundColor: on, borderRadius: radius, height: `${fill * 100}%` }]} />
            ) : null}
          </View>
        );
      })}
    </View>
  );
});

/**
 * The tick bar (board pick 20, mockup A): tall, separate ticks split by bus, one per traveller for
 * a small group and one per few travellers for a big one (see `layoutTicks`), each filling from
 * the bottom as its travellers are marked. `captions` puts each bus's count under its own run when
 * they fit (two or three buses). Everyone here: the ticks turn success and one sheen crosses the
 * bar once, from `motion.sheenAt` after the tap, so the stop's moment ends by 600 ms (CH1, I23: a
 * single view, translateX only, none under reduced motion). Ticks fill at once by default: the
 * headcount marks 100+ a day (R8). `animate` grows the fill over 150 ms, for a bar ticked now and
 * then (an announcement's acknowledgements, F13). Screen readers hear it as one figure.
 */
export function TickBar({
  animate = false,
  captions,
  groups,
  height = 24,
  label = 'marked here',
  night = false,
}: {
  animate?: boolean;
  /** Each group's caption, drawn under its run when the runs are wide enough (`captionsFit`). */
  captions?: readonly string[];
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
  const layout = layoutTicks(groups, width);
  const on = complete ? (night ? theme.color.onDarkSuccess : theme.color.success) : night ? theme.color.progressOnPhoto : theme.color.accent;
  const off = night ? theme.color.progressTrackOnPhoto : theme.color.tickOff;
  const sheen = night ? theme.color.onGlass : theme.color.card;
  return (
    <View>
    <View
      accessibilityLabel={`${marked} of ${total} ${label}`}
      accessible
      onLayout={(event) => setWidth(Math.floor(event.nativeEvent.layout.width))}
      style={[styles.bar, { height }]}
    >
      {layout.runs.map((run) => (
        <RunTicks
          animate={animate}
          gap={layout.gap}
          height={height}
          key={run.group}
          lead={run.lead}
          marked={run.marked}
          off={off}
          on={on}
          per={layout.per}
          tick={layout.tick}
          ticks={run.ticks}
          total={run.total}
        />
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
      {captions && captionsFit(layout) ? <RunCaptions captions={captions} layout={layout} night={night} /> : null}
    </View>
  );
}

/** Each bus's count under its own run: the first from the left, the last to the right (mockup A). */
function RunCaptions({ captions, layout, night }: { captions: readonly string[]; layout: TickLayout; night: boolean }) {
  const theme = useAppTheme();
  const last = layout.runs.length - 1;
  return (
    <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={styles.captions} testID="tick-captions">
      {layout.runs.map((run, index) => (
        <Text
          key={run.group}
          numberOfLines={1}
          style={[{ marginLeft: run.lead, textAlign: index === 0 ? 'left' : index === last ? 'right' : 'center', width: run.width }, night ? { color: theme.color.onGlassMuted } : null]}
          tabular
          tone="muted"
          variant="meta"
        >
          {captions[run.group] ?? ''}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', overflow: 'hidden' },
  captions: { flexDirection: 'row', marginTop: 6 },
  fill: { bottom: 0, left: 0, position: 'absolute', right: 0 },
  run: { flexDirection: 'row' },
  track: { height: '100%', overflow: 'hidden' },
  // Parked off the bar's left edge (the bar clips it) until its delay runs out.
  sheen: { bottom: 0, left: 0, opacity: SWEEP_STRENGTH, position: 'absolute', top: 0, transform: [{ translateX: -SWEEP_WIDTH }], width: SWEEP_WIDTH },
});
