import { ListCard, Row, SectionTitle, space } from '@citius/ui';
import { usePerfMark } from '@citius/core/perf';
import { router } from 'expo-router';
import { ObserveInteractiveMarker } from 'expo-observe';
import { StyleSheet, View } from 'react-native';

import { Screen } from '@/components/kit';
import { IslandRoom, type IslandRoomState, PILL_HEIGHT, StatusLayer, useIslandRoom, useIslandTop, useOrbFloats } from '@/features/field-sync/status-layer';
import { notificationHref } from '@/features/inbox/notification-href';
import { useInbox } from '@/features/inbox/use-inbox';
import { ACCESSORY_CLEARANCE, DOCK_GAP, dockBottoms, NATIVE_ACCESSORY } from '@/features/trips/accessory-metrics';
import { TabDock, useBarTop } from '@/features/trips/tab-dock';
import { type AccessoryWords, FloatingAccessory, useAccessoryWords } from '@/features/trips/today-accessory';
import { HeadcountCard } from '@/features/trips/today-headcount';
import { TripHero } from '@/features/trips/today-hero';
import { TodayNext } from '@/features/trips/today-next';
import { YourTrips } from '@/features/trips/today-trips';
import { useTrips } from '@/features/trips/trips-context';
import { TripsStatus } from '@/features/trips/trips-status';
import { useToast } from '@/lib/toast';

const INBOX_SHOWN = 2;

function InboxPreview() {
  const { rows } = useInbox();
  const unread = rows.filter((row) => !row.readAt);
  const shown = (unread.length > 0 ? unread : rows).slice(0, INBOX_SHOWN);
  if (rows.length === 0) return null;
  return (
    <View style={{ gap: space.md }}>
      <SectionTitle action={{ label: 'See all', onPress: () => router.push('/inbox') }}>
        {unread.length > 0 ? `Inbox · ${unread.length} new` : 'Inbox'}
      </SectionTitle>
      <ListCard>
        {shown.map((row, index) => (
          <Row
            chevron
            key={row.id}
            last={index === shown.length - 1}
            onPress={() => router.push(notificationHref(row.id))}
            subtitle={row.body}
            title={row.title}
          />
        ))}
      </ListCard>
    </View>
  );
}

/** What floats over Today, docked just above the tab bar as measured from the screen. */
function TodayDock({
  accessoryShown,
  floating,
  islandRoom,
  islandTop,
}: {
  accessoryShown: boolean;
  floating: AccessoryWords | null;
  islandRoom: IslandRoomState;
  islandTop: number;
}) {
  const dock = dockBottoms(useBarTop(), accessoryShown);
  return (
    <>
      {floating ? <FloatingAccessory bottom={dock.accessory} words={floating} /> : null}
      <StatusLayer bottom={dock.pill} orbHosted={accessoryShown} room={islandRoom} top={islandTop} />
    </>
  );
}

/**
 * "What's next, and is everyone here?" for the trip on tour, then the tour manager's trips. Over
 * it float the sync status (island and orb) and, where iOS does not draw it natively, the tab
 * accessory with the next departure and the count.
 */
export default function Today() {
  const { canRefresh, pack, refreshPack, refreshTrips, refreshing } = useTrips('canRefresh', 'pack', 'refreshPack', 'refreshTrips', 'refreshing');
  const toast = useToast();
  const islandTop = useIslandTop(true);
  const islandRoom = useIslandRoom();
  const words = useAccessoryWords();
  // The accessory shows the connection itself (the orb), so the orb pill stays away while it shows.
  const accessoryShown = words !== null;
  const floating = accessoryShown && !NATIVE_ACCESSORY ? words : null;
  // Room past the last block for what floats over the bottom: the drawn accessory, or the orb pill
  // where no accessory hosts it (the native accessory is inset by the system).
  const orbFloats = useOrbFloats(accessoryShown);
  const dockRoom = floating ? ACCESSORY_CLEARANCE : orbFloats ? DOCK_GAP + PILL_HEIGHT : 0;
  usePerfMark('connect', 'today-ready', pack != null);
  return (
    <View style={styles.fill}>
      <Screen
        dockRoom={dockRoom}
        header={
          <View>
            <IslandRoom room={islandRoom} />
            <TripHero />
          </View>
        }
        onRefresh={() => {
          if (!canRefresh) {
            // Nothing can be fetched; say so rather than let the pull snap back silently.
            toast('Offline. Showing what is saved on this phone.', 'saved', {
              detail: 'Pull again once there is a connection',
              graphic: { kind: 'steps', stalled: true, step: 1, steps: 3 },
            });
            return;
          }
          void refreshTrips();
          void refreshPack();
        }}
        refreshing={refreshing}
        shift={islandRoom.shift}
      >
        <TodayNext />
        <HeadcountCard />
        <InboxPreview />
        <TripsStatus />
        <YourTrips />
        {pack != null ? <ObserveInteractiveMarker /> : null}
      </Screen>
      <TabDock>
        <TodayDock accessoryShown={accessoryShown} floating={floating} islandRoom={islandRoom} islandTop={islandTop} />
      </TabDock>
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
