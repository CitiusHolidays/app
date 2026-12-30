import { NOTICE_IN, NOTICE_OUT, space, Text, useAppTheme } from '@citius/ui';
import { useCallback, useState } from 'react';
import { StyleSheet } from 'react-native';
import Animated from 'react-native-reanimated';

import { corners } from '@/components/corners';
import { useI18n } from '@/i18n/i18n';
import { useAnnounce } from '@/lib/use-announce';

/**
 * Whether a map, large or small, is bare for want of internet: its ground and its pins, and no map. It goes by what the map finds
 * on itself a while after each move (`BLANK_AFTER` in `stop-map.tsx`, long enough for a weak line), and then every second
 * for as long as it finds nothing. A map with nothing on it can call itself whole, so its word for that is not taken. What
 * it found is of the stop it stood `at` alone: the next one may have its map there.
 *
 * Once the network has drawn something, a place where nothing is found may have nothing to draw, so it counts only while
 * the phone has no line. What is drawn from the phone's own copy (`kept`) says nothing of the network.
 */
export function useSheet({ at, kept, online, setStuck, woke }: { at: string; kept: boolean; online: boolean; setStuck?: (stuck: boolean) => void; /** The maps' server answers, after a while in which it did not. */ woke: boolean }) {
  const [blankAt, setBlankAt] = useState<string | null>(null);
  const [drawn, setDrawn] = useState(false);
  const blank = blankAt === at && !kept;
  if (blankAt !== null && !blank) setBlankAt(null);
  const turn = useTurnOnceHeard({ at, blank, heard: useHeard(online, woke), kept });
  const onBlank = useCallback(
    (nothing: boolean) => {
      setBlankAt(nothing ? at : null);
      if (!nothing) setDrawn(true);
      // With no line there is nothing for the network to be stuck on.
      if (online || !nothing) setStuck?.(nothing);
    },
    [at, online, setStuck],
  );
  return { bare: blank && !(online && drawn), blank, onBlank, turn };
}

/**
 * Another number each time there is news of a line; -1: there is none. It is news when the line comes back, and when the
 * maps' server wakes on a line that never went, as a hotel's does. After a line that came back its answer is none: a map
 * made for it would throw away the squares that are on their way.
 */
function useHeard(online: boolean, woke: boolean) {
  const [first] = useState(online);
  const [steady, setSteady] = useState(true);
  if (steady && online !== first) setSteady(false);
  if (!online) return -1;
  return steady && woke ? 1 : 0;
}

/**
 * Counts the maps made for one place because the last was blank when a line came back: MapLibre on its own may not ask
 * again for minutes. One for each time a line is `heard` of, so a line that brings nothing makes no loop.
 */
function useTurnOnceHeard({ at, blank, heard, kept }: { at: string; blank: boolean; /** `useHeard`. */ heard: number; kept: boolean }) {
  const [turn, setTurn] = useState(0);
  const [last, setLast] = useState({ heard, kept });
  /** Where a map from before may still turn out to be blank. */
  const [due, setDue] = useState<string | null>(null);
  if (last.heard !== heard || last.kept !== kept) {
    setLast({ heard, kept });
    // One that was drawn from the phone's own copy is followed by a new map anyway.
    if (last.heard !== heard) setDue(heard >= 0 && !last.kept && !kept ? at : null);
  }
  if (due !== null && due !== at) setDue(null);
  else if (due !== null && blank) {
    setDue(null);
    setTurn(turn + 1);
  }
  return turn;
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
