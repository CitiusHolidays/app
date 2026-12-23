import { Banner, Chip, ChipRow, haptic, NightPoster, QuietState, Segmented, space, Spacer, Surface, Text, useAppTheme } from '@citius/ui';
import type { FlashListRef } from '@shopify/flash-list';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PosterEdge } from '@/components/destination-cover';
import { Screen, ScreenList } from '@/components/kit';
import { useFieldSync } from '@/features/field-sync/field-sync-context';
import { headcountStopPush } from '@/features/field-sync/pushes';
import { type SyncItem, syncKey } from '@/features/field-sync/queue';
import { IslandRoom, PILL_HEIGHT, StatusLayer, useIslandRoom } from '@/features/field-sync/status-layer';
import { SyncLine } from '@/features/field-sync/sync-line';
import { completionToast, frameOf, sealInView, type ViewHandle } from '@/features/headcount/completion';
import { CountBlock, CountLabel } from '@/features/headcount/count-block';
import {
  earlierStops,
  type HeadcountState,
  headcountAnswer,
  nobodyTravelling,
  PARTIAL_ROSTER_NOTICE,
  summarize,
} from '@/features/headcount/headcount';
import { EVERYONE, type HeadcountFilter, type HeadcountItem, headcountItems, type Show, viewRoster } from '@/features/headcount/headcount-filter';
import { HeroSkeleton, RowsSkeleton } from '@/features/headcount/headcount-skeleton';
import { EarlierStops, NextStop } from '@/features/headcount/next-stop';
import { busTallies, type BusTally } from '@/features/headcount/roster-groups';
import { BusCaption, TravellerCell } from '@/features/headcount/roster-rows';
import { useHeadcount } from '@/features/headcount/use-headcount';
import { fakedPresent, useFake } from '@/features/specimens/fakes';
import type { RosterEntry, TripPack } from '@/features/trip-pack/trip-pack';
import { useTrips } from '@/features/trips/trips-context';
import { DAY_MONTH, parseDay } from '@/lib/dates';
import { logEvent } from '@/lib/safe-log';
import { useToast } from '@/lib/toast';
import { useUndoable } from '@/lib/undo';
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

/** The answer at the top: the count at this stop on the tick bar, split by bus. */
function HeadcountHero({ answer, stopLabel, tallies, updatedAt }: { answer: string; stopLabel: string; tallies: readonly BusTally[]; updatedAt?: number }) {
  const theme = useAppTheme();
  // On the night poster (Direction A): white words and white ticks, as on the Trip tab's band.
  return (
    <View style={{ borderRadius: theme.radius.card, gap: space.lg, overflow: 'hidden', padding: space.lg + 2 }}>
      <NightPoster planes={0} />
      <PosterEdge />
      <CountLabel night text={`Headcount · ${stopLabel}`} />
      <CountBlock answer={answer} holdRoom live night tallies={tallies} updatedAt={updatedAt} />
    </View>
  );
}

const NOBODY: HeadcountItem[] = [];
/** The one step this screen offers behind Undo: starting a new stop. */
const NEW_STOP = 'newStop';
const itemKey = (item: HeadcountItem) => item.key;
const itemType = (item: HeadcountItem) => item.kind;

/** The height of the list's rows as drawn now, or 0 before it has laid them out. */
function rowsHeight(list: FlashListRef<HeadcountItem> | null) {
  try {
    return list?.getChildContainerDimensions().height ?? 0;
  } catch (error) {
    // FlashList throws when asked before its first layout: there are no rows to keep the room of.
    logEvent('headcount.rows-unmeasured', error);
    return 0;
  }
}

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

/**
 * Marks as the specimen screen fakes them (everyone, half, or some), for screenshots of states that are
 * hard to reach. Display only: taps still change the real record.
 */
function useShownPresent(pack: TripPack, present: ReadonlySet<string>): ReadonlySet<string> {
  const fake = useFake('headcount');
  if (fake === 'real') return present;
  return fakedPresent(
    fake,
    pack.roster.filter((entry) => entry.travelling).map((entry) => entry.id)
  );
}

/** A refused stop, faked from the specimen screen; its buttons do nothing. */
function useFakeRefused(pack: TripPack, state: HeadcountState): SyncItem[] {
  const fake = useFake('refusedStop');
  const stop = state.stops.at(-1);
  if (fake === 'real' || !stop) return [];
  const push = headcountStopPush(state, stop);
  return [{ ...push, key: `specimen:${syncKey(push)}`, problem: 'This trip is no longer assigned to you.', staffId: 'specimen', status: 'needsAttention', updatedAt: stop.updatedAt ?? stop.startedAt }];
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
  const toast = useToast();
  const insets = useSafeAreaInsets();
  // The island's room stays open while the screen is: the list never moves under a finger marking
  // travellers as their marks sync and the island comes and goes.
  const islandRoom = useIslandRoom({ kept: true });
  // The screen's own area and the count at its top: the last tap toasts only when the count, with
  // its seal, is out of sight.
  const viewportRef = useRef<ViewHandle>(null);
  const heroRef = useRef<ViewHandle>(null);
  const listRef = useRef<FlashListRef<HeadcountItem>>(null);
  /** Queues the stop that just changed (always the current one) for the office. */
  const send = (next: HeadcountState | null) => {
    const stop = next?.stops.at(-1);
    if (next && stop) sync.enqueue(headcountStopPush(next, stop));
  };
  const [filter, setFilter] = useState<HeadcountFilter>(EVERYONE);
  // The height the rows had as the last of them left "Not marked", which the words that take their
  // place hold (`headcountItems`); 0 otherwise.
  const [rowsRoom, setRowsRoom] = useState(0);
  // Set by the last mark of "Not marked": the rows are measured as the last lingering row leaves,
  // not at the tap, since rows marked a moment before it may still be drawn then and leave first.
  const awaitingEmpty = useRef(false);
  const changeFilter = (change: Partial<HeadcountFilter>) => {
    awaitingEmpty.current = false;
    setRowsRoom(0);
    setFilter((previous) => ({ ...previous, ...change }));
  };
  // In "Not marked", a row someone just marked stays put for a moment showing "Here", then leaves.
  // It leaves at once, without a fade or the rows below sliding up: this list is tapped hundreds
  // of times a day, so it does not animate.
  const { hold, held } = useLingering({
    onLastLeave: () => {
      if (!awaitingEmpty.current) return;
      awaitingEmpty.current = false;
      setRowsRoom(rowsHeight(listRef.current));
    },
  });
  const stop = current.stops.at(-1);
  const realPresent = new Set(stop?.present ?? []);
  const present = useShownPresent(pack, realPresent);
  const view = viewRoster(pack, filter, present, held);
  const summary = summarize(current, pack.roster, view.batch?.id);
  const tallies = busTallies(pack, present, view.batch?.id);
  const here = tallies.reduce((sum, tally) => sum + tally.here, 0);
  const answer = loaded ? headcountAnswer({ expected: summary.expected, present: here }, pack) : null;
  useAnnounce(answer);
  const todaysKeys = new Set(current.stops.map((item) => syncKey(headcountStopPush(current, item))));
  const fakeRefused = useFakeRefused(pack, current);
  // A stop the office refused on an earlier day is not on this screen any more, but still waits
  // for the tour manager (the Today pill counts it), so it is offered here too.
  const earlierRefused = sync.items.filter(
    (item) => item.kind === 'headcountStop' && item.args.jobCardId === pack.jobCardId && item.status === 'needsAttention' && !todaysKeys.has(item.key)
  );
  const whole = summarize(current, pack.roster);

  // A new stop waits behind a 5 s Undo toast before it starts: once started it goes to the office,
  // which cannot take it back. Undo puts the typed name back.
  const stopUndo = useUndoable<typeof NEW_STOP>();
  const startStop = (name: string, restore: () => void) =>
    stopUndo.offer(NEW_STOP, {
      commit: () => {
        // A new stop starts with its own rows: the room held for the last stop's rows goes.
        awaitingEmpty.current = false;
        setRowsRoom(0);
        send(newStop(name));
      },
      detail: `${whole.stopLabel} stays in today's record: ${headcountAnswer(whole, pack)}.`,
      text: name ? `Starting ${name}` : 'Starting a new stop',
      tone: 'done',
      undo: restore,
    });

  const mark = (entry: RosterEntry) => {
    // A traveller tapped while a new stop waits for its toast is here at that new stop: the stop
    // starts now (its toast goes, Undo with it), and the mark lands on it.
    stopUndo.settle(NEW_STOP);
    // Read from the record as this tap leaves it, so a stop that just started counts from nobody.
    const next = toggle(entry.id);
    const after = next ? summarize(next, pack.roster, view.batch?.id) : null;
    const wasLast = after !== null && after.missing.length === 0;
    // The buzz goes in the frame of the tap (E2): one `tick` a mark, and on the last mark of a stop
    // one `success` in its place, at t=0 of the everyone-here moment (CH1).
    haptic(wasLast ? 'success' : 'tick');
    send(next);
    if (filter.show === 'missing') hold(entry.id);
    // The last mark in "Not marked" empties the list once its row has lingered. Wherever the screen
    // is scrolled to, it stays there: the words that take the rows' place keep the height the rows
    // have as the last of them leaves (`onLastLeave`).
    awaitingEmpty.current = wasLast && filter.show === 'missing';
    setRowsRoom(0);
    if (after && wasLast) {
      // The last tap of a stop: the seal pops, the count rolls to "All" and the sheen crosses the
      // bar, over by 600 ms. When the count is scrolled out of sight, a tick grid of everyone (board
      // pick 18) says it near the finger instead (R11: one message for one event).
      const detail = `${view.batch ? `${view.batch.label} · ` : ''}${after.expected} of ${after.expected} at ${after.stopLabel}`;
      void Promise.all([frameOf(heroRef.current), frameOf(viewportRef.current)]).then(([hero, viewport]) => {
        if (!completionToast(sealInView(hero, viewport))) return;
        toast("Everyone's here", 'done', { detail, graphic: { kind: 'ticks', on: after.expected, total: after.expected } });
      });
    }
  };
  // Every row gets the same handler for the life of the screen, so a tap re-renders only the row
  // it changed; the handler reads this render's state through the ref.
  const latestMark = useRef(mark);
  useLayoutEffect(() => {
    latestMark.current = mark;
  });
  const onToggle = useCallback((entry: RosterEntry) => latestMark.current(entry), []);

  // Rows are drawn only near the screen (a virtualized list), so a 300-person group opens at once.
  const items = loaded ? headcountItems(view, tallies, rowsRoom) : NOBODY;
  return (
    <View collapsable={false} ref={viewportRef} style={styles.fill}>
      <ScreenList
        data={items}
        footer={
          loaded ? (
            <>
              <NextStop onStart={startStop} />
              <EarlierStops stops={earlierStops(current, pack.roster, pack.complete)} />
              {/* Room for the orb pill, so it never covers the last button. */}
              <Spacer height={PILL_HEIGHT} />
            </>
          ) : null
        }
        getItemType={itemType}
        keyExtractor={itemKey}
        ref={listRef}
        renderItem={({ index, item }) => {
          if (item.kind === 'empty') {
            return (
              <View style={{ minHeight: item.room }} testID="headcount-empty">
                <Surface>
                  <QuietState good={item.empty.good} text={item.empty.text} />
                </Surface>
              </View>
            );
          }
          return item.kind === 'bus' ? (
            <BusCaption first={index === 0} meter={item.meter} tally={item.tally} />
          ) : (
            <TravellerCell
              entry={item.entry}
              first={item.first}
              here={present.has(item.entry.id)}
              last={item.last}
              onToggle={onToggle}
            />
          );
        }}
        shift={islandRoom.shift}
        tabBar={false}
      >
        <View>
          <IslandRoom room={islandRoom} />
          <View collapsable={false} ref={heroRef}>
            {answer ? <HeadcountHero answer={answer} stopLabel={summary.stopLabel} tallies={tallies} updatedAt={stop?.updatedAt} /> : <HeroSkeleton />}
          </View>
        </View>
        {loaded ? (
          <SyncLine
            holdRoom
            ignoredNote={ignoredNote}
            items={[...sync.items.filter((item) => todaysKeys.has(item.key)), ...fakeRefused]}
            onDiscard={sync.discard}
            onRetry={sync.retry}
          />
        ) : null}
        {earlierRefused.length > 0 ? (
          <View style={{ gap: space.xs + 2 }}>
            <Text tone="quiet" variant="label">
              {earlierRefusedTitle(earlierRefused)}
            </Text>
            <SyncLine ignoredNote={ignoredNote} items={earlierRefused} onDiscard={sync.discard} onRetry={sync.retry} />
          </View>
        ) : null}
        {pack.complete ? null : <PartialNotice />}
        <BatchChips
          batches={pack.batches}
          chosen={view.batch?.id ?? null}
          onChoose={(batchId) => changeFilter({ batchId })}
        />
        <Segmented label="Show" onChange={(show) => changeFilter({ show })} options={SHOW_OPTIONS} value={filter.show} />
        {loaded ? null : <RowsSkeleton rows={view.people.length} />}
      </ScreenList>
      <StatusLayer bottom={insets.bottom + space.lg} room={islandRoom} top={space.sm} />
    </View>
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
  fill: { flex: 1 },
});
