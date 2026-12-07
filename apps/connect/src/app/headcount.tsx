import { Banner, face, PressableScale, space, StatusPill, Surface, Text, useAppTheme } from '@citius/ui';
import { memo, useCallback, useLayoutEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  Avatar,
  Chip,
  ChipRow,
  EveryoneSeal,
  Icon,
  ListCardCell,
  QuietState,
  Screen,
  ScreenList,
  Segmented,
  StepNumber,
  TickStrip,
} from '@/components/kit';
import { useFieldSync } from '@/features/field-sync/field-sync-context';
import { headcountStopPush } from '@/features/field-sync/pushes';
import { type SyncItem, syncKey } from '@/features/field-sync/queue';
import { SyncLine } from '@/features/field-sync/sync-line';
import {
  earlierStops,
  type HeadcountState,
  type HeadcountSummary,
  headcountAnswer,
  nobodyTravelling,
  PARTIAL_ROSTER_NOTICE,
  summarize,
} from '@/features/headcount/headcount';
import { EVERYONE, type HeadcountFilter, type Show, viewRoster } from '@/features/headcount/headcount-filter';
import { HeroSkeleton, RowsSkeleton } from '@/features/headcount/headcount-skeleton';
import { EarlierStops, NextStop } from '@/features/headcount/next-stop';
import { useHeadcount } from '@/features/headcount/use-headcount';
import type { RosterEntry, TripPack } from '@/features/trip-pack/trip-pack';
import { useTrips } from '@/features/trips/trips-context';
import { DAY_MONTH, parseDay } from '@/lib/dates';
import { haptic, tick } from '@/lib/haptics';
import { useAnnounce } from '@/lib/use-announce';
import { useLingering } from '@/lib/use-lingering';

const SHOW_OPTIONS: { label: string; value: Show }[] = [
  { label: 'All', value: 'all' },
  { label: 'Not marked', value: 'missing' },
];

const ignoredNote = (count: number) =>
  `${count} marked ${count === 1 ? 'traveller is' : 'travellers are'} not in your group on the office list, so the office did not count them. Refresh the trip pack.`;

/** "Start of day, 5 Nov" or "2 stops from earlier days": refused stops that are not today's. */
function earlierRefusedTitle(items: SyncItem[]) {
  const [first] = items;
  if (items.length !== 1 || first?.kind !== 'headcountStop') return `${items.length} stops from earlier days`;
  const day = parseDay(first.args.day);
  return day ? `${first.args.label}, ${DAY_MONTH.format(day)}` : first.args.label;
}

/** The answer at the top: how many are here at this stop, out of how many. */
function HeadcountHero({ answer, summary }: { answer: string; summary: HeadcountSummary }) {
  const theme = useAppTheme();
  const everyone = answer.startsWith('All');
  return (
    <Surface style={{ gap: space.lg }} variant="hero">
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: space.sm, justifyContent: 'space-between' }}>
        <Text numberOfLines={1} style={{ flexShrink: 1 }} variant="label">
          Headcount · {summary.stopLabel}
        </Text>
        <Icon color={theme.color.muted} ios="person.3" md="groups" size={18} />
      </View>
      <View accessibilityLabel={answer} accessibilityLiveRegion="polite" accessible style={{ gap: space.md }}>
        <View style={{ alignItems: 'baseline', flexDirection: 'row', gap: 6 }}>
          <StepNumber value={everyone ? 'All' : String(summary.present)} />
          <Text style={face(theme, 'medium')} tabular tone="muted" variant="section">
            {everyone ? `${summary.expected} here` : `/ ${summary.expected} here`}
          </Text>
          <EveryoneSeal shown={everyone} />
        </View>
        <TickStrip marked={summary.present} total={summary.expected} />
      </View>
      <Text tabular tone="muted" variant="secondary">
        {summary.missing.length === 0 ? 'Nobody left to mark' : `${summary.missing.length} not marked yet`}
      </Text>
    </Surface>
  );
}

/** One traveller to tap: here, or not marked yet. */
function TravellerRow({ entry, here, last, onPress }: { entry: RosterEntry; here: boolean; last: boolean; onPress: () => void }) {
  const theme = useAppTheme();
  const meta = [entry.batchLabel, entry.guestType].filter(Boolean).join(' · ');
  return (
    <PressableScale accessibilityLabel={entry.name} accessibilityRole="checkbox" accessibilityState={{ checked: here }} onPress={onPress}>
      <View style={[styles.row, { borderBottomColor: theme.color.rule, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth }]}>
        <Avatar checked={here} name={entry.name} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text numberOfLines={2} variant="rowTitle">
            {entry.name}
          </Text>
          {meta ? (
            <Text numberOfLines={1} tone="muted" variant="secondary">
              {meta}
            </Text>
          ) : null}
        </View>
        <StatusPill kind={here ? 'good' : 'neutral'} label={here ? 'Here' : 'Not marked'} />
      </View>
    </PressableScale>
  );
}

/**
 * One row of the list, in its slice of the card. Memoized: a tap changes `here` for the tapped
 * traveller only, so only that row draws again, however long the list.
 */
const TravellerCell = memo(function TravellerCell({
  entry,
  first,
  here,
  last,
  onToggle,
}: {
  entry: RosterEntry;
  first: boolean;
  here: boolean;
  last: boolean;
  onToggle: (entry: RosterEntry) => void;
}) {
  return (
    <ListCardCell first={first} last={last}>
      <TravellerRow entry={entry} here={here} last={last} onPress={() => onToggle(entry)} />
    </ListCardCell>
  );
});

const NOBODY: RosterEntry[] = [];
const travellerKey = (entry: RosterEntry) => entry.id;

/**
 * Tap each traveller who is here. Works offline: marks stay on this phone for today, and each
 * stop is sent to the office whenever there is a connection.
 */
export default function Headcount() {
  const { pack, selected } = useTrips();
  const headcount = useHeadcount(selected?.id ?? null);
  const { state } = headcount;
  if (!pack || !state) {
    return <NothingToCount text="Save the trip pack first (Trip tab), then take a headcount." />;
  }
  if (nobodyTravelling(pack.roster)) {
    return (
      <NothingToCount
        partial={!pack.complete}
        text="Nobody on this trip is travelling, so there is no one to count. Refresh the trip pack (Trip tab) once Operations adds travellers."
      />
    );
  }
  return <Count headcount={headcount} pack={pack} state={state} />;
}

/** Why there is no list to mark yet, and what to do about it. */
function NothingToCount({ partial = false, text }: { partial?: boolean; text: string }) {
  return (
    <Screen tabBar={false}>
      <Surface>
        <QuietState text={text} />
      </Surface>
      {partial ? <PartialNotice /> : null}
    </Screen>
  );
}

function PartialNotice() {
  return (
    <Banner tone="attention">
      <Text variant="secondary">{PARTIAL_ROSTER_NOTICE}</Text>
    </Banner>
  );
}

/** The count for a trip with travellers: the answer, the filters, and the list to mark. */
function Count({
  headcount: { loaded, newStop, toggle },
  pack,
  state: current,
}: {
  headcount: ReturnType<typeof useHeadcount>;
  pack: TripPack;
  state: HeadcountState;
}) {
  const sync = useFieldSync();
  /** Queues the stop that just changed (always the current one) for the office. */
  const send = (next: HeadcountState | null) => {
    const stop = next?.stops.at(-1);
    if (next && stop) sync.enqueue(headcountStopPush(next, stop));
  };
  const [filter, setFilter] = useState<HeadcountFilter>(EVERYONE);
  // In "Not marked", a row someone just marked stays put for a moment showing "Here", then leaves.
  // It leaves at once, without a fade or the rows below sliding up: this list is tapped hundreds
  // of times a day, so it does not animate.
  const { hold, held } = useLingering();
  const present = new Set(current.stops.at(-1)?.present ?? []);
  const view = viewRoster(pack, filter, present, held);
  const summary = summarize(current, pack.roster, view.batch?.id);
  const answer = loaded ? headcountAnswer(summary, pack) : null;
  useAnnounce(answer);
  const todaysKeys = new Set(current.stops.map((stop) => syncKey(headcountStopPush(current, stop))));
  // A stop the office refused on an earlier day is not on this screen any more, but still waits
  // for the tour manager (the Today pill counts it), so it is offered here too.
  const earlierRefused = sync.items.filter(
    (item) => item.kind === 'headcountStop' && item.args.jobCardId === pack.jobCardId && item.status === 'needsAttention' && !todaysKeys.has(item.key)
  );
  const whole = summarize(current, pack.roster);

  const mark = (entry: RosterEntry) => {
    const wasLast = !present.has(entry.id) && summary.missing.length === 1 && summary.missing[0]?.id === entry.id;
    send(toggle(entry.id));
    if (filter.show === 'missing') hold(entry.id);
    if (wasLast) haptic('success');
    else tick();
  };
  // Every row gets the same handler for the life of the screen, so a tap re-renders only the row
  // it changed; the handler reads this render's state through the ref.
  const latestMark = useRef(mark);
  useLayoutEffect(() => {
    latestMark.current = mark;
  });
  const onToggle = useCallback((entry: RosterEntry) => latestMark.current(entry), []);

  // Rows are drawn only near the screen (a virtualized list), so a 300-person group opens at once.
  const people = loaded && !view.empty ? view.people : NOBODY;
  return (
    <ScreenList
      data={people}
      footer={
        loaded ? (
          <>
            <NextStop current={{ answer: headcountAnswer(whole, pack), label: whole.stopLabel }} onStart={(name) => send(newStop(name))} />
            <EarlierStops stops={earlierStops(current, pack.roster, pack.complete)} />
          </>
        ) : null
      }
      keyExtractor={travellerKey}
      renderItem={({ index, item }) => (
        <TravellerCell entry={item} first={index === 0} here={present.has(item.id)} last={index === people.length - 1} onToggle={onToggle} />
      )}
      tabBar={false}
    >
      {answer ? <HeadcountHero answer={answer} summary={summary} /> : <HeroSkeleton />}
      {loaded ? (
        <SyncLine
          ignoredNote={ignoredNote}
          items={sync.items.filter((item) => todaysKeys.has(item.key))}
          onDiscard={sync.discard}
          onRetry={sync.retry}
        />
      ) : null}
      {earlierRefused.length > 0 ? (
        <View style={{ gap: space.xs + 2 }}>
          <Text tone="muted" variant="label">
            {earlierRefusedTitle(earlierRefused)}
          </Text>
          <SyncLine ignoredNote={ignoredNote} items={earlierRefused} onDiscard={sync.discard} onRetry={sync.retry} />
        </View>
      ) : null}
      {pack.complete ? null : <PartialNotice />}
      <BatchChips
        batches={pack.batches}
        chosen={view.batch?.id ?? null}
        onChoose={(batchId) => setFilter((previous) => ({ ...previous, batchId }))}
      />
      <Segmented label="Show" onChange={(show) => setFilter((previous) => ({ ...previous, show }))} options={SHOW_OPTIONS} value={filter.show} />
      {loaded ? null : <RowsSkeleton rows={view.people.length} />}
      {loaded && view.empty ? (
        <Surface>
          <QuietState good={view.empty.good} text={view.empty.text} />
        </Surface>
      ) : null}
    </ScreenList>
  );
}

/** Narrows the count to one travel batch. Hidden when the trip has no batches. */
function BatchChips({
  batches,
  chosen,
  onChoose,
}: {
  batches: TripPack['batches'];
  chosen: string | null;
  onChoose: (batchId: string | null) => void;
}) {
  if (batches.length === 0) return null;
  return (
    <ChipRow label="Travel batch">
      <Chip label="Everyone" onPress={() => onChoose(null)} selected={chosen === null} />
      {batches.map((batch) => (
        <Chip key={batch.id} label={batch.label} onPress={() => onChoose(batch.id)} selected={chosen === batch.id} />
      ))}
    </ChipRow>
  );
}

const styles = StyleSheet.create({
  row: { alignItems: 'center', flexDirection: 'row', gap: space.md, minHeight: 64, paddingVertical: space.md },
});
