import { face, Icon, space, Text, Ticker, useAppTheme } from '@citius/ui';
import { StyleSheet, View } from 'react-native';

import { EveryoneSeal } from '@/components/kit';
import { TickBar } from '@/components/tick-bar';
import { APP_LOCALE, CLOCK_OPTIONS } from '@/lib/dates';

import { type BusTally, tallyLine } from './roster-groups';

const CLOCK = new Intl.DateTimeFormat(APP_LOCALE, CLOCK_OPTIONS);

/** The card's label row: what is counted where, and the group glyph. */
export function CountLabel({ text }: { text: string }) {
  const theme = useAppTheme();
  return (
    <View style={styles.label}>
      <Text numberOfLines={1} style={styles.shrink} tone="muted" variant="label">
        {text}
      </Text>
      <Icon color={theme.color.muted} ios="person.3" md="groups" size={18} />
    </View>
  );
}

/**
 * The count at a stop, as on the board's mockup A: the number large ("9 of 14 here", or "All 14
 * here" with the seal), the tick bar split by bus, and each bus's count under it. One accessible
 * figure, the answer; `live` makes screen readers hear it change.
 */
export function CountBlock({
  answer,
  holdRoom = false,
  live,
  tallies,
  updatedAt,
}: {
  answer: string;
  /**
   * Keep the time's line while nobody is marked, so the first mark does not grow the card
   * (headcount: the list under it being tapped).
   */
  holdRoom?: boolean;
  live?: boolean;
  tallies: readonly BusTally[];
  /** When the stop last changed, shown at the end of the bus line once someone is marked. */
  updatedAt?: number;
}) {
  const theme = useAppTheme();
  const present = tallies.reduce((sum, tally) => sum + tally.here, 0);
  const expected = tallies.reduce((sum, tally) => sum + tally.total, 0);
  const everyone = answer.startsWith('All');
  const groups = tallies.map((tally) => ({ marked: tally.here, total: tally.total }));
  return (
    <View accessibilityLabel={answer} accessibilityLiveRegion={live ? 'polite' : undefined} accessible style={{ gap: space.md }}>
      <View style={styles.answer}>
        <Ticker accessible={false} preset="frequent" value={everyone ? 'All' : String(present)} variant="answer" />
        <Text style={face(theme, 'medium')} tabular tone="muted" variant="section">
          {everyone ? `${expected} here` : `of ${expected} here`}
        </Text>
        <EveryoneSeal shown={everyone} />
      </View>
      <TickBar groups={groups} />
      <CountMeta holdRoom={holdRoom} present={present} tallies={tallies} updatedAt={updatedAt} />
    </View>
  );
}

/**
 * Under the bar: each bus's count when there is more than one, then when the stop last changed.
 * Held, the time's words are there unseen until the first mark; the figures are tabular, so they
 * take the room the real time will.
 */
function CountMeta({ holdRoom, present, tallies, updatedAt }: { holdRoom: boolean; present: number; tallies: readonly BusTally[]; updatedAt?: number }) {
  const busLine = tallies.length > 1 ? tallyLine(tallies) : '';
  const updated = updatedAt !== undefined && present > 0;
  if (!busLine && !updated && !holdRoom) return null;
  return (
    <Text numberOfLines={2} tabular tone="muted" variant="meta">
      {busLine}
      {updated || holdRoom ? (
        <Text style={updated ? null : styles.unseen} tabular tone="muted" variant="meta">
          {`${busLine ? ' · ' : ''}Updated ${CLOCK.format(updatedAt ?? 0)}`}
        </Text>
      ) : null}
    </Text>
  );
}

const styles = StyleSheet.create({
  answer: { alignItems: 'baseline', flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  label: { alignItems: 'center', flexDirection: 'row', gap: space.sm, justifyContent: 'space-between' },
  shrink: { flexShrink: 1 },
  unseen: { color: 'transparent' },
});
