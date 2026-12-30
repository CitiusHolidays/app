import { NOTICE_IN, NOTICE_OUT, space, Text, useAppTheme } from '@citius/ui';
import { useCallback, useState } from 'react';
import { StyleSheet } from 'react-native';
import Animated from 'react-native-reanimated';

import { corners } from '@/components/corners';
import { useI18n } from '@/i18n/i18n';
import { useAnnounce } from '@/lib/use-announce';

/**
 * Whether the large map is bare for want of internet: its ground and its pins, and no map. It goes by what the map finds
 * on itself a while after each move (`BLANK_AFTER` in `stop-map.tsx`, long enough for a weak line), and then every second
 * for as long as it finds nothing. A map with nothing on it can call itself whole, so its word for that is not taken. What
 * it found is of the stop it stood `at` alone: the next one may have its map there.
 *
 * Once the network has drawn something, a place where nothing is found may have nothing to draw, so it counts only while
 * the phone has no line. What is drawn from the phone's own copy (`kept`) says nothing of the network.
 */
export function useSheet({ at, kept, online, setStuck }: { at: string; kept: boolean; online: boolean; setStuck: (stuck: boolean) => void }) {
  const [blankAt, setBlankAt] = useState<string | null>(null);
  const [drawn, setDrawn] = useState(false);
  const blank = blankAt === at && !kept;
  if (blankAt !== null && !blank) setBlankAt(null);
  const onBlank = useCallback(
    (nothing: boolean) => {
      setBlankAt(nothing ? at : null);
      if (!nothing) setDrawn(true);
      // With no line there is nothing for the network to be stuck on.
      if (online || !nothing) setStuck(nothing);
    },
    [at, online, setStuck],
  );
  return { bare: blank && !(online && drawn), onBlank };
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
