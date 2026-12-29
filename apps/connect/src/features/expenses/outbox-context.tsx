import { staffApi } from '@citius/backend';
import { useSerialRun } from '@citius/data';
import { useConvex } from 'convex/react';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';

import { canReachServer } from '@/features/gate/reach';
import { useStaffSession } from '@/features/gate/session';
import { collectPages } from '@/features/trips/trips';
import { useAppStore, useStoredValue } from '@/lib/app-store';
import { clients } from '@/lib/clients';
import { logEvent } from '@/lib/safe-log';
import { useBackgroundRun } from '@/lib/use-background-run';

import { chooseReceipt, drainOutbox, mayPass, needsReceipt, type OutboxDeps, type OutboxItem, outboxKey, othersOpen, readOutbox, type ReceiptChoice, retryNow } from './outbox';
import { personToken } from './person-token';
import { deleteReceipt, receiptParts, settleReceipts, uploadReceipt } from './receipt-files';
import { SendStopped } from './receipt-parts';

interface OutboxValue {
  /** The receipt going in parts now, and how much of it the server has. */
  arrived: { id: string; percent: number } | null;
  /** The person's answer for an expense that already has another receipt on the server. */
  choose: (id: string, choice: ReceiptChoice) => void;
  discard: (id: string) => void;
  enqueue: (item: OutboxItem) => void;
  /**
   * Keeps an expense from being sent while its delete waits behind Undo. One whose receipt is going
   * in parts, which can take many minutes, stops there. False when it is being sent in any other
   * way at this moment: it may already be on the server, so it cannot be deleted from here now.
   */
  holdBack: (id: string) => boolean;
  items: OutboxItem[];
  /** Undo of a delete: the expense held back by `holdBack` may be sent again. */
  letGo: (id: string) => void;
  retry: (id: string) => void;
  /** The expense being sent at this moment, if any. */
  sending: string | null;
}

/** A new Convex token from the sign-in on this phone, null when there is none to be had. */
async function askForToken() {
  const answer = await clients?.auth.convex.token({ fetchOptions: { throw: false } });
  return answer?.data?.token ?? null;
}

/** The id of the receipt in an expense's row, null when it has none. */
function receiptIdOf(receipt: unknown) {
  return typeof receipt === 'object' && receipt !== null && 'id' in receipt && typeof receipt.id === 'string' ? receipt.id : null;
}

const OutboxContext = createContext<OutboxValue | null>(null);
/** How far back the duplicate check looks (pages of 100 of the trip's expenses). */
const REF_LOOKUP_PAGES = 5;
const KEEP_DONE_MS = 3 * 24 * 60 * 60 * 1000;

function replace(items: OutboxItem[], next: OutboxItem) {
  return items.map((item) => (item.id === next.id ? next : item));
}

export function OutboxProvider({ children }: { children: ReactNode }) {
  const convex = useConvex();
  const { gate, online } = useStaffSession('gate', 'online');
  const { live, persistent } = useAppStore();
  const canSend = canReachServer(gate, online);
  const staffId = gate.kind === 'staff' ? gate.staff.staffId : null;
  const [saved, setSaved, loaded] = useStoredValue<unknown>(outboxKey, []);
  // Checked as it comes off the disk: everything past this line works with typed items only.
  const items = readOutbox(saved);
  const setItems = useCallback(
    (update: (previous: OutboxItem[]) => OutboxItem[]) => setSaved((previous: unknown) => update(readOutbox(previous))),
    [setSaved]
  );
  /** The queue as it is now: the live store holds every change, including one made a moment ago. */
  const queued = useCallback(() => readOutbox(live.snapshot(outboxKey)?.value), [live]);
  // Expenses whose delete waits behind its Undo toast: no run sends them meanwhile.
  const heldBack = useRef(new Set<string>());
  // The expense a run is sending now: the ref is what `holdBack` checks, in the same tick as a tap;
  // the state is what the list shows ("Sending", no Delete).
  const inFlight = useRef<string | null>(null);
  const [sending, setSending] = useState<string | null>(null);
  const [arrived, setArrived] = useState<OutboxValue['arrived']>(null);
  // For the expense being sent: whether it may still be stopped (its receipt is going in parts), and
  // what stops it.
  const interruptible = useRef(false);
  const stop = useRef<AbortController | null>(null);
  // A sign-out closes this part of the app at once and wipes the phone a little later: from the
  // first moment on, no next expense is started and the one being sent makes no further request.
  const closed = useRef(false);
  useEffect(() => {
    closed.current = false;
    return () => {
      closed.current = true;
      stop.current?.abort();
    };
  }, []);
  /** The connection as it is now: a run that began with one may lose it on the way. */
  const reachable = useRef(canSend);
  useEffect(() => {
    reachable.current = canSend;
  }, [canSend]);

  // Once the saved queue is read: the receipts it waits for are moved out of the folders earlier
  // builds used, and photos nothing waits for go. Only from the real store: a store that fell back
  // to memory (it would not open this time) reads as an empty queue, and the photos the saved
  // expenses wait for would go with it. Started once, by whichever comes first: the start-up effect
  // below or a send, which waits for it, so nothing is sent while a receipt is being moved.
  const settled = useRef<Promise<void> | null>(null);
  const settle = useCallback(() => {
    if (!loaded || !persistent) return Promise.resolve();
    if (settled.current === null) {
      settled.current = settleReceipts(
        queued()
          .filter(needsReceipt)
          .map((item) => item.receipt),
        Date.now()
      ).catch((error: unknown) => logEvent('outbox.receipts-settle-failed', error));
    }
    return settled.current;
  }, [loaded, persistent, queued]);
  useEffect(() => {
    void settle();
  }, [settle]);

  const send = useCallback(async () => {
    if (!canSend || !loaded || !staffId) {
      return;
    }
    await settle();
    // Sign-out or a change of user wipes the store; this run must not write items back after it.
    const current = live.fence();
    const save = async (item: OutboxItem) => {
      if (!current()) {
        // Stops processItem before its next request: the item no longer exists on this phone.
        throw new Error('Outbox was cleared');
      }
      await setItems((previous) => replace(previous, item));
    };
    /**
     * Makes a request only while nobody is signing out: the person was told that this deletes the
     * expense. What the request before it reached is saved, for a sign-out that does not go through.
     */
    const unlessSignedOut =
      <Args extends unknown[], Answer>(request: (...args: Args) => Promise<Answer>) =>
      async (...args: Args) => {
        if (closed.current || !current()) throw new SendStopped('Signed out before the next request');
        return request(...args);
      };
    const deps: OutboxDeps = {
      attachProof: unlessSignedOut(async (args) => {
        await convex.action(staffApi.attachExpenseProof.ref, args);
      }),
      createExpense: unlessSignedOut(async (args) => (await convex.mutation(staffApi.createExpense.ref, args)).id),
      findExpenseByRef: async (jobCardId, ref) => {
        const { rows } = await collectPages(
          unlessSignedOut((cursor: string | null) => convex.query(staffApi.listExpenses.ref, { jobCardId, paginationOpts: { cursor, numItems: 100 } })),
          REF_LOOKUP_PAGES
        );
        return rows.find((row) => row.notes === ref)?.id ?? null;
      },
      generateUploadUrl: unlessSignedOut((expenseId) => convex.action(staffApi.generateExpenseUploadUrl.ref, { expenseId })),
      lookUp: unlessSignedOut(async (expenseId) => {
        const row = await convex.query(staffApi.getExpenseRow.ref, { expenseId });
        return row && { approved: row.approvalStatus === 'Approved', receiptId: receiptIdOf(row.proofAttachment), submitted: Boolean(row.submittedForApprovalAt) };
      }),
      now: () => Date.now(),
      parts: receiptParts
        ? {
            ...receiptParts,
            finish: (uploadId) => convex.mutation(staffApi.finishProofUpload.ref, { uploadId }),
            interruptible: (can) => {
              interruptible.current = can;
            },
            isCurrent: current,
            onArrived: (percent) => {
              const id = inFlight.current;
              if (id !== null) setArrived(percent === null ? null : { id, percent });
            },
            online: () => reachable.current,
            othersDue: () => mayPass(queued(), Date.now(), staffId).some((item) => !heldBack.current.has(item.id)),
            othersOpen: () => othersOpen(queued(), inFlight.current, staffId),
            start: (args) => convex.mutation(staffApi.startProofUpload.ref, args),
            stop: () => {
              if (stop.current === null) stop.current = new AbortController();
              return stop.current.signal;
            },
            token: personToken(askForToken),
          }
        : undefined,
      save,
      submitExpense: unlessSignedOut(async (expenseId) => {
        await convex.mutation(staffApi.submitExpense.ref, { expenseId });
      }),
      uploadReceipt: unlessSignedOut(uploadReceipt),
    };
    let again = true;
    while (again) {
      again = await drainOutbox({
        // Read at the moment of sending, not when the run began: an expense deleted, or held back for
        // a delete, since then is skipped.
        claim: (id) => {
          if (closed.current || heldBack.current.has(id)) return false;
          if (!queued().some((candidate) => candidate.id === id && candidate.status === 'pending')) return false;
          inFlight.current = id;
          stop.current = new AbortController();
          setSending(id);
          return true;
        },
        deps,
        isCurrent: current,
        items: queued(),
        onSettled: (result) => {
          // The expense is submitted: the phone's copy of its photo can go.
          if (!needsReceipt(result)) {
            deleteReceipt(result.receipt);
          }
          if (result.status === 'pending') {
            logEvent('outbox.retry-scheduled');
          }
        },
        release: () => {
          inFlight.current = null;
          setSending(null);
          setArrived(null);
        },
        staffId,
      });
    }
  }, [canSend, convex, live, loaded, queued, setItems, settle, staffId]);
  // One run at a time; an expense added or retried during a run gets one more run as soon as it ends.
  const run = useSerialRun(send, (error) => logEvent('outbox.run-failed', error));

  useBackgroundRun(canSend, run);

  const value: OutboxValue = {
    arrived,
    choose: (id, choice) => {
      setItems((previous) => previous.map((item) => (item.id === id ? chooseReceipt(item, choice, Date.now()) : item)));
      void Promise.resolve().then(run);
    },
    discard: (id) => {
      // Never the one being sent, unless `holdBack` stopped it: its photo may be uploading.
      if (inFlight.current === id && !heldBack.current.has(id)) return;
      const item = queued().find((candidate) => candidate.id === id);
      if (item) deleteReceipt(item.receipt);
      setItems((previous) => previous.filter((candidate) => candidate.id !== id));
      heldBack.current.delete(id);
    },
    enqueue: (item) => {
      setItems((previous) => [...previous.filter((old) => !(old.status === 'done' && Date.now() - old.updatedAt > KEEP_DONE_MS)), item]);
      void Promise.resolve().then(run);
    },
    holdBack: (id) => {
      if (inFlight.current === id) {
        if (!interruptible.current) return false;
        stop.current?.abort();
      }
      heldBack.current.add(id);
      return true;
    },
    items,
    letGo: (id) => {
      heldBack.current.delete(id);
      void Promise.resolve().then(run);
    },
    retry: (id) => {
      setItems((previous) => previous.map((item) => (item.id === id ? retryNow(item, Date.now()) : item)));
      void Promise.resolve().then(run);
    },
    sending,
  };
  return <OutboxContext.Provider value={value}>{children}</OutboxContext.Provider>;
}

export function useOutbox() {
  const value = useContext(OutboxContext);
  if (!value) {
    throw new Error('useOutbox needs OutboxProvider');
  }
  return value;
}
