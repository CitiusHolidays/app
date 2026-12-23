import { act, fireEvent, screen, within } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';
import { AccessibilityInfo, Alert, type AlertButton, ScrollView } from 'react-native';
import { createGestureController, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';

import { motion } from '@citius/ui';

import NewExpense from '@/app/expense-new';
import { SCREEN_GAP } from '@/components/kit';
import { darkTheme, faintWords, lightColoursDrawn, renderWithTheme } from '@/test/render';

const tripA = { clientName: 'Client A', destination: 'Bali', id: 'jc_a', jobCode: 'JC-A', status: 'Confirmed', travelBatchCount: 1, travelEndDate: '2026-11-10', travelStartDate: '2026-11-04' };
const tripB = { ...tripA, clientName: 'Client B', id: 'jc_b', jobCode: 'JC-B' };
const mockTrips = { selected: tripA as typeof tripA | null, trips: [tripA, tripB] as (typeof tripA)[] };
const mockEnqueue = jest.fn();
const mockDeleteReceipt = jest.fn();
const mockKeepReceipt = jest.fn();
const mockOnPhone = { value: true };
const mockBack = jest.fn();
const mockAllowLeave = jest.fn();
/** What the screen last asked of usePreventRemove: whether to guard, and what to do when it does. */
const mockGuard: { onBlocked?: (event: { repeat: () => void }) => void; prevent: boolean } = { prevent: false };

/** Every shake the form starts: which field (hooks run receipt, amount, category) and how. */
const mockShakes: { field: string; options?: { delay?: number; haptic?: boolean } }[] = [];
const mockShakeFields = ['receipt', 'amount', 'category'];
let mockShakeCount = 0;
jest.mock('@citius/ui', () => {
  const actual = jest.requireActual('@citius/ui');
  const { useState } = jest.requireActual('react');
  return {
    ...actual,
    useShake: () => {
      const [field] = useState(() => mockShakeFields[mockShakeCount++ % 3]);
      const shake = actual.useShake();
      return {
        ...shake,
        shake: (options?: { delay?: number; haptic?: boolean }) => {
          mockShakes.push({ field, options });
          shake.shake(options);
        },
      };
    },
  };
});

jest.mock('@/features/trips/trips-context', () => ({ useTrips: () => mockTrips }));
jest.mock('@/features/expenses/outbox-context', () => ({ useOutbox: () => ({ enqueue: mockEnqueue }) }));
jest.mock('@/features/gate/session', () => ({
  useStaff: () => ({ name: 'Test Tour Manager', roles: ['Tour Manager'], staffId: 'staff_1' }),
  useStaffSession: () => ({ gate: { kind: 'staff', offline: false }, online: true }),
}));
jest.mock('@/features/expenses/receipt-files', () => ({
  deleteReceipt: (...args: unknown[]) => mockDeleteReceipt(...args),
  keepReceipt: async (...args: unknown[]) => {
    mockKeepReceipt(...args);
    return { fileName: 'receipt.jpg', mimeType: 'image/jpeg', size: 10, uri: 'file:///cache/receipts/r.jpg' };
  },
  receiptOnPhone: () => mockOnPhone.value,
}));
jest.mock('expo-image-picker', () => ({
  getPendingResultAsync: async () => null,
  launchImageLibraryAsync: async () => ({ assets: [{ height: 4000, uri: 'file:///picked.jpg', width: 3000 }], canceled: false }),
}));
jest.mock('expo-router', () => {
  const { Pressable, Text, View } = jest.requireActual('react-native');
  // The header toolbar draws its buttons in place, inside a view named for its placement.
  function Toolbar({ children, placement }: { children: React.ReactNode; placement: string }) {
    return <View testID={`toolbar-${placement}`}>{children}</View>;
  }
  Toolbar.Button = function ToolbarButton({ children, onPress }: { children: string; onPress: () => void }) {
    return (
      <Pressable accessibilityRole="button" onPress={onPress}>
        <Text>{children}</Text>
      </Pressable>
    );
  };
  return {
  Stack: { Toolbar },
  router: { back: () => mockBack() },
  usePreventRemove: (prevent: boolean, onBlocked: (event: { repeat: () => void }) => void) => {
    mockGuard.prevent = prevent;
    mockGuard.onBlocked = onBlocked;
    return mockAllowLeave;
  },
  };
});

/** Picks a photo and keeps it through the crop view, frame untouched. */
async function addReceipt() {
  await fireEvent.press(screen.getByRole('button', { name: 'Choose from library' }));
  await fireEvent.press(await screen.findByRole('button', { name: 'Use photo' }));
  await screen.findByLabelText('Receipt photo');
}

async function fillForm() {
  await addReceipt();
  await fireEvent.changeText(screen.getByLabelText('Amount'), '120');
  await fireEvent.press(screen.getByRole('radio', { name: 'Transport' }));
}

/** Saves as a screen reader does: the hold button's activate action commits at once. */
async function save() {
  await act(async () => fireEvent(screen.getByRole('button', { name: 'Hold to save expense' }), 'accessibilityAction', { nativeEvent: { actionName: 'activate' } }));
}

// Every mocked host view shares the native measuring methods. The scroll view fills the window
// under the header (top 100, 700 tall, content at the top); a field sits at window y `fieldY`,
// which is its place in the content less how far the form is scrolled.
const nativeMethods = jest.requireActual('@react-native/jest-preset/jest/MockNativeMethods').default as {
  measureInWindow: jest.Mock;
  measureLayout: jest.Mock;
};
const scrollMethods = ScrollView.prototype as unknown as { getInnerViewRef: jest.Mock; scrollTo: jest.Mock };
function placeField({ contentY, fieldY }: { contentY: number; fieldY: number }) {
  scrollMethods.getInnerViewRef.mockReturnValue({});
  nativeMethods.measureInWindow.mockImplementation(function (this: unknown, done: (x: number, y: number, width: number, height: number) => void) {
    if (this instanceof ScrollView) done(0, 100, 390, 700);
    else done(0, fieldY, 390, 200);
  });
  nativeMethods.measureLayout.mockImplementation((_relativeTo: unknown, done: (x: number, y: number, width: number, height: number) => void) => done(0, contentY, 390, 200));
}

function pressAlertButton(text: string) {
  const buttons = (jest.mocked(Alert.alert).mock.calls.at(-1)?.[2] ?? []) as AlertButton[];
  buttons.find((button) => button.text === text)?.onPress?.();
}

describe('new expense screen', () => {
  beforeEach(() => {
    jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    mockEnqueue.mockReset();
    mockDeleteReceipt.mockReset();
    mockKeepReceipt.mockReset();
    mockOnPhone.value = true;
    jest.mocked(Haptics.notificationAsync).mockClear();
    mockBack.mockReset();
    mockAllowLeave.mockReset();
    mockGuard.prevent = true;
    mockGuard.onBlocked = undefined;
    mockTrips.selected = tripA;
    mockTrips.trips = [tripA, tripB];
    mockShakes.length = 0;
    mockShakeCount = 0;
    scrollMethods.scrollTo.mockClear();
    nativeMethods.measureInWindow.mockReset();
    nativeMethods.measureLayout.mockReset();
  });

  it('starts on the trip shown on Today, as headcount does', async () => {
    await renderWithTheme(<NewExpense />);
    expect(screen.getByRole('radio', { name: 'JC-A · Client A' })).toBeChecked();
    await fillForm();
    await save();
    expect(mockEnqueue).toHaveBeenCalledWith(expect.objectContaining({ jobCardId: 'jc_a', staffId: 'staff_1' }));
  });

  it('files against another trip when the tour manager switches to it', async () => {
    await renderWithTheme(<NewExpense />);
    await fillForm();
    await fireEvent.press(screen.getByRole('radio', { name: 'JC-B · Client B' }));
    await save();
    expect(mockEnqueue).toHaveBeenCalledWith(expect.objectContaining({ jobCardId: 'jc_b' }));
  });

  it('closes without asking while nothing is entered', async () => {
    await renderWithTheme(<NewExpense />);
    expect(mockGuard.prevent).toBe(false);
  });

  it('asks before closing over entered details, and removes the kept receipt on discard', async () => {
    await renderWithTheme(<NewExpense />);
    await fillForm();
    expect(mockGuard.prevent).toBe(true);

    const repeat = jest.fn();
    mockGuard.onBlocked?.({ repeat });
    expect(Alert.alert).toHaveBeenCalledWith('Discard this expense?', expect.stringContaining('receipt photo'), expect.any(Array));
    pressAlertButton('Keep editing');
    expect(repeat).not.toHaveBeenCalled();
    expect(mockDeleteReceipt).not.toHaveBeenCalled();

    pressAlertButton('Discard');
    expect(mockDeleteReceipt).toHaveBeenCalledWith(expect.objectContaining({ uri: 'file:///cache/receipts/r.jpg' }));
    expect(repeat).toHaveBeenCalled();
  });

  it('saves on a full hold of the button, and not when it is let go early', async () => {
    await renderWithTheme(<NewExpense />);
    await fillForm();
    expect(screen.getByText('Hold to save')).toBeOnTheScreen();
    const finger = createGestureController(getByGestureTestId('save-expense-hold'));
    await act(async () => {
      finger.begin();
      finger.fail();
    });
    expect(mockEnqueue).not.toHaveBeenCalled();
    await act(async () => {
      finger.begin();
      finger.activate();
      finger.end();
    });
    expect(mockEnqueue).toHaveBeenCalledTimes(1);
    expect(Haptics.notificationAsync).toHaveBeenCalledWith('success');
  });

  it('says what is missing at once on a tap, and buzzes, while the form is not complete', async () => {
    await renderWithTheme(<NewExpense />);
    await fireEvent.changeText(screen.getByLabelText('Amount'), '120');
    await fireEvent.press(screen.getByRole('button', { name: 'Save expense' }));
    expect(screen.getByText('Add a receipt photo and a category.')).toBeOnTheScreen();
    expect(Haptics.notificationAsync).toHaveBeenCalledWith('error');
    expect(mockEnqueue).not.toHaveBeenCalled();
  });

  it('lists every missing field, with no comma before the last', async () => {
    await renderWithTheme(<NewExpense />);
    await fireEvent.press(screen.getByRole('button', { name: 'Save expense' }));
    expect(screen.getByText('Add a receipt photo, an amount and a category.')).toBeOnTheScreen();
  });

  it('scrolls a missing receipt back into view, then shakes it, buzzing once on the tap', async () => {
    // Scrolled down to the button: the receipt, 60pt into the content, is far above the screen.
    placeField({ contentY: 60, fieldY: -400 });
    await renderWithTheme(<NewExpense />);
    await fireEvent.changeText(screen.getByLabelText('Amount'), '120');
    await fireEvent.press(screen.getByRole('button', { name: 'Save expense' }));

    // It lands a screen gap under the top bar: the content offset is its place less that gap.
    expect(scrollMethods.scrollTo).toHaveBeenCalledWith({ animated: true, y: 60 - SCREEN_GAP });
    expect(mockShakes).toEqual([{ field: 'receipt', options: { delay: motion.scrollInto, haptic: false } }]);
    expect(Haptics.notificationAsync).toHaveBeenCalledTimes(1);
    expect(Haptics.notificationAsync).toHaveBeenCalledWith('error');
  });

  it('shakes a missing field at once, without scrolling, when it is already in view', async () => {
    placeField({ contentY: 300, fieldY: 300 });
    await renderWithTheme(<NewExpense />);
    await addReceipt();
    await fireEvent.changeText(screen.getByLabelText('Amount'), '120');
    await fireEvent.press(screen.getByRole('button', { name: 'Save expense' }));

    expect(screen.getByText('Add a category.')).toBeOnTheScreen();
    expect(scrollMethods.scrollTo).not.toHaveBeenCalled();
    expect(mockShakes).toEqual([{ field: 'category', options: { delay: 0, haptic: false } }]);
    expect(Haptics.notificationAsync).toHaveBeenCalledTimes(1);
  });

  it('names the hold button with the words on it, for voice control (WCAG 2.5.3)', async () => {
    await renderWithTheme(<NewExpense />);
    expect(screen.getByRole('button', { name: 'Save expense' })).toBeOnTheScreen();
    await fillForm();
    expect(screen.getByText('Hold to save')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Hold to save expense' })).toBeOnTheScreen();
  });

  it('marks each missing field where it is after a refused save, until it is filled', async () => {
    await renderWithTheme(<NewExpense />);
    expect(screen.queryByLabelText('Add an amount.')).not.toBeOnTheScreen();
    expect(screen.getByLabelText('Amount')).not.toHaveProp('accessibilityHint', expect.stringContaining('Invalid entry.'));

    await fireEvent.press(screen.getByRole('button', { name: 'Save expense' }));
    expect(screen.getByLabelText('Add a receipt photo.')).toBeOnTheScreen();
    expect(screen.getByLabelText('Add an amount.')).toBeOnTheScreen();
    expect(screen.getByLabelText('Choose a category.')).toBeOnTheScreen();
    expect(screen.getByLabelText('Amount')).toHaveProp('accessibilityHint', 'Invalid entry.');

    // Filling a field takes its mark away, and the summary by Save lists only what is left.
    await fireEvent.changeText(screen.getByLabelText('Amount'), '120');
    expect(screen.queryByLabelText('Add an amount.')).not.toBeOnTheScreen();
    expect(screen.getByLabelText('Amount')).not.toHaveProp('accessibilityHint', 'Invalid entry.');
    expect(screen.getByText('Add a receipt photo and a category.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('radio', { name: 'Transport' }));
    expect(screen.queryByLabelText('Choose a category.')).not.toBeOnTheScreen();
    // Only the receipt is left: marked under its field, and named by Save.
    expect(screen.getByLabelText('Add a receipt photo.')).toBeOnTheScreen();
    expect(screen.getAllByText('Add a receipt photo.')).toHaveLength(2);
  });

  it('moves a screen reader to the first missing field once it has scrolled into view', async () => {
    // The preset's AccessibilityInfo is already a mock: start this test's count from nothing.
    const focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(() => undefined);
    focus.mockClear();
    placeField({ contentY: 60, fieldY: -400 });
    await renderWithTheme(<NewExpense />);
    await fireEvent.changeText(screen.getByLabelText('Amount'), '120');
    await fireEvent.press(screen.getByRole('button', { name: 'Save expense' }));
    // Not while the form is still scrolling to it.
    expect(focus).not.toHaveBeenCalled();
    await act(() => new Promise((done) => setTimeout(done, motion.scrollInto + 20)));
    expect(focus).toHaveBeenCalledTimes(1);
    expect(focus).toHaveBeenCalledWith(expect.objectContaining({ props: expect.objectContaining({ accessibilityLabel: 'Add a receipt photo.' }) }), 'focus');
  });

  it('has Cancel in the header on iOS, which closes through the discard question', async () => {
    await renderWithTheme(<NewExpense />);
    const header = screen.getByTestId('toolbar-left');
    await fireEvent.press(within(header).getByRole('button', { name: 'Cancel' }));
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it('keeps the part of the photo the crop frame covers, or all of it when the frame is untouched', async () => {
    await renderWithTheme(<NewExpense />);
    await addReceipt();
    expect(mockKeepReceipt).toHaveBeenCalledWith(expect.objectContaining({ uri: 'file:///picked.jpg' }), expect.any(String), null);
  });

  it('keeps the receipt there was when the crop is cancelled', async () => {
    await renderWithTheme(<NewExpense />);
    await fireEvent.press(screen.getByRole('button', { name: 'Choose from library' }));
    // The crop view's Cancel, drawn after the header's.
    await fireEvent.press((await screen.findAllByRole('button', { name: 'Cancel' })).at(-1)!);
    expect(mockKeepReceipt).not.toHaveBeenCalled();
    expect(screen.queryByLabelText('Receipt photo')).not.toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Take receipt photo' })).toBeOnTheScreen();
  });

  it('closes straight after saving, keeping the receipt for the outbox', async () => {
    await renderWithTheme(<NewExpense />);
    await fillForm();
    await save();
    expect(mockAllowLeave).toHaveBeenCalled();
    expect(mockAllowLeave.mock.invocationCallOrder[0]).toBeLessThan(mockBack.mock.invocationCallOrder[0] ?? 0);
    expect(mockDeleteReceipt).not.toHaveBeenCalled();
  });

  it('does not save an expense whose receipt photo has gone from the phone, and asks for it again', async () => {
    await renderWithTheme(<NewExpense />);
    await fillForm();
    mockOnPhone.value = false;
    await save();
    expect(mockEnqueue).not.toHaveBeenCalled();
    expect(mockBack).not.toHaveBeenCalled();
    expect(screen.getByText('The receipt photo is no longer on this phone. Take or choose it again.')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Receipt photo')).not.toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Take receipt photo' })).toBeOnTheScreen();
    expect(Haptics.notificationAsync).toHaveBeenCalledWith('error');
  });

  it('draws from the dark tokens alone in the dark', async () => {
    await renderWithTheme(<NewExpense />, darkTheme);
    expect(lightColoursDrawn()).toEqual([]);
    expect(faintWords(darkTheme)).toEqual([]);
  });
});
