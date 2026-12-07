import type { FieldPassportRow } from '@citius/backend';
import { useNow } from '@citius/core/clock';
import { type ScheduleStep, tripSchedule } from '@citius/core/src/schedule';
import { Banner, StatusPill, space, Surface, Text, useAppTheme } from '@citius/ui';
import { router, useLocalSearchParams } from 'expo-router';
import { memo, type ReactNode, useState } from 'react';
import { View } from 'react-native';

import { FreshnessStamp } from '@/components/freshness';
import { TripBand } from '@/components/trip-band';
import {
  ActionPill,
  Arrive,
  Avatar,
  CallButton,
  Icon,
  ListCard,
  ListCardCell,
  QuietState,
  Row,
  Screen,
  ScreenList,
  Segmented,
} from '@/components/kit';
import { useAnnouncements } from '@/features/announcements/use-announcements';
import { canOpenPassportInApp, passportWindowLine } from '@/features/passports/passport-window';
import { useFieldPassports } from '@/features/passports/use-field-passports';
import { PackMissing } from '@/features/trip-pack/pack-missing';
import { packOf, type PackStatus } from '@/features/trip-pack/pack-status';
import { callingPill, groupRoster, type RosterGroup, rosterMeta } from '@/features/trip-pack/roster';
import { contactKey, type RosterEntry, type TripPack } from '@/features/trip-pack/trip-pack';
import { resolveTripView, type TripView } from '@/features/trips/trip-view';
import { useStaff } from '@/features/gate/session';
import { TripSectionSkeleton } from '@/features/trips/skeletons';
import { tripsPending } from '@/features/trips/trips-list';
import { useTrips } from '@/features/trips/trips-context';
import { TripsStatus } from '@/features/trips/trips-status';
import { useToast } from '@/lib/toast';
import { formatDateRange, WEEKDAY_DATE } from '@/lib/dates';

const VIEWS: { label: string; value: TripView }[] = [
  { label: 'Roster', value: 'roster' },
  { label: 'Schedule', value: 'schedule' },
  { label: 'Contacts', value: 'contacts' },
];

/** What the roster list draws: the lines above the groups, each group's heading, and its travellers. */
type RosterItem =
  | { kind: 'intro' }
  | { group: RosterGroup; kind: 'group'; window: string | null }
  | { entry: RosterEntry; first: boolean; kind: 'traveller'; last: boolean };

/**
 * The roster as one flat list, so it can be virtualized: each batch is a heading item followed by
 * its travellers, and the lines above the groups are the first item.
 */
function rosterItems(groups: readonly RosterGroup[], windowLine: (group: RosterGroup) => string | null): RosterItem[] {
  const items: RosterItem[] = [{ kind: 'intro' }];
  for (const group of groups) {
    items.push({ group, kind: 'group', window: windowLine(group) });
    group.entries.forEach((entry, index) => {
      items.push({ entry, first: index === 0, kind: 'traveller', last: index === group.entries.length - 1 });
    });
  }
  return items;
}

const rosterKey = (item: RosterItem) =>
  item.kind === 'intro' ? 'intro' : item.kind === 'group' ? `group:${item.group.id}` : `traveller:${item.entry.id}`;
const rosterItemType = (item: RosterItem) => item.kind;

/** How many are travelling, and anything the tour manager should know before reading the list. */
function RosterIntro({ groups, online, pack }: { groups: readonly RosterGroup[]; online: boolean; pack: TripPack }) {
  const travelling = pack.roster.filter((entry) => entry.travelling).length;
  return (
    <View style={{ gap: space.lg }}>
      <Text tabular tone="muted" variant="secondary">
        {travelling} travelling in your group · {pack.batches.length} {pack.batches.length === 1 ? 'travel batch' : 'travel batches'}
      </Text>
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

/** A batch's heading over its card: its name, how many travel, and its passport window. */
const RosterGroupHeading = memo(function RosterGroupHeading({ group, window }: { group: RosterGroup; window: string | null }) {
  return (
    <View style={{ gap: space.sm, paddingBottom: space.sm, paddingTop: space.lg }}>
      <View
        accessible
        accessibilityLabel={`${group.label}, ${group.travelling} travelling`}
        accessibilityRole="header"
        style={{ alignItems: 'baseline', flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: space.xs }}
      >
        <Text style={{ flexShrink: 1 }} numberOfLines={1} variant="bodyStrong">
          {group.label}
        </Text>
        <Text tabular tone="muted" variant="label">
          {group.travelling} travelling
        </Text>
      </View>
      {window ? (
        <Text style={{ paddingHorizontal: space.xs }} tone="muted" variant="secondary">
          {window}
        </Text>
      ) : null}
    </View>
  );
});

/** One traveller, in its slice of the batch's card. Memoized: a re-render of the list skips it. */
const RosterCell = memo(function RosterCell({
  entry,
  first,
  last,
  passport,
}: {
  entry: RosterEntry;
  first: boolean;
  last: boolean;
  /** Only while online: offline, no passport is offered. */
  passport: FieldPassportRow | undefined;
}) {
  const pill = callingPill(entry.callingStatus);
  const meta = rosterMeta(entry);
  return (
    <ListCardCell first={first} last={last}>
      <Row
        accessibilityLabel={[entry.name, meta, `calling: ${pill.label}`].filter(Boolean).join(', ')}
        detail={
          entry.phone || passport?.available ? (
            <>
              {entry.phone ? <StatusPill kind={pill.kind} label={pill.label} /> : null}
              {passport?.available && canOpenPassportInApp(passport.mimeType) ? (
                <ActionPill
                  accessibilityLabel={`Passport, ${entry.name}`}
                  icon={{ ios: 'person.text.rectangle', md: 'badge' }}
                  label="Passport"
                  onPress={() => router.push({ params: { id: entry.id }, pathname: '/passport/[id]' })}
                />
              ) : passport?.available ? (
                // Opening it would be an audited read of a file nobody could see here.
                <Text accessibilityLabel={`Passport for ${entry.name} can't be opened in the app`} tone="muted" variant="label">
                  {"Passport can't be opened in the app"}
                </Text>
              ) : null}
            </>
          ) : undefined
        }
        last={last}
        leading={<Avatar name={entry.name} />}
        subtitle={meta || undefined}
        title={entry.name}
        trailing={entry.phone ? <CallButton name={entry.name} phone={entry.phone} /> : <StatusPill kind={pill.kind} label={pill.label} />}
      />
    </ListCardCell>
  );
});

const STATE_WORDS = { current: 'today', done: 'done', undated: '', upcoming: 'coming up' } as const;

/** One stop on the timeline: a node joined to the next by a rule. */
function Step({ last, step }: { last: boolean; step: ScheduleStep }) {
  const theme = useAppTheme();
  const date = step.date ? WEEKDAY_DATE.format(step.date) : null;
  const heading = [step.dayLabel, date].filter(Boolean).join(' · ');
  const node =
    step.state === 'done' ? (
      <View style={{ alignItems: 'center', backgroundColor: theme.color.successSoft, borderRadius: 11, height: 22, justifyContent: 'center', width: 22 }}>
        <Icon color={theme.color.success} ios="checkmark" md="check" size={11} />
      </View>
    ) : step.state === 'current' ? (
      <View style={{ alignItems: 'center', borderColor: theme.color.accent, borderRadius: 11, borderWidth: 2, height: 22, justifyContent: 'center', width: 22 }}>
        <View style={{ backgroundColor: theme.color.accent, borderRadius: 4, height: 8, width: 8 }} />
      </View>
    ) : step.state === 'upcoming' ? (
      <View style={{ backgroundColor: theme.color.card, borderColor: theme.color.pending, borderRadius: 11, borderStyle: 'dashed', borderWidth: 1.2, height: 22, width: 22 }} />
    ) : (
      <View style={{ alignItems: 'center', height: 22, justifyContent: 'center', width: 22 }}>
        <View style={{ backgroundColor: theme.color.controlBorder, borderRadius: 4, height: 8, width: 8 }} />
      </View>
    );
  return (
    <View
      accessible
      accessibilityLabel={[heading, STATE_WORDS[step.state], step.text].filter(Boolean).join(', ')}
      style={{ flexDirection: 'row', gap: space.md }}
    >
      <View style={{ alignItems: 'center', width: 22 }}>
        {node}
        {last ? null : <View style={{ backgroundColor: theme.color.rule, flex: 1, marginVertical: 4, minHeight: 12, width: 2 }} />}
      </View>
      <View style={{ flex: 1, gap: 2, paddingBottom: last ? 0 : space.lg, paddingTop: 2 }}>
        {heading ? (
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: space.sm }}>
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
    <Surface style={{ gap: space.lg }}>
      {summary ? (
        <View style={{ gap: 2 }}>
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
        <Surface style={{ alignItems: 'center', flexDirection: 'row', gap: space.sm }} variant="inset">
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
        <Row
          key={contactKey(contact)}
          last={index === pack.contacts.length - 1}
          leading={<Avatar name={contact.name} />}
          subtitle={[contact.role, contact.note].filter(Boolean).join(' · ')}
          title={contact.name}
          trailing={
            contact.name.trim().toLowerCase() === me ? (
              <StatusPill kind="live" label="You" />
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
        chevron
        last
        leading={<Icon ios="megaphone" md="campaign" size={20} />}
        onPress={() => router.push('/announce')}
        subtitle={latest ? `${log.length} shared · Latest: ${latest.body}` : 'None shared yet. Write one for the group.'}
        subtitleLines={1}
        title="Announcements"
      />
    </ListCard>
  );
}

/**
 * The chosen section of the saved pack, or why there is none to show yet. The roster is a long list
 * and is drawn by the screen's virtualized list; this draws everything else.
 */
function TripPackSection({ now, pack, packStatus, section }: { now: number; pack: TripPack | null; packStatus: PackStatus; section: TripView }) {
  switch (packStatus.kind) {
    case 'loading':
    case 'fetching':
      return <TripSectionSkeleton section={section} />;
    case 'none':
    case 'failed':
    case 'off':
      return <PackMissing kind={packStatus.kind} />;
    case 'ready':
    case 'stale':
      if (!pack || section === 'roster') return null;
      // Fades in only when the pack arrives after the placeholder; switching sections swaps at once.
      return <Arrive>{section === 'schedule' ? <Schedule now={now} pack={pack} /> : <Contacts pack={pack} />}</Arrive>;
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
      <Screen title="Trip">{tripsPending(tripsStatus) ? <TripSectionSkeleton section={section} /> : <TripsStatus />}</Screen>
    );
  }

  const destination = [selected.destination || 'Destination not set', formatDateRange(selected.travelStartDate, selected.travelEndDate)].join(' · ');
  return (
    <TripPackList
      header={<TripBand cover={pack?.cover ?? null} kicker={selected.jobCode} meta={destination} title={selected.clientName || selected.jobCode} />}
      jobCardId={selected.id}
      onRefresh={refresh}
      refreshing={refreshing}
      section={section}
      setSection={choose}
    />
  );
}

/** The trip's screen with a pack chosen: the band, the section switch, and the section itself. */
function TripPackList({
  header,
  jobCardId,
  onRefresh,
  refreshing,
  section,
  setSection,
}: {
  header: ReactNode;
  jobCardId: string;
  onRefresh: () => void;
  refreshing: boolean;
  section: TripView;
  setSection: (next: TripView) => void;
}) {
  const { pack, packProblem, packStatus } = useTrips();
  const now = useNow();
  const { online, passports } = useFieldPassports(jobCardId);
  const ready = packOf(packStatus);
  const groups = ready && section === 'roster' ? groupRoster(ready) : [];
  const passportById = new Map<string, FieldPassportRow>((passports?.travellers ?? []).map((row) => [row.travellerId, row]));
  // A batch shares one trip window; the first traveller with a scan speaks for the group.
  const windowLine = (group: RosterGroup) => {
    const window = group.entries.map((entry) => passportById.get(entry.id)).find((row) => row?.hasPassportScan);
    return window && passports ? passportWindowLine(window, now, passports.timeZone) : null;
  };
  // Rows are drawn only near the screen (a virtualized list), so a 300-person roster opens at once.
  const items = ready && section === 'roster' ? rosterItems(groups, windowLine) : [];
  return (
    <ScreenList
      data={items}
      getItemType={rosterItemType}
      header={header}
      keyExtractor={rosterKey}
      onRefresh={onRefresh}
      refreshing={refreshing}
      renderItem={({ item }) => {
        switch (item.kind) {
          case 'intro':
            return ready ? <RosterIntro groups={groups} online={online} pack={ready} /> : null;
          case 'group':
            return <RosterGroupHeading group={item.group} window={item.window} />;
          case 'traveller':
            return (
              <RosterCell entry={item.entry} first={item.first} last={item.last} passport={online ? passportById.get(item.entry.id) : undefined} />
            );
        }
      }}
    >
      <FreshnessStamp problem={packProblem} savedAt={pack?.savedAt ?? null} />
      {pack ? <AnnouncementsEntry jobCardId={jobCardId} /> : null}
      <Segmented label="Trip pack section" onChange={setSection} options={VIEWS} value={section} />
      <TripPackSection now={now} pack={ready} packStatus={packStatus} section={section} />
    </ScreenList>
  );
}
