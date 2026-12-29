import type { FinishedPartUpload, StartedPartUpload, StartProofUploadArgs } from '@citius/backend';
import { ConvexError } from 'convex/values';

const { createHash } = jest.requireActual<{ createHash: (name: string) => { update: (bytes: Uint8Array) => { digest: (format: 'hex') => string } } }>('node:crypto');

export const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

const DAY_MS = 24 * 60 * 60 * 1000;
const LIFE_MS = 3 * DAY_MS;

interface Receipt {
  digest: string;
  id: string;
}
interface Expense {
  approved: boolean;
  deleted: boolean;
  receipt: Receipt | null;
  submitted: boolean;
}
interface Upload {
  args: StartProofUploadArgs;
  expiresAt: number;
  finished: boolean;
  id: string;
  partBytes: number;
  parts: Map<number, Uint8Array>;
}

/** What the office's server did to an expense's receipt, for a test to judge. */
export interface Attached {
  expenseId: string;
  /** The receipt it took the place of. */
  previous: Receipt | null;
  way: 'parts' | 'whole';
}

/**
 * The website's receipt functions as a small model, built from the agreed contract (its answers,
 * their order and their words) and not from the app: `startProofUpload`, `POST /upload-part`,
 * `finishProofUpload`, and the whole upload beside them.
 */
export function receiptServer({ maxBytes = 8 * 1024 * 1024, maxOpen = 20, partBytes = 4 } = {}) {
  const expenses = new Map<string, Expense>();
  const uploads = new Map<string, Upload>();
  const stored = new Map<string, Uint8Array>();
  const refs = new Map<string, string>();
  const attached: Attached[] = [];
  let ids = 0;
  const id = (kind: string) => `${kind}_${(ids += 1)}`;
  const server = {
    attached,
    expenses,
    /** The time, moved by the test. */
    now: 1_000_000,
    /** Tokens the server takes, by the person they speak for. */
    tokens: new Set<string>(),
    uploads,

    attachProof(args: { expenseId: string; storageId: string }) {
      const expense = mutable(args.expenseId);
      const bytes = stored.get(args.storageId);
      if (!bytes) throw new ConvexError('Invalid file');
      put(args.expenseId, expense, sha256(bytes), 'whole');
    },
    createExpense(clientRef: string) {
      const known = refs.get(clientRef);
      if (known) return known;
      const expenseId = id('exp');
      refs.set(clientRef, expenseId);
      expenses.set(expenseId, { approved: false, deleted: false, receipt: null, submitted: false });
      return expenseId;
    },
    /** The office approves an expense, which it can only do with one that was submitted. */
    approve(expenseId: string) {
      Object.assign(expenses.get(expenseId)!, { approved: true, submitted: true });
    },
    deleteExpense(expenseId: string) {
      expenses.get(expenseId)!.deleted = true;
      for (const upload of uploads.values()) if (upload.args.expenseId === expenseId) uploads.delete(upload.id);
    },
    finish(uploadId: string): FinishedPartUpload {
      const upload = open(uploadId);
      if (upload.finished) return { state: 'finished' };
      const expense = mutable(upload.args.expenseId);
      const there = inTheWay(expense, upload.args);
      if (there) {
        if (there.state === 'finished') upload.finished = true;
        return there;
      }
      const missingParts = missing(upload);
      if (missingParts.length > 0) return { missingParts, state: 'incomplete' };
      const joined = Uint8Array.from([...upload.parts].sort(([a], [b]) => a - b).flatMap(([, bytes]) => [...bytes]));
      if (sha256(joined) !== upload.args.sha256) {
        uploads.delete(uploadId);
        return { state: 'damaged' };
      }
      put(upload.args.expenseId, expense, upload.args.sha256, 'parts');
      upload.finished = true;
      return { state: 'finished' };
    },
    generateUploadUrl(expenseId: string) {
      mutable(expenseId);
      return 'https://upload.example.test/1';
    },
    /** The office attaches a receipt of its own in the CRM. */
    officeAttaches(expenseId: string) {
      const receipt = { digest: id('office-digest'), id: id('att') };
      expenses.get(expenseId)!.receipt = receipt;
      return receipt.id;
    },
    /** The expense as its own list row tells it: `getExpenseListRow`. */
    lookUp(expenseId: string) {
      const expense = expenses.get(expenseId);
      if (!expense || expense.deleted) return null;
      return { approved: expense.approved, receiptId: expense.receipt?.id ?? null, submitted: expense.submitted };
    },
    postPart({ bytes, index, token, uploadId }: { bytes: Uint8Array; index: number; token: string; uploadId: string }) {
      const say = (status: number, answer: unknown) => ({ body: JSON.stringify(answer), status });
      if (!server.tokens.has(token)) return say(401, { error: 'UNAUTHORIZED' });
      let upload: Upload;
      try {
        upload = open(uploadId);
        mutable(upload.args.expenseId);
      } catch (error) {
        const words = (error as ConvexError<string>).data;
        return say(words === 'UPLOAD_NOT_FOUND' ? 404 : 403, { error: words });
      }
      const length = Math.min(upload.partBytes, upload.args.fileSize - index * upload.partBytes);
      if (length <= 0 || bytes.byteLength !== length) return say(400, { error: 'UPLOAD_PART_INVALID' });
      const kept = upload.parts.get(index);
      if (kept && sha256(kept) !== sha256(bytes)) return say(409, { error: 'UPLOAD_PART_CONFLICT' });
      if (!kept) upload.parts.set(index, bytes.slice());
      return say(200, { stored: true });
    },
    start(args: StartProofUploadArgs): StartedPartUpload {
      const expense = mutable(args.expenseId);
      const there = inTheWay(expense, args);
      if (there) return there;
      if (!/^[0-9a-f]{64}$/.test(args.sha256)) throw new ConvexError('UPLOAD_PART_INVALID');
      if (args.fileSize > maxBytes) throw new ConvexError('UPLOAD_TOO_LARGE_FOR_PARTS');
      const going = [...uploads.values()].filter((upload) => !upload.finished && upload.expiresAt > server.now);
      let upload = going.find((candidate) => candidate.args.expenseId === args.expenseId && candidate.args.sha256 === args.sha256);
      if (upload) upload.args = args;
      else {
        if (going.length >= maxOpen) throw new ConvexError('UPLOAD_LIMIT_REACHED');
        upload = { args, expiresAt: server.now + LIFE_MS, finished: false, id: id('up'), partBytes, parts: new Map() };
        uploads.set(upload.id, upload);
      }
      return { expiresAt: upload.expiresAt, missingParts: missing(upload), partBytes: upload.partBytes, state: 'open', uploadId: upload.id };
    },
    submit(expenseId: string) {
      const expense = expenses.get(expenseId);
      if (!expense || expense.deleted) throw new ConvexError('Expense not found');
      expense.submitted = true;
      // Submitting an approved expense once more starts its review again.
      expense.approved = false;
    },
    upload(bytes: Uint8Array) {
      const storageId = id('st');
      stored.set(storageId, bytes);
      return storageId;
    },
  };

  function mutable(expenseId: string) {
    const expense = expenses.get(expenseId);
    if (!expense || expense.deleted) throw new ConvexError('Expense not found');
    if (expense.approved) throw new ConvexError('Approved expenses cannot have their proof changed');
    return expense;
  }
  function open(uploadId: string) {
    const upload = uploads.get(uploadId);
    if (!upload || upload.expiresAt <= server.now) throw new ConvexError('UPLOAD_NOT_FOUND');
    return upload;
  }
  function inTheWay(expense: Expense, args: StartProofUploadArgs) {
    if (!expense.receipt) return null;
    if (expense.receipt.digest === args.sha256) return { state: 'finished' as const };
    return expense.receipt.id === args.replaces ? null : { attachmentId: expense.receipt.id, state: 'hasReceipt' as const };
  }
  function missing(upload: Upload) {
    return Array.from({ length: Math.ceil(upload.args.fileSize / upload.partBytes) }, (_, index) => index).filter((index) => !upload.parts.has(index));
  }
  function put(expenseId: string, expense: Expense, digest: string, way: Attached['way']) {
    attached.push({ expenseId, previous: expense.receipt, way });
    expense.receipt = { digest, id: id('att') };
  }
  return server;
}
