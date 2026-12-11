import { EXPENSE_CATEGORIES, EXPENSE_CURRENCIES, type ExpenseCategory, type ExpenseCurrency } from '@citius/backend';
import {
  Chip,
  ChipRow,
  EASE_OUT,
  haptic,
  HoldButton,
  motion,
  ProblemBanner,
  QuietState,
  space,
  Surface,
  Text,
  TextField,
  useReducedMotion,
  useShake,
} from '@citius/ui';
import { router, Stack } from 'expo-router';
import { type ComponentRef, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, ReduceMotion } from 'react-native-reanimated';

import { MarkedField } from '@/components/field-error';
import { Screen } from '@/components/kit';
import { DateField } from '@/features/expenses/date-field';
import { parseAmount } from '@/features/expenses/format';
import { createOutboxItem } from '@/features/expenses/outbox';
import { useOutbox } from '@/features/expenses/outbox-context';
import { ReceiptCrop } from '@/features/expenses/receipt-crop';
import { ReceiptField } from '@/features/expenses/receipt-field';
import { hasEntries, useDiscardQuestion } from '@/features/expenses/use-discard-question';
import { missingFields, useMissingMarks } from '@/features/expenses/use-missing-marks';
import { useReceipt } from '@/features/expenses/use-receipt';
import { localDay } from '@/features/headcount/headcount';
import { useCanReachServer } from '@/features/gate/reach';
import { useStaff } from '@/features/gate/session';
import { useTrips } from '@/features/trips/trips-context';
import { localId } from '@/lib/ids';
import { useAnnounce } from '@/lib/use-announce';
import { useBringIntoView } from '@/lib/use-bring-into-view';
import { useToast } from '@/lib/toast';

/** What is wrong with the form drops in 8 pt as it fades (F2); reduced motion: it only fades. */
const PROBLEM_IN = FadeInDown.duration(motion.contentInsert).easing(EASE_OUT).withInitialValues({ transform: [{ translateY: -motion.distance.base }] });
const PROBLEM_IN_REDUCED = FadeIn.duration(motion.quick).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);

/**
 * Receipt photo, amount and currency, saved to the outbox at once; it sends when online.
 *
 * Saving takes a hold of the button (board pick 21) once the form is complete; before that a tap
 * says what is missing at once, with the `error` haptic. Each missing field is marked where it is
 * (its edge in the danger colour where it has one, and a sentence under it), until it is filled,
 * and the summary by Save lists them. The first missing field shakes (F2, the shared shake): at
 * once when it is in view, or once the form has scrolled it into view, so it is seen; a screen
 * reader is moved to its sentence. The receipt photo goes through the crop view before it is kept.
 *
 * iOS: the sheet's header has a Cancel button, which closes through the same discard question as a
 * swipe down. Android closes with the system back.
 */
export default function NewExpense() {
  const staff = useStaff();
  const { selected, trips } = useTrips('selected', 'trips');
  const { enqueue } = useOutbox();
  const canSend = useCanReachServer();
  const toast = useToast();
  const [itemId] = useState(() => localId('exp'));
  // Starts on the trip shown on Today, as headcount does; the chips switch it to another trip.
  const [tripId, setTripId] = useState<string | null>(selected?.id ?? null);
  const trip = trips.find((candidate) => candidate.id === tripId) ?? null;
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState<ExpenseCurrency>('INR');
  const [category, setCategory] = useState<ExpenseCategory | null>(null);
  const [today] = useState(() => localDay(Date.now()));
  const [expenseDate, setExpenseDate] = useState(today);
  const [particulars, setParticulars] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  useAnnounce(problem);
  const { cancelCrop, choosePhoto, confirmOnPhone, discard, keep, picked, receipt, takePhoto } = useReceipt({ id: itemId, onProblem: setProblem });
  const reduced = useReducedMotion();
  const { bringIntoView, scrollRef } = useBringIntoView();
  const receiptShake = useShake();
  const amountShake = useShake();
  const categoryShake = useShake();
  const receiptRef = useRef<ComponentRef<typeof View>>(null);
  const amountRef = useRef<ComponentRef<typeof View>>(null);
  const categoryRef = useRef<ComponentRef<typeof View>>(null);
  const receiptErrorRef = useRef<ComponentRef<typeof View>>(null);
  const amountErrorRef = useRef<ComponentRef<typeof View>>(null);
  const categoryErrorRef = useRef<ComponentRef<typeof View>>(null);

  const entered = hasEntries({ amount, category, dateChanged: expenseDate !== today, particulars, receipt });
  const { allowLeave, leave, leaving } = useDiscardQuestion({ discard, entered, hasPhoto: Boolean(receipt) });

  const value = parseAmount(amount);
  const complete = Boolean(trip && receipt && value && category);
  // The last save refused for missing fields: from then on each missing field is marked until filled.
  const { errorFor, marked, refuse, summary } = useMissingMarks(missingFields({ category, receipt, value }), bringIntoView, {
    amount: { errorRef: amountErrorRef, ref: amountRef, shake: amountShake.shake },
    category: { errorRef: categoryErrorRef, ref: categoryRef, shake: categoryShake.shake },
    receipt: { errorRef: receiptErrorRef, ref: receiptRef, shake: receiptShake.shake },
  });

  const save = () => {
    if (!trip) {
      setProblem('Choose the trip this expense is for.');
      haptic('error');
      return;
    }
    if (!receipt || !value || !category) {
      // The summary by Save and each field's mark follow from what is still missing.
      setProblem(null);
      // The tap buzzes at once; the first field at fault shakes once it is on screen.
      haptic('error');
      refuse();
      return;
    }
    if (!confirmOnPhone()) {
      // Saved without it, the expense could never be sent: ask for the photo again instead.
      setProblem('The receipt photo is no longer on this phone. Take or choose it again.');
      haptic('error');
      bringIntoView(receiptRef.current, (wait) => receiptShake.shake({ delay: wait, haptic: false }));
      return;
    }
    leave();
    enqueue(
      createOutboxItem({
        draft: { amount: value, category, currency, expenseDate, paidBy: staff.name, particulars: particulars.trim() },
        id: itemId,
        jobCardId: trip.id,
        now: Date.now(),
        receipt,
        staffId: staff.staffId,
      })
    );
    haptic('success');
    toast(canSend ? 'Expense saved. Sending it for approval.' : 'Saved on this phone. It sends when you have signal.', canSend ? 'done' : 'saved');
    // Saved, so closing loses nothing: let this close through without the discard question.
    allowLeave();
    router.back();
  };

  const shownProblem = problem ?? summary;
  return (
    <Screen ref={scrollRef} tabBar={false}>
      <CancelInHeader />
      <TripChips onChoose={setTripId} trips={trips} tripId={tripId} />
      <MarkedField error={errorFor('receipt')} errorRef={receiptErrorRef} ref={receiptRef}>
        <ReceiptField
          invalid={marked.has('receipt')}
          onChoose={() => void choosePhoto()}
          onTake={() => void takePhoto()}
          receipt={receipt}
          style={receiptShake.style}
        />
      </MarkedField>
      <MarkedField error={errorFor('amount')} errorRef={amountErrorRef} ref={amountRef}>
        <Animated.View style={amountShake.style}>
          <TextField
            inputMode="decimal"
            invalid={marked.has('amount')}
            keyboardType="decimal-pad"
            label="Amount"
            onChangeText={setAmount}
            placeholder="0.00"
            value={amount}
          />
        </Animated.View>
      </MarkedField>
      <ChipRow label="Currency" showLabel>
        {EXPENSE_CURRENCIES.map((code) => (
          <Chip key={code} label={code} onPress={() => setCurrency(code)} selected={currency === code} />
        ))}
      </ChipRow>
      <MarkedField error={errorFor('category')} errorRef={categoryErrorRef} ref={categoryRef}>
        <Animated.View style={categoryShake.style}>
          <ChipRow label="Category" showLabel>
            {EXPENSE_CATEGORIES.map((head) => (
              <Chip key={head} label={head} onPress={() => setCategory(head)} selected={category === head} />
            ))}
          </ChipRow>
        </Animated.View>
      </MarkedField>
      <DateField label="Date" onChange={setExpenseDate} today={today} value={expenseDate} />
      <TextField label="What it was for" onChangeText={setParticulars} placeholder="For example: Airport taxi for Bus 2" value={particulars} />
      {shownProblem ? (
        <Animated.View entering={reduced ? PROBLEM_IN_REDUCED : PROBLEM_IN}>
          <ProblemBanner text={shownProblem} />
        </Animated.View>
      ) : null}
      <View style={styles.save}>
        <HoldButton
          accessibilityHint="Saves the expense on this phone and sends it for approval"
          busy={leaving}
          hold={complete}
          holdLabel="Hold to save"
          // The spoken name holds the words on the button (WCAG 2.5.3): "Hold to save" while it is a hold.
          label={complete ? 'Hold to save expense' : 'Save expense'}
          onCommit={save}
          testID="save-expense"
        />
        <Text style={styles.centred} tone="muted" variant="secondary">
          {/* A no-break space keeps "is." from a line of its own. */}
          Saved on this phone first. It is sent for approval as soon as you are online, and the photo is kept until it{'\u00a0'}is.
        </Text>
      </View>
      <ReceiptCrop image={picked} onCancel={cancelCrop} onDone={keep} />
    </Screen>
  );
}

/** iOS: Cancel in the sheet's header. Closing goes through the discard question when anything is entered. */
function CancelInHeader() {
  if (Platform.OS !== 'ios') return null;
  return (
    <Stack.Toolbar placement="left">
      <Stack.Toolbar.Button onPress={() => router.back()}>Cancel</Stack.Toolbar.Button>
    </Stack.Toolbar>
  );
}

/** The trip the expense is for, one chip a trip; or why there is none to choose. */
function TripChips({ onChoose, trips, tripId }: { onChoose: (id: string) => void; trips: readonly TripChoice[]; tripId: string | null }) {
  if (trips.length === 0) {
    return (
      <Surface>
        <QuietState text="No trips yet, so there is no trip to file an expense against." />
      </Surface>
    );
  }
  return (
    <ChipRow label="Trip" showLabel>
      {trips.map((candidate) => (
        <Chip key={candidate.id} label={`${candidate.jobCode} · ${candidate.clientName}`} onPress={() => onChoose(candidate.id)} selected={candidate.id === tripId} />
      ))}
    </ChipRow>
  );
}

type TripChoice = { clientName: string; id: string; jobCode: string };

const styles = StyleSheet.create({
  centred: { textAlign: 'center' },
  save: { gap: space.md },
});
