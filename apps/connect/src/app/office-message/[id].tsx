import { PageTitle, QuietState, Surface, Text } from '@citius/ui';
import { useLocalSearchParams } from 'expo-router';

import { Screen } from '@/components/kit';
import { audienceOf, travellers } from '@/features/inbox/office-words';
import { fullTime } from '@/features/inbox/relative-time';
import { useOfficeMessages } from '@/features/inbox/use-office-messages';

/** One message the office sent to this tour manager's travellers, in full. Read-only. */
export default function OfficeMessage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { loaded, messages } = useOfficeMessages();
  const message = messages.find((candidate) => candidate.id === id);
  if (!message) {
    return (
      <Screen tabBar={false}>
        {/* Reading the saved copy takes a moment; nothing is drawn rather than a wrong answer. */}
        {loaded ? (
          <Surface>
            <QuietState text="This message is not on this phone. Pull down the inbox while online to refresh it." />
          </Surface>
        ) : null}
      </Screen>
    );
  }
  return (
    <Screen tabBar={false}>
      <PageTitle
        kicker={`Sent to ${travellers(message.recipientCount)}`}
        meta={`${message.authorName} · ${fullTime(message.sharedAt)}`}
        title={`To ${audienceOf(message)}`}
      />
      <Surface>
        <Text selectable>{message.body}</Text>
      </Surface>
    </Screen>
  );
}
