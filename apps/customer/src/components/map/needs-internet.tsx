import { NOTICE_IN, NOTICE_OUT, space, Text, useAppTheme } from '@citius/ui';
import { useCallback, useState } from 'react';
import { StyleSheet } from 'react-native';
import Animated from 'react-native-reanimated';

import { corners } from '@/components/corners';
import { useI18n } from '@/i18n/i18n';
import { useAnnounce } from '@/lib/use-announce';

/**
 * Whether the large map is still bare: its ground and its pins, and no map. The map is asked a while after it opens
 * (`BLANK_AFTER` in `stop-map.tsx`, long enough for a weak line), and again after as long for as long as it is bare. Once
 * there has been a map it is never bare again: a place moved to later may have nothing to draw.
 */
export function useSheet(online: boolean, setStuck: (stuck: boolean) => void) {
  const [state, setState] = useState<'bare' | 'drawn' | 'waits'>('waits');
  const [asked, setAsked] = useState(0);
  // Another function each time it was bare, for that is what has the map asked again.
  const onBlank = useCallback(
    (blank: boolean) => {
      if (blank) setAsked(asked + 1);
      setState((now) => (now === 'drawn' ? now : blank ? 'bare' : 'drawn'));
      // With no line there is nothing for the network to be stuck on.
      if (online || !blank) setStuck(blank);
    },
    [asked, online, setStuck],
  );
  return { bare: state === 'bare', onBlank, onDrawn: () => setState('drawn') };
}

/** Beside the close button, over the map, so that nothing moves as it comes and goes. Read out once, as it comes. */
export function NeedsInternet({ shown }: { shown: boolean }) {
  const theme = useAppTheme();
  const { t } = useI18n();
  useAnnounce(shown ? t('map.needsInternet') : null);
  if (!shown) return null;
  return (
    <Animated.View accessibilityLiveRegion="polite" entering={NOTICE_IN} exiting={NOTICE_OUT} pointerEvents="none" style={[styles.line, { backgroundColor: theme.color.paper, minHeight: theme.minTarget }]}>
      <Text variant="secondary">{t('map.needsInternet')}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  line: { borderRadius: corners.small, flexShrink: 1, justifyContent: 'center', paddingHorizontal: space.md, paddingVertical: space.xs },
});
