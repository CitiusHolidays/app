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
import { router, Stack, usePreventRemove } from 'expo-router';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Alert, Platform, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, ReduceMotion } from 'react-native-reanimated';

import { FieldError } from '@/components/field-error';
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
import { useBringIntoView } from '@/lib/use-bring-into-view';
import { useToast } from '@/lib/toast';

/** What is wrong with the form drops in 8 pt as it fades (F2); reduced motion: it only fades. */
const PROBLEM_IN = FadeInDown.duration(motion.contentInsert).easing(EASE_OUT).withInitialValues({ transform: [{ translateY: -motion.distance.base }] });
const PROBLEM_IN_REDUCED = FadeIn.duration(motion.quick).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);

type Field = 'receipt' | 'amount' | 'category';
const MISSING_WORDS: Record<Field, string> = { amount: 'an amount', category: 'a category', receipt: 'a receipt photo' };
const FIELD_ERRORS: Record<Field, string> = { amount: 'Add an amount.', category: 'Choose a category.', receipt: 'Add a receipt photo.' };

/** "a, b and c": the missing items as a list, with no comma before the last. */
function listed(items: string[]): string {
  if (items.length < 2) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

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
  // The last save refused for missing fields: from then on each missing field is marked until filled.
  const [refusal, setRefusal] = useState<{ first: Field; id: number } | null>(null);
  const { cancelCrop, choosePhoto, confirmOnPhone, discard, keep, picked, receipt, takePhoto } = useReceipt({ id: itemId, onProblem: setProblem });
  const [leaving, setLeaving] = useState(false);
  const reduced = useReducedMotion();
  const receiptShake = useShake();
  const amountShake = useShake();
  const categoryShake = useShake();
  const { bringIntoView, scrollRef } = useBringIntoView();
  const receiptRef = useRef<ComponentRef<typeof View>>(null);
  const amountRef = useRef<ComponentRef<typeof View>>(null);
  const categoryRef = useRef<ComponentRef<typeof View>>(null);
  const receiptErrorRef = useRef<ComponentRef<typeof View>>(null);
  const amountErrorRef = useRef<ComponentRef<typeof View>>(null);
  const categoryErrorRef = useRef<ComponentRef<typeof View>>(null);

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
  const missing = missingFields({ category, receipt, value });
  const marked = new Set(refusal ? missing : []);
  const missingProblem = marked.size > 0 ? `Add ${listed(missing.map((field) => MISSING_WORDS[field]))}.` : null;
  const { shake: shakeReceipt } = receiptShake;
  const { shake: shakeAmount } = amountShake;
  const { shake: shakeCategory } = categoryShake;

  // After a refused save is drawn: the first field at fault comes into view and shakes, and a screen
  // reader moves to its sentence (which says what to do) once the scroll has settled. Once per
  // refusal: a later change of the motion setting or the insets must not replay it.
  const handledRefusal = useRef(0);
  const focusTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    if (!refusal || refusal.id === handledRefusal.current) return;
    handledRefusal.current = refusal.id;
    const field = {
      amount: { errorRef: amountErrorRef, ref: amountRef, shake: shakeAmount },
      category: { errorRef: categoryErrorRef, ref: categoryRef, shake: shakeCategory },
      receipt: { errorRef: receiptErrorRef, ref: receiptRef, shake: shakeReceipt },
    }[refusal.first];
    bringIntoView(field.ref.current, (wait) => {
      field.shake({ delay: wait, haptic: false });
      clearTimeout(focusTimer.current);
      focusTimer.current = setTimeout(() => {
        const target = field.errorRef.current;
        if (target) AccessibilityInfo.sendAccessibilityEvent(target, 'focus');
      }, wait);
    });
  }, [bringIntoView, refusal, shakeAmount, shakeCategory, shakeReceipt]);
  useEffect(() => () => clearTimeout(focusTimer.current), []);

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
      setRefusal((last) => ({ first: missing[0] ?? 'receipt', id: (last?.id ?? 0) + 1 }));
      return;
    }
    if (!confirmOnPhone()) {
      // Saved without it, the expense could never be sent: ask for the photo again instead.
      setProblem('The receipt photo is no longer on this phone. Take or choose it again.');
      haptic('error');
      bringIntoView(receiptRef.current, (wait) => receiptShake.shake({ delay: wait, haptic: false }));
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

  const shownProblem = problem ?? missingProblem;
  return (
    <Screen ref={scrollRef} tabBar={false}>
      {Platform.OS === 'ios' ? (
        <Stack.Toolbar placement="left">
          {/* Closing goes through the discard question when anything is entered. */}
          <Stack.Toolbar.Button onPress={() => router.back()}>Cancel</Stack.Toolbar.Button>
        </Stack.Toolbar>
      ) : null}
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
      <View ref={receiptRef} style={styles.field}>
        <ReceiptField
          invalid={marked.has('receipt')}
          onChoose={() => void choosePhoto()}
          onTake={() => void takePhoto()}
          receipt={receipt}
          style={receiptShake.style}
        />
        {marked.has('receipt') ? <FieldError ref={receiptErrorRef} text={FIELD_ERRORS.receipt} /> : null}
      </View>
      <View ref={amountRef} style={styles.field}>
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
        {marked.has('amount') ? <FieldError ref={amountErrorRef} text={FIELD_ERRORS.amount} /> : null}
      </View>
      <ChipRow label="Currency" showLabel>
        {EXPENSE_CURRENCIES.map((code) => (
          <Chip key={code} label={code} onPress={() => setCurrency(code)} selected={currency === code} />
        ))}
      </ChipRow>
      <View ref={categoryRef} style={styles.field}>
        <Animated.View style={categoryShake.style}>
          <ChipRow label="Category" showLabel>
            {EXPENSE_CATEGORIES.map((head) => (
              <Chip key={head} label={head} onPress={() => setCategory(head)} selected={category === head} />
            ))}
          </ChipRow>
        </Animated.View>
        {marked.has('category') ? <FieldError ref={categoryErrorRef} text={FIELD_ERRORS.category} /> : null}
      </View>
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

const styles = StyleSheet.create({
  centred: { textAlign: 'center' },
  field: { gap: space.xs + 2 },
  save: { gap: space.md },
});
