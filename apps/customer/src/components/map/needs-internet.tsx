import { NOTICE_IN, NOTICE_OUT, space, Text, useAppTheme } from '@citius/ui';
import { useCallback, useState } from 'react';
import { StyleSheet } from 'react-native';
import Animated from 'react-native-reanimated';

import { corners } from '@/components/corners';
import { useI18n } from '@/i18n/i18n';
import { useAnnounce } from '@/lib/use-announce';

/**
 * Whether the large map is bare for want of internet: its ground and its pins, and no map. It goes by what the map finds
 * on itself a while after each move (`BLANK_AFTER` in `stop-map.tsx`, long enough for a weak line), and again after as long
 * for as long as it finds nothing. A map with nothing on it can call itself whole, so its word for that is not taken.
 *
 * Once the network has drawn something, a place where nothing is found may have nothing to draw, so it counts only while
 * the phone has no line. What is drawn from the phone's own copy (`kept`) says nothing of the network.
 */
export function useSheet({ kept, online, setStuck }: { kept: boolean; online: boolean; setStuck: (stuck: boolean) => void }) {
  const [blank, setBlank] = useState(false);
  const [drawn, setDrawn] = useState(false);
  // The next place with no copy is another map, not looked at yet.
  if (kept && blank) setBlank(false);
  const [asked, setAsked] = useState(0);
  // Another function each time it was bare, for that is what has the map asked again.
  const onBlank = useCallback(
    (nothing: boolean) => {
      setBlank(nothing);
      if (nothing) setAsked(asked + 1);
      else setDrawn(true);
      // With no line there is nothing for the network to be stuck on.
      if (online || !nothing) setStuck(nothing);
    },
    [asked, online, setStuck],
  );
  return { bare: blank && !kept && !(online && drawn), onBlank };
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
