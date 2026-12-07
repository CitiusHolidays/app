import type { FieldPassportRow, FieldPassports } from '@citius/backend';
import { useNow } from '@citius/core/clock';
import { type ScheduleStep, tripSchedule } from '@citius/core/src/schedule';
import { Banner, StatusPill, space, Surface, Text, useAppTheme } from '@citius/ui';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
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
  QuietState,
  Row,
  Screen,
  Segmented,
} from '@/components/kit';
import { useAnnouncements } from '@/features/announcements/use-announcements';
import { canOpenPassportInApp, passportWindowLine } from '@/features/passports/passport-window';
import { useFieldPassports } from '@/features/passports/use-field-passports';
import { PackMissing } from '@/features/trip-pack/pack-missing';
import { callingPill, groupRoster, rosterMeta } from '@/features/trip-pack/roster';
import { contactKey, type TripPack } from '@/features/trip-pack/trip-pack';
import { resolveTripView, type TripView } from '@/features/trips/trip-view';
import { useStaff } from '@/features/gate/session';
import { TripSectionSkeleton } from '@/features/trips/skeletons';
import { tripsPending } from '@/features/trips/trips-list';
import { useTrips } from '@/features/trips/trips-context';
import { TripsStatus } from '@/features/trips/trips-status';
import { useToast } from '@/lib/toast';
import { useProgressiveCount } from '@/lib/use-progressive-count';
import { formatDateRange, WEEKDAY_DATE } from '@/lib/dates';

const VIEWS: { label: string; value: TripView }[] = [
  { label: 'Roster', value: 'roster' },
  { label: 'Schedule', value: 'schedule' },
  { label: 'Contacts', value: 'contacts' },
];

/** The groups and rows to draw when only the first `shown` rows of the roster are on screen. */
function visibleGroups<Group extends { entries: readonly unknown[] }>(groups: readonly Group[], shown: number) {
  const visible: { entries: Group['entries']; group: Group }[] = [];
  let left = shown;
  for (const group of groups) {
    if (left <= 0) break;
    const entries = group.entries.slice(0, left);
    visible.push({ entries, group });
    left -= entries.length;
  }
  return visible;
}

function Roster({ now, online, pack, passports }: { now: number; online: boolean; pack: TripPack; passports: FieldPassports | null }) {
  const groups = groupRoster(pack);
  const travelling = pack.roster.filter((entry) => entry.travelling).length;
  const passportById = new Map<string, FieldPassportRow>((passports?.travellers ?? []).map((row) => [row.travellerId, row]));
  // A large roster draws its first screens at once and fills in over the next few frames.
  const shown = useProgressiveCount(groups.reduce((sum, group) => sum + group.entries.length, 0));
  const visible = visibleGroups(groups, shown);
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
      {visible.map(({ entries, group }) => {
        // A batch shares one trip window; the first traveller with a scan speaks for the group.
        const window = group.entries.map((entry) => passportById.get(entry.id)).find((row) => row?.hasPassportScan);
        return (
          <View key={group.id} style={{ gap: space.sm }}>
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
            {window && passports ? (
              <Text style={{ paddingHorizontal: space.xs }} tone="muted" variant="secondary">
                {passportWindowLine(window, now, passports.timeZone)}
              </Text>
            ) : null}
            <ListCard>
              {entries.map((entry, index) => {
                const pill = callingPill(entry.callingStatus);
                const meta = rosterMeta(entry);
                const passport = online ? passportById.get(entry.id) : undefined;
                return (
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
                            <Text
                              accessibilityLabel={`Passport for ${entry.name} can't be opened in the app`}
                              tone="muted"
                              variant="label"
                            >
                              {"Passport can't be opened in the app"}
                            </Text>
                          ) : null}
                        </>
                      ) : undefined
                    }
                    key={entry.id}
                    last={index === entries.length - 1}
                    leading={<Avatar name={entry.name} />}
                    subtitle={meta || undefined}
                    title={entry.name}
                    trailing={
                      entry.phone ? (
                        <CallButton name={entry.name} phone={entry.phone} />
                      ) : (
                        <StatusPill kind={pill.kind} label={pill.label} />
                      )
                    }
                  />
                );
              })}
            </ListCard>
          </View>
        );
      })}
    </View>
  );
}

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

/** The chosen section of the saved pack, or why there is none to show yet. */
function TripPackSection({ section }: { section: TripView }) {
  const { packStatus, selected } = useTrips();
  const now = useNow();
  const { online, passports } = useFieldPassports(selected?.id ?? null);
  switch (packStatus.kind) {
    case 'loading':
    case 'fetching':
      return <TripSectionSkeleton section={section} />;
    case 'none':
    case 'failed':
    case 'off':
      return <PackMissing kind={packStatus.kind} />;
    case 'ready':
    case 'stale': {
      const { pack } = packStatus;
      // Fades in only when the pack arrives after the placeholder; switching sections swaps at once.
      return (
        <Arrive>
          {section === 'roster' ? <Roster now={now} online={online} pack={pack} passports={passports} /> : null}
          {section === 'schedule' ? <Schedule now={now} pack={pack} /> : null}
          {section === 'contacts' ? <Contacts pack={pack} /> : null}
        </Arrive>
      );
    }
  }
}

/** "Who is on this trip and how do I reach them?" The offline trip pack, read-only. */
export default function TripPackScreen() {
  const { canRefresh, pack, packProblem, refreshPack, selected, tripsStatus } = useTrips();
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
    <Screen
      header={<TripBand cover={pack?.cover ?? null} kicker={selected.jobCode} meta={destination} title={selected.clientName || selected.jobCode} />}
      onRefresh={refresh}
      refreshing={refreshing}
    >
      <FreshnessStamp problem={packProblem} savedAt={pack?.savedAt ?? null} />
      {pack ? <AnnouncementsEntry jobCardId={selected.id} /> : null}
      <Segmented label="Trip pack section" onChange={choose} options={VIEWS} value={section} />
      <TripPackSection section={section} />
    </Screen>
  );
}
