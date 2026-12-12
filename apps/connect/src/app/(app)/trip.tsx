import type { FieldPassportRow } from '@citius/backend';
import { useNow } from '@citius/core/clock';
import { type ScheduleStep, tripSchedule } from '@citius/core/src/schedule';
import { ActionPill, Avatar, Banner, Icon, ListCard, ListCardCell, PageTitle, PressableScale, QuietState, Row, Segmented, SignalMeter, SkeletonReveal, space, Surface, Text, useAppTheme } from '@citius/ui';
import { router, useLocalSearchParams } from 'expo-router';
import { memo, type ReactNode, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { FreshnessStamp } from '@/components/freshness';
import { DestinationCover } from '@/components/destination-cover';
import { TripBand } from '@/components/trip-band';
import { FieldRow } from '@/components/field-row';
import { CallButton, Screen, SCREEN_GAP, ScreenList } from '@/components/kit';
import { MarkShape } from '@/components/shapes';
import { useAnnouncements } from '@/features/announcements/use-announcements';
import { CountBlock, CountLabel } from '@/features/headcount/count-block';
import { BusCaption } from '@/features/headcount/roster-rows';
import { canOpenPassportInApp, passportWindowLine } from '@/features/passports/passport-window';
import { useFieldPassports } from '@/features/passports/use-field-passports';
import { PackMissing } from '@/features/trip-pack/pack-missing';
import { packOf, packPending, type PackStatus } from '@/features/trip-pack/pack-status';
import {
  callingPill,
  groupRoster,
  type RosterGroup,
  rosterMeta,
  tripRosterItems,
  tripRosterItemType,
  tripRosterKey,
} from '@/features/trip-pack/roster';
import { contactKey, type RosterEntry, type TripPack } from '@/features/trip-pack/trip-pack';
import { resolveTripView, type TripView } from '@/features/trips/trip-view';
import { useStaff } from '@/features/gate/session';
import { TripSectionSkeleton } from '@/features/trips/skeletons';
import { tripsPending } from '@/features/trips/trips-list';
import { useTrips } from '@/features/trips/trips-context';
import { TripsStatus } from '@/features/trips/trips-status';
import { type TodayCount, useTodayCount } from '@/features/trips/use-today-count';
import { nobodyTravelling } from '@/features/headcount/headcount';
import { useToast } from '@/lib/toast';
import { formatDateRange, WEEKDAY_DATE } from '@/lib/dates';

const VIEWS: { label: string; value: TripView }[] = [
  { label: 'Roster', value: 'roster' },
  { label: 'Schedule', value: 'schedule' },
  { label: 'Contacts', value: 'contacts' },
];

/**
 * How many are travelling, what the marks mean, and anything the tour manager should know before
 * reading the list.
 */
function RosterIntro({ groups, online, pack }: { groups: readonly RosterGroup[]; online: boolean; pack: TripPack }) {
  const travelling = pack.roster.filter((entry) => entry.travelling).length;
  return (
    <View style={styles.intro}>
      <View style={styles.introLines}>
        <Text tabular tone="muted" variant="secondary">
          {travelling} travelling in your group · {pack.batches.length} {pack.batches.length === 1 ? 'travel batch' : 'travel batches'}
        </Text>
      </View>
      {online ? null : (
        <Text tone="muted" variant="secondary">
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
          <QuietState text="No travellers are on this trip's roster yet." />
        </Surface>
      ) : null}
    </View>
  );
}

/**
 * A traveller's state at today's headcount by shape (pick 19), the same mark as the headcount
 * roster: a filled check for here, a dashed ring for not marked yet, and a dash for someone not
 * travelling, who is listed but never counted.
 */
function RosterMark({ here }: { here: boolean | null }) {
  const theme = useAppTheme();
  if (here !== null) return <MarkShape animate here={here} size={MARK_SIZE} />;
  return (
    <View importantForAccessibility="no-hide-descendants" style={styles.mark}>
      <Icon color={theme.color.muted} ios="minus" md="remove" size={16} />
    </View>
  );
}

/** How far calling has got, as bars: called is full, no answer one bar, still to call none. */
const CALLING_LEVEL = { attention: 1, good: 3, neutral: 0 } as const;

/**
 * Calling by shape (Direction A), not a pill: a three-bar meter over its word, the word in the
 * state's ink (called green, no response orange, still to call muted).
 */
function CallingSignal({ status }: { status: string }) {
  const theme = useAppTheme();
  const pill = callingPill(status);
  const kind = pill.kind === 'good' || pill.kind === 'attention' ? pill.kind : 'neutral';
  const ink = kind === 'good' ? theme.color.success : kind === 'attention' ? theme.color.warning : theme.color.muted;
  return (
    <View style={styles.signal}>
      <SignalMeter color={ink} level={CALLING_LEVEL[kind]} />
      <Text style={{ color: ink }} variant="meta">
        {pill.label}
      </Text>
    </View>
  );
}

/**
 * One traveller, in its slice of the batch's card: their mark, name, documents and calling, and a
 * Call button at the thumb's edge. Memoized: a re-render of the list skips it, and a new mark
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
  return (
    <ListCardCell first={first} last={last}>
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
              <Text accessibilityLabel={`Passport for ${entry.name} can't be opened in the app`} tone="muted" variant="label">
                {"Passport can't be opened in the app"}
              </Text>
            )
          ) : undefined
        }
        detail={entry.phone ? <CallingSignal status={entry.callingStatus} /> : undefined}
        last={last}
        leading={
          <View style={styles.leading}>
            <RosterMark here={here} />
            <Avatar name={entry.name} size={32} />
          </View>
        }
        subtitle={meta || undefined}
        title={entry.name}
        trailing={entry.phone ? <CallButton name={entry.name} phone={entry.phone} /> : <CallingSignal status={entry.callingStatus} />}
      />
    </ListCardCell>
  );
});

const STATE_WORDS = { current: 'today', done: 'done', undated: '', upcoming: 'coming up' } as const;

/**
 * One stop on the timeline, its node drawn by shape (pick 19): a filled check for a day done, a
 * ring around a dot for today, a dashed ring for a day coming up, and a small dot for an undated
 * line. A rule joins it to the next.
 */
function Step({ last, step }: { last: boolean; step: ScheduleStep }) {
  const theme = useAppTheme();
  const date = step.date ? WEEKDAY_DATE.format(step.date) : null;
  const heading = [step.dayLabel, date].filter(Boolean).join(' · ');
  const node =
    step.state === 'done' || step.state === 'upcoming' ? (
      <MarkShape animate here={step.state === 'done'} size={NODE} />
    ) : (
      <View style={styles.node}>
        {step.state === 'current' ? (
          <Icon color={theme.color.accent} ios="smallcircle.filled.circle" md="radio_button_checked" size={NODE} />
        ) : (
          <View style={[styles.dot, { backgroundColor: theme.color.controlBorder }]} />
        )}
      </View>
    );
  return (
    <View accessible accessibilityLabel={[heading, STATE_WORDS[step.state], step.text].filter(Boolean).join(', ')} style={styles.step}>
      <View style={styles.rail}>
        {node}
        {last ? null : <View style={[styles.railRule, { backgroundColor: theme.color.rule }]} />}
      </View>
      <View style={last ? styles.stepText : styles.stepTextGap}>
        {heading ? (
          <View style={styles.stepHeading}>
            <Text tabular tone="muted" variant="label">
              {heading}
            </Text>
            {step.state === 'current' ? (
              <Text tone="accent" variant="label">
                Today
              </Text>
            ) : null}
          </View>
        ) : null}
        {step.text ? (
          <Text selectable tone={step.state === 'done' ? 'muted' : 'ink'}>
            {step.text}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

function Schedule({ now, pack }: { now: number; pack: TripPack }) {
  const { steps, summary } = tripSchedule(pack.schedule.itineraryText, pack.travelStartDate, pack.travelEndDate, now);
  return (
    <Surface style={styles.schedule}>
      {summary ? (
        <View style={styles.summary}>
          <Text variant="section">{summary}</Text>
          <Text tone="muted" variant="secondary">
            The day-by-day plan is on the proposal. These are the days of the trip.
          </Text>
        </View>
      ) : null}
      {steps.length === 0 ? (
        <QuietState text="No itinerary text is on the Job Card's proposal yet." />
      ) : (
        <View>
          {steps.map((step, index) => (
            <Step key={step.key} last={index === steps.length - 1} step={step} />
          ))}
        </View>
      )}
      {pack.schedule.proposalCode ? (
        <Surface style={styles.proposal} variant="inset">
          <Text tone="muted" variant="label">
            From proposal
          </Text>
          <Text variant="mono">{pack.schedule.proposalCode}</Text>
        </Surface>
      ) : null}
    </Surface>
  );
}

function Contacts({ pack }: { pack: TripPack }) {
  const me = useStaff().name.trim().toLowerCase();
  if (pack.contacts.length === 0) {
    return (
      <Surface>
        <QuietState text="No contacts are recorded for this trip." />
      </Surface>
    );
  }
  return (
    <ListCard>
      {pack.contacts.map((contact, index) => (
        <FieldRow
          key={contactKey(contact)}
          last={index === pack.contacts.length - 1}
          leading={<Avatar name={contact.name} />}
          subtitle={[contact.role, contact.note].filter(Boolean).join(' · ')}
          title={contact.name}
          trailing={
            contact.name.trim().toLowerCase() === me ? (
              <Text tone="muted" variant="label">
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

/**
 * The section on screen, read from the `view` param alone: Today opens this tab on a view
 * ("Schedule"), and choosing a section writes the param, so a later link to any view still lands.
 */
function useTripSection() {
  const { view } = useLocalSearchParams<{ view?: string }>();
  return { choose: (next: TripView) => router.setParams({ view: next }), section: resolveTripView(view) };
}

/** Earlier announcements and the composer, one tap from the trip. */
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
 * The chosen section of the saved pack, or why there is none to show yet. The roster is a long list
 * and is drawn by the screen's virtualized list; this draws everything else.
 */
function TripPackSection({ now, pack, packStatus, section }: { now: number; pack: TripPack | null; packStatus: PackStatus; section: TripView }) {
  // Crossfades in over the placeholder only when the pack arrives after it; switching sections swaps at once.
  return (
    <SkeletonReveal loading={packPending(packStatus)} skeleton={<TripSectionSkeleton section={section} />}>
      {packSection(now, pack, packStatus, section)}
    </SkeletonReveal>
  );
}

/** What the section shows once the pack is settled: nothing for the roster, which the list draws. */
function packSection(now: number, pack: TripPack | null, packStatus: PackStatus, section: TripView) {
  switch (packStatus.kind) {
    case 'none':
    case 'failed':
    case 'off':
      return <PackMissing kind={packStatus.kind} />;
    case 'ready':
    case 'stale':
      if (!pack || section === 'roster') return null;
      return section === 'schedule' ? <Schedule now={now} pack={pack} /> : <Contacts pack={pack} />;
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

  const destination = [selected.destination || 'Destination not set', formatDateRange(selected.travelStartDate, selected.travelEndDate)].join(' · ');
  return (
    <TripPackList
      band={<TripBand cover={pack?.cover ?? null} kicker={selected.jobCode} meta={destination} title={selected.clientName || selected.jobCode} />}
      jobCardId={selected.id}
      jobCode={selected.jobCode}
      onRefresh={refresh}
      refreshing={refreshing}
      section={section}
      setSection={choose}
    />
  );
}

/**
 * Today's count on the trip's photo or the night poster (Direction A): the stop, the count large,
 * the tick bar split by bus in lime, each bus's count. One tap opens Headcount.
 */
function CountBand({ count, cover }: { count: TodayCount; cover: TripPack['cover'] }) {
  const theme = useAppTheme();
  return (
    <PressableScale accessibilityHint="Opens Headcount" accessibilityLabel={`${count.stopLabel}. ${count.answer}`} accessibilityRole="button" onPress={() => router.push('/headcount')} style={[styles.band, { borderRadius: theme.radius.hero }]}>
      <DestinationCover photo={cover ?? null} veil />
      <View style={styles.bandWords}>
        <CountLabel night text={count.stopLabel} />
        <CountBlock answer={count.answer} night tallies={count.tallies} updatedAt={count.updatedAt} />
      </View>
    </PressableScale>
  );
}

/** The trip's screen with a pack chosen: the title, the section switch, the band, and the section. */
function TripPackList({
  band,
  jobCardId,
  jobCode,
  onRefresh,
  refreshing,
  section,
  setSection,
}: {
  band: ReactNode;
  jobCardId: string;
  jobCode: string;
  onRefresh: () => void;
  refreshing: boolean;
  section: TripView;
  setSection: (next: TripView) => void;
}) {
  const { pack, packProblem, packStatus } = useTrips();
  const now = useNow();
  const { online, passports } = useFieldPassports(jobCardId);
  const ready = packOf(packStatus);
  // Today's headcount at the current stop: each batch's meter and each traveller's mark.
  const count = useTodayCount(ready, jobCardId);
  const groups = ready && section === 'roster' ? groupRoster(ready) : [];
  const passportById = new Map<string, FieldPassportRow>((passports?.travellers ?? []).map((row) => [row.travellerId, row]));
  // A batch shares one trip window; the first traveller with a scan speaks for the group.
  const passportLine = (group: RosterGroup) => {
    const window = group.entries.map((entry) => passportById.get(entry.id)).find((row) => row?.hasPassportScan);
    return window && passports ? passportWindowLine(window, now, passports.timeZone) : null;
  };
  // Rows are drawn only near the screen (a virtualized list), so a 300-person roster opens at once.
  const items = ready && section === 'roster' ? tripRosterItems(groups, count?.presentIds ?? null, passportLine) : [];
  return (
    <ScreenList
      data={items}
      getItemType={tripRosterItemType}
      header={
        <View style={styles.header}>
          <PageTitle
            title="Trip"
            trailing={
              <Text tone="muted" variant="mono">
                {jobCode}
              </Text>
            }
          />
          <Segmented label="Trip pack section" onChange={setSection} options={VIEWS} value={section} />
          {section === 'roster' && count && ready && !nobodyTravelling(ready.roster) ? <CountBand count={count} cover={ready.cover ?? null} /> : band}
        </View>
      }
      keyExtractor={tripRosterKey}
      onRefresh={onRefresh}
      refreshing={refreshing}
      renderItem={({ item }) => {
        switch (item.kind) {
          case 'intro':
            return ready ? <RosterIntro groups={groups} online={online} pack={ready} /> : null;
          case 'group':
            return <BusCaption first={false} meter={item.meter} note={item.note} tally={item.tally} window={item.group.departure} />;
          case 'traveller':
            return (
              <RosterCell
                entry={item.entry}
                first={item.first}
                here={item.here}
                last={item.last}
                passport={online ? passportById.get(item.entry.id) : undefined}
              />
            );
        }
      }}
    >
      <FreshnessStamp gap={SCREEN_GAP} problem={packProblem} savedAt={pack?.savedAt ?? null} />
      {pack ? <AnnouncementsEntry jobCardId={jobCardId} /> : null}
      <TripPackSection now={now} pack={ready} packStatus={packStatus} section={section} />
    </ScreenList>
  );
}

/** The traveller's mark, and a node on the schedule's timeline: both the size of a 19 shape. */
const MARK_SIZE = 24;
const NODE = 22;

const styles = StyleSheet.create({
  band: { minHeight: 150, overflow: 'hidden' },
  bandWords: { flex: 1, gap: space.sm, justifyContent: 'flex-end', padding: space.lg + 2 },
  header: { gap: space.lg },
  leading: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  signal: { alignItems: 'flex-end', gap: 3 },
  dot: { borderRadius: 4, height: 8, width: 8 },
  intro: { gap: space.lg },
  introLines: { gap: 2 },
  mark: { alignItems: 'center', height: MARK_SIZE, justifyContent: 'center', width: MARK_SIZE },
  node: { alignItems: 'center', height: NODE, justifyContent: 'center', width: NODE },
  proposal: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  rail: { alignItems: 'center', width: NODE },
  railRule: { flex: 1, marginVertical: 4, minHeight: 12, width: 2 },
  schedule: { gap: space.lg },
  step: { flexDirection: 'row', gap: space.md },
  stepHeading: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  stepText: { flex: 1, gap: 2, paddingTop: 2 },
  stepTextGap: { flex: 1, gap: 2, paddingBottom: space.lg, paddingTop: 2 },
  summary: { gap: 2 },
});
