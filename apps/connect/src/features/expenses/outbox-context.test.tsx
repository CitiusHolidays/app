import type { KeyValueStore } from '@citius/data';
import { act, render, screen, waitFor } from '@testing-library/react-native';
import { getFunctionName } from 'convex/server';
import { ConvexError } from 'convex/values';
import { useEffect } from 'react';
import { Text } from 'react-native';

import { AppStoreProvider, useAppStore } from '@/lib/app-store';
import { receiptServer, sha256 } from '@/test/receipt-server';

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
const mockQuery = jest.fn();
const mockConvex = { query: (...args: unknown[]) => mockQuery(...args), action: (...args: unknown[]) => mockAction(...args), mutation: (...args: unknown[]) => mockMutation(...args) };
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
const mockPostPart = jest.fn();
const mockToken = jest.fn();
const PHOTO = Uint8Array.of(1, 2, 3, 4, 5, 6, 7, 8, 9);
/** Null as in the web preview, where receipts only go whole; the tests about parts set it. */
const mockPhone = { parts: null as object | null };
jest.mock('@/lib/clients', () => ({ clients: { auth: { convex: { token: () => mockToken() } } } }));
jest.mock('./receipt-files', () => ({
  deleteReceipt: (...args: unknown[]) => mockDeleteReceipt(...args),
  get receiptParts() {
    return mockPhone.parts;
  },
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

const handles: { outbox: ReturnType<typeof useOutbox> | null; wipe: () => Promise<void> } = { outbox: null, wipe: async () => undefined };
function Probe() {
  const outbox = useOutbox();
  const { live } = useAppStore();
  useEffect(() => {
    handles.outbox = outbox;
    handles.wipe = () => live.wipe();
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
  // The expense's own row: a draft with its receipt.
  mockQuery.mockReset().mockResolvedValue({ approvalStatus: 'Pending', proofAttachment: { id: 'att_1' }, submittedForApprovalAt: null });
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
  mockPhone.parts = null;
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

  it('marks an expense done whose submit had arrived before the app was closed, without submitting it again', async () => {
    await mockStore.setJSON(outboxKey, [{ ...expense('ob_1'), expenseId: 'exp_ob_1', stage: 'attached', status: 'pending' }]);
    mockQuery.mockResolvedValue({ approvalStatus: 'Approved', proofAttachment: { id: 'att_1' }, submittedForApprovalAt: '2026-11-06T00:00:00.000Z' });
    await renderApp();
    expect(await screen.findByText('items:ob_1=done')).toBeOnTheScreen();
    expect(named(mockQuery)).toEqual([expect.stringMatching(/getExpenseListRow$/)]);
    expect(mockMutation).not.toHaveBeenCalled();
  });

  describe.each([
    ['its own receipt', {}],
    ['a receipt from the office that the person kept', { keeps: 'att_1' }],
  ])('with %s, looked at before its submit', (_receipt, kept) => {
    /** The look is on its way while `meanwhile` happens; how often the expense was submitted after it. */
    async function submitsAfter(meanwhile: (view: Awaited<ReturnType<typeof renderApp>>) => Promise<void>) {
      const row = { approvalStatus: 'Pending', proofAttachment: { id: 'att_1' }, submittedForApprovalAt: null };
      let answer: () => void = () => undefined;
      mockQuery.mockImplementation(() => new Promise((resolve) => (answer = () => resolve(row))));
      await mockStore.setJSON(outboxKey, [{ ...expense('ob_1'), expenseId: 'exp_1', stage: 'attached', status: 'pending', ...kept }]);
      const view = await renderApp();
      await waitFor(() => expect(mockQuery).toHaveBeenCalledTimes(1));
      await act(async () => meanwhile(view));
      await act(async () => answer());
      await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
      return named(mockMutation).filter((name) => name.includes('submitExpense')).length;
    }

    it('is submitted', async () => {
      expect(await submitsAfter(async () => undefined)).toBe(1);
    });

    it('is not submitted when a sign-out begins meanwhile', async () => {
      expect(await submitsAfter(async (view) => void (await view.unmount()))).toBe(0);
    });

    it('is not submitted when the phone was wiped meanwhile', async () => {
      expect(await submitsAfter(() => handles.wipe())).toBe(0);
    });
  });

  describe('when a sign-out begins while a request is out', () => {
    const STEPS = ['createExpense', 'generateUploadUrl', 'uploadReceipt', 'attachProof', 'submitExpenseForApproval'];
    /** Sends an expense and holds the answer to `step` back until the sign-out has begun. */
    async function signOutDuring(step: string) {
      const asked: string[] = [];
      let answer: () => void = () => undefined;
      const reply = async (name: string, value: unknown) => {
        asked.push(name);
        if (name === step) await new Promise<void>((resolve) => (answer = resolve));
        return value;
      };
      const nameOf = (ref: Parameters<typeof getFunctionName>[0]) => STEPS.find((name) => getFunctionName(ref).endsWith(name)) ?? getFunctionName(ref);
      mockMutation.mockImplementation((ref) => reply(nameOf(ref), { id: 'exp_1' }));
      mockAction.mockImplementation((ref) => reply(nameOf(ref), 'https://upload.example/1'));
      mockUploadReceipt.mockImplementation(() => reply('uploadReceipt', 'storage_1'));
      const view = await renderApp();
      await screen.findByText('items:none');
      await act(async () => handles.outbox?.enqueue(expense('ob_1')));
      await waitFor(() => expect(asked).toContain(step));
      await act(async () => void (await view.unmount()));
      await act(async () => answer());
      await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
      return asked;
    }

    it.each(STEPS)('makes no request after %s', async (step) => {
      expect(await signOutDuring(step)).toEqual(STEPS.slice(0, STEPS.indexOf(step) + 1));
    });

    it.each([
      ['asks for no further page', false],
      ['files nothing', true],
    ])('%s after a page of the search for an expense an earlier version may have filed', async (_what, isDone) => {
      let answer: () => void = () => undefined;
      mockQuery.mockImplementation(() => new Promise((resolve) => (answer = () => resolve({ continueCursor: 'next', isDone, page: [] }))));
      const { clientRef: _none, ...earlier } = { ...expense('ob_1'), createStartedAt: Date.now() };
      await mockStore.setJSON(outboxKey, [earlier]);
      const view = await renderApp();
      await waitFor(() => expect(mockQuery).toHaveBeenCalledTimes(1));
      await act(async () => void (await view.unmount()));
      await act(async () => answer());
      await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
      expect(mockQuery).toHaveBeenCalledTimes(1);
      expect(mockMutation).not.toHaveBeenCalled();
    });

    it('goes on from the last finished step when the sign-out does not go through', async () => {
      await signOutDuring('attachProof');
      expect((await mockStore.getJSON<OutboxItem[]>(outboxKey))?.[0]).toMatchObject({ stage: 'attached', status: 'pending' });
      await renderApp();
      expect(await screen.findByText('items:ob_1=done')).toBeOnTheScreen();
      expect(createdRefs()).toEqual(['ob_1']);
      expect(mockUploadReceipt).toHaveBeenCalledTimes(1);
    });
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

describe('a receipt that goes in parts', () => {
  const TOKEN = `h.${btoa(JSON.stringify({ sub: 'person-a' }))}.s`;
  let server: ReturnType<typeof receiptServer>;
  const receiptCalls = () => named(mockMutation).map((name) => name.split(':')[1]);

  beforeEach(async () => {
    server = receiptServer();
    server.now = Date.now();
    server.tokens.add(TOKEN);
    mockToken.mockReset().mockResolvedValue({ data: { token: TOKEN } });
    mockPostPart.mockReset().mockImplementation(async (part: Parameters<typeof server.postPart>[0]) => server.postPart(part));
    mockPhone.parts = { postPart: mockPostPart, readReceipt: async () => ({ bytes: PHOTO, sha256: sha256(PHOTO) }) };
    mockQuery.mockImplementation(async (_ref: unknown, { expenseId }: { expenseId: string }) => {
      const row = server.lookUp(expenseId);
      return row && { approvalStatus: row.approved ? 'Approved' : 'Pending', proofAttachment: row.receiptId && { id: row.receiptId }, submittedForApprovalAt: row.submitted ? '2026-11-06T00:00:00.000Z' : null };
    });
    mockMutation.mockImplementation(async (ref: Parameters<typeof getFunctionName>[0], args: never) => {
      const { expenseId, uploadId } = args as { expenseId: string; uploadId: string };
      switch (getFunctionName(ref).split(':')[1]) {
        case 'startProofUpload':
          return server.start(args);
        case 'finishProofUpload':
          return server.finish(uploadId);
        default:
          return server.submit(expenseId);
      }
    });
    // Its whole upload failed before the app was closed.
    const expenseId = server.createExpense('ob_1');
    await mockStore.setJSON(outboxKey, [{ ...expense('ob_1'), attempts: 1, expenseId, parts: { damaged: 0 }, stage: 'created', status: 'pending' }]);
  });

  it('is sent, attached and submitted, telling how much has arrived, with one token', async () => {
    let releaseLast: () => void = () => undefined;
    const last = new Promise<void>((resolve) => {
      releaseLast = resolve;
    });
    mockPostPart.mockImplementation(async (part: Parameters<typeof server.postPart>[0]) => {
      if (part.index === 2) await last;
      return server.postPart(part);
    });
    await renderApp();
    await waitFor(() => expect(handles.outbox?.arrived).toEqual({ id: 'ob_1', percent: 66 }));
    await act(async () => releaseLast());
    expect(await screen.findByText('items:ob_1=done')).toBeOnTheScreen();
    expect(receiptCalls()).toEqual(['startProofUpload', 'finishProofUpload', 'submitExpenseForApproval']);
    expect(mockPostPart.mock.calls.map(([part]) => [part.index, part.token, part.bytes.length])).toEqual([
      [0, TOKEN, 4],
      [1, TOKEN, 4],
      [2, TOKEN, 1],
    ]);
    expect(mockToken).toHaveBeenCalledTimes(1);
    expect(handles.outbox?.arrived).toBeNull();
    expect(mockUploadReceipt).not.toHaveBeenCalled();
    expect(mockDeleteReceipt).toHaveBeenCalledWith(expect.objectContaining({ fileName: 'ob_1.jpg' }));
  });

  it('lets an expense filed meanwhile pass between two parts, then goes on where it was', async () => {
    let releaseFirst: () => void = () => undefined;
    const first = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    mockPostPart.mockImplementationOnce(async (part: Parameters<typeof server.postPart>[0]) => {
      await first;
      return server.postPart(part);
    });
    const usual = mockMutation.getMockImplementation()!;
    mockMutation.mockImplementation(async (ref: Parameters<typeof getFunctionName>[0], args: never) =>
      getFunctionName(ref).endsWith('createExpense') ? { id: server.createExpense((args as { clientRef: string }).clientRef) } : usual(ref, args)
    );
    await renderApp();
    await waitFor(() => expect(mockPostPart).toHaveBeenCalledTimes(1));
    await act(async () => handles.outbox?.enqueue(expense('ob_2')));
    await act(async () => releaseFirst());
    expect(await screen.findByText('items:ob_1=done,ob_2=done')).toBeOnTheScreen();
    expect(receiptCalls()).toEqual(['startProofUpload', 'createExpense', 'submitExpenseForApproval', 'startProofUpload', 'finishProofUpload', 'submitExpenseForApproval']);
    expect(mockPostPart.mock.calls.map(([part]) => part.index)).toEqual([0, 1, 2]);
  });

  it('goes on at once after an expense whose own pause ended between two parts', async () => {
    const start = Date.now();
    const clock = jest.spyOn(Date, 'now').mockReturnValue(start);
    const expenseId = server.createExpense('ob_2');
    server.officeAttaches(expenseId);
    const waiting = { ...expense('ob_2'), attempts: 1, expenseId, nextAttemptAt: start + 60_000, stage: 'attached' };
    await mockStore.setJSON(outboxKey, [...(await mockStore.getJSON<OutboxItem[]>(outboxKey))!, waiting]);
    // Nothing is filed or tried again here, so no other run is asked for.
    mockPostPart.mockImplementationOnce(async (part: Parameters<typeof server.postPart>[0]) => {
      clock.mockReturnValue(start + 61_000);
      return server.postPart(part);
    });
    await renderApp();
    expect(await screen.findByText('items:ob_1=done,ob_2=done')).toBeOnTheScreen();
    expect(receiptCalls()).toEqual(['startProofUpload', 'submitExpenseForApproval', 'startProofUpload', 'finishProofUpload', 'submitExpenseForApproval']);
    expect(mockPostPart.mock.calls.map(([part]) => part.index)).toEqual([0, 1, 2]);
    clock.mockRestore();
  });

  it('does not step aside for an expense whose delete waits behind Undo', async () => {
    let releaseFirst: () => void = () => undefined;
    const first = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    mockPostPart.mockImplementationOnce(async (part: Parameters<typeof server.postPart>[0]) => {
      await first;
      return server.postPart(part);
    });
    await renderApp();
    await waitFor(() => expect(mockPostPart).toHaveBeenCalledTimes(1));
    await act(async () => {
      handles.outbox?.enqueue(expense('ob_2'));
      handles.outbox?.holdBack('ob_2');
    });
    await act(async () => releaseFirst());
    expect(await screen.findByText('items:ob_1=done,ob_2=pending')).toBeOnTheScreen();
    expect(receiptCalls()).toEqual(['startProofUpload', 'finishProofUpload', 'submitExpenseForApproval']);
  });

  it('no longer tells how much has arrived once the photo goes whole after all, and cannot be deleted then', async () => {
    await mockStore.setJSON(outboxKey, [{ ...expense('ob_1'), attempts: 1, expenseId: 'exp_1', parts: { damaged: 1 }, stage: 'created', status: 'pending' }]);
    // The joined photo is broken for the second time.
    mockPostPart.mockImplementation(async (part: Parameters<typeof server.postPart>[0]) => server.postPart({ ...part, bytes: part.bytes.map((byte) => byte ^ 1) }));
    let shown: unknown;
    mockUploadReceipt.mockImplementation(() => new Promise(() => undefined));
    await renderApp();
    await waitFor(() => expect(mockUploadReceipt).toHaveBeenCalledTimes(1));
    await act(async () => (shown = handles.outbox?.arrived));
    expect(shown).toBeNull();
    expect(handles.outbox?.sending).toBe('ob_1');
    expect(handles.outbox?.holdBack('ob_1')).toBe(false);
  });

  it('stops when its expense is deleted, and goes on where it was when that is undone', async () => {
    mockPostPart.mockImplementationOnce(async (part: Parameters<typeof server.postPart>[0]) => server.postPart(part)).mockImplementationOnce(() => new Promise(() => undefined));
    await renderApp();
    await waitFor(() => expect(mockPostPart).toHaveBeenCalledTimes(2));
    const signal: AbortSignal = mockPostPart.mock.calls[1]![0].signal;
    let held: boolean | undefined;
    await act(async () => (held = handles.outbox?.holdBack('ob_1')));
    expect(held).toBe(true);
    expect(signal.aborted).toBe(true);
    await waitFor(() => expect(handles.outbox?.sending).toBeNull());
    expect(mockPostPart).toHaveBeenCalledTimes(2);

    await act(async () => handles.outbox?.letGo('ob_1'));
    expect(await screen.findByText('items:ob_1=done')).toBeOnTheScreen();
    expect(mockPostPart.mock.calls.map(([part]) => part.index)).toEqual([0, 1, 1, 2]);
  });

  it('can be deleted for good even while an answer is still out, and is not written back when that comes', async () => {
    let answer: () => void = () => undefined;
    const slow = new Promise<void>((resolve) => {
      answer = resolve;
    });
    mockMutation.mockImplementationOnce(async (_ref: unknown, args: Parameters<typeof server.start>[0]) => {
      await slow;
      return server.start(args);
    });
    await renderApp();
    await waitFor(() => expect(receiptCalls()).toEqual(['startProofUpload']));
    await act(async () => void handles.outbox?.holdBack('ob_1'));
    await act(async () => handles.outbox?.discard('ob_1'));
    expect(await screen.findByText('items:none')).toBeOnTheScreen();
    expect(mockDeleteReceipt).toHaveBeenCalledTimes(1);
    await act(async () => answer());
    expect(await mockStore.getJSON(outboxKey)).toEqual([]);
    expect(mockPostPart).not.toHaveBeenCalled();
  });

  it('cannot be deleted once the server is asked to attach it', async () => {
    let finish: () => void = () => undefined;
    const joining = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const usual = mockMutation.getMockImplementation()!;
    mockMutation.mockImplementation(async (ref: Parameters<typeof getFunctionName>[0], args: never) => {
      if (getFunctionName(ref).endsWith('finishProofUpload')) await joining;
      return usual(ref, args);
    });
    await renderApp();
    await waitFor(() => expect(receiptCalls()).toContain('finishProofUpload'));
    expect(handles.outbox?.holdBack('ob_1')).toBe(false);
    await act(async () => finish());
    expect(await screen.findByText('items:ob_1=done')).toBeOnTheScreen();
  });

  it('sends nothing more and writes nothing once the phone was wiped', async () => {
    let arrive: () => void = () => undefined;
    const slow = new Promise<void>((resolve) => {
      arrive = resolve;
    });
    mockPostPart.mockImplementationOnce(async (part: Parameters<typeof server.postPart>[0]) => {
      await slow;
      return server.postPart(part);
    });
    await renderApp();
    await waitFor(() => expect(mockPostPart).toHaveBeenCalledTimes(1));
    await act(async () => handles.wipe());
    await act(async () => arrive());
    await waitFor(() => expect(handles.outbox?.sending).toBeNull());
    expect(mockPostPart).toHaveBeenCalledTimes(1);
    expect(receiptCalls()).toEqual(['startProofUpload']);
    expect(await mockStore.getJSON(outboxKey)).toBeNull();
  });

  it.each(['in parts', 'whole'] as const)('starts no next expense once a sign-out has closed the signed-in part, with one on its way %s', async (way) => {
    const first = (await mockStore.getJSON<OutboxItem[]>(outboxKey))![0]!;
    const { parts: _parts, ...untried } = first;
    await mockStore.setJSON(outboxKey, [way === 'whole' ? untried : first, { ...expense('ob_2'), ...(way === 'in parts' ? { parts: { damaged: 0 } } : null), expenseId: server.createExpense('ob_2'), stage: 'created', status: 'pending' }]);
    let arrive: () => void = () => undefined;
    const slow = new Promise<void>((resolve) => {
      arrive = resolve;
    });
    mockPostPart.mockImplementation(() => new Promise(() => undefined));
    mockUploadReceipt.mockImplementationOnce(async () => {
      await slow;
      return 'storage_1';
    });
    const view = await renderApp();
    await waitFor(() => expect(mockPostPart.mock.calls.length + mockUploadReceipt.mock.calls.length).toBe(1));
    // The gate goes to "loading" the moment a sign-out begins; the wipe comes up to 5 seconds later.
    await act(async () => view.unmount());
    await act(async () => arrive());
    await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(mockPostPart.mock.calls.length + mockUploadReceipt.mock.calls.length).toBe(1);
    expect((await mockStore.getJSON<OutboxItem[]>(outboxKey))?.[1]).toMatchObject({ id: 'ob_2', stage: 'created', status: 'pending' });
  });

  it('lets go of the part under way when the signed-in part of the app closes', async () => {
    mockPostPart.mockImplementation(() => new Promise(() => undefined));
    const view = await renderApp();
    await waitFor(() => expect(mockPostPart).toHaveBeenCalledTimes(1));
    await act(async () => view.unmount());
    expect(mockPostPart.mock.calls[0]![0].signal.aborted).toBe(true);
  });

  it.each([
    ['mine', 1],
    ['theirs', 0],
  ] as const)('asks about another receipt, and does as told (%s), then deletes the photo', async (choice, replaced) => {
    const theirs = server.officeAttaches('exp_1');
    await renderApp();
    expect(await screen.findByText('items:ob_1=needsAttention')).toBeOnTheScreen();
    expect((await mockStore.getJSON<OutboxItem[]>(outboxKey))?.[0]).toMatchObject({ otherReceipt: theirs, stage: 'created' });
    expect(mockDeleteReceipt).not.toHaveBeenCalled();
    expect(server.attached).toEqual([]);

    await act(async () => handles.outbox?.choose('ob_1', choice));
    expect(await screen.findByText('items:ob_1=done')).toBeOnTheScreen();
    expect(server.attached.filter(({ previous }) => previous?.id === theirs)).toHaveLength(replaced);
    expect(mockPostPart).toHaveBeenCalledTimes(replaced ? 3 : 0);
    expect(mockDeleteReceipt).toHaveBeenCalledTimes(1);
  });
});
