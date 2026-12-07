import type { TripDetail } from '@citius/backend/customer';
import { tripSchedule } from '@citius/core/src/schedule';
import { Banner, Icon, ListCard, Row, SectionTitle, space, Surface, Text, useAppTheme } from '@citius/ui';
import { router } from 'expo-router';
import { View } from 'react-native';

import { FamilyCard } from '@/components/family-card';
import { Freshness } from '@/components/freshness';
import { AnnouncementItem, ContactRow, DocumentsCard } from '@/components/trip-sections';
import { CITIUS_EMAIL } from '@/features/support/contacts';
import { tripStage } from '@/features/trips/model';
import { planWindow, upNext } from '@/features/trips/up-next';
import { useI18n } from '@/i18n/i18n';
import { openUrl } from '@/lib/open-url';

import { DayList } from './day-list';
import { DayPager } from './day-pager';
import { TripFacts } from './trip-facts';
import { UpNextCard } from './up-next-card';

const openPlan = (tripId: string) => router.push({ params: { id: tripId }, pathname: '/trip/[id]/plan' });

/** The day plan, as the map-palette pager (A) or rows (B), with the way to the whole plan. */
function Plan({ detail, layout, now, tripId }: { detail: TripDetail; layout: 'A' | 'B'; now: number; tripId: string }) {
  const { date, t } = useI18n();
  if (!detail.plan?.content.trim()) {
    return (
      <Surface>
        <SectionTitle>{t('trip.plan')}</SectionTitle>
        <Text style={{ paddingTop: space.sm }} tone="muted">
          {t('trip.planEmpty')}
        </Text>
      </Surface>
    );
  }
  const { steps } = tripSchedule(detail.plan.content, detail.trip.travelStartDate ?? '', detail.trip.travelEndDate ?? '', now);
  const window = planWindow(steps, tripStage(detail.trip, now).phase);
  return (
    <View style={{ gap: space.sm }}>
      <SectionTitle action={{ label: t('trip.planFull'), onPress: () => openPlan(tripId) }}>{t('trip.plan')}</SectionTitle>
      {layout === 'A' ? <DayPager initialIndex={window.start} steps={steps} /> : <DayList steps={window.preview} />}
      <Text tone="muted" variant="label">
        {t('trip.planUpdated', { date: date(detail.plan.updatedAt, true), version: detail.plan.version })}
      </Text>
    </View>
  );
}

/**
 * The trip's sheet, in the order a traveller needs it: how fresh it is, the one thing up next
 * (board pick 23), the trip in three facts, the day plan, who to call, the latest updates, then
 * documents and the traveller's children.
 */
export function TripSheet({
  detail,
  now,
  offline,
  plan,
  savedAt,
  tripId,
}: {
  detail: TripDetail;
  now: number;
  offline: boolean;
  plan: 'A' | 'B';
  savedAt: number | null;
  tripId: string;
}) {
  const theme = useAppTheme();
  const { t } = useI18n();
  const latest = detail.announcements.slice(0, 2);
  const { steps } = tripSchedule(detail.plan?.content ?? '', detail.trip.travelStartDate ?? '', detail.trip.travelEndDate ?? '', now);
  const choice = upNext(steps, tripStage(detail.trip, now), now);
  return (
    <>
      <Freshness offline={offline} savedAt={savedAt} />
      {detail.trip.role === 'organizer' ? (
        <Banner>
          <Text variant="secondary">{t('trip.organizerNote')}</Text>
        </Banner>
      ) : null}
      {choice ? <UpNextCard choice={choice} onSeeDay={() => openPlan(tripId)} /> : null}
      <TripFacts detail={detail} trip={detail.trip} />
      <Plan detail={detail} layout={plan} now={now} tripId={tripId} />

      <View style={{ gap: space.sm }}>
        <SectionTitle>{t('trip.contacts')}</SectionTitle>
        <ListCard>
          {detail.contacts.length === 0 ? (
            <Text style={{ paddingVertical: space.md }} tone="muted">
              {t('trip.noContacts')}
            </Text>
          ) : null}
          {detail.contacts.map((contact) => (
            <ContactRow contact={contact} key={contact.id} />
          ))}
          <Row
            chevron
            last
            leading={<Icon color={theme.color.primary} ios="envelope" md="mail" />}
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
            <Text style={{ paddingVertical: space.md }} tone="muted">
              {t('trip.noUpdates')}
            </Text>
          ) : null}
          {latest.map((announcement, index) => (
            <AnnouncementItem announcement={announcement} key={announcement.id} last={index === latest.length - 1} />
          ))}
        </ListCard>
      </View>

      {detail.documents.length ? <DocumentsCard documents={detail.documents} /> : null}
      {detail.minors.length ? <FamilyCard detail={detail} tripId={tripId} /> : null}
    </>
  );
}
