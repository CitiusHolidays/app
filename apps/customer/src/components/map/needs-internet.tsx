import { NOTICE_IN, NOTICE_OUT, space, Text, useAppTheme } from '@citius/ui';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import Animated from 'react-native-reanimated';

import { corners } from '@/components/corners';
import { whenMapsAnswer } from '@/features/map/maps-answer';
import { useI18n } from '@/i18n/i18n';
import { useAnnounce } from '@/lib/use-announce';

/** New maps made for one place because the last had given up, before the place is taken to have nothing to draw. */
const MOST_TRIES = 2;
/** A map may lose what it asked for and not know it. By now a line of 100 kbit/s has brought the largest city. */
const LONG = 180_000;
/**
 * A map made as a line comes back can ask on a connection from before, which is dead: Android gives that up after ten
 * seconds, and takes a new one a second later (okhttp's read timeout, and its ping). A map made by now has the new one.
 */
const SOON = 15_000;

/**
 * Whether a map, large or small, is bare for want of internet: its ground colour and its pins, and not the ground of the
 * place. It goes by what the map finds on itself a while after each move (`BLANK_AFTER` in `stop-map.tsx`, long enough for
 * a weak line), and then every second until the ground is there. A map with nothing on it can call itself whole, so its
 * word for that is not taken. What it found is of the stop it stood `at` alone: the next one may have its map there.
 *
 * So the words come once and go once for each place, however the line trickles: what has come of the ground does not go.
 */
export function useSheet({ at, kept, line, online, setStuck }: { at: string; kept: boolean; line?: string; online: boolean; setStuck?: (stuck: boolean) => void }) {
  const [found, setFound] = useState<{ at: string; idle: boolean } | null>(null);
  // For one place, on one line.
  const [tries, setTries] = useState({ count: 0, of: '' });
  // Once for each line.
  const [wokeOn, setWokeOn] = useState<string | null>(null);
  const which = `${line ?? ''} ${online}`;
  const woke = online && wokeOn === which;
  const of = `${at} ${which}`;
  const count = tries.of === of ? tries.count : 0;
  // A line that comes back is a new one, be it of the same kind.
  if (!online && tries.count > 0) setTries({ count: 0, of: '' });
  const quiet = online && count > MOST_TRIES;
  const missing = found?.at === at && !kept;
  if (found && !missing) setFound(null);
  const blank = missing && !quiet;
  const idle = missing && found.idle;
  const { back, heard } = useHeard({ line, online, tries: quiet ? MOST_TRIES : count, woke });
  // One that has given up is made anew once the maps' server is heard to answer; one that still waits is left to it.
  useAnswers({ asks: blank && online, back, idle, last: count >= MOST_TRIES, map: `${of} ${count} ${woke}`, onGivenUp: () => setTries({ count: idle ? count + 1 : Math.min(MOST_TRIES, count + 1), of }), onWoke: () => setWokeOn(which) });
  const turn = useTurnOnceHeard({ at, blank, heard, kept });
  const onBlank = useCallback(
    (nothing: boolean, given: boolean) => {
      setFound((now) => (!nothing ? null : now?.at === at && now.idle === given ? now : { at, idle: given }));
      // With no line there is nothing for the network to be stuck on.
      if (online || !nothing) setStuck?.(nothing);
    },
    [at, online, setStuck],
  );
  return { bare: blank, blank, onBlank, turn };
}

/**
 * Asks the maps' server while a map is blank on a line. `onWoke`: it answers, after a while in which it did not.
 * `onGivenUp`: it answers, and the map is `idle`, blank with nothing on its way: Android gives a square up for good when
 * its fetch is cut off, as when Wi-Fi takes over from mobile. After a `LONG` while a map that still waits counts as such too;
 * once, `SOON` after a line came `back` or another took over from that. A line too slow to answer in time beside the map is left to it.
 */
function useAnswers({ asks, back, idle, last, map, onGivenUp, onWoke }: { asks: boolean; /** `useHeard`. */ back: number | null; idle: boolean; /** No other is made for one that waits. */ last: boolean; /** Another for each new map. */ map: string; onGivenUp: () => void; onWoke: () => void }) {
  const [heard, setHeard] = useState(false);
  if (heard && !asks) setHeard(false);
  const [late, setLate] = useState<string | null>(null);
  useEffect(() => {
    if (!asks) return;
    const timer = setTimeout(() => setLate(map), LONG);
    return () => clearTimeout(timer);
  }, [asks, map]);
  const lost = idle || (late === map && !last);
  const hear = useRef((_woke: boolean) => {});
  const soon = useRef(() => {});
  useEffect(() => {
    soon.current = () => (heard ? onGivenUp() : setLate(map));
    hear.current = (woke) => {
      if (woke) onWoke();
      if (lost) onGivenUp();
      setHeard(true);
    };
  });
  useEffect(() => {
    if (!asks || back === null) return;
    const timer = setTimeout(() => soon.current(), SOON);
    return () => clearTimeout(timer);
  }, [asks, back]);
  // Heard once, a slow line is left in peace.
  const waits = asks && (lost || !heard);
  useEffect(() => {
    if (!waits) return;
    return whenMapsAnswer((woke) => hear.current(woke));
  }, [waits]);
}

/**
 * Another number each time there is news of a line; -1: there is none. It is news when a line comes back, when another
 * takes over, when the maps' server answers on it after a while in which it did not, as a hotel's does once one has signed
 * in, and when it answers a map that has given up (`tries`). A map made at any other time would throw away the squares that are on their way.
 * `back`: that number, while the news is that there is a line again after none, or that another then took over: a map made
 * at such a time may ask on a dead connection (`SOON`). Null once a new map was made for any other news.
 */
function useHeard(told: Line) {
  const [last, setLast] = useState({ ...told, back: false, news: 0 });
  // Not told for a moment, it is still the last one; "none" is no line that another could take over from.
  const now = { ...told, line: told.line ?? (last.online || !told.online ? last.line : undefined) };
  if (last.line !== now.line || last.online !== now.online || last.tries !== now.tries || last.woke !== now.woke) {
    setLast({ ...now, back: !last.online || (last.back && !isAnswer(last, now)), news: last.news + (isNews(last, now) ? 1 : 0) });
  }
  return { back: now.online && last.back ? last.news : null, heard: now.online ? last.news : -1 };
}

interface Line {
  line: string | undefined;
  online: boolean;
  tries: number;
  woke: boolean;
}

/** The maps' server answered, for a map that had given up or after a while in which it did not. */
function isAnswer(last: Line, now: Line) {
  return now.tries > last.tries || (now.woke && !last.woke);
}

function isNews(last: Line, now: Line) {
  if (!now.online) return false;
  if (!last.online || isAnswer(last, now)) return true;
  // Which line it is may only be known a moment later: that is no other.
  return last.line !== undefined && now.line !== undefined && last.line !== now.line;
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
