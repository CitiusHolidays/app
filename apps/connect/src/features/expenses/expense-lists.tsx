import type { ExpenseRow } from '@citius/backend';
import { ActionPill, Arrive, Button, CLOSE_UP, EASE_OUT, FADE_IN, type IconNames, IconTile, ListCard, ListCardCell, motion, NOTICE_IN, NOTICE_OUT, NoticeRoom, QuietState, ROW_OUT, SectionTitle, SkeletonBlock, SkeletonLine, space, StatusPill, type StatusPillProps, Surface, Text, useAppTheme, useReducedMotion } from '@citius/ui';
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInUp, LayoutAnimationConfig } from 'react-native-reanimated';

import { FieldRow } from '@/components/field-row';
import { expenseDay } from '@/features/expenses/submitted-items';
import { formatDateRange } from '@/lib/dates';
import { useToast } from '@/lib/toast';
import { useUndoable } from '@/lib/undo';
import { useAnnounce } from '@/lib/use-announce';

import { formatMoney } from './format';
import type { OutboxItem, ReceiptChoice } from './outbox';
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

/** `sending`: this expense is the one being sent at this moment; `percent`: how much of its receipt has arrived, in parts. */
function outboxStatus(item: OutboxItem, sending: boolean, percent: number | null): StatusPillProps {
  if (percent !== null && item.status === 'pending') return { kind: 'neutral', label: `Sending receipt, ${percent}%` };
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
  // Approved or deleted at the office: there is no draft.
  if (item.final) return 'Removed from this phone.';
  return item.expenseId ? 'Its draft stays on the Citius portal; delete it there if it is not needed.' : 'Removed from this phone. Nothing was sent.';
}

function Amount({ amount, currency }: { amount: number; currency: string }) {
  return (
    <Text style={{ textAlign: 'right' }} tabular variant="rowTitle">
      {formatMoney(amount, currency)}
    </Text>
  );
}

/**
 * A status pill that crossfades when the expense moves on (Saved on phone, Sending): 150 ms, so the
 * change reads as progress rather than a flicker. Shows still when the screen opens, and while only
 * the percentage in it counts up.
 */
function SwapPill({ kind, label }: StatusPillProps) {
  return (
    <LayoutAnimationConfig skipEntering>
      <Animated.View entering={PILL_IN} key={label.replace(/\d+%/, '')}>
        <StatusPill kind={kind} label={label} />
      </Animated.View>
    </LayoutAnimationConfig>
  );
}

/**
 * Why an expense stopped and the ways on: try again or delete it (only delete it when no try can
 * work), or, when it already has another receipt, which of the two stays. The words are spoken
 * once, when they appear.
 */
function Stopped({ item, onChoose, onDelete, onRetry }: { item: Extract<OutboxItem, { status: 'needsAttention' }>; onChoose: (choice: ReceiptChoice) => void; onDelete: () => void; onRetry: () => void }) {
  const choices =
    item.otherReceipt === undefined
      ? [
          ...(item.final ? [] : [{ label: 'Try again', onPress: onRetry }]),
          { label: 'Delete', onPress: onDelete },
        ]
      : [
          { label: 'Use my photo', onPress: () => onChoose('mine') },
          { label: 'Keep that one', onPress: () => onChoose('theirs') },
        ];
  return (
    <>
      <Text accessibilityLiveRegion="polite" variant="secondary">
        {item.problem}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {choices.map(({ label, onPress }) => (
          <View key={label} style={styles.choice}>
            <Button label={label} onPress={onPress} variant="secondary" />
          </View>
        ))}
      </View>
    </>
  );
}

function OutboxRow({
  entry,
  last,
  onChoose,
  onDelete,
  onRetry,
  percent,
  sending,
}: {
  entry: PhoneExpense;
  last: boolean;
  onChoose: (choice: ReceiptChoice) => void;
  onDelete: () => void;
  onRetry: () => void;
  percent: number | null;
  sending: boolean;
}) {
  const theme = useAppTheme();
  const { item, otherTrip } = entry;
  const status = outboxStatus(item, sending, percent);
  const { amount, category, currency, expenseDate, particulars } = item.draft;
  const title = particulars || category;
  const date = formatDateRange(expenseDate, expenseDate);
  const subtitle = [otherTrip, particulars ? category : null, date].filter(Boolean).join(' · ');
  // Waiting to send (no signal, or between tries), it can still be deleted; not while it is sending,
  // nor once submitted for approval (the app was closed before it could mark it sent). A receipt
  // going in parts can take many minutes, and stops when its expense is deleted.
  const deletable = item.status === 'pending' && item.stage !== 'submitted' && (!sending || percent !== null);
  useAnnounce(item.problem);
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
        last={last || item.status === 'needsAttention'}
        leading={<IconTile icon={iconFor(category)} />}
        subtitle={subtitle}
        title={title}
        trailing={<Amount amount={amount} currency={currency} />}
      />
      {item.status === 'needsAttention' ? (
        <Surface style={{ gap: space.md, marginBottom: last ? space.md : 0 }} variant="inset">
          <Stopped item={item} onChoose={onChoose} onDelete={onDelete} onRetry={onRetry} />
        </Surface>
      ) : null}
      {item.status === 'needsAttention' && !last ? <View style={{ backgroundColor: theme.color.line, height: 1, marginTop: space.md }} /> : null}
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
 * go again. The one being sent at that moment cannot, unless its receipt is going in parts: it may
 * already be on the server.
 *
 * The section comes and goes as one block in its own room (`NoticeRoom`): when the first expense
 * lands (the queue is read just after launch) it fades in while the blocks under it slide down,
 * and when the last one is deleted or sent it fades out while they slide up. `gap` is the space
 * the screen keeps between its blocks.
 */
export function OnThisPhone({
  arrived,
  entries,
  gap,
  holdBack,
  letGo,
  onChoose,
  onDiscard,
  onRetry,
  sending,
}: {
  arrived: { id: string; percent: number } | null;
  entries: PhoneExpense[];
  gap: number;
  holdBack: (id: string) => boolean;
  letGo: (id: string) => void;
  onChoose: (id: string, choice: ReceiptChoice) => void;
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
  const rowGround = reduced ? undefined : { backgroundColor: theme.color.raised };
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
            {/* The room clips at its sides, so this card draws its line inside itself, with no shadow. */}
            <ListCardCell first last>
              {shown.map((entry, index) => (
                // CH9: a deleted or sent row fades out (120 ms) while the rows below close the gap
                // (200 ms), together; a row brought back by Undo fades in (150 ms) as the gap opens.
                // Reduced motion: the row fades both ways and the gap jumps.
                <Animated.View entering={restored.has(entry.item.id) ? FADE_IN : rowIn} exiting={ROW_OUT} key={entry.item.id} layout={CLOSE_UP} style={rowGround}>
                  <OutboxRow
                    entry={entry}
                    last={index === shown.length - 1}
                    onChoose={(choice) => onChoose(entry.item.id, choice)}
                    onDelete={() => remove(entry.item)}
                    onRetry={() => onRetry(entry.item.id)}
                    percent={arrived?.id === entry.item.id && entry.item.stage === 'created' ? arrived.percent : null}
                    sending={sending === entry.item.id}
                  />
                </Animated.View>
              ))}
            </ListCardCell>
          </LayoutAnimationConfig>
        </Animated.View>
      ) : null}
    </NoticeRoom>
  );
}

/** A day's caption over its expenses (mockup A: "8 Dec", quiet, on the ground). */
export function ExpenseDayCaption({ day }: { day: string }) {
  return (
    <View accessibilityRole="header" accessible style={styles.dayCaption}>
      <Text tabular tone="quiet" variant="label">
        {formatDateRange(day, day)}
      </Text>
    </View>
  );
}

/**
 * An expense the server holds, on the page's paper under its day (mockup A): two lines, what it was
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

const SKELETON_ROWS = 3;
/** StatusPill's own minimum height. */
const PILL_HEIGHT = 20;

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
              { borderBottomColor: theme.color.line, borderBottomWidth: index === SKELETON_ROWS - 1 ? 0 : StyleSheet.hairlineWidth },
            ]}
          >
            <SkeletonBlock style={{ height: 40, width: 40 }} />
            <View style={styles.skeletonText}>
              <SkeletonLine variant="body" width="70%" />
              <SkeletonLine variant="secondary" width="45%" />
              <View style={{ paddingTop: space.xs }}>
                <SkeletonBlock style={{ borderRadius: theme.radius.pill, height: PILL_HEIGHT, width: 84 }} />
              </View>
            </View>
            <SkeletonLine variant="rowTitle" width={72} />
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
    <Text tone="quiet" variant="secondary">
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
