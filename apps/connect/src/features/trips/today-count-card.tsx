import { Button, face, PressableScale, space, Text, useAppTheme } from '@citius/ui';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { CoachPicture } from '@/features/headcount/coach-picture';
import { barWords, coachLength, drawnAsBars } from '@/features/headcount/coach-picture-layout';
import { PARTIAL_ROSTER_NOTICE } from '@/features/headcount/headcount';
import { useLargeText } from '@/lib/large-text';

import { COACHES_PAD, groupCount, inRows, PANEL_PAD, type PanelGroup, type PanelLayout, panelLayout } from './today-coaches-layout';
import type { TripStage } from './today-plan';
import type { TodayCount } from './use-today-count';

/**
 * Today's navy panel: how many are still to mark, and each coach with its seats lit as people are
 * marked. A coach opens headcount on that coach. Before and after the trip nobody is to mark, so it
 * says who travels instead.
 */

/** The navy panel itself. Its coaches run closer to its edges than its words, so each part has its own room. */
function Panel({ children }: { children: ReactNode }) {
  const theme = useAppTheme();
  return (
    <View style={[styles.panel, { backgroundColor: theme.color.panel, borderRadius: theme.radius.card }]} testID="today-panel">
      {children}
    </View>
  );
}

/** The panel's first line: a small count and its words, and a quiet fact at the end. */
function PanelHead({ end, figure, words }: { end?: string | null; figure?: number; words: string }) {
  const large = useLargeText();
  return (
    <View accessibilityLabel={[`${figure === undefined ? '' : `${figure} `}${words}`, end].filter(Boolean).join(', ')} accessibilityRole="header" accessible style={[styles.head, large ? styles.headStacked : null]}>
      <View style={styles.answer}>
        {figure === undefined ? null : <SmallFigure value={figure} />}
        <Text style={styles.shrink} tone="onNavy" variant="rowTitle">
          {words}
        </Text>
      </View>
      {end ? (
        <Text style={styles.shrink} tabular tone="onNavyQuiet" variant="secondary">
          {end}
        </Text>
      ) : null}
    </View>
  );
}

/** A count in the figure face, at the size of a heading. */
function SmallFigure({ value }: { value: number }) {
  const { fontSize, lineHeight } = useAppTheme().type.title;
  return (
    <Text style={{ fontSize, letterSpacing: 0, lineHeight }} tabular tone="onNavy" variant="figure">
      {value}
    </Text>
  );
}

/** A coach's name and its count: "K02 38 of 42" on a line, or the short count under the name. */
function GroupLabel({ centred, count, many, name }: { centred: boolean; count: string; many: boolean; name: string }) {
  const theme = useAppTheme();
  const align = centred ? styles.centred : null;
  if (many) {
    return (
      <View style={styles.label}>
        <Text style={align} tone="onNavy" variant="bodyStrong">
          {name}
        </Text>
        <Text style={align} tabular tone="onNavyQuiet" variant="meta">
          {count}
        </Text>
      </View>
    );
  }
  return (
    <View style={styles.label}>
      <Text style={align} tabular tone="onNavyQuiet" variant="secondary">
        <Text style={face(theme, 'semibold')} tone="onNavy" variant="secondary">
          {name}
        </Text>
        {` ${count}`}
      </Text>
    </View>
  );
}

const openHeadcount = (group: PanelGroup) => router.push(group.kind === 'everyone' ? '/headcount' : { params: { batch: group.value }, pathname: '/headcount' });

/** One coach (or the people with no bus): its words, then its picture. The whole of it opens headcount there. */
function GroupLink({ complete, group, labelled, layout, slot }: { complete: boolean; group: PanelGroup; labelled: boolean; layout: PanelLayout; slot?: number }) {
  const { lying, many, per } = layout;
  const who = group.kind === 'everyone' ? '' : `${group.name}, `;
  return (
    <PressableScale
      accessibilityHint="Opens Headcount"
      accessibilityLabel={`${who}${group.here} of ${group.total} here`}
      accessibilityRole="button"
      onPress={() => openHeadcount(group)}
      outerStyle={lying ? undefined : styles.cell}
      style={lying ? styles.lying : styles.standing}
    >
      {labelled ? <GroupLabel centred={!lying} count={groupCount(group, complete, many)} many={many} name={group.name} /> : null}
      <View style={slot ? { height: slot } : null}>
        <CoachPicture bars={layout.bars(group)} here={group.here} lying={lying} noCoach={group.kind !== 'coach'} per={per} silent total={group.total} width={layout.width(group)} />
      </View>
    </PressableScale>
  );
}

/** Every group's picture, and what a bar is worth when it is more than one person. */
function Groups({ complete, groups }: { complete: boolean; groups: readonly PanelGroup[] }) {
  const theme = useAppTheme();
  const large = useLargeText();
  const { width } = useWindowDimensions();
  const layout = panelLayout(groups, width - theme.frame * 2, large);
  const words = barWords(layout.per);
  // Standing side by side the pictures start on one line, whatever their length.
  const lengthOf = (group: PanelGroup) => (drawnAsBars(group.total, group.kind !== 'coach') ? (layout.bars(group)?.height ?? 0) : coachLength(group.total, layout.width(group)));
  const everyone = groups[0]?.kind === 'everyone';
  return (
    <View>
      {layout.lying ? (
        <View style={styles.stack}>
          {groups.map((group) => (
            // A lone coach is already named in the line above it.
            <GroupLink complete={complete} group={group} key={group.value} labelled={groups.length > 1 || (large && !everyone)} layout={layout} />
          ))}
        </View>
      ) : (
        <View style={styles.rows}>
          {inRows(groups, layout.perRow).map((row) => (
            <View key={row[0]!.value} style={styles.row}>
              {row.map((group) => (
                <GroupLink complete={complete} group={group} key={group.value} labelled layout={layout} slot={Math.max(...row.map(lengthOf))} />
              ))}
              {/* A last row that is not full keeps its coaches under those above. */}
              {Array.from({ length: layout.perRow - row.length }, (_, index) => (
                <View key={index} style={styles.cell} />
              ))}
            </View>
          ))}
        </View>
      )}
      {words ? (
        <Text style={styles.per} tone="onNavyQuiet" variant="meta">
          {words}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * The two actions side by side while both labels fit on one line; when they do not (large text, a
 * narrow phone), Announce wraps under Take headcount and each takes the whole width, so no word
 * breaks; past the size where "headcount" fills the button, its words stop growing. After the trip
 * there is nobody to count, so only Announce stays.
 */
function Actions({ canCount, started }: { canCount: boolean; started: boolean }) {
  const theme = useAppTheme();
  return (
    <View style={styles.actions}>
      {canCount ? (
        <View style={styles.primaryAction}>
          <Button accessibilityHint={started ? 'Carries on with this stop' : undefined} label="Take headcount" labelInset={theme.frame + PANEL_PAD} onPanel onPress={() => router.push('/headcount')} />
        </View>
      ) : null}
      <View style={styles.secondaryAction}>
        <Button label="Announce" onPanel onPress={() => router.push('/announce')} variant="secondary" />
      </View>
    </View>
  );
}

/** The roster came down only in part, so no count here is of the whole trip. */
function PartialNote() {
  const theme = useAppTheme();
  return (
    <Text style={[styles.partial, { color: theme.color.nowMark }]} variant="secondary">
      {PARTIAL_ROSTER_NOTICE}
    </Text>
  );
}

/** While the trip is under way: who is still to mark, coach by coach. */
export function CountCard({ complete, count }: { complete: boolean; count: TodayCount }) {
  const { everyone, expected, groups, missing, present, stopLabel } = count;
  const [only] = groups;
  const here = `${present} of ${expected} here`;
  const lone = groups.length === 1 && only?.kind === 'coach' ? `${only.name}, ` : '';
  return (
    <Panel>
      {everyone ? (
        <PanelHead end={stopLabel} words={`All ${expected} here`} />
      ) : missing.length > 0 ? (
        <PanelHead end={`${lone}${here}`} figure={missing.length} words="still to mark" />
      ) : (
        // Everyone on this phone is marked, but the list is not the whole trip.
        <PanelHead end={stopLabel} words={here} />
      )}
      {complete ? null : <PartialNote />}
      <Groups complete={complete} groups={groups} />
      <Actions canCount started={present > 0} />
    </Panel>
  );
}

/** Before and after the trip: how many travel, by coach. Nobody is missing, so nothing is lit. */
export function TravellersCard({ complete, groups, stage }: { complete: boolean; groups: readonly PanelGroup[]; stage: Exclude<TripStage, 'underway'> }) {
  const theme = useAppTheme();
  const total = groups.reduce((sum, group) => sum + group.total, 0);
  const coaches = groups.filter((group) => group.kind === 'coach').length;
  return (
    <Panel>
      <PanelHead end={coaches > 0 ? `${coaches} ${coaches === 1 ? 'coach' : 'coaches'}` : null} figure={total} words={stage === 'after' ? 'travelled' : 'travelling'} />
      {complete ? null : <PartialNote />}
      {coaches > 0 ? (
        <View style={styles.split}>
          {groups.map((group) => (
            <Text key={group.value} tabular tone="onNavyQuiet" variant="secondary">
              <Text style={face(theme, 'semibold')} tone="onNavy" variant="secondary">
                {group.name}
              </Text>
              {` ${group.total}`}
            </Text>
          ))}
        </View>
      ) : null}
      <Actions canCount={stage === 'before'} started={false} />
    </Panel>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingHorizontal: PANEL_PAD, paddingTop: space.xl },
  answer: { alignItems: 'baseline', columnGap: space.xs + 3, flexDirection: 'row', flexShrink: 1, flexWrap: 'wrap' },
  cell: { flex: 1 },
  centred: { textAlign: 'center' },
  head: { alignItems: 'baseline', columnGap: space.md, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', paddingHorizontal: PANEL_PAD },
  headStacked: { alignItems: 'flex-start', flexDirection: 'column' },
  // Names of different lengths wrap to different heights; the pictures under them stay level.
  label: { flexGrow: 1 },
  lying: { gap: space.xs },
  panel: { paddingBottom: space.lg + 4, paddingTop: 9 },
  partial: { paddingHorizontal: PANEL_PAD, paddingTop: space.xs },
  per: { paddingTop: 14, textAlign: 'center' },
  // Each starts at its label's width and grows into the room left, the primary a little more.
  primaryAction: { flexBasis: 'auto', flexGrow: 1.3, maxWidth: '100%' },
  row: { flexDirection: 'row' },
  rows: { paddingHorizontal: COACHES_PAD, paddingTop: 5, rowGap: space.lg },
  secondaryAction: { flexBasis: 'auto', flexGrow: 1, maxWidth: '100%' },
  shrink: { flexShrink: 1 },
  split: { columnGap: space.lg + 4, flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: PANEL_PAD, paddingTop: space.xs },
  stack: { gap: 14, paddingHorizontal: PANEL_PAD, paddingTop: space.sm },
  standing: { flexGrow: 1, gap: space.sm },
});
