import { useNow } from '@citius/core/clock';
import { Icon, space, Text, useAppTheme } from '@citius/ui';
import Animated, { LayoutAnimationConfig } from 'react-native-reanimated';

import { TEXT_SWAP_IN } from '@/components/motion';
import { useI18n } from '@/i18n/i18n';

/** "Updated 07:12" ("Updated 7 Dec, 07:12" from an earlier day), with an offline note when the phone cannot reach Citius. */
export function Freshness({ offline, savedAt }: { offline: boolean; savedAt: number | null }) {
  const { moment, t } = useI18n();
  const now = useNow();
  const theme = useAppTheme();
  if (!offline && savedAt === null) return null;
  // Going offline, or saved data arriving, swaps the line in place (a 4pt rise over 150ms). Opening
  // a screen shows the line as it is: only a real change moves it.
  return (
    <LayoutAnimationConfig skipEntering>
    <Animated.View
      accessible
      entering={TEXT_SWAP_IN}
      key={offline ? 'offline' : 'saved'}
      style={{ alignItems: 'center', flexDirection: 'row', gap: space.sm }}
    >
      <Icon color={offline ? theme.color.warning : theme.color.muted} ios={offline ? 'wifi.slash' : 'checkmark.icloud'} md={offline ? 'wifi_off' : 'cloud_done'} size={14} />
      <Text style={{ flex: 1 }} tone={offline ? 'warning' : 'muted'} variant="label">
        {offline ? t('common.offline') : ''}
        {offline && savedAt ? ' ' : ''}
        {savedAt ? t('common.updatedAt', { time: moment(savedAt, now) }) : ''}
      </Text>
    </Animated.View>
    </LayoutAnimationConfig>
  );
}
