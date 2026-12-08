import { Avatar, Button, Icon, space, Surface, Text, useAppTheme } from '@citius/ui';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { CountTicker } from '@/components/count-ticker';
import { ActiveRing, MarkShape } from '@/components/shapes';
import { TickBar } from '@/components/tick-bar';
import { CountBlock, CountLabel } from '@/features/headcount/count-block';
import { PARTIAL_ROSTER_NOTICE } from '@/features/headcount/headcount';
import type { BusTally } from '@/features/headcount/roster-groups';

import type { TodayCount } from './use-today-count';

/**
 * Today's headcount card, two takes (Phase 3 specimens; the loser goes with its half of this file):
 * - A, the tick bar (board pick 20, mockup A): the count large, one tick per traveller split by
 *   bus, who is still to mark, and the two actions.
 * - B, the bus checklist (pick 19): each bus as a step with its state as a shape (a filled check
 *   when everyone is here, a turning ring while counting, a dashed ring before anyone is marked),
 *   with that bus's own ticks under it.
 * Both end in the all-clear state (pick 24) when everyone is marked.
 */

const MISSING_SHOWN = 5;

/** Everyone is marked (pick 24): a pale green wash, a check chip, one quiet sentence. */
export function AllClear({ stopLabel }: { stopLabel: string }) {
  const theme = useAppTheme();
  return (
    <View>
      <View style={[styles.allClear, { backgroundColor: theme.color.inset, borderColor: theme.color.rule, borderRadius: theme.radius.inset }]}>
        <LinearGradient colors={[theme.color.successSoft, theme.color.inset]} style={StyleSheet.absoluteFill} />
        <View style={[styles.checkChip, { backgroundColor: theme.color.successSoft }]}>
          <Icon color={theme.color.success} ios="checkmark" md="check" size={16} />
        </View>
        <Text style={styles.centered} tone="muted" variant="secondary">
          {`Everyone is marked here at ${stopLabel}.`}
        </Text>
      </View>
      {/* The stacked edges under the card, as in the reference: two thinner sheets behind it. */}
      <View style={[styles.sheet, { backgroundColor: theme.color.inset, borderColor: theme.color.rule, marginHorizontal: space.md }]} />
      <View style={[styles.sheet, { backgroundColor: theme.color.inset, borderColor: theme.color.rule, marginHorizontal: space.xl }]} />
    </View>
  );
}

/** Who is still to mark: the first faces, then "+n". */
function StillToMark({ count }: { count: TodayCount }) {
  const theme = useAppTheme();
  const shown = count.missing.slice(0, MISSING_SHOWN);
  const more = count.missing.length - shown.length;
  return (
    <Surface style={{ gap: space.md }} variant="inset">
      <Text tabular tone="muted" variant="label">
        Still to mark · {count.missing.length}
      </Text>
      <View accessibilityLabel={`Not marked yet: ${count.missing.map((entry) => entry.name).join(', ')}`} accessible style={styles.faces}>
        {shown.map((entry) => (
          <View key={entry.id} style={styles.face}>
            <View>
              <Avatar name={entry.name} size={40} />
              <View style={[styles.faceShape, { backgroundColor: theme.color.inset, borderRadius: 10 }]}>
                <MarkShape here={false} size={16} />
              </View>
            </View>
            <Text numberOfLines={1} tone="muted" variant="label">
              {entry.name.split(' ')[0]}
            </Text>
          </View>
        ))}
        {more > 0 ? (
          <View style={styles.face}>
            <View style={[styles.more, { borderColor: theme.color.border }]}>
              <Text tabular variant="label">
                +{more}
              </Text>
            </View>
          </View>
        ) : null}
      </View>
    </Surface>
  );
}

function Actions({ started }: { started: boolean }) {
  return (
    <View style={styles.actions}>
      <View style={styles.primaryAction}>
        <Button label="Take headcount" onPress={() => router.push('/headcount')} accessibilityHint={started ? 'Carries on with this stop' : undefined} />
      </View>
      <View style={styles.secondaryAction}>
        <Button label="Announce" onPress={() => router.push('/announce')} variant="secondary" />
      </View>
    </View>
  );
}

function PartialNote({ complete }: { complete: boolean }) {
  if (complete) return null;
  return (
    <Text tone="warning" variant="secondary">
      {PARTIAL_ROSTER_NOTICE}
    </Text>
  );
}

/** Take A: the tick bar card. */
export function TickBarCard({ complete, count }: { complete: boolean; count: TodayCount }) {
  return (
    <Surface style={{ gap: space.lg }} variant="hero">
      <CountLabel text={`Headcount · ${count.stopLabel}`} />
      <CountBlock answer={count.answer} tallies={count.tallies} updatedAt={count.updatedAt} />
      <PartialNote complete={complete} />
      {count.missing.length > 0 ? <StillToMark count={count} /> : <AllClear stopLabel={count.stopLabel} />}
      <Actions started={count.present > 0} />
    </Surface>
  );
}

/** One bus as a checklist step: its shape, name, count, and its own ticks. */
function BusStep({ last, tally }: { last: boolean; tally: BusTally }) {
  const theme = useAppTheme();
  const done = tally.here >= tally.total;
  const started = tally.here > 0;
  return (
    <View
      accessibilityLabel={`${tally.label}: ${done ? `all ${tally.total} here` : `${tally.here} of ${tally.total} here`}`}
      accessible
      style={styles.step}
    >
      <View style={styles.stepRail}>
        {done ? <MarkShape here size={24} /> : started ? <ActiveRing size={24} /> : <MarkShape here={false} size={24} />}
        {last ? null : <View style={[styles.rail, { borderColor: theme.color.border }]} />}
      </View>
      <View style={styles.stepBody}>
        <View style={styles.stepHead}>
          <Text style={[styles.shrink, done ? styles.struck : null]} tone={done ? 'muted' : 'ink'} variant="bodyStrong">
            {tally.label}
          </Text>
          <Text tabular tone={done ? 'success' : 'muted'} variant="label">
            {done ? 'All here' : `${tally.here} of ${tally.total}`}
          </Text>
        </View>
        <TickBar groups={[{ marked: tally.here, total: tally.total }]} height={14} />
      </View>
    </View>
  );
}

/** Take B: the bus checklist card. */
export function BusChecklistCard({ complete, count }: { complete: boolean; count: TodayCount }) {
  const theme = useAppTheme();
  return (
    <Surface style={{ gap: space.lg }} variant="hero">
      <CountLabel text={`Headcount · ${count.stopLabel}`} />
      <View accessibilityLabel={count.answer} accessible style={styles.answer}>
        <CountTicker value={count.everyone ? 'All' : String(count.present)} />
        <Text tabular tone="muted" variant="section">
          {count.everyone ? `${count.expected} here` : `of ${count.expected} here`}
        </Text>
      </View>
      <PartialNote complete={complete} />
      <View style={[styles.checklist, { borderColor: theme.color.border, borderRadius: theme.radius.inset }]}>
        {count.tallies.map((tally, index) => (
          <BusStep key={tally.id || 'none'} last={index === count.tallies.length - 1} tally={tally} />
        ))}
      </View>
      {count.everyone ? <AllClear stopLabel={count.stopLabel} /> : null}
      <Actions started={count.present > 0} />
    </Surface>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', gap: space.sm },
  allClear: { alignItems: 'center', borderWidth: StyleSheet.hairlineWidth, gap: space.sm, overflow: 'hidden', paddingHorizontal: space.lg, paddingVertical: space.lg + 4 },
  answer: { alignItems: 'baseline', flexDirection: 'row', gap: 6 },
  centered: { textAlign: 'center' },
  checkChip: { alignItems: 'center', borderRadius: 18, height: 36, justifyContent: 'center', width: 36 },
  checklist: { borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: space.md, paddingVertical: space.md },
  face: { alignItems: 'center', gap: 6, width: 48 },
  faceShape: { bottom: -3, padding: 1, position: 'absolute', right: -3 },
  faces: { flexDirection: 'row', justifyContent: 'space-between' },
  more: { alignItems: 'center', borderRadius: 20, borderWidth: 1, height: 40, justifyContent: 'center', width: 40 },
  primaryAction: { flex: 1.3 },
  rail: { borderLeftWidth: 1.5, borderStyle: 'dotted', flex: 1, marginTop: 4, minHeight: 12 },
  secondaryAction: { flex: 1 },
  sheet: { borderBottomLeftRadius: 12, borderBottomRightRadius: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderLeftWidth: StyleSheet.hairlineWidth, borderRightWidth: StyleSheet.hairlineWidth, height: 5 },
  shrink: { flexShrink: 1 },
  step: { flexDirection: 'row', gap: space.md, minHeight: 56 },
  stepBody: { flex: 1, gap: space.sm, paddingBottom: space.md },
  stepHead: { alignItems: 'center', flexDirection: 'row', gap: space.sm, justifyContent: 'space-between' },
  stepRail: { alignItems: 'center', width: 24 },
  struck: { textDecorationLine: 'line-through' },
});
