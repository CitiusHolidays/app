import type { TripDetail } from '@citius/backend/customer';
import { CSS_EASE_OUT, face, Icon, motion, PressableScale, REST_OF_ROW, space, StatusPill, Text, useAppTheme, useLargeText, useReducedMotion } from '@citius/ui';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { CallButton } from '@/components/kit';
import { firstCaller } from '@/features/trips/first-caller';
import { useCustomerSession } from '@/features/session/session';
import { useI18n } from '@/i18n/i18n';

import { canTick, type ChecklistRow, citiusStatus, dueOf, isReady } from './model';
import { WholeText } from './whole-text';
import { dueSpoken, dueText, statusText, waitingText } from './words';

/** The tick is a little plane window. */
const TICK = { height: 38, width: 30 } as const;

const MARK = 16;
/** What a line's mark takes from its words at the largest text, and what the sunk panel's sides take. */
const MARK_ROOM = 30;
const PANEL_ROOM = 24;

/** A small line under a row's words: an icon or the orange mark, then when it is due or where the tick is. */
function Line({ mark, spoken, strong, taken = 0, text, tone }: { mark: 'clock' | 'late' | 'none'; spoken?: string; strong?: boolean; taken?: number; text: string; tone: 'ink' | 'now' | 'quiet' }) {
  const theme = useAppTheme();
  return (
    <View style={styles.line}>
      {mark === 'late' ? (
        <View style={[styles.mark, { backgroundColor: theme.color.nowMark }]}>
          <Icon color={theme.color.onNowMark} ios="exclamationmark" md="priority_high" size={11} weight="bold" />
        </View>
      ) : null}
      {mark === 'clock' ? <Icon color={theme.color[tone]} ios="clock" md="schedule" scaleWithText size={15} /> : null}
      <WholeText accessibilityLabel={spoken} style={[styles.shrink, strong ? face(theme, 'semibold') : null]} taken={taken + (mark === 'none' ? 0 : MARK_ROOM)} tone={tone} variant="label">
        {text}
      </WholeText>
    </View>
  );
}

function DueLine({ onFill, row, today }: { onFill?: boolean; row: ChecklistRow; today: number }) {
  const i18n = useI18n();
  const due = dueOf(row, today);
  if (!due) return null;
  const text = dueText(i18n, due);
  if (due.kind === 'overdue') return <Line mark="late" spoken={dueSpoken(i18n, due)} strong taken={onFill ? PANEL_ROOM : 0} text={text} tone={onFill ? 'ink' : 'now'} />;
  return due.kind === 'soon' ? <Line mark="clock" text={text} tone="now" /> : <Line mark="none" text={text} tone="quiet" />;
}

function Tick({ on }: { on: boolean }) {
  const theme = useAppTheme();
  const reduced = useReducedMotion();
  const change = { transitionDuration: motion.stateChange, transitionTimingFunction: CSS_EASE_OUT } as const;
  return (
    <Animated.View
      style={[
        styles.tick,
        { backgroundColor: on ? theme.color.success : theme.color.raised, borderColor: on ? theme.color.success : theme.color.quiet, transitionProperty: ['backgroundColor', 'borderColor'], ...change },
      ]}
    >
      <Animated.View style={{ opacity: on ? 1 : 0, transform: [{ scale: on || reduced ? 1 : 0.6 }], transitionProperty: ['opacity', 'transform'], ...change }}>
        <Icon color={theme.color.raised} ios="checkmark" md="check" size={17} weight="semibold" />
      </Animated.View>
    </Animated.View>
  );
}

function WaitingLine({ row }: { row: ChecklistRow }) {
  const i18n = useI18n();
  const { offline } = useCustomerSession();
  const text = waitingText(i18n, row, offline);
  return text ? <Line mark="clock" text={text} tone="quiet" /> : null;
}

export interface RowProps {
  detail: TripDetail;
  last?: boolean;
  row: ChecklistRow;
  /** The row's words, when they are not its own title (a child's row on the trip page). */
  title?: string;
  /** Local midnight; null once the trip is over, when nothing is due or ticked any more. */
  today: number | null;
}

/** A row's layout and the line under it. At a large text size its mark, words and button stand one under the other, each with the card's whole width. */
function useRowStyle(last: boolean | undefined) {
  const large = useLargeText();
  return [styles.row, large ? styles.rowBelow : null, useRowRule(last)];
}

function useRowRule(last: boolean | undefined) {
  const theme = useAppTheme();
  return { borderBottomColor: theme.color.line, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth };
}

/** What a row of the traveller's own says: its title, its note while it is still to do, then where it stands. */
function OwnWords({ row, title, today }: { row: ChecklistRow; title: string; today: number | null }) {
  const { t } = useI18n();
  const large = useLargeText();
  const ready = isReady(row);
  return (
    <View style={large ? styles.wordsBelow : styles.words}>
      <WholeText tone={ready ? 'quiet' : 'ink'} variant={ready ? 'body' : 'bodyStrong'}>
        {title}
      </WholeText>
      {row.note && !ready ? (
        <WholeText tone="quiet" variant="secondary">
          {row.note}
        </WholeText>
      ) : null}
      {row.state === 'not_needed' ? <Line mark="none" text={t('checklist.notNeeded')} tone="quiet" /> : null}
      {today === null || row.waiting ? null : <DueLine row={row} today={today} />}
      <WaitingLine row={row} />
    </View>
  );
}

/** A row there is nothing to do with any more: not needed, or the trip is over. */
function StillRow({ last, row, title, today }: { last?: boolean; row: ChecklistRow; title: string; today: number | null }) {
  const theme = useAppTheme();
  const { t } = useI18n();
  const look = useRowStyle(last);
  const done = row.state === 'done';
  // The mark beside it says this only to the eye.
  const stands = t(done ? 'checklist.done' : row.state === 'todo' ? 'checklist.notDone' : 'checklist.notNeeded');
  return (
    <View accessibilityLabel={[title, stands, row.state === 'todo' ? row.note : null].filter(Boolean).join(', ')} accessible style={look}>
      <View style={styles.slot}>
        <Icon color={done ? theme.color.success : theme.color.quiet} ios={done ? 'checkmark' : 'minus'} md={done ? 'check' : 'remove'} size={17} />
      </View>
      <OwnWords row={row} title={title} today={today} />
    </View>
  );
}

/** A row of the traveller's own. The whole row ticks it. */
export function OwnRow({ last, onToggle, row, title, today }: Omit<RowProps, 'detail'> & { onToggle: (row: ChecklistRow) => void }) {
  const i18n = useI18n();
  const { offline } = useCustomerSession();
  const look = useRowStyle(last);
  const name = title ?? row.title;
  if (!canTick(row) || today === null) return <StillRow last={last} row={row} title={name} today={today} />;
  const ready = isReady(row);
  const due = row.waiting ? null : dueOf(row, today);
  const spoken = [name, ready ? null : row.note, due ? dueSpoken(i18n, due) : null, waitingText(i18n, row, offline)];
  return (
    <PressableScale
      accessibilityLabel={spoken.filter(Boolean).join(', ')}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: ready }}
      onPress={() => onToggle(row)}
      style={look}
    >
      <Tick on={ready} />
      <OwnWords row={row} title={name} today={today} />
    </PressableScale>
  );
}

/** Who to ring about a passport Citius does not have yet: the group's tour manager. */
function PassportCall({ detail, row }: { detail: TripDetail; row: ChecklistRow }) {
  const { t } = useI18n();
  const caller = row.source === 'passport' && !isReady(row) ? firstCaller(detail) : null;
  return caller?.phone ? <CallButton label={t('common.call', { name: caller.name })} phone={caller.phone} /> : null;
}

/** On the trip page: something Citius is late with. It has a lock where a tick would be. */
export function LateCitiusRow({ detail, last, row, title, today }: RowProps & { today: number }) {
  const theme = useAppTheme();
  const large = useLargeText();
  const look = useRowStyle(last);
  return (
    <View style={look}>
      <View style={styles.slot}>
        <Icon color={theme.color.quiet} ios="lock" md="lock" size={20} />
      </View>
      <View accessible style={large ? styles.wordsBelow : styles.words}>
        <WholeText variant="bodyStrong">{title ?? row.title}</WholeText>
        {row.note ? (
          <WholeText tone="quiet" variant="secondary">
            {row.note}
          </WholeText>
        ) : null}
        <DueLine row={row} today={today} />
      </View>
      <PassportCall detail={detail} row={row} />
    </View>
  );
}

function CitiusStatusWord({ detail, row }: { detail: TripDetail; row: ChecklistRow }) {
  const i18n = useI18n();
  const status = citiusStatus(row, detail.documents);
  const text = statusText(i18n, status);
  if (status.kind === 'notNeeded') {
    return (
      <Text tone="quiet" variant="label">
        {text}
      </Text>
    );
  }
  return <StatusPill kind={status.look} label={text} />;
}

/** One thing Citius confirms: its name, where it stands in words, and only what is worth knowing meanwhile. */
function CitiusRow({ detail, last, row, today }: RowProps) {
  const rule = useRowRule(last);
  const large = useLargeText();
  const late = today !== null && dueOf(row, today)?.kind === 'overdue';
  return (
    <View style={[styles.citiusRow, rule]}>
      <View style={large ? styles.stack : styles.between}>
        <WholeText style={large ? null : styles.grow} taken={PANEL_ROOM} variant="secondary">
          {row.title}
        </WholeText>
        <CitiusStatusWord detail={detail} row={row} />
      </View>
      {/* The call button stands under the status, so every status keeps the same edge; at a large text size, under the words. */}
      <View style={large ? styles.stack : styles.between}>
        <View style={large ? styles.wordsBelow : styles.words}>
          {late ? <DueLine onFill row={row} today={today} /> : null}
          {row.note && !isReady(row) ? (
            <WholeText taken={PANEL_ROOM} tone="quiet" variant="label">
              {row.note}
            </WholeText>
          ) : null}
        </View>
        <PassportCall detail={detail} row={row} />
      </View>
    </View>
  );
}

/** What only Citius can confirm, sunk into the card so nothing on it looks like something to tap. */
export function CitiusPanel({ detail, rows, today }: { detail: TripDetail; rows: readonly ChecklistRow[]; today: number | null }): ReactNode {
  const theme = useAppTheme();
  const { t } = useI18n();
  if (!rows.length) return null;
  return (
    <View style={[styles.panel, { backgroundColor: theme.scheme === 'dark' ? theme.color.paper : theme.color.fill, borderRadius: theme.radius.inner }]}>
      <View style={styles.panelHead}>
        <Icon color={theme.color.quiet} ios="lock" md="lock" scaleWithText size={16} />
        <WholeText style={styles.shrink} taken={PANEL_ROOM + MARK_ROOM} tone="quiet" variant="label">
          {t('checklist.citiusConfirms')}
        </WholeText>
      </View>
      {rows.map((row, index) => (
        <CitiusRow detail={detail} key={row.id} last={index === rows.length - 1} row={row} today={today} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  between: { alignItems: 'flex-start', columnGap: space.md, flexDirection: 'row' },
  citiusRow: { gap: 1, paddingVertical: space.sm },
  grow: { flex: 1 },
  line: { alignItems: 'flex-start', columnGap: 6, flexDirection: 'row', paddingTop: 3 },
  mark: { alignItems: 'center', borderRadius: MARK / 2, height: MARK, justifyContent: 'center', marginTop: 1, width: MARK },
  panel: { marginBottom: 14, marginHorizontal: -2, marginTop: 6, paddingBottom: space.xs, paddingHorizontal: 14, paddingTop: space.md },
  panelHead: { alignItems: 'flex-start', columnGap: space.sm, flexDirection: 'row', paddingBottom: space.xs },
  row: { alignItems: 'flex-start', columnGap: 14, flexDirection: 'row', minHeight: 64, paddingVertical: 13 },
  rowBelow: { flexDirection: 'column', rowGap: space.sm },
  shrink: { flexShrink: 1 },
  slot: { alignItems: 'center', height: TICK.height, justifyContent: 'center', width: TICK.width },
  stack: { alignItems: 'flex-start', rowGap: space.xs },
  tick: { alignItems: 'center', borderRadius: TICK.width / 2, borderWidth: 2, height: TICK.height, justifyContent: 'center', width: TICK.width },
  words: { ...REST_OF_ROW, gap: 1 },
  wordsBelow: { alignSelf: 'stretch', gap: 1 },
});
