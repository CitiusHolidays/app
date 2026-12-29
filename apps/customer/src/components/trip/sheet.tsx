import type { TripDetail } from '@citius/backend/customer';
import { Banner, Icon, ListCard, Row, SectionTitle, space, Surface, Text, useAppTheme } from '@citius/ui';
import { router } from 'expo-router';
import { View } from 'react-native';

import { FamilyCard } from '@/components/family-card';
import { Freshness } from '@/components/freshness';
import { AnnouncementItem, ContactRow, DocumentsCard } from '@/components/trip-sections';
import type { PlanStep } from '@/features/plan/day-plan';
import { planSchedule } from '@/features/plan/plan-schedule';
import { FlightTodayCard } from '@/features/travel/flight-today-card';
import { LocalContactRow } from '@/features/travel/local-contact-row';
import { flightsOn, hasLeft } from '@/features/travel/travel';
import { useLastLeft } from '@/features/travel/use-left';
import { CITIUS_EMAIL } from '@/features/support/contacts';
import { tripStage } from '@/features/trips/model';
import { planStart, upNext } from '@/features/trips/up-next';
import { useI18n } from '@/i18n/i18n';
import { openUrl } from '@/lib/open-url';

import { DayPager } from './day-pager';
import { AboutPlace, ChecklistPlace, FeedbackPlace, TravelPlace } from './sheet-places';
import { UpNextCard } from './up-next-card';

const openPlan = (tripId: string) => router.push({ params: { id: tripId }, pathname: '/trip/[id]/plan' });

/** The day plan as the map-palette pager (board picks 16 and 17), with the way to the whole plan. */
function Plan({ detail, now, schedule, tripId }: { detail: TripDetail; now: number; schedule: ReturnType<typeof planSchedule>; tripId: string }) {
  const { date, t } = useI18n();
  const { plan } = detail;
  if (!plan || !schedule.published) {
    return (
      <Surface>
        <SectionTitle>{t('trip.plan')}</SectionTitle>
        <Text style={{ paddingTop: space.sm }} tone="quiet">
          {t('trip.planEmpty')}
        </Text>
      </Surface>
    );
  }
  const { steps } = schedule;
  const changed = plan.changeNote?.trim();
  return (
    <View style={{ gap: space.sm }}>
      <SectionTitle action={{ label: t('trip.planFull'), onPress: () => openPlan(tripId) }}>{t('trip.plan')}</SectionTitle>
      <DayPager initialIndex={planStart(steps, tripStage(detail.trip, now).phase)} steps={steps} />
      <View accessible style={{ gap: 2 }}>
        <Text tone="quiet" variant="label">
          {t('trip.planUpdated', { date: date(plan.updatedAt, true), version: plan.version })}
        </Text>
        {changed ? <Text variant="secondary">{changed}</Text> : null}
      </View>
    </View>
  );
}

/** The one thing up next: today's flights until the last of them has left, else the plan's own next moment. */
function Lead({ choice, detail, today, tripId }: { choice: ReturnType<typeof upNext<PlanStep>>; detail: TripDetail; today: number; tripId: string }) {
  const flights = flightsOn(detail.flights, today);
  const lastLeft = useLastLeft(flights, today);
  const party = [detail.trip.travellerName, ...detail.minors.map((minor) => minor.fullName)].filter((name): name is string => Boolean(name));
  const onSeeDay = () => openPlan(tripId);
  if (flights.some((flight) => !hasLeft(flight, today, lastLeft))) {
    return <FlightTodayCard choice={choice} flights={flights} lastLeft={lastLeft} onSeeDay={onSeeDay} party={party} today={today} />;
  }
  return choice ? <UpNextCard choice={choice} onSeeDay={onSeeDay} party={party} trip={detail.trip} /> : null;
}

/**
 * The trip's sheet, in the order a traveller needs it: how fresh it is, the one thing up next
 * (board pick 23; today's flights until the last has left; after the trip, how it was), the checklist,
 * the day plan, the flights and hotels, about the place, who to call, the latest updates, then documents (unless this traveller has checklist rows) and the traveller's
 * children.
 */
export function TripSheet({
  detail,
  live,
  now,
  offline,
  savedAt,
  tripId,
}: {
  detail: TripDetail;
  /** The trip is the server's own answer, not the copy saved on the phone. */
  live: boolean;
  now: number;
  offline: boolean;
  savedAt: number | null;
  tripId: string;
}) {
  const theme = useAppTheme();
  const { t } = useI18n();
  const latest = detail.announcements.slice(0, 2);
  const stage = tripStage(detail.trip, now);
  const schedule = planSchedule(detail.plan, detail.trip, now);
  const choice = upNext(schedule.steps, stage, now);
  return (
    <>
      <Freshness edge="bottom" gap={space.lg + 4} offline={offline} savedAt={savedAt} />
      {detail.trip.role === 'organizer' ? (
        <Banner>
          <Text variant="secondary">{t('trip.organizerNote')}</Text>
        </Banner>
      ) : null}
      <Lead choice={choice} detail={detail} today={now} tripId={tripId} />
      {stage.phase === 'past' ? <FeedbackPlace detail={detail} /> : null}
      <ChecklistPlace detail={detail} />
      <Plan detail={detail} now={now} schedule={schedule} tripId={tripId} />
      <TravelPlace detail={detail} today={now} />
      <AboutPlace detail={detail} />

      <View style={{ gap: space.sm }}>
        <SectionTitle>{t('trip.contacts')}</SectionTitle>
        <ListCard>
          {detail.contacts.length === 0 ? (
            <Text style={{ paddingVertical: space.md }} tone="quiet">
              {t('trip.noContacts')}
            </Text>
          ) : null}
          {detail.contacts.map((contact) => (
            <ContactRow contact={contact} key={contact.id} />
          ))}
          {detail.localContacts?.map((contact) => (
            <LocalContactRow contact={contact} key={contact.id} />
          ))}
          <Row
            chevron
            last
            leading={<Icon color={theme.color.link} ios="envelope" md="mail" />}
            onPress={() => openUrl(`mailto:${CITIUS_EMAIL}`)}
            subtitle={CITIUS_EMAIL}
            title={t('trip.officeEmail')}
          />
        </ListCard>
      </View>

      <View style={{ gap: space.sm }}>
        <SectionTitle
          action={
            detail.announcements.length > latest.length
              ? { label: t('common.seeAll'), onPress: () => router.push({ params: { id: tripId }, pathname: '/trip/[id]/updates' }) }
              : undefined
          }
        >
          {t('trip.updates')}
        </SectionTitle>
        <ListCard>
          {latest.length === 0 ? (
            <Text style={{ paddingVertical: space.md }} tone="quiet">
              {t('trip.noUpdates')}
            </Text>
          ) : null}
          {latest.map((announcement, index) => (
            <AnnouncementItem announcement={announcement} key={announcement.id} last={index === latest.length - 1} />
          ))}
        </ListCard>
      </View>

      {/* Hidden while this traveller has checklist rows. */}
      {detail.documents.length && !detail.checklist?.length ? <DocumentsCard documents={detail.documents} /> : null}
      {detail.minors.length ? <FamilyCard detail={detail} live={live} tripId={tripId} /> : null}
    </>
  );
}
