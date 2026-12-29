import type { ExpenseRow } from '@citius/backend';
import { staffThemes } from '@citius/ui';
import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { AccessibilityInfo, Alert, Dimensions, StyleSheet } from 'react-native';

import Expenses from '@/app/(app)/expenses';
import { ToastProvider } from '@/lib/toast';
import { layOut } from '@/test/lay-out';
import { darkTheme, faintWords, lightColoursDrawn, renderWithTheme, withTheme } from '@/test/render';

import { submittedItems } from './submitted-items';
import { createOutboxItem, type OutboxItem } from './outbox';
import { serverExpenses } from './server-expenses';

const tripA = { clientName: 'Client A', destination: 'Bali', id: 'jc_a', jobCode: 'JC-A', status: 'Confirmed', travelBatchCount: 1, travelEndDate: '2026-11-10', travelStartDate: '2026-11-04' };
const tripB = { ...tripA, clientName: 'Client B', id: 'jc_b', jobCode: 'JC-B' };
const mockTrips = { selected: tripA as typeof tripA | null, trips: [tripA, tripB] };
const mockOutbox = { arrived: null as { id: string; percent: number } | null, choose: jest.fn(), discard: jest.fn(), holdBack: jest.fn((_id: string) => true), items: [] as OutboxItem[], letGo: jest.fn(), retry: jest.fn(), sending: null as string | null };
const mockSession = { gate: { kind: 'staff', offline: false }, online: true };
let mockServer: { continueCursor: string; isDone: boolean; page: ExpenseRow[] } | undefined;

jest.mock('@/features/trips/trips-context', () => ({ useTrips: () => mockTrips }));
jest.mock('@/features/expenses/outbox-context', () => ({ useOutbox: () => mockOutbox }));
jest.mock('@/features/gate/session', () => ({ useStaffSession: () => mockSession }));
jest.mock('convex/react', () => ({ useQuery: (_ref: unknown, args: unknown) => (args === 'skip' ? undefined : mockServer) }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

function item(id: string, jobCardId: string, particulars: string) {
  return createOutboxItem({
    draft: { amount: 900, category: 'Transport', currency: 'INR', expenseDate: '2026-11-05', paidBy: 'TM', particulars },
    id,
    jobCardId,
    now: 0,
    receipt: { fileName: 'r.jpg', mimeType: 'image/jpeg', size: 1, uri: 'file:///r.jpg' },
    staffId: 'staff_1',
  });
}

function row(id: string, particulars: string): ExpenseRow {
  return {
    amount: 900,
    approvalStatus: 'Pending',
    category: 'Transport',
    createdAt: '2026-11-05T08:00:00.000Z',
    currency: 'INR',
    expenseDate: '2026-11-05',
    id,
    jobCardId: 'jc_a',
    jobCode: 'JC-A',
    managerReviewStatus: 'Pending',
    notes: '',
    particulars,
    proofAttachment: null,
    submittedForApprovalAt: '2026-11-05T08:00:00.000Z',
  };
}

/** The screen under the app's toast layer, as it runs in the app. */
async function renderWithToasts() {
  return renderWithTheme(
    <ToastProvider>
      <Expenses />
    </ToastProvider>
  );
}

describe('expenses screen', () => {
  beforeEach(() => {
    jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    mockOutbox.discard.mockReset();
    mockOutbox.holdBack.mockReset().mockReturnValue(true);
    mockOutbox.letGo.mockReset();
    mockOutbox.sending = null;
    mockOutbox.arrived = null;
    mockOutbox.choose.mockReset();
    mockOutbox.items = [];
    mockTrips.selected = tripA;
    mockTrips.trips = [tripA, tripB];
    mockSession.online = true;
    mockServer = { continueCursor: '', isDone: true, page: [] };
  });

  it('says there is no trip yet, not that the phone is offline, when no trip is assigned', async () => {
    mockTrips.selected = null;
    mockTrips.trips = [];
    await renderWithTheme(<Expenses />);
    expect(screen.getByText('No trips yet. Expenses show here once Operations assigns you a trip.')).toBeOnTheScreen();
    expect(screen.queryByText(/Connect to the internet/)).not.toBeOnTheScreen();
  });

  it('keeps a refused expense for another trip in view, marked with that trip', async () => {
    const refused: OutboxItem = { ...item('ob_b', 'jc_b', 'Ferry tickets'), expenseId: 'exp_b', problem: 'This trip is no longer assigned to you.', stage: 'created', status: 'needsAttention' };
    mockOutbox.items = [refused];
    await renderWithTheme(<Expenses />);
    expect(screen.getByText('Ferry tickets')).toBeOnTheScreen();
    expect(screen.getByText(/^JC-B · Transport/)).toBeOnTheScreen();
    expect(screen.getByText('This trip is no longer assigned to you.')).toBeOnTheScreen();
  });

  it('offers only Delete for an expense no further try can send, and says what the delete does', async () => {
    mockOutbox.items = [{ ...item('ob_a', 'jc_a', 'Tips'), expenseId: 'exp_a', final: true, problem: 'This expense is already approved, so its receipt can’t be changed.', stage: 'created', status: 'needsAttention' }];
    await renderWithToasts();
    expect(screen.getByText(/already approved/)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Delete' })));
    // Not that a draft stays on the portal: there is none.
    expect(screen.getByText('Removed from this phone.')).toBeOnTheScreen();
    expect(screen.queryByText(/draft/)).toBeNull();
  });

  it('lists a sent expense once, under Submitted, not again on the phone', async () => {
    mockOutbox.items = [{ ...item('ob_a', 'jc_a', 'Airport taxi'), expenseId: 'exp_a', stage: 'submitted', status: 'done' }];
    mockServer = { continueCursor: '', isDone: true, page: [row('exp_a', 'Airport taxi')] };
    await renderWithTheme(<Expenses />);
    expect(screen.getAllByText('Airport taxi')).toHaveLength(1);
    expect(screen.queryByText('On this phone')).not.toBeOnTheScreen();
    expect(screen.queryByLabelText('Sent')).not.toBeOnTheScreen();
  });

  describe('a receipt that goes in parts', () => {
    const inParts = (id: string, particulars: string) => ({ ...item(id, 'jc_a', particulars), expenseId: `exp_${id}`, parts: { damaged: 0 }, stage: 'created' as const });
    const question = (id: string, particulars: string): OutboxItem => ({ ...inParts(id, particulars), otherReceipt: 'att_1', problem: 'This expense already has another receipt.', status: 'needsAttention' });

    it('says how much has arrived, to the eye and to a screen reader, and can still be deleted', async () => {
      mockOutbox.items = [inParts('ob_a', 'Tips'), inParts('ob_b', 'Ferry')];
      mockOutbox.sending = 'ob_a';
      mockOutbox.arrived = { id: 'ob_a', percent: 40 };
      await renderWithToasts();
      expect(screen.getByText('Sending receipt, 40%', { includeHiddenElements: true })).toBeOnTheScreen();
      expect(screen.getByLabelText(/^₹900\.00, Tips, .*, Sending receipt, 40%$/)).toBeOnTheScreen();
      expect(screen.getAllByText(/^Sending/, { includeHiddenElements: true })).toHaveLength(2);
      await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Delete, Tips, ₹900.00' })));
      expect(mockOutbox.holdBack).toHaveBeenCalledWith('ob_a');
    });

    it('asks which receipt stays, with two buttons of 44 pt or more in place of Try again and Delete', async () => {
      mockOutbox.items = [question('ob_a', 'Tips')];
      await renderWithTheme(<Expenses />);
      expect(screen.getByText('This expense already has another receipt.')).toBeOnTheScreen();
      expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
      expect(screen.queryByRole('button', { name: /^Delete/ })).toBeNull();
      for (const name of ['Use my photo', 'Keep that one']) {
        const heights = screen
          .getByRole('button', { name })
          .queryAll(() => true, { includeSelf: true })
          .map((node) => StyleSheet.flatten(node.props.style)?.minHeight ?? 0);
        expect(Math.max(...heights)).toBeGreaterThanOrEqual(44);
      }
      await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Use my photo' })));
      await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Keep that one' })));
      expect(mockOutbox.choose.mock.calls).toEqual([
        ['ob_a', 'mine'],
        ['ob_a', 'theirs'],
      ]);
    });

    it('keeps its words, buttons and progress whole and in reach at the largest text on a narrow phone', async () => {
      const window = Dimensions.get('window');
      mockOutbox.items = [question('ob_a', 'Tips'), inParts('ob_b', 'Ferry')];
      mockOutbox.sending = 'ob_b';
      mockOutbox.arrived = { id: 'ob_b', percent: 100 };
      try {
        for (const fontScale of [1, 3.571]) {
          for (const width of [320, 402]) {
            await act(async () => Dimensions.set({ screen: { ...window, fontScale, width }, window: { ...window, fontScale, width } }));
            const view = await renderWithToasts();
            // The page keeps 20 pt at each side. The "!" of the state above is drawn in the phone's own font, so the two are laid out apart.
            const row = () => {
              let up = screen.getByLabelText(/Ferry.*Sending receipt, 100%$/);
              while (StyleSheet.flatten(up.props.style)?.flexDirection !== 'row') up = up.parent!;
              return up;
            };
            const laid = { fontScale, width: width - 40 };
            const placed = [...(await layOut(() => screen.getByText('This expense already has another receipt.').parent!, laid)), ...(await layOut(row, laid))];
            const buttons = placed.filter(({ element }) => element.props.accessibilityRole === 'button');
            expect(buttons.map(({ element }) => element.props.accessibilityLabel)).toEqual(['Use my photo', 'Keep that one', 'Delete, Ferry, ₹900.00']);
            for (const { box: [, , , high] } of buttons) expect(high).toBeGreaterThanOrEqual(44);
            for (const { box: [x, , wide] } of buttons.slice(0, 2)) {
              expect(x).toBeGreaterThanOrEqual(0);
              expect(x + wide).toBeLessThanOrEqual(width - 40);
            }
            const [mine, theirs] = buttons.map(({ box }) => box);
            expect(theirs![0] >= mine![0] + mine![2] || theirs![1] >= mine![1] + mine![3]).toBe(true);
            for (const words of ['This expense already has another receipt.', 'Sending receipt, 100%']) {
              const text = placed.find(({ element }) => element.type === 'Text' && element.props.children === words)!;
              expect(text.element.props.numberOfLines).toBeUndefined();
              expect(text.box[0] + text.box[2]).toBeLessThanOrEqual(width - 40);
            }
            await view.unmount();
          }
        }
      } finally {
        await act(async () => Dimensions.set({ screen: window, window }));
      }
    });

    it('is spoken once, when the question appears', async () => {
      const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
      mockOutbox.items = [inParts('ob_a', 'Tips')];
      const view = await renderWithTheme(<Expenses />);
      expect(announce).not.toHaveBeenCalled();
      mockOutbox.items = [question('ob_a', 'Tips')];
      await view.rerender(withTheme(<Expenses />));
      await view.rerender(withTheme(<Expenses />));
      expect(announce.mock.calls).toEqual([['This expense already has another receipt.']]);
      // Android speaks it through the live region instead.
      expect(screen.getByText('This expense already has another receipt.').props.accessibilityLiveRegion).toBe('polite');
      announce.mockRestore();
    });
  });

  describe('submitted rows (mockup A, #100 review)', () => {
    it('puts a caption each time the day changes, and ends each day with its last row', () => {
      const rows = [{ ...row('a', 'Dinner'), expenseDate: '2026-11-06' }, row('b', 'Taxi'), row('c', 'Tea')];
      expect(submittedItems(rows).map((entry) => (entry.kind === 'expense' ? `${entry.row.id}${entry.last ? '.' : ''}` : entry.kind === 'day' ? entry.day : entry.kind))).toEqual([
        'title',
        '2026-11-06',
        'a.',
        '2026-11-05',
        'b',
        'c.',
      ]);
    });

    it('lists the expenses under their days, two lines each: what it was, then where it is in approval (G3)', async () => {
      mockServer = {
        continueCursor: '',
        isDone: true,
        page: [
          { ...row('exp_1', 'Dinner'), expenseDate: '2026-11-06' },
          { ...row('exp_2', 'Airport taxi'), approvalStatus: 'Approved' },
          { ...row('exp_3', 'Tea break'), approvalStatus: 'Rejected' },
        ],
      };
      await renderWithTheme(<Expenses />);
      const days = screen.getAllByRole('header').map((header) => header.props.children?.props?.children ?? within(header).queryByText(/Nov/)?.props.children);
      expect(days.filter((day) => typeof day === 'string' && /Nov/.test(day))).toHaveLength(2);
      // No category or date line between the title and its status.
      expect(screen.queryByText('Transport · 5 Nov')).toBeNull();
      expect(screen.getByLabelText('₹900.00, Airport taxi, Transport, 5 Nov, Approved')).toBeOnTheScreen();
    });

    it('marks a rejected expense in danger, and names the trip under the title (F10)', async () => {
      mockServer = { continueCursor: '', isDone: true, page: [{ ...row('exp_3', 'Tea break'), approvalStatus: 'Rejected' }] };
      await renderWithTheme(<Expenses />);
      const word = within(screen.getByLabelText('Rejected')).getByText('Rejected');
      expect(StyleSheet.flatten(word.props.style).color).toBe(staffThemes.light.color.danger);
      expect(screen.getByText('Client A · JC-A')).toBeOnTheScreen();
    });
  });

  describe('deleting', () => {
    beforeEach(() => {
      jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'], now: 0 });
      jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(false);
    });
    afterEach(() => jest.useRealTimers());

    it('takes the row away at once and offers Undo, with no question asked', async () => {
      mockOutbox.items = [{ ...item('ob_a', 'jc_a', 'Hotel deposit'), expenseId: 'exp_a', problem: 'Refused.', stage: 'attached', status: 'needsAttention' }];
      await renderWithToasts();
      await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Delete' })));
      expect(Alert.alert).not.toHaveBeenCalled();
      expect(screen.queryByText('Hotel deposit')).not.toBeOnTheScreen();
      expect(screen.getByText('Expense deleted')).toBeOnTheScreen();
      // A draft already on the server stays on the portal, and the toast says so.
      expect(screen.getByText(/draft stays on the Citius portal/)).toBeOnTheScreen();
      expect(mockOutbox.discard).not.toHaveBeenCalled();
    });

    it('brings the expense back when Undo is pressed within 5 s, and never deletes it', async () => {
      mockOutbox.items = [{ ...item('ob_a', 'jc_a', 'Tips'), problem: 'Refused.', stage: 'queued', status: 'needsAttention' }];
      await renderWithToasts();
      await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Delete' })));
      expect(screen.getByText(/Nothing was sent/)).toBeOnTheScreen();
      await act(async () => jest.advanceTimersByTime(4900));
      await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Undo' })));
      expect(screen.getByText('Tips')).toBeOnTheScreen();
      await act(async () => jest.advanceTimersByTime(10_000));
      expect(mockOutbox.discard).not.toHaveBeenCalled();
    });

    it('offers Delete for an expense still waiting to send, holding it back from sending until the toast goes', async () => {
      // S1: an expense saved offline had no way off the phone before it sent.
      mockOutbox.items = [item('ob_a', 'jc_a', 'Tips')];
      await renderWithToasts();
      // The pill is drawn beside Delete; screen readers hear it in the row's own label.
      expect(screen.getByText('Saved on phone', { includeHiddenElements: true })).toBeOnTheScreen();
      expect(screen.getByLabelText(/^₹900\.00, Tips, .*Saved on phone$/)).toBeOnTheScreen();
      await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Delete, Tips, ₹900.00' })));
      expect(mockOutbox.holdBack).toHaveBeenCalledWith('ob_a');
      expect(screen.queryByText('Tips')).not.toBeOnTheScreen();
      expect(screen.getByText(/Nothing was sent/)).toBeOnTheScreen();
      await act(async () => jest.advanceTimersByTime(5200));
      expect(mockOutbox.discard).toHaveBeenCalledWith('ob_a');
      expect(mockOutbox.letGo).not.toHaveBeenCalled();
    });

    it('lets a held-back expense send again when its delete is undone', async () => {
      mockOutbox.items = [item('ob_a', 'jc_a', 'Tips')];
      await renderWithToasts();
      await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Delete, Tips, ₹900.00' })));
      await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Undo' })));
      expect(mockOutbox.letGo).toHaveBeenCalledWith('ob_a');
      expect(screen.getByText('Tips')).toBeOnTheScreen();
      await act(async () => jest.advanceTimersByTime(10_000));
      expect(mockOutbox.discard).not.toHaveBeenCalled();
    });

    it('offers no Delete for the expense being sent at this moment, and says it is sending', async () => {
      mockOutbox.items = [item('ob_a', 'jc_a', 'Tips')];
      mockOutbox.sending = 'ob_a';
      await renderWithToasts();
      expect(screen.getByText('Sending')).toBeOnTheScreen();
      expect(screen.queryByRole('button', { name: /^Delete/ })).not.toBeOnTheScreen();
    });

    it('offers no Delete for an expense already submitted for approval that the app had no time to mark sent', async () => {
      mockOutbox.items = [{ ...item('ob_a', 'jc_a', 'Tips'), expenseId: 'exp_a', stage: 'submitted', status: 'pending' }];
      await renderWithToasts();
      expect(screen.queryByRole('button', { name: /^Delete/ })).not.toBeOnTheScreen();
    });

    it('keeps the expense when its send started between the screen drawing and the tap', async () => {
      mockOutbox.items = [item('ob_a', 'jc_a', 'Tips')];
      mockOutbox.holdBack.mockReturnValue(false);
      await renderWithToasts();
      await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Delete, Tips, ₹900.00' })));
      expect(screen.getByText('Tips')).toBeOnTheScreen();
      expect(screen.getByText('Sending now')).toBeOnTheScreen();
      await act(async () => jest.advanceTimersByTime(10_000));
      expect(mockOutbox.discard).not.toHaveBeenCalled();
    });

    it('deletes it for good once the 5 s pass without Undo and the toast has left', async () => {
      mockOutbox.items = [{ ...item('ob_a', 'jc_a', 'Tips'), problem: 'Refused.', stage: 'queued', status: 'needsAttention' }];
      await renderWithToasts();
      await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Delete' })));
      await act(async () => jest.advanceTimersByTime(5000));
      // The toast's 200 ms exit plays first; the delete lands after it.
      expect(mockOutbox.discard).not.toHaveBeenCalled();
      await act(async () => jest.advanceTimersByTime(200));
      expect(mockOutbox.discard).toHaveBeenCalledTimes(1);
      expect(mockOutbox.discard).toHaveBeenCalledWith('ob_a');
    });
  });

  it('draws no shadow or outer line in the room that holds the On this phone card, which would cut it at the sides', async () => {
    mockOutbox.items = [item('ob_a', 'jc_a', 'Tips')];
    await renderWithTheme(<Expenses />);
    const room = screen.getAllByTestId('notice-room', { includeHiddenElements: true }).find((candidate) => within(candidate).queryByText('On this phone'))!;
    const styles = room.queryAll(() => true).map((node) => StyleSheet.flatten(node.props.style) ?? {});
    expect(styles.filter((style) => style.boxShadow)).toEqual([]);
    const { edge } = staffThemes.light.color;
    expect(styles.filter((style) => style.borderColor === edge && style.borderLeftWidth === 1 && style.borderRightWidth === 1)).toHaveLength(1);
  });

  it('lets the On this phone section come and go in its own room, fading as one block, so the last delete does not drop it in one frame', async () => {
    mockOutbox.items = [{ ...item('ob_a', 'jc_a', 'Tips'), problem: 'Refused.', stage: 'queued', status: 'needsAttention' }];
    await renderWithToasts();
    const rooms = screen.getAllByTestId('notice-room', { includeHiddenElements: true });
    const room = rooms.find((candidate) => within(candidate).queryByText('On this phone'));
    expect(room).toBeDefined();
    // The block the room holds fades in and out as one (NOTICE_IN / NOTICE_OUT).
    const section = screen.getByText('On this phone').parent?.parent;
    expect(section?.props.entering).toBeDefined();
    expect(section?.props.exiting).toBeDefined();

    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'], now: 0 });
    jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(false);
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Delete' })));
    expect(screen.queryByText('On this phone')).not.toBeOnTheScreen();
    // The room stays, empty, to close the gap as the section fades.
    expect(screen.getAllByTestId('notice-room', { includeHiddenElements: true })).toHaveLength(rooms.length);
    jest.useRealTimers();
  });

  it('holds the space of the loaded list while the server answers', async () => {
    mockServer = undefined;
    await renderWithTheme(<Expenses />);
    expect(screen.getAllByLabelText('Loading')).toHaveLength(2);
    expect(screen.queryByText(/Connect to the internet/)).not.toBeOnTheScreen();
  });
});

describe('the server list state', () => {
  const result = { isDone: false, page: [row('exp_1', '')] };

  it('names why the list cannot be shown, in order: no trip, offline, then loading', () => {
    expect(serverExpenses({ canQuery: true, hasTrip: false, result })).toEqual({ kind: 'noTrip' });
    expect(serverExpenses({ canQuery: false, hasTrip: true, result })).toEqual({ kind: 'offline' });
    expect(serverExpenses({ canQuery: true, hasTrip: true, result: undefined })).toEqual({ kind: 'loading' });
    expect(serverExpenses({ canQuery: true, hasTrip: true, result })).toEqual({ complete: false, kind: 'loaded', rows: result.page });
  });

  it('draws from the dark tokens alone in the dark', async () => {
    await renderWithTheme(<Expenses />, darkTheme);
    expect(lightColoursDrawn()).toEqual([]);
    expect(faintWords(darkTheme)).toEqual([]);
  });
});
