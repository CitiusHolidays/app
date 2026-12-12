import type { ExpenseRow } from '@citius/backend';
import { ActionPill, Arrive, Button, CLOSE_UP, EASE_OUT, FADE_IN, type IconNames, IconTile, ListCard, motion, NOTICE_IN, NOTICE_OUT, NoticeRoom, QuietState, ROW_OUT, SectionTitle, SkeletonBlock, SkeletonLine, space, StatusPill, type StatusPillProps, Surface, Text, useAppTheme, useReducedMotion } from '@citius/ui';
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInUp, LayoutAnimationConfig } from 'react-native-reanimated';

import { FieldRow } from '@/components/field-row';
import { formatDateRange } from '@/lib/dates';
import { useToast } from '@/lib/toast';
import { useUndoable } from '@/lib/undo';

import { formatMoney } from './format';
import type { OutboxItem } from './outbox';
import type { ServerExpenses } from './server-expenses';

const CATEGORY_ICONS: Record<string, IconNames> = {
  Activity: { ios: 'ticket', md: 'local_activity' },
  'F&B': { ios: 'fork.knife', md: 'restaurant' },
  Hotel: { ios: 'bed.double', md: 'hotel' },
  Miscellaneous: { ios: 'square.grid.2x2', md: 'category' },
  Tips: { ios: 'banknote', md: 'payments' },
  Transport: { ios: 'car', md: 'directions_car' },
  Visa: { ios: 'person.text.rectangle', md: 'badge' },
};
const iconFor = (category: string): IconNames => CATEGORY_ICONS[category] ?? { ios: 'creditcard', md: 'receipt_long' };

/** A new expense rising 8 pt into the list as it lands after saving. */
const ROW_IN = FadeInUp.duration(motion.fast).easing(EASE_OUT).withInitialValues({ transform: [{ translateY: motion.distance.base }] });
const PILL_IN = FadeIn.duration(motion.quick);

/** An expense still on this phone: sending, or stopped on a refusal. Sent ones leave the list. */
export interface PhoneExpense {
  item: OutboxItem;
  /** The trip's code when it is not the trip the tab is showing. */
  otherTrip: string | null;
}

/** `sending`: this expense is the one being sent at this moment. */
function outboxStatus(item: OutboxItem, sending: boolean): StatusPillProps {
  if (item.status === 'done') return { kind: 'good', label: 'Sent' };
  if (item.status === 'needsAttention') return { kind: 'attention', label: 'Needs attention' };
  return { kind: 'neutral', label: item.stage === 'queued' && !sending ? 'Saved on phone' : 'Sending' };
}

function approvalPill(row: ExpenseRow): StatusPillProps {
  if (!row.submittedForApprovalAt) return { kind: 'neutral', label: 'Draft' };
  if (row.approvalStatus === 'Approved') return { kind: 'good', label: 'Approved' };
  if (row.approvalStatus === 'Rejected') return { kind: 'danger', label: 'Rejected' };
  return { kind: 'neutral', label: row.approvalStatus || 'Pending' };
}

/**
 * What the delete toast says under "Expense deleted". Once the create reached the server there is a
 * draft there, and the app has no way to delete it, so it says the draft stays on the portal.
 */
function deletedDetail(item: OutboxItem) {
  return item.expenseId ? 'Its draft stays on the Citius portal; delete it there if it is not needed.' : 'Removed from this phone. Nothing was sent.';
}

function Amount({ amount, currency }: { amount: number; currency: string }) {
  return (
    <Text style={{ textAlign: 'right' }} tabular variant="bodyStrong">
      {formatMoney(amount, currency)}
    </Text>
  );
}

/**
 * A status pill that crossfades when the expense moves on (Saved on phone, Sending): 150 ms, so the
 * change reads as progress rather than a flicker. Shows still when the screen opens.
 */
function SwapPill({ kind, label }: StatusPillProps) {
  return (
    <LayoutAnimationConfig skipEntering>
      <Animated.View entering={PILL_IN} key={label}>
        <StatusPill kind={kind} label={label} />
      </Animated.View>
    </LayoutAnimationConfig>
  );
}

function OutboxRow({
  entry,
  last,
  onDelete,
  onRetry,
  sending,
}: {
  entry: PhoneExpense;
  last: boolean;
  onDelete: () => void;
  onRetry: () => void;
  sending: boolean;
}) {
  const theme = useAppTheme();
  const { item, otherTrip } = entry;
  const status = outboxStatus(item, sending);
  const { amount, category, currency, expenseDate, particulars } = item.draft;
  const title = particulars || category;
  const date = formatDateRange(expenseDate, expenseDate);
  const subtitle = [otherTrip, particulars ? category : null, date].filter(Boolean).join(' · ');
  const attention = item.status === 'needsAttention';
  // Waiting to send (no signal, or between tries), it can still be deleted; not while it is sending,
  // nor once submitted for approval (the app was closed before it could mark it sent).
  const deletable = item.status === 'pending' && item.stage !== 'submitted' && !sending;
  return (
    <View>
      <FieldRow
        accessibilityLabel={[formatMoney(amount, currency), title, subtitle, status.label].filter(Boolean).join(', ')}
        actions={
          deletable ? (
            <ActionPill accessibilityLabel={`Delete, ${title}, ${formatMoney(amount, currency)}`} icon={{ ios: 'trash', md: 'delete' }} label="Delete" onPress={onDelete} />
          ) : undefined
        }
        detail={<SwapPill kind={status.kind} label={status.label} />}
        last={last || attention}
        leading={<IconTile icon={iconFor(category)} />}
        subtitle={subtitle}
        title={title}
        trailing={<Amount amount={amount} currency={currency} />}
      />
      {attention ? (
        <Surface style={{ gap: space.md, marginBottom: last ? space.md : 0 }} variant="inset">
          <Text variant="secondary">{item.problem}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            <View style={styles.choice}>
              <Button label="Try again" onPress={onRetry} variant="secondary" />
            </View>
            <View style={styles.choice}>
              <Button label="Delete" onPress={onDelete} variant="secondary" />
            </View>
          </View>
        </Surface>
      ) : null}
      {attention && !last ? <View style={{ backgroundColor: theme.color.rule, height: 1, marginTop: space.md }} /> : null}
    </View>
  );
}

/**
 * Expenses on this phone that the office does not have yet, for every trip: one filed against
 * another trip, or one the server refused, never drops out of sight when Today's trip changes.
 *
 * Delete asks nothing: the row leaves at once and a toast offers Undo for 5 s; the expense and
 * its photo are removed only when that toast goes without Undo (CH9). One still waiting to send can
 * be deleted too, and is held back from sending while its toast shows (`holdBack`); Undo lets it
 * go again. The one being sent at that moment cannot: it may already be on the server.
 *
 * The section comes and goes as one block in its own room (`NoticeRoom`): when the first expense
 * lands (the queue is read just after launch) it fades in while the blocks under it slide down,
 * and when the last one is deleted or sent it fades out while they slide up. `gap` is the space
 * the screen keeps between its blocks.
 */
export function OnThisPhone({
  entries,
  gap,
  holdBack,
  letGo,
  onDiscard,
  onRetry,
  sending,
}: {
  entries: PhoneExpense[];
  gap: number;
  holdBack: (id: string) => boolean;
  letGo: (id: string) => void;
  onDiscard: (id: string) => void;
  onRetry: (id: string) => void;
  sending: string | null;
}) {
  const theme = useAppTheme();
  const toast = useToast();
  const reduced = useReducedMotion();
  const { offer, pending, restored } = useUndoable<string>();
  const shown = entries.filter((entry) => !pending.has(entry.item.id));
  // Each row is drawn on the card's own colour, so a row sliding over a leaving one covers it
  // instead of mixing their words. Reduced motion has no slide: the gap jumps shut at once and the
  // leaving row's fade has to show over the row now in its place, so the rows stay clear.
  const rowGround = reduced ? undefined : { backgroundColor: theme.color.card };
  // A new expense rises 8 pt into the list when it lands after saving; reduced motion fades it.
  const rowIn = reduced ? FADE_IN : ROW_IN;
  const remove = (item: OutboxItem) => {
    if (!holdBack(item.id)) {
      toast('Sending now', 'removed', { detail: 'It may already be on the server, so it cannot be deleted from here. Check it once it shows as sent.' });
      return;
    }
    offer(item.id, { commit: () => onDiscard(item.id), detail: deletedDetail(item), text: 'Expense deleted', undo: () => letGo(item.id) });
  };
  return (
    <NoticeRoom gap={gap} shown={shown.length > 0}>
      {shown.length > 0 ? (
        <Animated.View entering={NOTICE_IN} exiting={NOTICE_OUT} style={{ gap: space.md }}>
          <SectionTitle>On this phone</SectionTitle>
          {/* One entrance for the section: the rows it arrives with are already in place. */}
          <LayoutAnimationConfig skipEntering>
            <ListCard>
              {shown.map((entry, index) => (
                // CH9: a deleted or sent row fades out (120 ms) while the rows below close the gap
                // (200 ms), together; a row brought back by Undo fades in (150 ms) as the gap opens.
                // Reduced motion: the row fades both ways and the gap jumps.
                <Animated.View entering={restored.has(entry.item.id) ? FADE_IN : rowIn} exiting={ROW_OUT} key={entry.item.id} layout={CLOSE_UP} style={rowGround}>
                  <OutboxRow
                    entry={entry}
                    last={index === shown.length - 1}
                    onDelete={() => remove(entry.item)}
                    onRetry={() => onRetry(entry.item.id)}
                    sending={sending === entry.item.id}
                  />
                </Animated.View>
              ))}
            </ListCard>
          </LayoutAnimationConfig>
        </Animated.View>
      ) : null}
    </NoticeRoom>
  );
}

/** The day an expense is filed under: its own date, else the day it was sent. */
export const expenseDay = (row: Pick<ExpenseRow, 'createdAt' | 'expenseDate'>) => row.expenseDate || row.createdAt.slice(0, 10);

/** A day's caption over its expenses (mockup A: "8 Dec", quiet, on the ground). */
export function ExpenseDayCaption({ day }: { day: string }) {
  return (
    <View accessibilityRole="header" accessible style={styles.dayCaption}>
      <Text tabular tone="muted" variant="label">
        {formatDateRange(day, day)}
      </Text>
    </View>
  );
}

/**
 * An expense the server holds, on the stone ground under its day (mockup A): two lines, what it was
 * and where it is in approval, its icon at the edge and the amount at the end. The category and date
 * are heard, not drawn: the caption above already says the day.
 */
export const SubmittedCell = memo(function SubmittedCell({ last, row }: { last: boolean; row: ExpenseRow }) {
  const pill = approvalPill(row);
  const title = row.particulars || row.category;
  const day = expenseDay(row);
  return (
    <FieldRow
      accessibilityLabel={[formatMoney(row.amount, row.currency), title, row.particulars ? row.category : null, formatDateRange(day, day), pill.label].filter(Boolean).join(', ')}
      detail={<StatusPill kind={pill.kind} label={pill.label} />}
      last={last}
      leading={<IconTile icon={iconFor(row.category)} />}
      tight
      title={title}
      trailing={<Amount amount={row.amount} currency={row.currency} />}
    />
  );
});

/** What the submitted list draws: its title, then each day's caption over the expenses of that day. */
export type SubmittedItem = { kind: 'title' } | { day: string; kind: 'day' } | { kind: 'expense'; last: boolean; row: ExpenseRow };
export const submittedKey = (item: SubmittedItem) => (item.kind === 'title' ? 'title' : item.kind === 'day' ? `day:${item.day}` : item.row.id);

/** The expenses under their days, in the order they come (newest first): a caption each time the day changes. */
export function submittedItems(rows: readonly ExpenseRow[]): SubmittedItem[] {
  const items: SubmittedItem[] = [{ kind: 'title' }];
  rows.forEach((row, index) => {
    const day = expenseDay(row);
    if (index === 0 || expenseDay(rows[index - 1]!) !== day) items.push({ day, kind: 'day' });
    const next = rows[index + 1];
    items.push({ kind: 'expense', last: !next || expenseDay(next) !== day, row });
  });
  return items;
}

export const submittedItemType = (item: SubmittedItem) => item.kind;

const SKELETON_ROWS = 3;
/** StatusPill's own minimum height. */
const PILL_HEIGHT = 26;

/**
 * Three submitted rows while the list loads, built on the Row's own frame: icon tile, title,
 * subtitle and approval pill at their real sizes, so the rows land where the bars were.
 */
function SubmittedSkeleton() {
  const theme = useAppTheme();
  return (
    <View accessibilityLabel="Loading" accessible>
      <ListCard>
        {Array.from({ length: SKELETON_ROWS }, (_, index) => (
          <View
            key={index}
            style={[
              styles.skeletonRow,
              { borderBottomColor: theme.color.rule, borderBottomWidth: index === SKELETON_ROWS - 1 ? 0 : StyleSheet.hairlineWidth },
            ]}
          >
            <SkeletonBlock style={{ borderRadius: 11, height: 36, width: 36 }} />
            <View style={styles.skeletonText}>
              <SkeletonLine variant="rowTitle" width="70%" />
              <SkeletonLine variant="secondary" width="45%" />
              <View style={{ paddingTop: space.xs }}>
                <SkeletonBlock style={{ borderRadius: theme.radius.chip, height: PILL_HEIGHT, width: 84 }} />
              </View>
            </View>
            <SkeletonLine variant="bodyStrong" width={72} />
          </View>
        ))}
      </ListCard>
    </View>
  );
}

/**
 * What the server holds for this trip, or why it cannot be shown yet. Its rows are not drawn here:
 * the screen's virtualized list draws them (see `submittedListed`).
 */
export function SubmittedList({ hasLocal, server, submitted }: { hasLocal: boolean; server: ServerExpenses; submitted: ExpenseRow[] }) {
  switch (server.kind) {
    case 'noTrip':
      return (
        <Surface>
          <QuietState text="No trips yet. Expenses show here once Operations assigns you a trip." />
        </Surface>
      );
    case 'offline':
      return (
        <Surface>
          <QuietState text="Connect to the internet to see expenses already on the server." />
        </Surface>
      );
    case 'loading':
      return <SubmittedSkeleton />;
    case 'loaded':
      if (submitted.length > 0) return null;
      return (
        <Arrive gap={space.lg + 4}>
          {server.complete ? (
            <Surface>
              <QuietState text={hasLocal ? 'Nothing else submitted for this trip yet.' : 'No expenses on this trip yet.'} />
            </Surface>
          ) : null}
          {server.complete ? null : <PartialServerList />}
        </Arrive>
      );
  }
}

/** Under a list the server cut short. */
export function PartialServerList() {
  return (
    <Text tone="muted" variant="secondary">
      More expenses for this trip are on the server than are shown here. Check the full list on the Citius portal.
    </Text>
  );
}

const styles = StyleSheet.create({
  // Try again and Delete share the line while both fit, else each takes it whole.
  choice: { flexBasis: 'auto', flexGrow: 1 },
  // The kit Row's frame: same padding, gap and 60pt minimum.
  skeletonRow: { alignItems: 'center', flexDirection: 'row', gap: space.md, minHeight: 60, paddingVertical: space.md },
  skeletonText: { flex: 1, gap: 2 },
  dayCaption: { paddingBottom: space.xs, paddingTop: space.md },
});
