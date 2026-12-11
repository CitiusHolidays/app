import { usePreventRemove } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';

/** Whether anything has been typed, chosen or photographed on the form. */
export function hasEntries({ amount, category, dateChanged, particulars, receipt }: { amount: string; category: unknown; dateChanged: boolean; particulars: string; receipt: unknown }) {
  return Boolean(receipt || amount.trim() || category || particulars.trim() || dateChanged);
}

/**
 * Anything typed or photographed is lost on close, so closing asks first (swipe down, back, or the
 * iOS Cancel). Discard runs `discard` (the receipt photo leaves the phone) and lets the close
 * through. `leave()` marks the form as leaving for good (it is being saved), and `allowLeave()`
 * lets the next close through without the question.
 */
export function useDiscardQuestion({ discard, entered, hasPhoto }: { discard: () => void; entered: boolean; hasPhoto: boolean }) {
  const [leaving, setLeaving] = useState(false);
  const allowLeave = usePreventRemove(entered && !leaving, ({ repeat }) => {
    const lost = hasPhoto ? 'What you entered and the receipt photo are removed from this phone.' : 'What you entered is not kept.';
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
  return { allowLeave, leave: () => setLeaving(true), leaving };
}
