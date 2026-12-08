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
  useShake,
} from '@citius/ui';
import { router, usePreventRemove } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, ReduceMotion, useReducedMotion } from 'react-native-reanimated';

import { Screen } from '@/components/kit';
import { DateField } from '@/features/expenses/date-field';
import { parseAmount } from '@/features/expenses/format';
import { createOutboxItem } from '@/features/expenses/outbox';
import { useOutbox } from '@/features/expenses/outbox-context';
import { ReceiptCrop } from '@/features/expenses/receipt-crop';
import { ReceiptField } from '@/features/expenses/receipt-field';
import { useReceipt } from '@/features/expenses/use-receipt';
import { localDay } from '@/features/headcount/headcount';
import { useCanReachServer } from '@/features/gate/reach';
import { useStaff } from '@/features/gate/session';
import { useTrips } from '@/features/trips/trips-context';
import { localId } from '@/lib/ids';
import { useAnnounce } from '@/lib/use-announce';
import { useToast } from '@/lib/toast';

/** What is wrong with the form drops in 8 pt as it fades (F2); reduced motion: it only fades. */
const PROBLEM_IN = FadeInDown.duration(motion.contentInsert).easing(EASE_OUT).withInitialValues({ transform: [{ translateY: -motion.distance.base }] });
const PROBLEM_IN_REDUCED = FadeIn.duration(motion.quick).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);

type Field = 'receipt' | 'amount' | 'category';
const MISSING_WORDS: Record<Field, string> = { amount: 'an amount', category: 'a category', receipt: 'a receipt photo' };

/** The fields still to fill, in the form's order. */
function missingFields({ category, receipt, value }: { category: unknown; receipt: unknown; value: unknown }): Field[] {
  const missing: Field[] = [];
  if (!receipt) missing.push('receipt');
  if (!value) missing.push('amount');
  if (!category) missing.push('category');
  return missing;
}

/**
 * Receipt photo, amount and currency, saved to the outbox at once; it sends when online.
 *
 * Saving takes a hold of the button (board pick 21) once the form is complete; before that a tap
 * says what is missing at once. A missing field shakes as the message drops in, with the `error`
 * haptic (F2, the shared shake). The receipt photo goes through the crop view before it is kept.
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
  const { cancelCrop, choosePhoto, discard, keep, picked, receipt, takePhoto } = useReceipt({ id: itemId, onProblem: setProblem });
  const [leaving, setLeaving] = useState(false);
  const reduced = useReducedMotion();
  const receiptShake = useShake();
  const amountShake = useShake();
  const categoryShake = useShake();

  // Anything typed or photographed is lost on close, so closing asks first (swipe down or back).
  const entered = Boolean(receipt || amount.trim() || category || particulars.trim() || expenseDate !== today);
  const allowLeave = usePreventRemove(entered && !leaving, ({ repeat }) => {
    const lost = receipt ? 'What you entered and the receipt photo are removed from this phone.' : 'What you entered is not kept.';
    Alert.alert('Discard this expense?', lost, [
      { style: 'cancel', text: 'Keep editing' },
      {
        onPress: () => {
          discard();
          setLeaving(true);
          repeat();
        },
        style: 'destructive',
        text: 'Discard',
      },
    ]);
  });

  const value = parseAmount(amount);
  const complete = Boolean(trip && receipt && value && category);
  const shakes = { amount: amountShake.shake, category: categoryShake.shake, receipt: receiptShake.shake };
  const save = () => {
    if (!trip) {
      setProblem('Choose the trip this expense is for.');
      haptic('error');
      return;
    }
    if (!receipt || !value || !category) {
      const missing = missingFields({ category, receipt, value });
      setProblem(`Add ${missing.map((field) => MISSING_WORDS[field]).join(', ')}.`);
      // The first field at fault shakes, with the error haptic, as the message drops in.
      shakes[missing[0] ?? 'receipt']();
      return;
    }
    setLeaving(true);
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

  return (
    <Screen tabBar={false}>
      {trips.length > 0 ? (
        <ChipRow label="Trip" showLabel>
          {trips.map((candidate) => (
            <Chip
              key={candidate.id}
              label={`${candidate.jobCode} · ${candidate.clientName}`}
              onPress={() => setTripId(candidate.id)}
              selected={candidate.id === tripId}
            />
          ))}
        </ChipRow>
      ) : (
        <Surface>
          <QuietState text="No trips yet, so there is no trip to file an expense against." />
        </Surface>
      )}
      <ReceiptField onChoose={() => void choosePhoto()} onTake={() => void takePhoto()} receipt={receipt} style={receiptShake.style} />
      <Animated.View style={amountShake.style}>
        <TextField inputMode="decimal" keyboardType="decimal-pad" label="Amount" onChangeText={setAmount} placeholder="0.00" value={amount} />
      </Animated.View>
      <ChipRow label="Currency" showLabel>
        {EXPENSE_CURRENCIES.map((code) => (
          <Chip key={code} label={code} onPress={() => setCurrency(code)} selected={currency === code} />
        ))}
      </ChipRow>
      <Animated.View style={categoryShake.style}>
        <ChipRow label="Category" showLabel>
          {EXPENSE_CATEGORIES.map((head) => (
            <Chip key={head} label={head} onPress={() => setCategory(head)} selected={category === head} />
          ))}
        </ChipRow>
      </Animated.View>
      <DateField label="Date" onChange={setExpenseDate} today={today} value={expenseDate} />
      <TextField label="What it was for" onChangeText={setParticulars} placeholder="For example: Airport taxi for Bus 2" value={particulars} />
      {problem ? (
        <Animated.View entering={reduced ? PROBLEM_IN_REDUCED : PROBLEM_IN}>
          <ProblemBanner text={problem} />
        </Animated.View>
      ) : null}
      <View style={styles.save}>
        <HoldButton
          accessibilityHint="Saves the expense on this phone and sends it for approval"
          busy={leaving}
          hold={complete}
          holdLabel="Hold to save"
          label="Save expense"
          onCommit={save}
          testID="save-expense"
        />
        <Text style={styles.centred} tone="muted" variant="secondary">
          Saved on this phone first. It is sent for approval as soon as you are online, and the photo is kept until it is.
        </Text>
      </View>
      <ReceiptCrop image={picked} onCancel={cancelCrop} onDone={keep} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  centred: { textAlign: 'center' },
  save: { gap: space.md },
});
