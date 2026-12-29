import { useToday } from '@citius/core/clock';
import { Banner, NOTICE_IN, NOTICE_OUT, NoticeRoom, StatusPill, Text, WrappingTitle } from '@citius/ui';
import Animated, { LayoutAnimationConfig } from 'react-native-reanimated';

import { useCanReachServer } from '@/features/gate/reach';
import { freshnessLabel } from '@/features/trip-pack/trip-pack';

/** The offline or problem notice, in words: the tour manager must not mistake a saved copy for live data. */
function Notice({ offline, offlineSaid, problem, savedAt, today }: { offline: boolean; offlineSaid: boolean; problem?: string | null; savedAt: number | null; today: number }) {
  return (
    <Animated.View entering={NOTICE_IN} exiting={NOTICE_OUT}>
      <Banner tone="attention">
        {offline ? <WrappingTitle>{`${offlineSaid ? '' : 'Offline. '}Showing what is saved on this phone.`}</WrappingTitle> : null}
        {problem ? <Text variant="secondary">{problem}</Text> : null}
        {savedAt ? (
          <Text variant="meta" tabular tone="now">
            {freshnessLabel(savedAt, today)}
          </Text>
        ) : null}
      </Banner>
    </Animated.View>
  );
}

/**
 * Online and fresh, a small pill ("Saved, updated 07:12"). Offline or failing, a notice that
 * says so in words. The notice fades in when signal drops (200 ms) and out when it returns (150
 * ms) while the blocks under it slide to make room (`NoticeRoom`); opening a screen already offline
 * shows it still. `gap` is the space the screen keeps between its blocks.
 */
export function FreshnessStamp({
  gap,
  offlineSaid = false,
  part,
  problem,
  savedAt,
}: {
  gap: number;
  /** The pill by the page's title already says "Offline", so the notice says only what is on show. */
  offlineSaid?: boolean;
  /** 'pill': only the fresh state, for a chip row. 'notice': only the offline/problem notice. */
  part?: 'pill' | 'notice';
  problem?: string | null;
  savedAt: number | null;
}) {
  const offline = !useCanReachServer();
  // The label adds the date once the save is from an earlier day: it changes at midnight only.
  const today = useToday();
  const trouble = offline || Boolean(problem);
  const showPill = !trouble && savedAt !== null && part !== 'notice';
  const showNotice = trouble && part !== 'pill';
  const pillLabel = savedAt === null ? '' : freshnessLabel(savedAt, today);
  return (
    <NoticeRoom gap={gap} shown={showPill || showNotice}>
      <LayoutAnimationConfig skipEntering>
        {showPill ? <StatusPill kind="good" label={part === 'pill' ? pillLabel.replace('Saved, updated', 'Updated') : pillLabel} /> : null}
        {showNotice ? <Notice offline={offline} offlineSaid={offlineSaid} problem={problem} savedAt={savedAt} today={today} /> : null}
      </LayoutAnimationConfig>
    </NoticeRoom>
  );
}
