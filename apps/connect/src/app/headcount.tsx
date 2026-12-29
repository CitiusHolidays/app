import { Banner, QuietState, space, Spacer, Surface, Text, useAppTheme } from '@citius/ui';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useCallback, useLayoutEffect, useRef } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Count } from '@/features/headcount/count';
import { nobodyTravelling, PARTIAL_ROSTER_NOTICE } from '@/features/headcount/headcount';
import { TOP_GAP } from '@/features/headcount/headcount-layout';
import { HeadcountTop, StopTitle } from '@/features/headcount/stop-header';
import { useHeadcount } from '@/features/headcount/use-headcount';
import { useTrips } from '@/features/trips/trips-context';

/** Back to where headcount was opened from; Today when it was opened by a link. */
function leave() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

/**
 * Whether a trip is still this person's: on their list, with the app not stopped for it. The answer
 * is read at the call, since a stop that waits is settled just as its trip leaves the screen.
 */
function useStillMine() {
  const { packStatus, selected, trips, tripsComplete } = useTrips('packStatus', 'selected', 'trips', 'tripsComplete');
  const answer = useRef<(jobCardId: string) => boolean>(() => true);
  useLayoutEffect(() => {
    answer.current = (jobCardId) => {
      if (packStatus.kind === 'off' && selected?.id === jobCardId) return false;
      // A list that did not fully load says nothing about a trip it lacks.
      return !tripsComplete || trips.some((trip) => trip.id === jobCardId);
    };
  });
  return useCallback((jobCardId: string) => answer.current(jobCardId), []);
}

/**
 * Tap each traveller who is here. Works offline: marks stay on this phone for today, and each
 * stop is sent to the office whenever there is a connection. `batch` opens it on one coach.
 */
export default function Headcount() {
  const { batch } = useLocalSearchParams<{ batch?: string }>();
  const { pack, packReading, selected } = useTrips('pack', 'packReading', 'selected');
  const stillMine = useStillMine();
  const headcount = useHeadcount(selected?.id ?? null);
  const { state } = headcount;
  if (!pack || !state) {
    // Reading the saved pack takes a moment; nothing is drawn rather than a wrong answer.
    if (packReading) return <NothingToCount text={null} />;
    return <NothingToCount text="Save the trip pack first (Trip tab), then take a headcount." />;
  }
  if (nobodyTravelling(pack.roster)) {
    return (
      <NothingToCount text="Nobody on this trip is travelling, so there is no one to count. Refresh the trip pack (Trip tab) once Operations adds travellers.">
        {pack.complete ? null : (
          <Banner tone="attention">
            <Text variant="secondary">{PARTIAL_ROSTER_NOTICE}</Text>
          </Banner>
        )}
      </NothingToCount>
    );
  }
  // Another trip is another count: what waits on this one is settled on it, never carried over.
  return <Count asked={batch} headcount={headcount} key={pack.jobCardId} onLeave={leave} pack={pack} state={state} stillMine={stillMine} />;
}

/** Why there is no list to mark yet, and what to do about it; no `text` while that is not known. */
function NothingToCount({ children, text }: { children?: ReactNode; text: string | null }) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      contentContainerStyle={{ gap: space.lg + 4, paddingHorizontal: theme.frame }}
      style={[styles.fill, { backgroundColor: theme.color.paper, marginTop: insets.top + TOP_GAP }]}
    >
      <Stack.Screen options={{ headerShown: false }} />
      <HeadcountTop onBack={leave}>
        <StopTitle line={null} stop="Headcount" style={styles.fill} />
      </HeadcountTop>
      {text === null ? null : (
        <Surface>
          <QuietState text={text} />
        </Surface>
      )}
      {children}
      <Spacer height={insets.bottom + space.lg} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
