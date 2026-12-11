import type { KeyValueStore } from '@citius/data';
import { act, render, screen, waitFor } from '@testing-library/react-native';
import { getFunctionName } from 'convex/server';
import { ConvexError } from 'convex/values';
import { useEffect } from 'react';
import { Text } from 'react-native';

import { AppStoreProvider } from '@/lib/app-store';

import { createOutboxItem, type OutboxItem, outboxKey } from './outbox';
import { OutboxProvider, useOutbox } from './outbox-context';

let mockStore: KeyValueStore;
const mockMutation = jest.fn();
const mockAction = jest.fn();

let mockOpenFails = false;
jest.mock('@/lib/storage/device-store', () => ({
  openDeviceStore: async () => {
    if (mockOpenFails) throw new Error('database is locked');
    return mockStore;
  },
}));
jest.mock('@/features/gate/session', () => ({
  useStaffSession: () => ({ gate: { kind: 'staff', offline: false, staff: { name: 'T', roles: ['Tour Manager'], staffId: 'staff_1' } }, online: true }),
}));
const mockConvex = { action: (...args: unknown[]) => mockAction(...args), mutation: (...args: unknown[]) => mockMutation(...args) };
jest.mock('convex/react', () => ({ useConvex: () => mockConvex }));
/**
 * When set, the background run sends at once inside its effect instead of a moment later: a send
 * that starts in the same commit as the store finishing loading, whatever order the hooks are in.
 */
let mockSendAtOnce = false;
jest.mock('@/lib/use-background-run', () => {
  const actual = jest.requireActual<typeof import('@/lib/use-background-run')>('@/lib/use-background-run');
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    useBackgroundRun: (enabled: boolean, run: () => Promise<void>) => {
      useEffect(() => {
        if (mockSendAtOnce && enabled) void run();
      }, [enabled, run]);
      actual.useBackgroundRun(enabled && !mockSendAtOnce, run);
    },
  };
});
const mockDeleteReceipt = jest.fn();
const mockSettleReceipts = jest.fn();
const mockUploadReceipt = jest.fn();
jest.mock('./receipt-files', () => ({
  deleteReceipt: (...args: unknown[]) => mockDeleteReceipt(...args),
  settleReceipts: async (...args: unknown[]) => mockSettleReceipts(...args),
  uploadReceipt: async (...args: unknown[]) => mockUploadReceipt(...args),
}));

function expense(id: string) {
  return createOutboxItem({
    draft: { amount: 100, category: 'Transport', currency: 'THB', expenseDate: '2026-11-06', paidBy: 'T', particulars: `Taxi ${id}` },
    id,
    jobCardId: 'jc_1',
    now: Date.now(),
    receipt: { fileName: `${id}.jpg`, mimeType: 'image/jpeg', size: 2048, uri: `file:///receipts/${id}.jpg` },
    staffId: 'staff_1',
  });
}

const handles: { outbox: ReturnType<typeof useOutbox> | null } = { outbox: null };
function Probe() {
  const outbox = useOutbox();
  useEffect(() => {
    handles.outbox = outbox;
  });
  return <Text>{`items:${outbox.items.map((item) => `${item.id}=${item.status}`).join(',') || 'none'}`}</Text>;
}

async function renderApp() {
  return render(
    <AppStoreProvider fallback={null}>
      <OutboxProvider>
        <Probe />
      </OutboxProvider>
    </AppStoreProvider>
  );
}

const named = (mock: jest.Mock) => mock.mock.calls.map(([ref]) => getFunctionName(ref as Parameters<typeof getFunctionName>[0]));
const createdRefs = () =>
  mockMutation.mock.calls.filter(([ref]) => getFunctionName(ref as Parameters<typeof getFunctionName>[0]).endsWith('createExpense')).map(([, args]) => (args as { clientRef: string }).clientRef);

beforeEach(() => {
  // Stands in for the phone's encrypted store (the memory store says it is not).
  mockStore = { ...jest.requireActual<typeof import('@citius/data')>('@citius/data').createMemoryStore(), encrypted: true };
  mockOpenFails = false;
  mockSendAtOnce = false;
  mockMutation.mockReset();
  mockAction.mockReset();
  mockMutation.mockImplementation(async (ref: Parameters<typeof getFunctionName>[0], args: { clientRef?: string }) =>
    getFunctionName(ref).endsWith('createExpense') ? { id: `exp_${args.clientRef}` } : null
  );
  mockAction.mockImplementation(async (ref: Parameters<typeof getFunctionName>[0]) =>
    getFunctionName(ref).endsWith('generateExpenseUploadUrl') ? 'https://upload.example/1' : null
  );
  handles.outbox = null;
  mockDeleteReceipt.mockReset();
  mockSettleReceipts.mockReset();
  mockUploadReceipt.mockReset();
  mockUploadReceipt.mockResolvedValue('storage_1');
});

describe('expense outbox provider', () => {
  it('sends an expense added while another is being sent as soon as that run ends', async () => {
    let releaseFirst: () => void = () => undefined;
    const firstCreate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    mockMutation.mockImplementationOnce(async () => {
      await firstCreate;
      return { id: 'exp_ob_1' };
    });
    await renderApp();
    await screen.findByText('items:none');
    await act(async () => handles.outbox?.enqueue(expense('ob_1')));
    await waitFor(() => expect(createdRefs()).toEqual(['ob_1']));

    // The tour manager files a second expense while the first is still on its way.
    await act(async () => handles.outbox?.enqueue(expense('ob_2')));
    expect(createdRefs()).toEqual(['ob_1']);
    await act(async () => releaseFirst());

    // No waiting for the 30-second timer, and the first expense is not filed again.
    expect(await screen.findByText('items:ob_1=done,ob_2=done')).toBeOnTheScreen();
    expect(createdRefs()).toEqual(['ob_1', 'ob_2']);
    expect(named(mockMutation).filter((name) => name.endsWith('submitExpenseForApproval'))).toHaveLength(2);
    expect((await mockStore.getJSON<OutboxItem[]>(outboxKey))?.map((item) => item.status)).toEqual(['done', 'done']);
  });

  it('sends a retried expense as soon as the run in progress ends', async () => {
    const refused = { ...expense('ob_1'), problem: 'No reporting manager is set for you.', status: 'needsAttention' as const };
    await mockStore.setJSON(outboxKey, [refused]);
    let releaseSecond: () => void = () => undefined;
    const secondCreate = new Promise<void>((resolve) => {
      releaseSecond = resolve;
    });
    mockMutation.mockImplementationOnce(async () => {
      await secondCreate;
      return { id: 'exp_ob_2' };
    });
    await renderApp();
    expect(await screen.findByText('items:ob_1=needsAttention')).toBeOnTheScreen();
    await act(async () => handles.outbox?.enqueue(expense('ob_2')));
    await waitFor(() => expect(createdRefs()).toEqual(['ob_2']));

    await act(async () => handles.outbox?.retry('ob_1'));
    await act(async () => releaseSecond());
    expect(await screen.findByText('items:ob_1=done,ob_2=done')).toBeOnTheScreen();
    expect(createdRefs()).toEqual(['ob_2', 'ob_1']);
  });

  it('keeps the photo when the submit after the attach fails, until a later run submits it', async () => {
    let submitFails = true;
    mockMutation.mockImplementation(async (ref: Parameters<typeof getFunctionName>[0], args: { clientRef?: string }) => {
      const name = getFunctionName(ref);
      if (name.endsWith('submitExpenseForApproval') && submitFails) throw new TypeError('Network request failed');
      return name.endsWith('createExpense') ? { id: `exp_${args.clientRef}` } : null;
    });
    await renderApp();
    await screen.findByText('items:none');
    const item = expense('ob_1');
    await act(async () => handles.outbox?.enqueue(item));
    await waitFor(async () => expect((await mockStore.getJSON<OutboxItem[]>(outboxKey))?.[0]).toMatchObject({ stage: 'attached', status: 'pending' }));
    // The server holds the photo on the draft, but the expense is not submitted: the phone keeps its copy.
    expect(mockDeleteReceipt).not.toHaveBeenCalled();

    // A run before its backoff is up leaves it waiting, photo kept.
    submitFails = false;
    await act(async () => handles.outbox?.enqueue(expense('ob_2')));
    expect(await screen.findByText('items:ob_1=pending,ob_2=done')).toBeOnTheScreen();
    expect(mockDeleteReceipt).toHaveBeenCalledWith(expense('ob_2').receipt);
    expect(mockDeleteReceipt).not.toHaveBeenCalledWith(item.receipt);

    // The run after its backoff is up submits it with the photo the server already holds (no second
    // draft, no second upload), and only then is the copy deleted.
    const created = createdRefs();
    const uploads = mockUploadReceipt.mock.calls.length;
    const later = Date.now() + 60_000;
    const clock = jest.spyOn(Date, 'now').mockReturnValue(later);
    try {
      await act(async () => handles.outbox?.enqueue(expense('ob_3')));
      expect(await screen.findByText('items:ob_1=done,ob_2=done,ob_3=done')).toBeOnTheScreen();
    } finally {
      clock.mockRestore();
    }
    expect(createdRefs()).toEqual([...created, 'ob_3']);
    expect(mockUploadReceipt).toHaveBeenCalledTimes(uploads + 1);
    expect(mockDeleteReceipt).toHaveBeenCalledWith(item.receipt);
  });

  it('keeps the photo of an expense whose submit was refused, and a retry submits it without uploading it again', async () => {
    let refuseSubmit = true;
    mockMutation.mockImplementation(async (ref: Parameters<typeof getFunctionName>[0], args: { clientRef?: string }) => {
      const name = getFunctionName(ref);
      if (name.endsWith('submitExpenseForApproval') && refuseSubmit) throw new ConvexError('No reporting manager is set for you.');
      return name.endsWith('createExpense') ? { id: `exp_${args.clientRef}` } : null;
    });
    await renderApp();
    await screen.findByText('items:none');
    const item = expense('ob_1');
    await act(async () => handles.outbox?.enqueue(item));
    expect(await screen.findByText('items:ob_1=needsAttention')).toBeOnTheScreen();
    expect((await mockStore.getJSON<OutboxItem[]>(outboxKey))?.[0]).toMatchObject({ stage: 'attached', status: 'needsAttention' });
    expect(mockDeleteReceipt).not.toHaveBeenCalled();
    expect(mockUploadReceipt).toHaveBeenCalledTimes(1);

    refuseSubmit = false;
    await act(async () => handles.outbox?.retry('ob_1'));
    expect(await screen.findByText('items:ob_1=done')).toBeOnTheScreen();
    // The retry only submits: the photo it attached before is the one on the expense.
    expect(mockUploadReceipt).toHaveBeenCalledTimes(1);
    expect(named(mockAction).filter((name) => name.endsWith('attachProof'))).toHaveLength(1);
    expect(mockDeleteReceipt).toHaveBeenCalledWith(item.receipt);
  });

  it('submits an expense the app was closed on between the attach and the submit, and only then deletes its photo', async () => {
    const attached = { ...expense('ob_1'), expenseId: 'exp_ob_1', stage: 'attached' as const, status: 'pending' as const };
    await mockStore.setJSON(outboxKey, [attached]);
    await renderApp();
    expect(await screen.findByText('items:ob_1=done')).toBeOnTheScreen();
    expect(mockSettleReceipts.mock.calls[0]?.[0]).toEqual([attached.receipt]);
    expect(mockUploadReceipt).not.toHaveBeenCalled();
    expect(named(mockMutation)).toEqual([expect.stringMatching(/submitExpenseForApproval$/)]);
    expect(mockDeleteReceipt).toHaveBeenCalledWith(attached.receipt);
  });

  it('keeps the photo while the upload has not reached the server', async () => {
    mockUploadReceipt.mockRejectedValue(new TypeError('Network request failed'));
    await renderApp();
    await screen.findByText('items:none');
    await act(async () => handles.outbox?.enqueue(expense('ob_1')));
    await waitFor(() => expect(mockUploadReceipt).toHaveBeenCalled());
    const [saved] = (await mockStore.getJSON<OutboxItem[]>(outboxKey)) ?? [];
    expect(saved).toMatchObject({ stage: 'created', status: 'pending' });
    expect(mockDeleteReceipt).not.toHaveBeenCalled();
  });

  it('deletes the photo with an expense deleted from the phone', async () => {
    const refused = { ...expense('ob_1'), problem: 'No reporting manager is set for you.', status: 'needsAttention' as const };
    await mockStore.setJSON(outboxKey, [refused]);
    await renderApp();
    expect(await screen.findByText('items:ob_1=needsAttention')).toBeOnTheScreen();
    await act(async () => handles.outbox?.discard('ob_1'));
    expect(await screen.findByText('items:none')).toBeOnTheScreen();
    expect(mockDeleteReceipt).toHaveBeenCalledWith(refused.receipt);
  });

  it('settles the receipts once at start-up with the photos the saved expenses still wait for, before sending', async () => {
    const waiting = expense('ob_1');
    const attached = { ...expense('ob_2'), expenseId: 'exp_ob_2', stage: 'attached' as const, status: 'pending' as const };
    await mockStore.setJSON(outboxKey, [waiting, attached]);
    let finishSettling: () => void = () => undefined;
    mockSettleReceipts.mockReturnValue(
      new Promise<void>((resolve) => {
        finishSettling = resolve;
      })
    );
    await renderApp();
    await screen.findByText('items:ob_1=pending,ob_2=pending');
    expect(mockSettleReceipts).toHaveBeenCalledTimes(1);
    // The attached expense is not submitted yet, so its photo is still waited for.
    expect(mockSettleReceipts.mock.calls[0]?.[0]).toEqual([waiting.receipt, attached.receipt]);
    // A receipt being moved is not sent until it has landed.
    expect(createdRefs()).toEqual([]);
    await act(async () => finishSettling());
    await waitFor(() => expect(createdRefs()).toEqual(['ob_1']));
    expect(mockSettleReceipts).toHaveBeenCalledTimes(1);
  });

  it('waits for the receipts to settle even when a send starts in the same moment the queue is read', async () => {
    mockSendAtOnce = true;
    const waiting = expense('ob_1');
    await mockStore.setJSON(outboxKey, [waiting]);
    let finishSettling: () => void = () => undefined;
    mockSettleReceipts.mockReturnValue(
      new Promise<void>((resolve) => {
        finishSettling = resolve;
      })
    );
    await renderApp();
    await screen.findByText('items:ob_1=pending');
    expect(mockSettleReceipts).toHaveBeenCalledTimes(1);
    expect(mockSettleReceipts.mock.calls[0]?.[0]).toEqual([waiting.receipt]);
    // The send asked for the settle itself rather than finding none started yet.
    expect(createdRefs()).toEqual([]);
    expect(mockUploadReceipt).not.toHaveBeenCalled();
    await act(async () => finishSettling());
    await waitFor(() => expect(createdRefs()).toEqual(['ob_1']));
    expect(mockSettleReceipts).toHaveBeenCalledTimes(1);
  });

  it('leaves every photo alone when the store would not open this time and fell back to memory', async () => {
    // The saved queue is on the disk, unread: the empty queue in memory says nothing about it.
    mockOpenFails = true;
    await renderApp();
    await screen.findByText('items:none');
    await act(async () => undefined);
    expect(mockSettleReceipts).not.toHaveBeenCalled();
    expect(mockDeleteReceipt).not.toHaveBeenCalled();
  });

  it('will not hold back or delete the expense being sent, and holds back one waiting until it is let go', async () => {
    let releaseFirst: () => void = () => undefined;
    const firstCreate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    mockMutation.mockImplementationOnce(async () => {
      await firstCreate;
      return { id: 'exp_ob_1' };
    });
    await renderApp();
    await screen.findByText('items:none');
    await act(async () => handles.outbox?.enqueue(expense('ob_1')));
    await waitFor(() => expect(handles.outbox?.sending).toBe('ob_1'));

    // Mid-send: no hold, and a delete is refused, photo and all.
    expect(handles.outbox?.holdBack('ob_1')).toBe(false);
    await act(async () => handles.outbox?.discard('ob_1'));
    expect(mockDeleteReceipt).not.toHaveBeenCalled();

    // A second expense held back (its 5-second Undo) is skipped by the run that is going.
    await act(async () => handles.outbox?.enqueue(expense('ob_2')));
    expect(handles.outbox?.holdBack('ob_2')).toBe(true);
    await act(async () => releaseFirst());
    expect(await screen.findByText('items:ob_1=done,ob_2=pending')).toBeOnTheScreen();
    expect(handles.outbox?.sending).toBeNull();
    expect(createdRefs()).toEqual(['ob_1']);

    // Undo: let go, it sends at once.
    await act(async () => handles.outbox?.letGo('ob_2'));
    expect(await screen.findByText('items:ob_1=done,ob_2=done')).toBeOnTheScreen();
    expect(createdRefs()).toEqual(['ob_1', 'ob_2']);
  });

  it('deletes a held-back expense for good, photo and all, and never sends it', async () => {
    await mockStore.setJSON(outboxKey, [{ ...expense('ob_1'), nextAttemptAt: Date.now() + 60_000 }]);
    await renderApp();
    expect(await screen.findByText('items:ob_1=pending')).toBeOnTheScreen();
    expect(handles.outbox?.holdBack('ob_1')).toBe(true);
    await act(async () => handles.outbox?.discard('ob_1'));
    expect(await screen.findByText('items:none')).toBeOnTheScreen();
    expect(mockDeleteReceipt).toHaveBeenCalledTimes(1);
    expect(createdRefs()).toEqual([]);
  });
});
