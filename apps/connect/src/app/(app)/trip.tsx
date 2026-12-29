import type { FieldPassportRow, FieldPassports } from '@citius/backend';
import { useNow } from '@citius/core/clock';
import { ActionPill, Avatar, Banner, Icon, ListCard, PageTitle, PressableScale, QuietState, Row, Segmented, SignalMeter, SkeletonReveal, space, Surface, Text, useAppTheme } from '@citius/ui';
import { router, useLocalSearchParams } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { memo, type ReactNode, useEffect, useRef, useState } from 'react';
import { type LayoutChangeEvent, Linking, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FreshnessStamp } from '@/components/freshness';
import { CountBand } from '@/components/count-band';
import { TripBand } from '@/components/trip-band';
import { FieldRow } from '@/components/field-row';
import { CallButton, Screen, SCREEN_GAP, ScreenList, useTabScreenTop } from '@/components/kit';
import { SeatMark } from '@/components/shapes';
import { useAnnouncements } from '@/features/announcements/use-announcements';
import { BusCaption } from '@/features/headcount/roster-rows';
import { canOpenPassportInApp, passportWindowLine } from '@/features/passports/passport-window';
import { useFieldPassports } from '@/features/passports/use-field-passports';
import { PackMissing } from '@/features/trip-pack/pack-missing';
import { packOf, packPending, type PackStatus } from '@/features/trip-pack/pack-status';
import {
  callingPill,
  groupRoster,
  type RosterGroup,
  rosterDocuments,
  rosterMeta,
  type TripRosterItem,
  tripRosterItems,
  tripRosterItemType,
  tripRosterKey,
} from '@/features/trip-pack/roster';
import { contactKey, type RosterEntry, type TripPack } from '@/features/trip-pack/trip-pack';
import { PLAN_TITLE, type PlanItem, planItems } from '@/features/trips/plan-days';
import { openChoice, planGroups } from '@/features/trips/plan-groups';
import { PlanPicker } from '@/features/trips/plan-picker';
import { PlanRow, PlanTitle } from '@/features/trips/trip-plan';
import { pickedPlan, rememberPlan, resolveTripView, type TripView } from '@/features/trips/trip-view';
import { usePinned } from '@/features/trips/use-pinned';
import { useStaff } from '@/features/gate/session';
import { TripSectionSkeleton } from '@/features/trips/skeletons';
import { tripsPending } from '@/features/trips/trips-list';
import { useTrips } from '@/features/trips/trips-context';
import { TripsStatus } from '@/features/trips/trips-status';
import { SyncPill } from '@/features/trips/today-hero';
import { type TodayCount, useTodayCount } from '@/features/trips/use-today-count';
import { nobodyTravelling } from '@/features/headcount/headcount';
import { useToast } from '@/lib/toast';
import { clearOf } from '@/lib/clear';
import { formatDateRange } from '@/lib/dates';
import { logEvent } from '@/lib/safe-log';

/** In mockup A's order; the roster is still the view the tab opens on. */
const VIEWS: { label: string; value: TripView }[] = [
  { label: 'Schedule', value: 'schedule' },
  { label: 'Roster', value: 'roster' },
  { label: 'Contacts', value: 'contacts' },
];

/**
 * Only what the tour manager must know before reading the list (mockup A goes from the count
 * straight to the first bus): the trip's passport window, why passports are not offered offline, a
 * part-loaded pack, or an empty roster. Nothing at all on an ordinary day.
 */
function RosterIntro({ groups, online, pack, passportNotes }: { groups: readonly RosterGroup[]; online: boolean; pack: TripPack; passportNotes: readonly string[] }) {
  if (online && passportNotes.length === 0 && pack.complete && groups.length > 0) return null;
  return (
    <View style={styles.intro}>
      {online && passportNotes.length > 0 ? (
        <View style={styles.notes}>
          {passportNotes.map((note) => (
            <Text key={note} tabular tone="quiet" variant="meta">
              {note}
            </Text>
          ))}
        </View>
      ) : null}
      {online ? null : (
        <Text tone="quiet" variant="secondary">
          Passports open here only when you are online.
        </Text>
      )}
      {pack.complete ? null : (
        <Banner tone="attention">
          <Text variant="secondary">Not every traveller or contact could be loaded. Pull down to refresh the trip pack.</Text>
        </Banner>
      )}
      {groups.length === 0 ? (
        <Surface>
          <QuietState text="No travellers are on this trip’s roster yet." />
        </Surface>
      ) : null}
    </View>
  );
}

/**
 * A traveller's state at today's headcount as their seat, lit for here, the same mark as headcount's
 * rows. Someone not travelling has a dash instead: listed, never counted.
 */
function RosterMark({ here }: { here: boolean | null }) {
  const theme = useAppTheme();
  if (here !== null) return <SeatMark here={here} size={SEAT} />;
  return (
    <View importantForAccessibility="no-hide-descendants" style={styles.mark}>
      <Icon color={theme.color.quiet} ios="minus" md="remove" size={16} />
    </View>
  );
}

/** How far calling has got, as bars: called is full, no answer one bar, still to call none. */
const CALLING_LEVEL = { attention: 1, good: 3, neutral: 0 } as const;

/**
 * Calling by shape (Direction A), not a pill: a three-bar meter before its word, the
 * word in the state's ink (called green, no response orange, still to call muted). It sits at the row's right
 * edge, before the Call button when there is a number.
 */
export function CallingSignal({ status }: { status: string }) {
  const theme = useAppTheme();
  const pill = callingPill(status);
  const kind = pill.kind === 'good' || pill.kind === 'attention' ? pill.kind : 'neutral';
  const ink = kind === 'good' ? theme.color.success : kind === 'attention' ? theme.color.now : theme.color.quiet;
  return (
    <View style={styles.signal}>
      <SignalMeter color={ink} level={CALLING_LEVEL[kind]} />
      <Text style={{ color: ink }} variant="meta">
        {pill.label}
      </Text>
    </View>
  );
}

/** The bare phone of a roster row: with one on every line, a ring round each would be noise. */
function RosterCall({ name, phone }: { name: string; phone: string }) {
  const theme = useAppTheme();
  return (
    <PressableScale
      accessibilityHint="Opens the phone app"
      accessibilityLabel={`Call ${name}`}
      accessibilityRole="button"
      onPress={() => void Linking.openURL(`tel:${phone.replace(/[^\d+]/g, '')}`).catch((error: unknown) => logEvent('call.open-failed', error))}
      style={[styles.call, { height: theme.minTarget, width: theme.minTarget }]}
    >
      <Icon color={theme.color.link} ios="phone" md="call" size={20} />
    </PressableScale>
  );
}

/**
 * One traveller on the page's paper: their seat, name and documents, and their calling signal at
 * the right edge, with a phone after it when there is a number. Memoized: a re-render of the list skips it, and a new mark
 * redraws only that traveller's row.
 */
const RosterCell = memo(function RosterCell({
  entry,
  first,
  here,
  last,
  passport,
}: {
  entry: RosterEntry;
  first: boolean;
  here: boolean | null;
  last: boolean;
  /** Only while online: offline, no passport is offered. */
  passport: FieldPassportRow | undefined;
}) {
  const pill = callingPill(entry.callingStatus);
  const meta = rosterMeta(entry);
  const signal = <CallingSignal status={entry.callingStatus} />;
  return (
    <View style={first ? styles.cellFirst : undefined}>
      <FieldRow
        accessibilityLabel={[entry.name, here === null ? '' : here ? 'here' : 'not marked here', meta, `calling: ${pill.label}`].filter(Boolean).join(', ')}
        actions={
          passport?.available ? (
            canOpenPassportInApp(passport.mimeType) ? (
              <ActionPill
                accessibilityLabel={`Passport, ${entry.name}`}
                icon={{ ios: 'person.text.rectangle', md: 'badge' }}
                label="Passport"
                onPress={() => router.push({ params: { id: entry.id }, pathname: '/passport/[id]' })}
              />
            ) : (
              // Opening it would be an audited read of a file nobody could see here.
              <Text accessibilityLabel={`Passport for ${entry.name} can’t be opened in the app`} tone="quiet" variant="label">
                Passport can’t be opened in the app
              </Text>
            )
          ) : undefined
        }
        last={last}
        leading={<RosterMark here={here} />}
        subtitle={meta || undefined}
        // Beside the calling state there is seldom room for both: the guest type goes, never half a word.
        subtitleLines={0}
        subtitleShort={entry.guestType ? rosterDocuments(entry) : undefined}
        tight
        title={entry.name}
        trailing={
          entry.phone ? (
            <View style={styles.ends}>
              {signal}
              <RosterCall name={entry.name} phone={entry.phone} />
            </View>
          ) : (
            signal
          )
        }
      />
    </View>
  );
});

function OfficeContacts({ contacts }: { contacts: TripPack['contacts'] }) {
  const me = useStaff().name.trim().toLowerCase();
  return (
    <ListCard>
      {contacts.map((contact, index) => (
        <FieldRow
          key={contactKey(contact)}
          last={index === contacts.length - 1}
          leading={<Avatar name={contact.name} />}
          subtitle={[contact.role, contact.note].filter(Boolean).join(' · ')}
          title={contact.name}
          trailing={
            contact.name.trim().toLowerCase() === me ? (
              <Text tone="quiet" variant="label">
                You
              </Text>
            ) : contact.phone ? (
              <CallButton name={contact.name} phone={contact.phone} />
            ) : undefined
          }
        />
      ))}
    </ListCard>
  );
}

/** People at the destination, each saying whether travellers see them in their own app. */
function LocalContacts({ contacts }: { contacts: NonNullable<TripPack['localContacts']> }) {
  return (
    <View style={styles.locals}>
      <Text accessibilityRole="header" style={styles.localsTitle} tone="quiet" variant="label">
        Local contacts
      </Text>
      <ListCard>
        {contacts.map((contact, index) => (
          <FieldRow
            key={contact.id}
            last={index === contacts.length - 1}
            leading={<Avatar name={contact.name} />}
            subtitle={[contact.role, contact.shownToTravellers ? 'Travellers see this' : 'Not shown to travellers'].filter(Boolean).join(' · ')}
            subtitleLines={0}
            title={contact.name}
            trailing={contact.phone ? <CallButton name={contact.name} phone={contact.phone} /> : undefined}
          />
        ))}
      </ListCard>
    </View>
  );
}

function Contacts({ pack }: { pack: TripPack }) {
  const local = pack.localContacts ?? [];
  if (pack.contacts.length === 0 && local.length === 0) {
    return (
      <Surface>
        <QuietState text="No contacts are recorded for this trip." />
      </Surface>
    );
  }
  return (
    <View style={styles.contacts}>
      {pack.contacts.length > 0 ? <OfficeContacts contacts={pack.contacts} /> : null}
      {local.length > 0 ? <LocalContacts contacts={local} /> : null}
    </View>
  );
}

/**
 * The section on screen, read from the `view` param alone: Today opens this tab on a view
 * ("Schedule"), and choosing a section writes the param, so a later link to any view still lands.
 */
function useTripSection() {
  const { view } = useLocalSearchParams<{ view?: string }>();
  return { choose: (next: TripView) => router.setParams({ view: next }), section: resolveTripView(view) };
}

/**
 * The passport windows over the roster, each said once: one line when every bus shares it, else
 * one per bus, named ("Bus 2 · Passports · Opens on 4 Nov (India time)").
 */
function noteLines(groups: readonly RosterGroup[], note: (group: RosterGroup) => string | null) {
  const notes = groups.flatMap((group) => {
    const line = note(group);
    return line ? [{ label: group.label, line }] : [];
  });
  const distinct = new Set(notes.map((entry) => entry.line));
  if (distinct.size <= 1) return [...distinct];
  return notes.map((entry) => `${entry.label} · ${entry.line}`);
}

/** Earlier announcements and the composer, one tap from the trip's schedule. */
function AnnouncementsEntry({ jobCardId }: { jobCardId: string }) {
  const { log } = useAnnouncements(jobCardId);
  const latest = log[0];
  return (
    <ListCard>
      <Row
        accessibilityLabel="Announcements"
        chevron
        last
        leading={<Icon ios="megaphone" md="campaign" size={20} />}
        onPress={() => router.push('/announce')}
        subtitle={latest ? `${log.length} shared · Latest: ${latest.body}` : 'None shared yet. Write one for the group.'}
        subtitleLines={1}
        // A soft hyphen: at the largest text sizes the word is wider than the phone, and it breaks as
        // "Announce-" / "ments" instead of wherever the line ran out ("Announcement/s").
        title={'Announce\u00ADments'}
      />
    </ListCard>
  );
}

/**
 * The contacts of the saved pack, or why there is no pack to show yet. The roster and the day plan
 * are long lists, drawn by the screen's virtualized list.
 */
function TripPackSection({ pack, packStatus, section }: { pack: TripPack | null; packStatus: PackStatus; section: TripView }) {
  // Crossfades in over the placeholder only when the pack arrives after it; switching sections swaps at once.
  return (
    <SkeletonReveal loading={packPending(packStatus)} skeleton={<TripSectionSkeleton section={section} />}>
      {packSection(pack, packStatus, section)}
    </SkeletonReveal>
  );
}

/** What the section shows once the pack is settled: nothing for the sections the list draws. */
function packSection(pack: TripPack | null, packStatus: PackStatus, section: TripView) {
  switch (packStatus.kind) {
    case 'none':
    case 'failed':
    case 'off':
      return <PackMissing kind={packStatus.kind} />;
    case 'ready':
    case 'stale':
      return pack && section === 'contacts' ? <Contacts pack={pack} /> : null;
    default:
      return null;
  }
}

/** "Who is on this trip and how do I reach them?" The offline trip pack, read-only. */
export default function TripPackScreen() {
  const { canRefresh, pack, refreshPack, selected, tripsStatus } = useTrips();
  const { choose, section } = useTripSection();
  const [refreshing, setRefreshing] = useState(false);
  const toast = useToast();

  const refresh = () => {
    if (!canRefresh) {
      toast('Offline. Showing what is saved on this phone.', 'saved');
      return;
    }
    setRefreshing(true);
    void refreshPack().finally(() => setRefreshing(false));
  };

  if (!selected) {
    return (
      <Screen title="Trip">
        <SkeletonReveal loading={tripsPending(tripsStatus)} skeleton={<TripSectionSkeleton section={section} />}>
          <TripsStatus />
        </SkeletonReveal>
      </Screen>
    );
  }

  return (
    <TripPackList
      band={
        <TripBand
          code={selected.jobCode}
          cover={pack?.cover ?? null}
          meta={formatDateRange(selected.travelStartDate, selected.travelEndDate)}
          place={selected.destination || 'Destination not set'}
          title={selected.clientName || selected.jobCode}
        />
      }
      jobCardId={selected.id}
      // Another trip starts on its own plan, with its days folded.
      key={selected.id}
      onRefresh={refresh}
      refreshing={refreshing}
      section={section}
      setSection={choose}
    />
  );
}

type TripItem = PlanItem | TripRosterItem;

const isPlanItem = (item: TripItem): item is PlanItem => item.kind.startsWith('plan');
const itemKey = (item: TripItem) => (isPlanItem(item) ? `plan:${item.key}` : tripRosterKey(item));
/** Every kind of row recycles its own views. */
const itemType = (item: TripItem) => (isPlanItem(item) ? item.kind : tripRosterItemType(item));
const openHeadcount = () => router.push('/headcount');

/** Whose plan the Schedule shows, and which of its days are open. */
function useDayPlan(pack: TripPack | null, jobCardId: string) {
  const now = useNow();
  const [picked, setPicked] = useState(() => pickedPlan(jobCardId));
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const { choices, day, picker } = pack ? planGroups(pack, now) : { choices: [], day: null, picker: null };
  const choice = openChoice(choices, picked);
  const choose = (id: string) => {
    rememberPlan(jobCardId, id);
    setPicked(id);
  };
  return {
    items: pack ? planItems({ choice, day, open, picker: picker !== null }, pack, now) : [],
    /** Null with one plan for everyone. */
    picker: picker && choice ? <PlanPicker choices={choices} onChoose={choose} shape={picker} value={choice.id} /> : null,
    toggle: (key: string) =>
      setOpen((was) => {
        const next = new Set(was);
        if (!next.delete(key)) next.add(key);
        return next;
      }),
  };
}

/** The roster opens with today's count, once there is one; everything else with the trip itself. */
function TripTop({ band, count, pack }: { band: ReactNode; count: TodayCount | null; pack: TripPack | null }) {
  if (!pack || !count || nobodyTravelling(pack.roster)) return band;
  return <CountBand count={count} onPress={openHeadcount} pack={pack} />;
}

/** One row of the roster's list. */
function RosterItemRow({
  groups,
  item,
  online,
  pack,
  passport,
  passportNotes,
}: {
  groups: readonly RosterGroup[];
  item: TripRosterItem;
  online: boolean;
  pack: TripPack | null;
  passport: FieldPassportRow | undefined;
  passportNotes: readonly string[];
}) {
  switch (item.kind) {
    case 'intro':
      return pack ? <RosterIntro groups={groups} online={online} pack={pack} passportNotes={passportNotes} /> : null;
    case 'group':
      return <BusCaption meter={item.meter} note={item.note} tally={item.tally} window={item.group.departure} />;
    case 'traveller':
      return <RosterCell entry={item.entry} first={item.first} here={item.here} last={item.last} passport={online ? passport : undefined} />;
  }
}

/** Each traveller's passport row, and a group's window in words: the first traveller with a scan speaks for it. */
function usePassportLines(passports: FieldPassports | null) {
  const now = useNow();
  const byId = new Map<string, FieldPassportRow>((passports?.travellers ?? []).map((row) => [row.travellerId, row]));
  const line = (group: RosterGroup) => {
    const window = group.entries.map((entry) => byId.get(entry.id)).find((row) => row?.hasPassportScan);
    return window && passports ? passportWindowLine(window, now, passports.timeZone) : null;
  };
  return { byId, line };
}

/** While the plan scrolls its picker waits at the top, so no time is on screen without its group. */
function usePickerPin(shown: boolean) {
  const top = useSafeAreaInsets().top + space.sm;
  const pageTop = useTabScreenTop();
  // From the page's first block to the plan's opening, and from there to the picker. Layout reports
  // each whenever something above it grows, which the list's own first-row offset does not.
  const opening = useRef(0);
  const inner = useRef(0);
  const { place, ...pin } = usePinned<TripItem>(top);
  const settle = () => place(pageTop + opening.current + inner.current + PICKER_ABOVE);
  useEffect(() => {
    if (!shown) place(null);
  }, [place, shown]);
  return {
    ...pin,
    onOpening: (event: LayoutChangeEvent) => {
      opening.current = event.nativeEvent.layout.y;
      settle();
    },
    onPicker: (event: LayoutChangeEvent) => {
      inner.current = event.nativeEvent.layout.y;
      settle();
    },
    top,
  };
}

/**
 * The plan's title and its picker, over the list's rows. They are part of the page's opening, not rows
 * of their own, so they are always there and a screen reader reaches the picker before the plan it
 * changes, however far the plan is scrolled.
 */
function PlanOpening({ onOpening, onPicker, picker, title }: { onOpening: (event: LayoutChangeEvent) => void; onPicker: (event: LayoutChangeEvent) => void; picker: ReactNode; title: string }) {
  return (
    <View onLayout={onOpening} testID="plan-opening">
      <PlanTitle notes={[]} title={title} />
      <View onLayout={onPicker} style={styles.picker} testID="plan-opening-picker">
        {picker}
      </View>
    </View>
  );
}

/**
 * The picker's copy at the top of the screen, on the page's own paper, shown while the plan scrolls
 * under it. A screen reader finds it by touch while it shows; the one before the plan stays readable.
 */
function PinnedPicker({ children, pinned, style, top }: { children: ReactNode; pinned: boolean; style: ReturnType<typeof usePinned>['style']; top: number }) {
  const theme = useAppTheme();
  return (
    <Animated.View
      accessibilityElementsHidden={!pinned}
      importantForAccessibility={pinned ? 'auto' : 'no-hide-descendants'}
      pointerEvents={pinned ? 'auto' : 'none'}
      style={[styles.pinned, { backgroundColor: theme.color.paper, paddingHorizontal: theme.frame, paddingTop: top }, style]}
      testID="pinned-picker"
    >
      {children}
      {/* Laid out after the picker, not placed at `top: '100%'`: React Native takes that share of the
          height without the padding, so the fade lay over the picker's own rows. */}
      <LinearGradient colors={[theme.color.paper, clearOf(theme.color.paper)]} pointerEvents="none" style={[styles.pinnedFade, { marginHorizontal: -theme.frame }]} testID="pinned-fade" />
    </Animated.View>
  );
}

/** The trip's screen with a pack chosen: the title, the section switch, the band, and the section. */
function TripPackList({
  band,
  jobCardId,
  onRefresh,
  refreshing,
  section,
  setSection,
}: {
  band: ReactNode;
  jobCardId: string;
  onRefresh: () => void;
  refreshing: boolean;
  section: TripView;
  setSection: (next: TripView) => void;
}) {
  const { pack, packProblem, packStatus } = useTrips();
  const { online, passports } = useFieldPassports(jobCardId);
  const ready = packOf(packStatus);
  // Today's headcount at the current stop: each coach's count and each traveller's seat.
  const count = useTodayCount(ready, jobCardId);
  const roster = ready && section === 'roster' ? ready : null;
  const plan = useDayPlan(ready && section === 'schedule' ? ready : null, jobCardId);
  const groups = roster ? groupRoster(roster) : [];
  const { byId: passportById, line: passportLine } = usePassportLines(passports);
  // Rows are drawn only near the screen (a virtualized list), so a 300-person roster opens at once.
  const items: TripItem[] = roster ? tripRosterItems(groups, count?.presentIds ?? null, passportLine, roster.complete) : plan.items;
  const passportNotes = noteLines(groups, passportLine);
  const { attach, onOpening, onPicker, pinned, style: pinStyle, top: pinTop } = usePickerPin(plan.picker !== null);
  return (
    <View style={styles.screen}>
      <ScreenList
        data={items}
        footer={ready && section === 'schedule' ? <AnnouncementsEntry jobCardId={jobCardId} /> : null}
        getItemType={itemType}
        header={
          <View style={styles.header}>
            <PageTitle title="Trip" trailing={<SyncPill />} />
            <Segmented label="Trip pack section" onChange={setSection} options={VIEWS} value={section} />
            <TripTop band={band} count={count} pack={roster} />
            {/* The pill by the title says synced or offline; this says that a saved copy is on show, how old it is, and what failed. */}
            <FreshnessStamp gap={space.lg} offlineSaid part="notice" problem={packProblem} savedAt={pack?.savedAt ?? null} />
          </View>
        }
        keyExtractor={itemKey}
        onRefresh={onRefresh}
        ref={attach}
        refreshing={refreshing}
        renderItem={({ item }) =>
          isPlanItem(item) ? (
            <PlanRow item={item} onToggle={plan.toggle} />
          ) : (
            <RosterItemRow groups={groups} item={item} online={online} pack={roster} passport={item.kind === 'traveller' ? passportById.get(item.entry.id) : undefined} passportNotes={passportNotes} />
          )
        }
      >
        <TripPackSection pack={ready} packStatus={packStatus} section={section} />
        {plan.picker ? <PlanOpening onOpening={onOpening} onPicker={onPicker} picker={plan.picker} title={PLAN_TITLE} /> : null}
      </ScreenList>
      {plan.picker ? (
        <PinnedPicker pinned={pinned} style={pinStyle} top={pinTop}>
          {plan.picker}
        </PinnedPicker>
      ) : null}
    </View>
  );
}

/** A traveller's seat, and the room of its row's mark. */
const SEAT = 29;
/** Room between the plan's title and the picker, besides the title's own. */
const PICKER_ABOVE = space.xs;

const styles = StyleSheet.create({
  call: { alignItems: 'center', justifyContent: 'center', marginRight: -space.sm },
  cellFirst: { paddingTop: space.xs },
  contacts: { gap: SCREEN_GAP },
  ends: { alignItems: 'center', flexDirection: 'row', gap: space.xs },
  header: { gap: space.lg },
  intro: { gap: space.lg },
  locals: { gap: space.sm },
  localsTitle: { paddingHorizontal: space.xs },
  mark: { alignItems: 'center', height: 40, justifyContent: 'center', width: SEAT },
  notes: { gap: 2 },
  picker: { paddingTop: PICKER_ABOVE },
  pinned: { left: 0, position: 'absolute', right: 0, top: 0 },
  // Past the end of the paper behind the picker, which it takes no height of.
  pinnedFade: { height: 10, marginBottom: -10, marginTop: space.sm },
  screen: { flex: 1 },
  signal: { alignItems: 'center', flexDirection: 'row', flexShrink: 0, gap: 5 },
});
