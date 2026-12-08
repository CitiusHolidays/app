import { useNow } from '@citius/core/clock';
import { Icon, NOTICE_IN, NOTICE_OUT, NoticeRoom, space, Text, TEXT_SWAP_IN, TEXT_SWAP_OUT, useAppTheme } from '@citius/ui';
import Animated, { LayoutAnimationConfig, useReducedMotion } from 'react-native-reanimated';

import { useI18n } from '@/i18n/i18n';

/**
 * The line itself: "Offline" in the warning colour and/or when the saved copy is from. It swaps in
 * with a 4 pt rise; under reduced motion it only fades (200 ms in, 150 out) while the room under
 * it snaps (F6).
 */
function FreshnessLine({ offline, savedAt }: { offline: boolean; savedAt: number | null }) {
  const { moment, t } = useI18n();
  const now = useNow();
  const theme = useAppTheme();
  const reduced = useReducedMotion();
  const words = [offline ? t('common.offline') : '', savedAt ? t('common.updatedAt', { time: moment(savedAt, now) }) : ''];
  return (
    <Animated.View
      accessible
      entering={reduced ? NOTICE_IN : TEXT_SWAP_IN}
      exiting={reduced ? NOTICE_OUT : TEXT_SWAP_OUT}
      style={{ alignItems: 'center', flexDirection: 'row', gap: space.sm }}>
      <Icon color={offline ? theme.color.warning : theme.color.muted} ios={offline ? 'wifi.slash' : 'checkmark.icloud'} md={offline ? 'wifi_off' : 'cloud_done'} size={14} />
      <Text style={{ flex: 1 }} tone={offline ? 'warning' : 'muted'} variant="label">
        {words.filter(Boolean).join(' ')}
      </Text>
    </Animated.View>
  );
}

/**
 * "Updated 07:12" ("Updated 7 Dec, 07:12" from an earlier day), with an offline note when the phone
 * cannot reach Citius. The line sits in a `NoticeRoom` (F6): when it arrives or goes (the phone
 * losing or finding signal with nothing saved to show), the blocks under it slide to make room
 * (200 ms in, 150 out) instead of jumping in one frame. `gap` is the space the screen keeps between
 * its blocks and `edge` the side of the line it falls on, so an empty line takes no room.
 */
export function Freshness({ edge, gap, offline, savedAt }: { edge?: 'top' | 'bottom'; gap?: number; offline: boolean; savedAt: number | null }) {
  const shown = offline || savedAt !== null;
  // Going offline, or saved data arriving, swaps the line in place (a 4pt rise over 150ms) as the
  // old one leaves. Opening a screen shows the line as it is: only a real change moves it.
  return (
    <NoticeRoom edge={edge} gap={gap} shown={shown}>
      <LayoutAnimationConfig skipEntering>
        {shown ? <FreshnessLine key={offline ? 'offline' : 'saved'} offline={offline} savedAt={savedAt} /> : null}
      </LayoutAnimationConfig>
    </NoticeRoom>
  );
}
