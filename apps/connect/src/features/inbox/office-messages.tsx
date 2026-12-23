import type { OfficeAnnouncement } from '@citius/backend';
import { Icon, ListCardCell, PressableScale, SectionTitle, space, Text, useAppTheme, useRowStyle } from '@citius/ui';
import { router } from 'expo-router';
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { useLargeText } from '@/lib/large-text';
import { sentences } from '@/lib/spoken';

import { audienceOf, officeHint, travellers } from './office-words';
import { fullTime, sentTime } from './relative-time';

/** How many of the office's messages the Inbox shows before "See all". */
export const OFFICE_SHOWN = 2;
/** The server sends at most this many, so a full list may not be every message. */
const OFFICE_LIMIT = 50;

/** The words without their line breaks, so a blank line does not use up one of a row's few lines. */
const oneParagraph = (body: string) => body.trim().replace(/\s+/g, ' ');

/** The group's title over its card, with "See all 5" once there are more than the Inbox shows. */
export function OfficeHeading({ count, tripName }: { count: number; tripName: string | null }) {
  const action =
    count > OFFICE_SHOWN ? { label: count < OFFICE_LIMIT ? `See all ${count}` : 'See all', onPress: () => router.push('/office-message') } : undefined;
  return (
    <View style={styles.heading}>
      <SectionTitle action={action}>From the office</SectionTitle>
      <Text tone="quiet" variant="secondary">
        {officeHint(tripName)}
      </Text>
    </View>
  );
}

/**
 * One message the office sent, in its slice of the card: its words, who it went to, and who sent it
 * when. No unread dot, because it was sent to the travellers. The whole message is one tap away, so a
 * long one is cut here, later at large text.
 */
export const OfficeMessageCell = memo(function OfficeMessageCell({
  first,
  last,
  message,
  today,
}: {
  first: boolean;
  last: boolean;
  message: OfficeAnnouncement;
  /** Any moment today: the time says "Today" and "Yesterday" against it. */
  today: number;
}) {
  const large = useLargeText();
  const rowStyle = useRowStyle(last);
  const audience = `To ${audienceOf(message)}, ${travellers(message.recipientCount)}`;
  return (
    <ListCardCell first={first} last={last}>
      <PressableScale
        accessibilityLabel={sentences(message.body, audience, `From ${message.authorName}`, fullTime(message.sharedAt))}
        accessibilityRole="button"
        onPress={() => router.push({ params: { id: message.id }, pathname: '/office-message/[id]' })}
      >
        <View style={[rowStyle, styles.row]}>
          <Megaphone />
          <View style={styles.words}>
            <Text numberOfLines={large ? 6 : 3} variant="secondary">
              {oneParagraph(message.body)}
            </Text>
            <View>
              <Text tabular tone="quiet" variant="secondary">
                {audience}
              </Text>
              <Text tabular tone="quiet" variant="secondary">
                {message.authorName} · {sentTime(message.sharedAt, today)}
              </Text>
            </View>
          </View>
        </View>
      </PressableScale>
    </ListCardCell>
  );
});

/** On the first line of the words, and growing with them. */
function Megaphone() {
  const theme = useAppTheme();
  return <Icon color={theme.color.link} ios="megaphone" md="campaign" scaleWithText size={22} />;
}

const styles = StyleSheet.create({
  heading: { gap: space.xs },
  row: { alignItems: 'flex-start' },
  words: { flex: 1, gap: space.xs },
});
