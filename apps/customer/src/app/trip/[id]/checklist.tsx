import type { TripDetail } from '@citius/backend/customer';
import { useNow, useToday } from '@citius/core/clock';
import { QuietState, space, useAppTheme } from '@citius/ui';
import { Stack, useLocalSearchParams } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { copyFrom } from '@/components/copy-from';
import { OwnInsets } from '@/components/own-insets';
import { CompactBar, PinnedBack } from '@/components/trip/compact-bar';
import { useTripScroll } from '@/components/trip/use-trip-scroll';
import { NotSaved, TripUnavailable } from '@/components/trip-states';
import { ChecklistHead, ChecklistHeader } from '@/features/checklist/header';
import { PersonCard } from '@/features/checklist/person-card';
import { ReminderCard } from '@/features/checklist/reminder-card';
import { remindersFor } from '@/features/checklist/reminders';
import { ChecklistSkeleton } from '@/features/checklist/skeleton';
import { useChecklist } from '@/features/checklist/use-checklist';
import { pageTitle } from '@/features/checklist/words';
import { tripStage } from '@/features/trips/model';
import { useI18n } from '@/i18n/i18n';
import { useTripData } from '@/specimens/use-seeded-data';

export { ScreenError as ErrorBoundary } from '@/components/error-boundary';

/** The scrolling page, with the bar that takes the title's place once it has scrolled away. */
function Page({ children, title }: { children: (onTitle: (bottom: number) => void) => ReactNode; title: string }) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { onScroll, onSheet, scrollY, sheetTop } = useTripScroll();
  return (
    <View style={[styles.page, { backgroundColor: theme.color.paper }]}>
      <Stack.Screen options={{ headerShown: false }} />
      <PinnedBack paper scrollY={scrollY} sheetTop={sheetTop} />
      <Animated.ScrollView
        contentContainerStyle={{ gap: 20, paddingHorizontal: theme.frame }}
        contentInsetAdjustmentBehavior="never"
        onScroll={onScroll}
        scrollEventThrottle={16}
      >
        {children((bottom) => sheetTop.set(bottom))}
        <View style={{ height: insets.bottom + space.lg }} />
      </Animated.ScrollView>
      <CompactBar onSheet={onSheet} scrollY={scrollY} sheetTop={sheetTop} title={title} />
    </View>
  );
}

/** The list itself, or that there is none for this traveller. */
function List({ detail, offline, onTitle, savedAt }: { detail: TripDetail; offline: boolean; onTitle: (bottom: number) => void; savedAt: number | null }) {
  const { t } = useI18n();
  const today = useToday();
  const now = useNow();
  const checklist = useChecklist(detail);
  const stage = tripStage(detail.trip, today);
  if (!checklist) {
    return (
      <>
        <ChecklistHead onTitle={onTitle} phase={stage.phase} />
        <QuietState text={t('checklist.none')} />
      </>
    );
  }
  const { people, ready, rows, toggle, total } = checklist;
  const over = stage.phase === 'past';
  return (
    <>
      <ChecklistHeader checklist={checklist} detail={detail} offline={offline} onTitle={onTitle} savedAt={savedAt} stage={stage} />
      {over || ready === total ? null : <ReminderCard people={people} reminders={remindersFor(detail.trip, rows, now)} today={today} tripId={detail.trip.tripId} />}
      {people.map((person) => (
        <PersonCard detail={detail} key={person.travellerId} onToggle={toggle} person={person} today={over ? null : today} />
      ))}
    </>
  );
}

/**
 * Everything to be ready before the trip, by traveller: what they tick, and what Citius confirms. It
 * reads the trip saved on the phone, so it works offline, ticking included.
 */
export default function ChecklistScreen() {
  return (
    <OwnInsets>
      <ChecklistPage />
    </OwnInsets>
  );
}

function ChecklistPage() {
  const i18n = useI18n();
  const { t } = i18n;
  const { id } = useLocalSearchParams<{ id: string }>();
  const today = useToday();
  const { offline, summary, trip } = useTripData(id);
  const detail = trip.data;
  if (detail === null) return <TripUnavailable />;
  const known = detail?.trip ?? summary;
  const phase = known && tripStage(known, today).phase;
  return (
    <Page title={pageTitle(i18n, phase)}>
      {(onTitle) =>
        detail ? (
          <List detail={detail} offline={offline} onTitle={onTitle} savedAt={copyFrom(trip, offline)} />
        ) : (
          <>
            <ChecklistHead onTitle={onTitle} phase={phase} />
            {trip.status === 'unavailable' ? <NotSaved /> : <ChecklistSkeleton label={t('common.loading')} />}
          </>
        )
      }
    </Page>
  );
}

const styles = StyleSheet.create({ page: { flex: 1 } });
