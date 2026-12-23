import { useClock } from '@citius/core/clock';
import {
  Avatar,
  QuietState,
  SkeletonCircle as Circle,
  SkeletonLine as Line,
  SkeletonParagraph as Paragraph,
  SkeletonPulse as Pulse,
  SkeletonSection as SectionLine,
  space,
  Text,
  useAppTheme,
  useAvatarSize,
  useLargeText,
} from '@citius/ui';
import type { ReactNode } from 'react';
import { type DimensionValue, StyleSheet, View } from 'react-native';

import { corners } from '@/components/corners';
import type { ThreadMessage } from '@/features/trips/thread';
import { useI18n } from '@/i18n/i18n';

/**
 * The Updates pattern, shared by the Updates tab and a trip's own updates: the office's messages as
 * a thread (board pick 28, read-only), its placeholder drawn in the same shapes (31), and the quiet
 * state when nothing has been sent. Rows are plain views with no entrance, so a recycled row never
 * replays one.
 */

const AVATAR = 32;

/**
 * Where a bubble's words start, so the sender's name and the time line up with them: past the
 * avatar's column. At a large text size the avatar moves up beside the sender's name and the
 * bubbles take the full width, so a long word ("Wednesday") keeps a line of its own rather than
 * breaking in a column squeezed by the avatar.
 */
function useTextInset() {
  const avatar = useAvatarSize(AVATAR);
  return useLargeText() ? null : { paddingLeft: avatar + space.sm + space.md };
}

/** The bubble's shape: round, with its corners on the avatar's side tucked where a run joins. */
function useBubbleStyle(first: boolean, width?: DimensionValue) {
  const theme = useAppTheme();
  return [
    styles.bubble,
    {
      backgroundColor: theme.color.raised,
      boxShadow: theme.elevation.rest,
      borderTopLeftRadius: first ? BUBBLE_RADIUS : JOIN_RADIUS,
      width,
    },
  ];
}

const BUBBLE_RADIUS = corners.inner;
const JOIN_RADIUS = corners.small;

/** The message read as a sentence: a full stop added only when it does not already end in one ("19:30.. From"). */
function sentence(text: string) {
  const trimmed = text.trim();
  return /[.!?…。।]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

/** The avatar's column: the sender's initials beside the last bubble of a run, room for them otherwise. */
function AvatarSlot({ children }: { children?: ReactNode }) {
  return <View style={[styles.avatar, { width: useAvatarSize(AVATAR) }]}>{children}</View>;
}

/** One message from a tour manager or the office, as a bubble in its sender's run. */
export function UpdateMessage({ message }: { message: ThreadMessage }) {
  const { moment, t } = useI18n();
  const { announcement, first, last } = message;
  // Only this reads the clock, and it re-renders only when the words change ("5 min ago").
  const when = useClock('minute', (now) => moment(announcement.sharedAt, now));
  const from = t('updates.from', { name: announcement.authorName });
  const bubble = useBubbleStyle(first);
  const inset = useTextInset();
  return (
    <View accessibilityLabel={`${sentence(announcement.body)} ${from} · ${when}`} accessible style={{ gap: space.xs, paddingTop: first ? space.lg : 3 }}>
      {first && !inset ? (
        <View style={styles.sender}>
          <Avatar name={announcement.authorName} size={AVATAR} />
          <Text style={styles.senderName} tone="quiet" variant="label">
            {announcement.authorName}
          </Text>
        </View>
      ) : first ? (
        <Text numberOfLines={1} style={inset} tone="quiet" variant="label">
          {announcement.authorName}
        </Text>
      ) : null}
      <View style={styles.line}>
        {inset ? <AvatarSlot>{last ? <Avatar name={announcement.authorName} size={AVATAR} /> : null}</AvatarSlot> : null}
        <View style={[bubble, inset ? null : styles.wideBubble]}>
          <Text selectable>{announcement.body}</Text>
        </View>
      </View>
      {last ? (
        <Text style={inset} tone="quiet" variant="label">
          {when}
        </Text>
      ) : null}
    </View>
  );
}

/** One run's placeholder: the name, bubbles of the real shape with their lines breathing, the time. */
function RunSkeleton({ bubbles }: { bubbles: { lines: number; width: DimensionValue }[] }) {
  const inset = useTextInset();
  return (
    <View style={{ gap: space.xs, paddingTop: space.lg }}>
      <View style={inset}>
        <Line variant="label" width={90} />
      </View>
      {bubbles.map((bubble, index) => (
        <View key={String(bubble.width)} style={[styles.line, index > 0 ? { marginTop: 3 - space.xs } : null]}>
          {inset ? <AvatarSlot>{index === bubbles.length - 1 ? <Circle size={AVATAR} /> : null}</AvatarSlot> : null}
          <BubbleSkeleton first={index === 0} lines={bubble.lines} width={bubble.width} />
        </View>
      ))}
      <View style={inset}>
        <Line variant="label" width={64} />
      </View>
    </View>
  );
}

function BubbleSkeleton({ first, lines, width }: { first: boolean; lines: number; width: DimensionValue }) {
  const bubble = useBubbleStyle(first, width);
  return (
    <View style={bubble}>
      <Paragraph last="60%" lines={lines} />
    </View>
  );
}

/** A thread on its way: two runs of bubbles, in the shapes the messages will take. */
export function ThreadSkeleton({ label }: { label: string }) {
  return (
    <Pulse>
      <View accessibilityLabel={label} accessible>
        <RunSkeleton
          bubbles={[
            { lines: 2, width: '78%' },
            { lines: 1, width: '52%' },
          ]}
        />
        <RunSkeleton bubbles={[{ lines: 2, width: '70%' }]} />
      </View>
    </Pulse>
  );
}

/** The Updates tab while trips load: one trip's heading, its dates and the start of its thread. */
export function UpdatesSkeleton({ label }: { label: string }) {
  return (
    <Pulse>
      <View accessibilityLabel={label} accessible style={{ gap: space.sm }}>
        <SectionLine width="45%" />
        <Line variant="label" width="35%" />
        <RunSkeleton
          bubbles={[
            { lines: 2, width: '78%' },
            { lines: 1, width: '52%' },
          ]}
        />
      </View>
    </Pulse>
  );
}

/** Nothing sent yet. */
export function UpdatesEmpty({ text }: { text: string }) {
  return <QuietState text={text} />;
}

const styles = StyleSheet.create({
  avatar: { alignItems: 'center', justifyContent: 'flex-end' },
  bubble: {
    borderBottomLeftRadius: JOIN_RADIUS,
    borderBottomRightRadius: BUBBLE_RADIUS,
    borderTopRightRadius: BUBBLE_RADIUS,
    flexShrink: 1,
    maxWidth: '86%',
    paddingHorizontal: space.md,
    paddingVertical: space.sm + 2,
  },
  line: { alignItems: 'flex-end', flexDirection: 'row', gap: space.sm },
  sender: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  senderName: { flexShrink: 1 },
  wideBubble: { maxWidth: '100%' },
});
