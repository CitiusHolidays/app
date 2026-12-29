import { useToday } from '@citius/core/clock';
import { face, PressableScale, SkeletonReveal, space, Text, useAppTheme } from '@citius/ui';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';

import { packOf, packPending } from '@/features/trip-pack/pack-status';
import type { TripPack } from '@/features/trip-pack/trip-pack';
import { useLargeText } from '@/lib/large-text';

import type { DayStop, OtherLine, TodayWords } from './plan-groups';
import { NextSkeleton } from './skeletons';
import { awayWords, usePlanGroups } from './today-plan';
import { tripsPending } from './trips-list';
import { useTrips } from './trips-context';

/**
 * What is next, on the open page: whose time it is when it is not everyone's, the time large, what
 * happens then, and the rest of today (or what is next for the other coaches). Every word about a
 * time comes from `planGroups`.
 */

const openSchedule = () => router.push({ params: { view: 'schedule' }, pathname: '/trip' });

/** The link's width until it is laid out, and the room kept before it. */
const LINK_GUESS = 66;
const LINK_GAP = space.md;

/** To the day-by-day plan. As tall as a finger, over the end of the first line. */
function ScheduleLink({ onWidth, style }: { onWidth?: (width: number) => void; style?: ViewStyle }) {
  return (
    <View onLayout={onWidth ? (event) => onWidth(event.nativeEvent.layout.width) : undefined} style={style} testID="today-schedule">
      <PressableScale accessibilityRole="button" onPress={openSchedule} style={styles.link}>
        <Text tone="link" variant="bodyStrong">
          Schedule
        </Text>
      </PressableScale>
    </View>
  );
}

/** The large line: "10:15 in 34 min", "08:00 tomorrow", "Day 3 of 8", "12 days to go". */
function BigLine({ room, words }: { room: number; words: TodayWords }) {
  return (
    <View style={[styles.big, { paddingRight: room }]}>
      <Text style={styles.figure} tabular variant="figure">
        {words.big}
      </Text>
      {words.bigNote ? (
        <Text style={styles.note} tabular tone={words.calm ? 'quiet' : 'now'} variant="rowTitle">
          {words.bigNote}
        </Text>
      ) : null}
    </View>
  );
}

const STATE_WORD = { done: ', done', later: ', later', next: ', next' } as const;

/** A stop of today: its time, then what happens. One that has passed goes quiet; one with no time keeps its place. */
function StopRow({ stop }: { stop: DayStop }) {
  const theme = useAppTheme();
  const large = useLargeText();
  const tone = stop.state === 'done' ? 'quiet' : 'ink';
  return (
    <View
      accessibilityLabel={`${stop.time ? `${stop.time} ` : ''}${stop.place}${stop.state ? STATE_WORD[stop.state] : ''}`}
      accessible
      style={[styles.row, large ? styles.stacked : styles.beside, { borderTopColor: theme.color.line }]}
      testID={large ? 'today-row-stacked' : 'today-row'}
    >
      {stop.time || !large ? (
        <Text style={[large ? null : styles.time, face(theme, stop.state === 'done' ? 'medium' : 'semibold')]} tabular tone={tone} variant="bodyStrong">
          {stop.time ?? ''}
        </Text>
      ) : null}
      <Text style={large ? null : styles.words} tone={tone} variant="secondary">
        {stop.place}
      </Text>
    </View>
  );
}

/**
 * The names of a line for some coaches. Every line's names lie unseen under it with no height, so
 * the column is as wide as the longest and the times stand under each other.
 */
function NamesColumn({ all, who }: { all: readonly string[]; who: string }) {
  return (
    <View style={styles.names}>
      <Text variant="bodyStrong">{who}</Text>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.widest}>
        {all.map((names) => (
          <Text key={names} variant="bodyStrong">
            {names}
          </Text>
        ))}
      </View>
    </View>
  );
}

/** What is next for other coaches: "K02 11:00 Gulmarg gondola to Kongdoori". */
function OtherRow({ all, line }: { all: readonly string[]; line: OtherLine }) {
  const theme = useAppTheme();
  const large = useLargeText();
  const look = [styles.row, { borderTopColor: theme.color.line }];
  const time = line.time ? (
    <Text tabular variant="bodyStrong">
      {line.time}
    </Text>
  ) : null;
  const words = (
    <Text style={large ? null : styles.words} tone={line.time ? 'ink' : 'quiet'} variant="secondary">
      {line.words}
    </Text>
  );
  if (large) {
    return (
      <View accessibilityLabel={line.spoken} accessible style={[look, styles.stacked]} testID="today-other-stacked">
        <View style={styles.whoAndTime}>
          <Text variant="bodyStrong">{line.who}</Text>
          {time}
        </View>
        {words}
      </View>
    );
  }
  return (
    <View accessibilityLabel={line.spoken} accessible style={[look, styles.besideOther]} testID="today-other">
      {/* The line that names the rest keeps out of the columns above it. */}
      {line.key === 'rest' ? (
        <Text style={styles.names} variant="bodyStrong">
          {line.who}
        </Text>
      ) : (
        <NamesColumn all={all} who={line.who} />
      )}
      {time}
      {words}
    </View>
  );
}

/** What is next for the other coaches, a line each. */
function OtherRows({ lines }: { lines: readonly OtherLine[] }) {
  if (lines.length === 0) return null;
  const names = lines.flatMap((line) => (line.key === 'rest' ? [] : [line.who]));
  return (
    <View style={styles.rows}>
      {lines.map((line) => (
        <OtherRow all={names} key={line.key} line={line} />
      ))}
    </View>
  );
}

/** Each stop with a key of its own: a plan can hold the same line twice. */
function keyed(stops: readonly DayStop[]) {
  const seen = new Map<string, number>();
  return stops.map((stop) => {
    const words = `${stop.time} ${stop.place}`;
    const count = (seen.get(words) ?? 0) + 1;
    seen.set(words, count);
    return { key: `${words} ${count}`, stop };
  });
}

/** The rest of today, or all of it once no time is left (`caption` says so). */
function TodayList({ caption, stops }: { caption: string | null; stops: readonly DayStop[] }) {
  if (stops.length === 0) return null;
  return (
    <>
      {caption ? (
        <Text style={styles.caption} tone="quiet" variant="label">
          {caption}
        </Text>
      ) : null}
      <View style={caption ? styles.captioned : styles.rows} testID="today-list">
        {keyed(stops).map(({ key, stop }) => (
          <StopRow key={key} stop={stop} />
        ))}
      </View>
    </>
  );
}

/** Everything the page says about time, on the open ground under the trip card. */
export function NextBlock({ words }: { words: TodayWords }) {
  const theme = useAppTheme();
  // At large text the words take the whole width and the link goes under the last of them.
  const large = useLargeText();
  const [linkWidth, setLinkWidth] = useState(LINK_GUESS);
  const room = large ? 0 : linkWidth + LINK_GAP;
  const rows = words.others.length > 0 || words.list.length > 0;
  return (
    <View style={[styles.block, rows ? styles.withRows : null]} testID="today-next">
      <View accessibilityLabel={words.spoken} accessibilityRole="header" accessible>
        {words.heading ? (
          // Wraps before the link, so no name is cut or runs under it.
          <Text style={[face(theme, 'semibold'), { paddingRight: room }]} testID="today-heading">
            {words.heading}
          </Text>
        ) : null}
        <BigLine room={words.heading ? 0 : room} words={words} />
        {words.title ? <Text style={[face(theme, 'semibold'), words.calm && words.bigNote ? styles.underCalm : null]}>{words.title}</Text> : null}
      </View>
      {large ? null : <ScheduleLink onWidth={setLinkWidth} style={words.heading ? styles.linkByHeading : styles.linkByTime} />}
      <OtherRows lines={words.others} />
      {words.footnote ? (
        <Text style={styles.footnote} tone="quiet" variant="secondary">
          {words.footnote}
        </Text>
      ) : null}
      <TodayList caption={words.listCaption} stops={words.list} />
      {large ? <ScheduleLink /> : null}
    </View>
  );
}

function PackNext({ pack }: { pack: TripPack }) {
  const today = useToday();
  const words = usePlanGroups(pack)?.today;
  return <NextBlock words={words ?? awayWords(pack, today)} />;
}

/** What is next for the trip on show. Nothing without a saved trip; its place is held while one comes. */
export function TodayNext() {
  const { packStatus, selected, tripsStatus } = useTrips('packStatus', 'selected', 'tripsStatus');
  const pack = selected ? packOf(packStatus) : null;
  const loading = selected ? packPending(packStatus) : tripsPending(tripsStatus);
  if (!pack && !loading) return null;
  return (
    <SkeletonReveal loading={loading} skeleton={<NextSkeleton />}>
      {pack ? <PackNext pack={pack} /> : null}
    </SkeletonReveal>
  );
}

const styles = StyleSheet.create({
  beside: { alignItems: 'baseline', flexDirection: 'row' },
  besideOther: { alignItems: 'baseline', columnGap: 14, flexDirection: 'row' },
  // The figure's line is taller than its digits; the page's spacing starts at the digits.
  big: { alignItems: 'baseline', columnGap: space.sm, flexDirection: 'row', flexWrap: 'wrap', marginBottom: -2, marginTop: -6 },
  // The page's own gap less what the card above and the panel below stand closer by.
  block: { marginBottom: space.xs + 2, marginTop: -5 },
  caption: { marginTop: 14 },
  captioned: { marginTop: space.xs },
  figure: { marginLeft: -2 },
  footnote: { marginTop: space.xs },
  link: { justifyContent: 'center', minHeight: 44 },
  linkByHeading: { position: 'absolute', right: 0, top: -10 },
  linkByTime: { position: 'absolute', right: 0, top: 5 },
  names: { flexShrink: 0, maxWidth: '45%' },
  note: { flexShrink: 1 },
  row: { borderTopWidth: 1, minHeight: 33, paddingVertical: 5 },
  rows: { marginTop: space.sm },
  stacked: { gap: 2, paddingVertical: space.sm + 2 },
  time: { width: 62 },
  // "12 days" and "tomorrow" have letters that hang below the line.
  underCalm: { marginTop: space.sm },
  whoAndTime: { columnGap: space.md, flexDirection: 'row', flexWrap: 'wrap' },
  widest: { height: 0, overflow: 'hidden' },
  withRows: { marginBottom: -10 },
  words: { flex: 1 },
});
