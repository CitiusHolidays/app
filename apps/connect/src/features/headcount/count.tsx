import { haptic, space, Text, useAppTheme } from '@citius/ui';
import { useNow } from '@citius/core/clock';
import { Stack } from 'expo-router';
import { type ReactElement, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, type GestureResponderEvent, Platform, StyleSheet, useWindowDimensions, View, type ViewStyle } from 'react-native';
import { useKeyboardState } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { fakedPresent, useFake } from '@/features/specimens/fakes';
import type { RosterEntry, TripPack } from '@/features/trip-pack/trip-pack';
import { planGroups } from '@/features/trips/plan-groups';
import { useAppStore } from '@/lib/app-store';
import { useDockedHeight } from '@/lib/bottom-chrome';
import { useLargeText } from '@/lib/large-text';
import { useAnnounce } from '@/lib/use-announce';
import { useScreenReader } from '@/lib/use-screen-reader';

import { countWords, newStopWords } from './bar-words';
import { coachGroups, EVERYONE_VALUE, openingGroup } from './coach-groups';
import { LyingCoach, StandingCoach } from './coach-panel';
import { CoachPicker } from './coach-picker';
import { BAR_GAP, BAR_HEIGHT, BarRoom, CountBar } from './count-bar';
import { type GroupDone, REFUSED_WORDS, undoWords } from './count-words';
import { earlierStops, type HeadcountState, headcountAnswer, summarize } from './headcount';
import { coachBeside, TOP_GAP } from './headcount-layout';
import { OfficeNotes, OfficeSheet, RefusedStops, StopsSheet } from './headcount-sheets';
import { HeroSkeleton, RowsSkeleton } from './headcount-skeleton';
import { listRows, personHeight } from './list-rows';
import type { Aim, FoldList, HeldRows } from './marked-fold';
import { NameSearch } from './name-search';
import { PeopleList, useListPlace } from './people-list';
import { useReaderPlace } from './reader-place';
import { HeadcountTop, StopTitle } from './stop-header';
import { SyncSlot } from './sync-slot';
import type { useHeadcount } from './use-headcount';
import { useMarking } from './use-marking';
import { useNewStop } from './use-new-stop';
import { useOffice, useReach, useSendStop } from './use-office';

type Sheet = 'stops' | 'why' | 'earlier' | 'note';

/**
 * Marks as the specimen screen fakes them (everyone, half, or some), for screenshots of states that are
 * hard to reach. Display only: taps still change the real record.
 */
function useShownPresent(pack: TripPack, state: HeadcountState): ReadonlySet<string> {
  const fake = useFake('headcount');
  const present = state.stops.at(-1)?.present;
  return useMemo(() => {
    if (fake === 'real') return new Set(present);
    return fakedPresent(
      fake,
      pack.roster.filter((entry) => entry.travelling).map((entry) => entry.id)
    );
  }, [fake, pack, present]);
}

/** Android's back button closes what lies over the list before it leaves the screen. */
function useBackCloses(close: (() => void) | null) {
  const latest = useRef(close);
  useLayoutEffect(() => {
    latest.current = close;
  });
  const open = close !== null;
  useEffect(() => {
    if (!open || Platform.OS !== 'android') return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      latest.current?.();
      return true;
    });
    return () => back.remove();
  }, [open]);
}

/** The sheet asked for, while there is still something for it to say. */
function openSheet(asked: Sheet | null, { earlier, notes, refused }: Pick<ReturnType<typeof useOffice>, 'earlier' | 'notes' | 'refused'>): Sheet | null {
  if (asked === 'why') return refused ? asked : null;
  if (asked === 'earlier') return earlier ? asked : null;
  if (asked === 'note') return notes.length > 0 ? asked : null;
  return asked;
}

/** What the screen shows and what its controls do. */
function useCount({ asked, headcount, pack, started, stillMine }: { asked?: string; headcount: ReturnType<typeof useHeadcount>; pack: TripPack; started: HeadcountState; stillMine: (jobCardId: string) => boolean }) {
  const beside = coachBeside(useWindowDimensions());
  const now = useNow();
  const { live } = useAppStore();
  const { loaded } = headcount;
  const reach = useReach();
  const send = useSendStop();
  const place = useListPlace();
  const reading = useScreenReader();

  const [chosen, setChosen] = useState<string | null>(null);
  const [list, setList] = useState<FoldList>('left');
  const [query, setQuery] = useState('');
  const [askedSheet, setSheet] = useState<Sheet | null>(null);
  const [name, setName] = useState('');
  const [viewport, setViewport] = useState(0);

  const newStop = useNewStop((typed) => {
    if (!stillMine(pack.jobCardId)) return null;
    const next = headcount.newStop(typed);
    if (next) send(next);
    return next;
  });
  // The day as shown: with the new stop from the moment it is asked for.
  const state = newStop.waiting?.state ?? started;
  const present = useShownPresent(pack, state);
  const groups = coachGroups(pack, present);
  // Kept once the count is read: asked again after each tap, it would jump to another coach.
  const opening = openingGroup(groups, asked);
  if (loaded && chosen === null && opening) setChosen(opening.value);
  const current = groups.find((group) => group.value === chosen) ?? opening!;
  const whole = summarize(state, pack.roster);
  const stop = whole.stopLabel;

  // Which list is open, of which coach and stop. Who was here as it opened settles its order.
  const listOpen = [loaded, state.day, state.stops.length, current.value, list].join('|');
  const [settled, setSettled] = useState({ listOpen, present });
  if (settled.listOpen !== listOpen) setSettled({ listOpen, present });
  const opened = settled.listOpen === listOpen ? settled.present : present;

  const rowsWith = (view: { held: HeldRows; present: ReadonlySet<string> }) => {
    const after = view.present === present ? groups : coachGroups(pack, view.present);
    const rows = listRows({ ...view, current: after.find((group) => group.value === current.value) ?? current, groups: after, list, online: reach.canRefresh, opened, pack, query, reading, stop });
    return { height: personHeight(rows, list, beside ? viewport : 0), rows };
  };
  const marking = useMarking({
    // A new stop that waits starts first, so the mark lands on it.
    beforeMark: newStop.settle,
    headcount,
    leftOf: (after) => coachGroups(pack, after).find((group) => group.value === current.value)?.left ?? 0,
    list,
    now,
    onRows: (next, leaving, keep, settled) => place.hold(rowsWith(next), leaving, keep, settled),
    pack,
    present,
    reading,
    send,
    state,
  });
  const undoShown = newStop.waiting !== null || marking.undo !== null;
  const office = useOffice({ marks: headcount.marks.values(), now, online: reach.online, pack, state, undoShown, waiting: newStop.waiting !== null });
  // A sheet whose reason has gone is closed, not hidden: it would keep the names covered, and could
  // open again by itself.
  const sheet = openSheet(askedSheet, office);
  if (sheet !== askedSheet) setSheet(sheet);
  const shown = rowsWith({ held: marking.held, present });
  const { remember } = place;
  useLayoutEffect(() => remember(shown));
  const reader = useReaderPlace({ day: state.day, list: place.list, loaded, reading, roster: pack.roster, rows: shown.rows });

  const answer = headcountAnswer(whole, pack);
  useAnnounce(loaded ? [marking.filled, answer].filter(Boolean).join('. ') : null);

  /**
   * Opens another list from its top; rows that wait to leave go at once. A screen reader goes to its
   * start, the next name to mark or the words that all are here, unless what was pressed `stays`.
   */
  const open = (next: FoldList, group?: string, stays = false) => {
    marking.clearRows();
    setChosen(group ?? current.value);
    setList(next);
    setQuery('');
    place.toTop();
    if (!stays && next !== 'search') reader.to(null);
  };
  const startStop = () => {
    // One that still waits starts now: only the newest can be taken back.
    const day = newStop.settle() ?? started;
    marking.dropUndo();
    newStop.offer(day, name.trim(), live.fence());
    setName('');
    setSheet(null);
    open('left');
  };
  const undo = () => {
    const { waiting } = newStop;
    if (!waiting) {
      marking.takeBack();
      if (marking.undo) reader.to(marking.undo.id);
      return;
    }
    haptic('light');
    newStop.takeBack();
    setName(waiting.name);
    open('left');
  };
  const mark = (entry: RosterEntry, own: Aim | null) => {
    // A mark is a change: what was being given up is given up now, and the change is sent.
    office.settle();
    marking.mark(entry, own);
  };
  // Every row gets the same handler for the life of the screen, so a tap re-renders only the row
  // it changed; the handler reads this render's state through the ref.
  const latestMark = useRef(mark);
  useLayoutEffect(() => {
    latestMark.current = mark;
  });
  const onToggle = useCallback((entry: RosterEntry, own: Aim | null) => latestMark.current(entry, own), []);

  const times = useMemo(() => planGroups(pack, now).headcount, [now, pack]);
  const line = list === 'search' || current.value === EVERYONE_VALUE ? times.everyone : (times.byCoach[current.value] ?? null);
  return {
    answer,
    beside,
    canRefresh: reach.canRefresh,
    current,
    groups,
    line,
    list,
    loaded,
    marking,
    name,
    office,
    onToggle,
    open,
    pack,
    place,
    present,
    query,
    reader,
    reading,
    setName,
    setQuery,
    setSheet,
    setViewport,
    sheet,
    shown,
    startStop,
    started,
    state,
    stop,
    undo: undoShown ? undo : null,
    waiting: newStop.waiting !== null,
  };
}

type CountModel = ReturnType<typeof useCount>;

/** The bar's words: what Undo would take back, or the trip's count. */
function barWords({ beside, current, groups, list, marking: { refused, undo }, pack, started, stop, waiting }: CountModel) {
  if (waiting) return newStopWords(summarize(started, pack.roster), pack.complete);
  if (refused) return REFUSED_WORDS;
  if (undo) return undoWords(undo.name, undo.here, groups, pack.complete);
  return countWords({ complete: pack.complete, groups, marked: list === 'marked', names: beside && current.left > 0, stop });
}

/** The stop's name and time: beside the back button, or on the page at large text. */
function Title({ count, style }: { count: CountModel; style: ViewStyle }) {
  const { line, list, loaded, setSheet, stop } = count;
  // Until the record is read, the stop is not known: only the screen's own name is true.
  if (!loaded) return <StopTitle line={line} stop="Headcount" style={style} />;
  return <StopTitle line={line} onPress={() => setSheet('stops')} oneRow={list === 'search'} stop={stop} style={style} />;
}

const NOTHING = { kind: 'none', short: '', text: '' } as const;

/** The coaches to choose from, and under them the line about the office. */
function PickerAndLine({ count }: { count: CountModel }) {
  const { canRefresh, current, groups, loaded, office, open, pack, setSheet } = count;
  const actions = {
    earlier: { label: 'See why', onPress: () => setSheet('earlier') },
    note: { label: 'See note', onPress: () => setSheet('note') },
    refresh: { disabled: office.refreshing || !canRefresh, label: 'Refresh', onPress: office.refresh },
    why: { label: 'See why', onPress: () => setSheet('why') },
  };
  const { action, words } = office.line;
  return (
    <>
      {current.value === EVERYONE_VALUE ? null : <CoachPicker complete={pack.complete} current={current.value} groups={groups} loading={!loaded} onChoose={(value) => open('left', value, true)} />}
      <SyncSlot action={loaded && action ? actions[action] : null} words={loaded ? words : NOTHING} />
    </>
  );
}

/** The names, or their stand-ins while the record is read. `header` scrolls away over them. */
function Names({ count, header, inset }: { count: CountModel; header?: ReactElement; inset: { left: number; right: number } }) {
  const { current, loaded, marking, office, onToggle, open, place, present, reader, setSheet, setViewport, shown } = count;
  if (!loaded) {
    return (
      <View style={styles.fill}>
        {header}
        <RowsSkeleton rows={current.total} />
      </View>
    );
  }
  const act = (action: NonNullable<GroupDone['action']>) => {
    if (action.kind === 'go') open('left', action.value);
    else if (action.kind === 'newStop') setSheet('stops');
    else office.refresh();
  };
  return (
    <PeopleList
      header={header}
      height={shown.height}
      inset={inset}
      listRef={place.list}
      onAction={act}
      onDown={marking.down}
      onDragged={marking.dragged}
      onLeft={() => open('left')}
      onMarked={() => open('marked')}
      onMeant={marking.meant}
      onScrolled={marking.scrolled}
      onToggle={onToggle}
      onViewport={setViewport}
      present={present}
      reader={reader}
      refreshing={office.refreshing}
      rows={shown.rows}
    />
  );
}

/** Everything under the title: a name search, the coach beside the names, or the coach over them. */
function CountBody({ count, titleScrolls }: { count: CountModel; titleScrolls: boolean }) {
  const { frame } = useAppTheme();
  const { beside, current, list, loaded, open, query, setQuery } = count;
  const wide = { left: frame, right: frame };
  if (list === 'search') {
    return (
      <>
        <NameSearch onChange={setQuery} onClose={() => open('left')} value={query} />
        <Names count={count} inset={wide} />
      </>
    );
  }
  if (beside) {
    return (
      <>
        <PickerAndLine count={count} />
        <View style={styles.area}>
          {loaded ? <StandingCoach group={current} /> : <HeroSkeleton />}
          <Names count={count} inset={{ left: 0, right: frame }} />
        </View>
      </>
    );
  }
  const over = (
    <View style={styles.over}>
      {titleScrolls ? <Title count={count} style={styles.scrolledTitle} /> : null}
      <PickerAndLine count={count} />
      {loaded ? <LyingCoach group={current} /> : <HeroSkeleton strip />}
    </View>
  );
  return <Names count={count} header={over} inset={wide} />;
}

/** The sheet that is open, over everything else. */
function CountSheets({ count, onClose }: { count: CountModel; onClose: () => void }) {
  const { answer, marking, name, office, pack, setName, sheet, startStop, state, stop } = count;
  // Either button closes the sheet, and stopping leaves its own Undo as the only one.
  const refused = (stops: NonNullable<typeof office.refused>) => (
    <RefusedStops
      lines={stops.lines}
      onDiscard={() => {
        marking.dropUndo();
        stops.onDiscard();
        onClose();
      }}
      onRetry={() => {
        stops.onRetry();
        onClose();
      }}
      problem={stops.problem}
    />
  );
  if (sheet === 'stops') {
    return (
      <StopsSheet current={{ answer, name: stop }} earlier={earlierStops(state, pack.roster, pack.complete)} name={name} onClose={onClose} onName={setName} onStart={startStop}>
        {office.earlier ? (
          <View style={styles.earlier}>
            <Text accessibilityRole="header" variant="rowTitle">
              {`Not synced: ${office.earlier.title}`}
            </Text>
            {refused(office.earlier)}
          </View>
        ) : null}
      </StopsSheet>
    );
  }
  if (sheet === 'why' && office.refused) {
    return (
      <OfficeSheet onClose={onClose} title="Not synced to the office">
        {refused(office.refused)}
      </OfficeSheet>
    );
  }
  if (sheet === 'earlier' && office.earlier) {
    return (
      <OfficeSheet onClose={onClose} title={office.earlier.title}>
        {refused(office.earlier)}
      </OfficeSheet>
    );
  }
  if (sheet !== 'note' || office.notes.length === 0) return null;
  return (
    <OfficeSheet onClose={onClose} title="What the office has">
      <OfficeNotes notes={office.notes} />
    </OfficeSheet>
  );
}

/** Back, the stop and the search. At large text a search takes this room for the names too. */
function CountTop({ count, onLeave, titleScrolls }: { count: CountModel; onLeave: () => void; titleScrolls: boolean }) {
  const { list, loaded, open } = count;
  if (titleScrolls && list === 'search') return null;
  return (
    <HeadcountTop onBack={onLeave} onFind={loaded ? () => open('search') : undefined}>
      {titleScrolls ? undefined : <Title count={count} style={styles.fill} />}
    </HeadcountTop>
  );
}

/** Room under the bar: over the keyboard in a name search, else over the phone's own foot. */
function useFoot(searching: boolean) {
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardState((keys) => keys.height);
  return searching && keyboard > 0 ? keyboard + space.sm : Math.max(insets.bottom, BAR_GAP);
}

/** The count for a trip with travellers: the stop, the coaches, and the names to mark. */
export function Count({
  asked,
  headcount,
  onLeave,
  pack,
  state,
  stillMine,
}: {
  /** The group to open on: a batch id, `none` for people with no bus. */
  asked?: string;
  headcount: ReturnType<typeof useHeadcount>;
  onLeave: () => void;
  pack: TripPack;
  state: HeadcountState;
  /** Whether the trip is still this person's, asked before a stop that waited starts. */
  stillMine: (jobCardId: string) => boolean;
}) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  // At the largest text the title scrolls with the page and gives its room to the names.
  const large = useLargeText();
  const count = useCount({ asked, headcount, pack, started: state, stillMine });
  const { list, loaded, marking, open, reading, setSheet, sheet, undo } = count;
  const searching = list === 'search';
  // Always there for a screen reader, which would lose its place with the bar.
  const barShown = !searching || undo !== null || marking.refused || reading;
  useDockedHeight(BAR_HEIGHT + BAR_GAP, barShown);
  const close = () => setSheet(null);
  useBackCloses(sheet ? close : searching ? () => open('left') : null);
  const covered = sheet !== null;
  const foot = useFoot(searching);
  // Fingers anywhere on the screen: a press on a name comes only when the last of them has lifted.
  const lifted = ({ nativeEvent }: GestureResponderEvent) => marking.touch(nativeEvent.touches.length > 0);
  const taken = (event: GestureResponderEvent) => {
    marking.dragged();
    lifted(event);
  };
  return (
    <View onTouchCancel={taken} onTouchEnd={lifted} onTouchStart={() => marking.touch(true)} style={[styles.fill, { backgroundColor: theme.color.paper }]}>
      <Stack.Screen options={{ gestureEnabled: !covered, headerShown: false }} />
      <View
        accessibilityElementsHidden={covered}
        importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}
        style={[styles.fill, { paddingBottom: foot, paddingHorizontal: theme.frame, paddingTop: insets.top + TOP_GAP }]}
      >
        <CountTop count={count} onLeave={onLeave} titleScrolls={large} />
        <View style={[styles.fill, styles.body]}>
          <CountBody count={count} titleScrolls={large} />
        </View>
        <BarRoom passing={marking.refused}>{loaded && barShown ? <CountBar first={marking.first} onUndo={undo} reader={count.reader} whole={marking.refused} words={barWords(count)} /> : null}</BarRoom>
      </View>
      {covered ? <CountSheets count={count} onClose={close} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  area: { flex: 1, flexDirection: 'row', gap: 12 },
  body: { paddingTop: BAR_GAP },
  earlier: { paddingTop: space.xl },
  fill: { flex: 1 },
  over: { paddingBottom: 6 },
  scrolledTitle: { paddingBottom: space.md + 2 },
});
