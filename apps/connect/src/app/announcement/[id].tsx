import { Button, haptic, Icon, ListCard, PageTitle, QuietState, SectionTitle, space, Surface, Text, Ticker } from '@citius/ui';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';

import { EveryoneSeal, Screen } from '@/components/kit';
import { TickBar } from '@/components/tick-bar';
import { type Announcement, ackSummary, composeShareText } from '@/features/announcements/announcements';
import { SentMessage } from '@/features/announcements/sent-message';
import { useAnnouncementDetail } from '@/features/announcements/use-announcement-detail';
import { useFieldSync } from '@/features/field-sync/field-sync-context';
import { announcementPush } from '@/features/field-sync/pushes';
import { syncKey } from '@/features/field-sync/queue';
import { SyncLine } from '@/features/field-sync/sync-line';
import { useStaff } from '@/features/gate/session';
import { AnswerWords } from '@/features/headcount/count-block';
import { MarkRow } from '@/features/headcount/roster-rows';
import { APP_LOCALE, CLOCK_OPTIONS } from '@/lib/dates';
import { logEvent } from '@/lib/safe-log';

const ignoredNote = (count: number) =>
  `${count} ${count === 1 ? 'traveller is' : 'travellers are'} not in your group on the office list, so the office record leaves them out.`;

/** "6 Nov, 08:15", built once: an Intl formatter is slow to construct. */
const SHARED_AT = new Intl.DateTimeFormat(APP_LOCALE, { ...CLOCK_OPTIONS, day: 'numeric', month: 'short' });

/**
 * One announcement as a thread (board pick 28): the message as it went out, how many have seen it
 * on the tick bar (pick 20, one thin tick per recipient), and the checklist the tour manager keeps,
 * shared with the office. Ticking is occasional, so the ticks and marks fade over 150 ms (F13);
 * the last one to confirm gets the headcount's everyone-here moment (seal, success buzz, sheen).
 */
export default function AnnouncementDetail() {
  const [figure, setFigure] = useState(0);
  // `trip` names the trip the announcement was shared on; older links carry only the id.
  const { id, trip } = useLocalSearchParams<{ id: string; trip?: string }>();
  const staff = useStaff();
  const detail = useAnnouncementDetail(id, trip ?? null);
  const sync = useFieldSync();
  if (detail.kind === 'loading') {
    // Reading the phone's own log takes a moment; nothing is drawn rather than a wrong answer.
    return <Screen tabBar={false}>{null}</Screen>;
  }
  if (detail.kind === 'missing') {
    return (
      <Screen tabBar={false}>
        <Surface>
          <QuietState text="This message is not on this phone." />
        </Surface>
      </Screen>
    );
  }
  const { announcement, nameOf, toggleAck, tripLabel } = detail;
  const acks = ackSummary(announcement);
  const sharedAt = SHARED_AT.format(announcement.sharedAt);
  const answer = `${acks.acknowledged} of ${acks.total} have seen it`;
  const officeKey = syncKey(announcementPush(announcement));
  const syncItems = sync.items.filter((item) => item.key === officeKey);
  return (
    <Screen tabBar={false}>
      <PageTitle kicker={tripLabel} meta={`${acks.total} ${acks.total === 1 ? 'traveller' : 'travellers'}`} title={`To ${announcement.audienceLabel}`} />
      <View style={{ gap: space.md }}>
        <SentMessage body={announcement.body} sender={staff.name} sentAt={sharedAt} />
        <Button
          icon={<Icon ios="square.and.arrow.up" md="share" size={15} />}
          label="Share again"
          onPress={() =>
            void Share.share({
              message: composeShareText({ audienceLabel: announcement.audienceLabel, body: announcement.body, sender: staff.name, tripLabel }),
            }).catch((error: unknown) => logEvent('announce.reshare-failed', error))
          }
          variant="secondary"
        />
      </View>
      <Surface style={{ gap: space.lg }} variant="hero">
        <View accessibilityLabel={answer} accessibilityLiveRegion="polite" accessible style={{ gap: space.md }}>
          <View style={styles.answer}>
            <Ticker accessible={false} onLayout={(event) => setFigure(event.nativeEvent.layout.height)} value={String(acks.acknowledged)} variant="figure" />
            <AnswerWords figure={figure} text={`of ${acks.total} have seen it`} />
            <EveryoneSeal shown={acks.total > 0 && acks.acknowledged >= acks.total} />
          </View>
          <TickBar animate groups={[{ marked: acks.acknowledged, total: acks.total }]} label="have seen it" />
        </View>
        <SyncLine ignoredNote={ignoredNote} items={syncItems} onDiscard={sync.discard} onRetry={sync.retry} />
      </Surface>
      <View style={{ gap: space.md }}>
        <SectionTitle>Who has seen it</SectionTitle>
        <SeenBy announcement={announcement} nameOf={nameOf} onToggle={toggleAck} />
      </View>
    </Screen>
  );
}

/** The checklist: tap each traveller once they confirm. An audience of nobody says so. */
function SeenBy({
  announcement,
  nameOf,
  onToggle,
}: {
  announcement: Announcement;
  nameOf: (travellerId: string) => string;
  onToggle: (travellerId: string) => void;
}) {
  const { recipientIds } = announcement;
  if (recipientIds.length === 0) {
    return (
      <Surface>
        <QuietState text="No travellers in this audience, so there is nobody to tick." />
      </Surface>
    );
  }
  const acks = ackSummary(announcement);
  const acknowledged = new Set(announcement.acknowledgedIds);
  return (
    <>
      <Text tone="quiet" variant="secondary">
        Tick each traveller once they confirm, in person, by reply or by phone.
      </Text>
      <ListCard>
        {recipientIds.map((travellerId, index) => {
          const seen = acknowledged.has(travellerId);
          return (
            <MarkRow
              animate
              here={seen}
              key={travellerId}
              last={index === recipientIds.length - 1}
              name={nameOf(travellerId)}
              onPress={() => {
                // The headcount's buzzes, in the frame of the tap: one tick a mark, and the last
                // one to confirm gets the success buzz in its place, with the seal.
                haptic(!seen && acks.acknowledged === acks.total - 1 ? 'success' : 'tick');
                onToggle(travellerId);
              }}
              status={seen ? 'Seen' : 'Not yet'}
            />
          );
        })}
      </ListCard>
    </>
  );
}

const styles = StyleSheet.create({
  answer: { alignItems: 'flex-end', flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
});
