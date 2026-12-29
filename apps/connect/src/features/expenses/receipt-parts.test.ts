import { ConvexError } from 'convex/values';

import { receiptServer, sha256 } from '@/test/receipt-server';

import { chooseReceipt, createOutboxItem, drainOutbox, mayPass, othersOpen, type OutboxDeps, type OutboxItem, processItem, readOutbox, retryNow } from './outbox';
import { PART_WAIT_MS, type PartsDeps } from './receipt-parts';

const PHOTO = Uint8Array.from({ length: 18 }, (_, index) => index + 1);
/** 18 bytes in parts of 4. */
const ALL_PARTS = [0, 1, 2, 3, 4];

function newItem(id = 'ob_1'): OutboxItem {
  return createOutboxItem({
    draft: { amount: 1250.5, category: 'Transport', currency: 'THB', expenseDate: '2026-11-06', paidBy: 'Test Tour Manager', particulars: 'Airport taxi' },
    id,
    jobCardId: 'jc_test_1',
    now: 0,
    receipt: { fileName: 'receipt.jpg', mimeType: 'image/jpeg', size: PHOTO.length, uri: `file:///receipts/${id}.jpg` },
    staffId: 'staff_1',
  });
}

/** A phone talking to the model server; `wire` may stand in for any request. */
function phone(options: Parameters<typeof receiptServer>[0] = {}) {
  const server = receiptServer(options);
  server.tokens.add('token-1');
  const log: string[] = [];
  const saved: OutboxItem[] = [];
  const state = { current: true, interruptible: false, online: true, othersDue: false, othersOpen: false, percents: [] as number[], stop: new AbortController(), tokens: ['token-1'] };
  const parts: PartsDeps = {
    finish: async (uploadId) => {
      log.push('finish');
      return server.finish(uploadId);
    },
    interruptible: (can) => {
      state.interruptible = can;
    },
    isCurrent: () => state.current,
    onArrived: (percent) => {
      if (percent !== null) state.percents.push(percent);
    },
    online: () => state.online,
    othersDue: () => state.othersDue,
    othersOpen: () => state.othersOpen,
    postPart: async (part) => {
      log.push(`part:${part.index}`);
      return server.postPart(part);
    },
    readReceipt: async () => ({ bytes: PHOTO, sha256: sha256(PHOTO) }),
    start: async (args) => {
      log.push(args.replaces ? `start:${args.replaces}` : 'start');
      return server.start(args);
    },
    stop: () => state.stop.signal,
    token: async (renew) => {
      if (renew) log.push('token');
      return (renew && state.tokens.length > 1 ? (state.tokens = state.tokens.slice(1)) : state.tokens)[0]!;
    },
  };
  const deps: OutboxDeps = {
    attachProof: async (args) => {
      log.push('attach');
      server.attachProof(args);
    },
    createExpense: async (args) => server.createExpense(String(args.clientRef)),
    findExpenseByRef: async () => null,
    generateUploadUrl: async (expenseId) => server.generateUploadUrl(expenseId),
    lookUp: async (expenseId) => {
      log.push('look');
      return server.lookUp(expenseId);
    },
    now: () => server.now,
    parts,
    save: async (item) => void saved.push(item),
    submitExpense: async (expenseId) => {
      log.push('submit');
      server.submit(expenseId);
    },
    uploadReceipt: async () => {
      log.push('whole');
      return server.upload(PHOTO);
    },
  };
  return { deps, log, parts, saved, server, state };
}
type Phone = ReturnType<typeof phone>;
const APPROVED = 'This expense is already approved, so its receipt can’t be changed.';
const GONE = 'This expense is no longer on the server. Add it again if you still need it.';
/** What Convex tells an app when a function fails on the server for a reason of its own. */
const SERVER_CRASH = new Error('[CONVEX M(crm/expenseAttachments:startProofUpload)] [Request ID: 1] Server Error');

/** An expense whose whole upload failed once for want of a line. */
async function afterFailedUpload(on: Phone) {
  const { uploadReceipt } = on.deps;
  on.deps.uploadReceipt = async () => {
    on.log.push('whole');
    throw new TypeError('Network request failed');
  };
  const item = await processItem(newItem(), on.deps);
  on.deps.uploadReceipt = uploadReceipt;
  on.log.length = 0;
  return item;
}
/** As it is after the app was closed and opened again. */
const restarted = (item: OutboxItem) => readOutbox(JSON.parse(JSON.stringify([item])))[0]!;
const sentParts = (log: string[]) => log.filter((entry) => entry.startsWith('part:')).map((entry) => Number(entry.slice(5)));

describe('an app closed in the middle', () => {
  /** What is on the disk when the app is killed at the first request for which `at` is true. */
  async function killedAt(on: Phone, step: 'attachProof' | 'uploadReceipt', arrives = false) {
    const usual = on.deps[step] as (...args: unknown[]) => Promise<unknown>;
    const reached = new Promise<void>((resolve) => {
      Object.assign(on.deps, {
        [step]: async (...args: unknown[]) => {
          if (arrives) await usual(...args);
          resolve();
          return new Promise(() => undefined);
        },
      });
    });
    void processItem(newItem(), on.deps);
    await reached;
    Object.assign(on.deps, { [step]: usual });
    on.log.length = 0;
    return restarted(on.saved.at(-1)!);
  }

  it('during the whole upload: that was the failed first try, and the photo goes in parts', async () => {
    const on = phone();
    const item = await killedAt(on, 'uploadReceipt');
    expect(item).toMatchObject({ stage: 'created', status: 'pending' });
    expect((await processItem(item, on.deps)).status).toBe('done');
    expect(on.log).toEqual(['start', ...ALL_PARTS.map((index) => `part:${index}`), 'finish', 'submit']);
  });

  it('during the attach: the server is asked before it is attached again', async () => {
    const on = phone();
    const item = await killedAt(on, 'attachProof');
    const theirs = on.server.officeAttaches('exp_1');
    expect(await processItem(item, on.deps)).toMatchObject({ otherReceipt: theirs, status: 'needsAttention' });
    expect(on.server.attached).toEqual([]);

    const arrived = phone();
    expect((await processItem(await killedAt(arrived, 'attachProof', true), arrived.deps)).status).toBe('done');
    expect(arrived.log).toEqual(['start', 'submit']);
    expect(arrived.server.attached).toHaveLength(1);
  });

  it('costs the good line no request, and a refused upload still goes whole when tried again', async () => {
    const on = phone();
    const { generateUploadUrl } = on.deps;
    on.deps.generateUploadUrl = async () => {
      throw new ConvexError('FORBIDDEN');
    };
    const refused = restarted(await processItem(newItem(), on.deps));
    on.deps.generateUploadUrl = generateUploadUrl;
    expect((await processItem(retryNow(refused, 0), on.deps)).status).toBe('done');
    expect(on.log).toEqual(['whole', 'attach', 'submit']);
  });
});

describe('others may pass a receipt that goes in parts', () => {
  const run = (on: Phone, items: OutboxItem[], settled: string[]) =>
    drainOutbox({ deps: on.deps, isCurrent: () => true, items, onSettled: (item) => settled.push(`${item.id}:${item.status}`), staffId: 'staff_1' });

  it('expenses that need no parts go first', async () => {
    const on = phone();
    const failed = { ...(await afterFailedUpload(on)), nextAttemptAt: 0 };
    const settled: string[] = [];
    expect(await run(on, [failed, newItem('ob_2')], settled)).toBe(false);
    expect(settled).toEqual(['ob_2:done', 'ob_1:done']);
  });

  it('one that comes due between two parts goes next, and then the parts go on where they stopped', async () => {
    const on = phone();
    const failed = { ...(await afterFailedUpload(on)), nextAttemptAt: 0 };
    const settled: string[] = [];
    // Due from the start: even so a part goes first, so two expenses can never keep each other waiting.
    on.state.othersDue = true;
    expect(await run(on, [failed], settled)).toBe(true);
    expect(sentParts(on.log)).toEqual([0]);
    expect(settled).toEqual(['ob_1:pending']);
    const aside = on.saved.at(-1)!;
    // No failure: it is due at once, and its open upload is known to hold a place.
    expect(aside).toMatchObject({ attempts: failed.attempts, nextAttemptAt: 0, parts: { open: true }, stage: 'created', status: 'pending' });

    on.state.othersDue = false;
    expect(await run(on, [restarted(aside), newItem('ob_2')], settled)).toBe(false);
    expect(settled).toEqual(['ob_1:pending', 'ob_2:done', 'ob_1:done']);
    expect(sentParts(on.log)).toEqual(ALL_PARTS);
  });

  it('knows which expenses may pass: due ones of the same person that need no parts', async () => {
    const on = phone();
    const failed = await afterFailedUpload(on);
    expect(mayPass([failed, newItem('ob_2')], 0, 'staff_1').map((item) => item.id)).toEqual(['ob_2']);
    expect(mayPass([{ ...failed, nextAttemptAt: 0 }], 0, 'staff_1')).toEqual([]);
    expect(mayPass([{ ...failed, nextAttemptAt: 0, parts: { damaged: 2, gaveUp: true } }], 0, 'staff_1')).toHaveLength(1);
    expect(mayPass([newItem('ob_2')], 0, 'staff_2')).toEqual([]);
    expect(mayPass([{ ...newItem('ob_2'), nextAttemptAt: 1 }], 0, 'staff_1')).toEqual([]);
  });
});

describe('an expense the office was faster with', () => {
  /** Its receipt is attached and its submit arrives, but the phone never hears. */
  async function submitAnswerLost(on: Phone) {
    const { submitExpense } = on.deps;
    on.deps.submitExpense = async (expenseId) => {
      await submitExpense(expenseId);
      throw new TypeError('Network request failed');
    };
    const item = await processItem(newItem(), on.deps);
    on.deps.submitExpense = submitExpense;
    on.log.length = 0;
    expect(item).toMatchObject({ stage: 'attached', status: 'pending' });
    return restarted(item);
  }

  it('is done when only the answer to its submit was lost, on its way or approved, and is not submitted again', async () => {
    for (const approve of [false, true]) {
      const on = phone();
      const item = await submitAnswerLost(on);
      if (approve) on.server.approve('exp_1');
      expect(await processItem(item, on.deps)).toMatchObject({ stage: 'submitted', status: 'done' });
      expect(on.log).toEqual(['look']);
      expect(on.server.expenses.get('exp_1')).toMatchObject({ approved: approve, submitted: true });
    }
  });

  it('is done after "Keep that one" too, once approved with the receipt they kept', async () => {
    const on = phone();
    const failed = await afterFailedUpload(on);
    on.server.officeAttaches('exp_1');
    const kept = chooseReceipt(await processItem(failed, on.deps), 'theirs', 0);
    on.server.approve('exp_1');
    on.log.length = 0;
    expect((await processItem(restarted(kept), on.deps)).status).toBe('done');
    expect(on.log).toEqual(['look']);
  });

  it('sends the photo again when its receipt is gone from the server, rather than going without one', async () => {
    const on = phone();
    const item = await submitAnswerLost(on);
    on.server.expenses.get('exp_1')!.receipt = null;
    expect((await processItem(item, on.deps)).status).toBe('done');
    expect(on.server.expenses.get('exp_1')?.receipt).not.toBeNull();
  });

  it('says so when it was deleted or approved, whatever step the phone was at, and offers no way that cannot work', async () => {
    for (const [words, change] of [
      [GONE, (on: Phone) => on.server.deleteExpense('exp_1')],
      [APPROVED, (on: Phone) => on.server.approve('exp_1')],
    ] as const) {
      const inParts = phone();
      const failed = await afterFailedUpload(inParts);
      change(inParts);
      const stopped = restarted(await processItem(failed, inParts.deps));
      expect(stopped).toMatchObject({ final: true, problem: words, status: 'needsAttention' });

      const whole = phone();
      const { uploadReceipt } = whole.deps;
      whole.deps.uploadReceipt = async (...args) => {
        change(whole);
        return uploadReceipt(...args);
      };
      expect(await processItem(newItem(), whole.deps)).toMatchObject({ final: true, problem: words, status: 'needsAttention' });
    }
    const gone = phone();
    const item = await submitAnswerLost(gone);
    gone.server.deleteExpense('exp_1');
    expect(await processItem(item, gone.deps)).toMatchObject({ final: true, problem: GONE, status: 'needsAttention' });
  });
});

describe('a receipt that goes in parts', () => {
  it('is sent whole first, exactly as before, and in parts only after that failed without a refusal', async () => {
    const on = phone();
    expect((await processItem(newItem(), on.deps)).status).toBe('done');
    expect(on.log).toEqual(['whole', 'attach', 'submit']);

    const second = phone();
    const failed = await afterFailedUpload(second);
    expect(failed).toMatchObject({ attempts: 1, parts: { damaged: 0 }, stage: 'created', status: 'pending' });
    // Saved a second time as the whole upload begins, for an app that is closed before it ends.
    expect(second.saved.map((item) => [item.stage, item.wholeBegun])).toEqual([
      ['created', undefined],
      ['created', true],
    ]);

    // Which way it is on is saved with it, so a restart changes nothing.
    const done = await processItem(restarted(failed), second.deps);
    expect(second.log).toEqual(['start', ...ALL_PARTS.map((index) => `part:${index}`), 'finish', 'submit']);
    expect(second.saved.map((item) => item.stage)).toEqual(['created', 'created', 'attached', 'submitted']);
    expect(done).toMatchObject({ stage: 'submitted', status: 'done' });
    expect(second.server.attached).toEqual([{ expenseId: 'exp_1', previous: null, way: 'parts' }]);
    expect(second.state.percents).toEqual([0, 20, 40, 60, 80, 100]);
  });

  it('goes whole again after a refusal of the whole upload, as today', async () => {
    const on = phone();
    on.deps.generateUploadUrl = async () => {
      throw new ConvexError('FORBIDDEN');
    };
    const refused = await processItem(newItem(), on.deps);
    expect(refused).toMatchObject({ stage: 'created', status: 'needsAttention' });
    expect(refused.parts).toBeUndefined();
  });

  it('goes on where it stopped after a lost part, also after a restart, and never sends a part again that is there', async () => {
    const on = phone();
    const failed = await afterFailedUpload(on);
    const { postPart } = on.parts;
    on.parts.postPart = async (part) => {
      const answer = await postPart(part);
      // The server has part 2, its answer never came.
      if (part.index === 2) throw new TypeError('Network request failed');
      return answer;
    };
    const interrupted = await processItem(failed, on.deps);
    expect(interrupted).toMatchObject({ attempts: 1, stage: 'created', status: 'pending' });
    expect(sentParts(on.log)).toEqual([0, 1, 2]);

    on.parts.postPart = postPart;
    on.log.length = 0;
    expect((await processItem(restarted(interrupted), on.deps)).status).toBe('done');
    expect(sentParts(on.log)).toEqual([3, 4]);
  });

  it('waits longer each time nothing gets through, and starts short again once a part has', async () => {
    const on = phone();
    let item = await afterFailedUpload(on);
    const { postPart } = on.parts;
    on.parts.postPart = async () => ({ body: JSON.stringify({ error: 'TRY_AGAIN' }), status: 503 });
    const pauses: number[] = [];
    for (let round = 0; round < 3; round += 1) {
      item = await processItem(item, on.deps);
      pauses.push(item.nextAttemptAt - on.server.now);
    }
    expect(pauses).toEqual([60_000, 120_000, 240_000]);
    expect(item).toMatchObject({ attempts: 4, status: 'pending' });

    on.parts.postPart = async (part) => (part.index === 0 ? postPart(part) : { body: '', status: 503 });
    expect(await processItem(item, on.deps)).toMatchObject({ attempts: 1, nextAttemptAt: on.server.now + 30_000 });
  });

  it('gives a part 180 seconds, then lets go of the request and waits', async () => {
    const on = phone();
    const failed = await afterFailedUpload(on);
    jest.useFakeTimers();
    try {
      let signal: AbortSignal | undefined;
      on.parts.postPart = (part) => {
        signal = part.signal;
        return new Promise(() => undefined);
      };
      let settled: OutboxItem | undefined;
      void processItem(failed, on.deps).then((item) => (settled = item));
      await jest.advanceTimersByTimeAsync(PART_WAIT_MS - 1);
      expect(PART_WAIT_MS).toBe(180_000);
      expect(settled).toBeUndefined();
      expect(signal?.aborted).toBe(false);
      await jest.advanceTimersByTimeAsync(1);
      expect(settled).toMatchObject({ attempts: 2, status: 'pending' });
      expect(signal?.aborted).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });

  describe('each answer to a part', () => {
    it('401: gets a new token and sends the same part again, once', async () => {
      const on = phone();
      const failed = await afterFailedUpload(on);
      on.server.tokens = new Set(['token-2']);
      on.state.tokens = ['token-1', 'token-2'];
      expect((await processItem(failed, on.deps)).status).toBe('done');
      expect(on.log.slice(0, 4)).toEqual(['start', 'part:0', 'token', 'part:0']);

      const out = phone();
      const waiting = await afterFailedUpload(out);
      out.server.tokens = new Set();
      expect(await processItem(waiting, out.deps)).toMatchObject({ attempts: 2, status: 'pending' });
      expect(out.log).toEqual(['start', 'part:0', 'token', 'part:0']);
    });

    it('403: stops with the words for it, and the run goes on with the next expense', async () => {
      const on = phone();
      const failed = await afterFailedUpload(on);
      on.parts.postPart = async () => ({ body: JSON.stringify({ error: 'FORBIDDEN' }), status: 403 });
      expect(await processItem(failed, on.deps)).toMatchObject({ problem: 'Your account is not allowed to submit this expense.', stage: 'created', status: 'needsAttention' });
    });

    it('404: starts the upload again, and gives up for now when it is gone a second time', async () => {
      const on = phone();
      const failed = await afterFailedUpload(on);
      const { postPart } = on.parts;
      let lost = 1;
      on.parts.postPart = async (part) => {
        if (part.index === 1 && lost > 0) {
          lost -= 1;
          on.server.uploads.clear();
        }
        return postPart(part);
      };
      const again = processItem(failed, on.deps);
      expect((await again).status).toBe('done');
      expect(on.log.filter((entry) => entry === 'start')).toHaveLength(2);
      expect(sentParts(on.log)).toEqual([0, 1, ...ALL_PARTS]);

      const never = phone();
      const waiting = await afterFailedUpload(never);
      never.parts.postPart = async () => ({ body: JSON.stringify({ error: 'UPLOAD_NOT_FOUND' }), status: 404 });
      expect(await processItem(waiting, never.deps)).toMatchObject({ attempts: 2, status: 'pending' });
      expect(never.log.filter((entry) => entry === 'start')).toHaveLength(2);
    });

    it('409: counts the part as arrived and lets the finish decide', async () => {
      const on = phone();
      const failed = await afterFailedUpload(on);
      const { start } = on.parts;
      let spoilt = false;
      on.parts.start = async (args) => {
        const answer = await start(args);
        // Other bytes are kept for part 1 already, though this start still calls it missing.
        if (answer.state === 'open' && !spoilt) on.server.uploads.get(answer.uploadId)!.parts.set(1, Uint8Array.of(9, 9, 9, 9));
        spoilt = true;
        return answer;
      };
      // The kept bytes were wrong: `damaged` cleared them, and the second start is empty and good.
      const done = await processItem(failed, on.deps);
      expect(sentParts(on.log)).toEqual([...ALL_PARTS, ...ALL_PARTS]);
      expect(on.log.filter((entry) => entry === 'finish')).toHaveLength(2);
      expect(done.status).toBe('done');
    });

    it.each([400, 413])('%i: goes whole from then on, saved', async (status) => {
      const on = phone();
      const failed = await afterFailedUpload(on);
      on.parts.postPart = async () => ({ body: JSON.stringify({ error: 'UPLOAD_PART_INVALID' }), status });
      expect((await processItem(failed, on.deps)).status).toBe('done');
      expect(on.saved.some((item) => item.stage === 'created' && restarted(item).parts?.gaveUp)).toBe(true);
      expect(on.log).toEqual(['start', 'whole', 'start', 'attach', 'submit']);
    });

    it('takes no page of a Wi-Fi sign-in for an answer, whatever its status', async () => {
      for (const status of [200, 403, 404, 409]) {
        const on = phone();
        const failed = await afterFailedUpload(on);
        on.parts.postPart = async () => ({ body: '<html>Sign in to the hotel Wi-Fi</html>', status });
        expect(await processItem(failed, on.deps)).toMatchObject({ attempts: 2, stage: 'created', status: 'pending' });
        expect(on.log.filter((entry) => entry === 'finish')).toEqual([]);
      }
    });
  });

  describe('each answer to the start', () => {
    it('finished: this photo is the receipt already (the answer to an attach was lost), so nothing is sent again', async () => {
      const on = phone();
      const { attachProof } = on.deps;
      on.deps.attachProof = async (args) => {
        await attachProof(args);
        throw new TypeError('Connection lost');
      };
      const failed = await processItem(newItem(), on.deps);
      expect(failed).toMatchObject({ parts: { damaged: 0 }, stage: 'uploaded' });
      on.log.length = 0;
      expect((await processItem(restarted(failed), on.deps)).status).toBe('done');
      expect(on.log).toEqual(['start', 'submit']);
      expect(on.server.attached).toHaveLength(1);
    });

    it('open for a photo that is uploaded but not attached: attaches the upload it has', async () => {
      const on = phone();
      const { attachProof } = on.deps;
      on.deps.attachProof = async () => {
        throw new TypeError('Network request failed');
      };
      const failed = await processItem(newItem(), on.deps);
      on.deps.attachProof = attachProof;
      on.log.length = 0;
      expect((await processItem(failed, on.deps)).status).toBe('done');
      expect(on.log).toEqual(['start', 'attach', 'submit']);
    });

    it('asking before an attach leaves no empty upload open, also when the photo is no longer on this phone', async () => {
      const uploadedOnly = async (on: Phone) => {
        const { attachProof } = on.deps;
        on.deps.attachProof = async () => {
          throw new TypeError('Network request failed');
        };
        const item = await processItem(newItem(), on.deps);
        on.deps.attachProof = attachProof;
        return item;
      };
      const on = phone();
      expect((await processItem(await uploadedOnly(on), on.deps)).status).toBe('done');
      expect(on.log).toContain('start');
      expect(on.server.uploads.size).toBe(0);

      const gone = phone();
      const item = await uploadedOnly(gone);
      gone.parts.readReceipt = async () => {
        throw Object.assign(new Error('Receipt file missing'), { data: 'Receipt file missing' });
      };
      expect((await processItem(item, gone.deps)).status).toBe('done');
      expect(gone.server.uploads.size).toBe(0);

      const taken = phone();
      const waiting = await uploadedOnly(taken);
      taken.parts.readReceipt = gone.parts.readReceipt;
      const theirs = taken.server.officeAttaches('exp_1');
      expect(await processItem(waiting, taken.deps)).toMatchObject({ otherReceipt: theirs, status: 'needsAttention' });
      expect(taken.server.attached).toEqual([]);
    });

    it('UPLOAD_LIMIT_REACHED: waits while another expense can make room, is no refusal, and the next expense goes on', async () => {
      const on = phone({ maxOpen: 1 });
      on.state.othersOpen = true;
      const failed = await afterFailedUpload(on);
      on.server.start({ expenseId: on.server.createExpense('other'), fileName: 'x.jpg', fileSize: 4, mimeType: 'image/jpeg', sha256: 'a'.repeat(64) });
      const settled: OutboxItem[] = [];
      await drainOutbox({ deps: on.deps, isCurrent: () => true, items: [{ ...failed, nextAttemptAt: 0 }, newItem('ob_2')], onSettled: (item) => settled.push(item), staffId: 'staff_1' });
      expect(settled[0]).toMatchObject({ id: 'ob_2', status: 'done' });
      expect(settled[1]).toMatchObject({ attempts: 2, id: 'ob_1', stage: 'created', status: 'pending' });
    });

    it('UPLOAD_LIMIT_REACHED with nothing here that can make room: goes whole', async () => {
      const on = phone({ maxOpen: 0 });
      expect((await processItem(await afterFailedUpload(on), on.deps)).status).toBe('done');
      expect(on.log).toEqual(['start', 'whole', 'start', 'attach', 'submit']);
    });

    it('knows which expenses can make room: those with an upload open that need nobody', async () => {
      const on = phone();
      const failed = await afterFailedUpload(on);
      // Turned away, or not yet tried in parts, it holds no place. Two such must not wait for each other.
      expect(othersOpen([failed], 'ob_2', 'staff_1')).toBe(false);
      const { postPart } = on.parts;
      on.parts.postPart = async () => ({ body: '', status: 503 });
      const holds = restarted(await processItem(failed, on.deps));
      expect(othersOpen([holds], 'ob_2', 'staff_1')).toBe(true);
      expect(othersOpen([holds], 'ob_1', 'staff_1')).toBe(false);
      expect(othersOpen([holds], 'ob_2', 'staff_2')).toBe(false);

      on.parts.postPart = postPart;
      on.server.officeAttaches('exp_1');
      const question = await processItem(holds, on.deps);
      expect(question.status).toBe('needsAttention');
      expect(othersOpen([question, chooseReceipt(question, 'theirs', 0)], 'ob_2', 'staff_1')).toBe(false);

      on.parts.start = async () => {
        throw new ConvexError('UPLOAD_LIMIT_REACHED');
      };
      on.state.othersOpen = true;
      expect(othersOpen([await processItem(holds, on.deps)], 'ob_2', 'staff_1')).toBe(false);
    });

    it('goes whole without asking for a photo over 8 MiB', async () => {
      const on = phone();
      const failed = await afterFailedUpload(on);
      const large = (size: number): OutboxItem => ({ ...failed, receipt: { ...failed.receipt, size } });
      on.deps.uploadReceipt = async () => {
        on.log.push('whole');
        throw new TypeError('Network request failed');
      };
      expect(await processItem(large(8_388_609), on.deps)).toMatchObject({ attempts: 2, stage: 'created', status: 'pending' });
      expect(on.log).toEqual(['whole']);
      on.log.length = 0;
      expect((await processItem(large(8_388_608), on.deps)).status).toBe('done');
      expect(on.log).not.toContain('whole');
    });

    it('UPLOAD_TOO_LARGE_FOR_PARTS: goes whole, and waits longer each time that fails too', async () => {
      const on = phone({ maxBytes: 10 });
      const failed = await afterFailedUpload(on);
      const { uploadReceipt } = on.deps;
      on.deps.uploadReceipt = async () => {
        on.log.push('whole');
        throw new TypeError('Network request failed');
      };
      const again = await processItem(failed, on.deps);
      expect(again).toMatchObject({ attempts: 2, nextAttemptAt: on.server.now + 60_000, status: 'pending' });
      expect(on.log).toEqual(['start', 'whole']);
      on.deps.uploadReceipt = uploadReceipt;
      expect((await processItem(again, on.deps)).status).toBe('done');
      expect(sentParts(on.log)).toEqual([]);
    });

    it('UPLOAD_PART_INVALID: goes whole from then on', async () => {
      const on = phone();
      const failed = await afterFailedUpload(on);
      on.parts.readReceipt = async () => ({ bytes: PHOTO, sha256: 'NOT-A-HASH' });
      expect((await processItem(failed, on.deps)).status).toBe('done');
      expect(on.log).toContain('whole');
    });

    it('a server without the function: goes whole, in the same try', async () => {
      const on = phone();
      const failed = await afterFailedUpload(on);
      on.parts.start = async () => {
        throw new Error("[CONVEX M(crm/expenseAttachments:startProofUpload)] [Request ID: 1] Server Error\nCould not find public function for 'crm/expenseAttachments:startProofUpload'.");
      };
      expect((await processItem(failed, on.deps)).status).toBe('done');
      expect(on.log).toEqual(['whole', 'attach', 'submit']);
    });

    it('a start that crashes on the server: waits longer each time, however often, and never goes whole', async () => {
      const on = phone();
      let item = await afterFailedUpload(on);
      on.parts.start = async () => {
        on.log.push('start');
        throw SERVER_CRASH;
      };
      const pauses: number[] = [];
      for (let round = 0; round < 6; round += 1) {
        item = await processItem(item, on.deps);
        pauses.push((item.nextAttemptAt - on.server.now) / 1000);
      }
      expect(pauses).toEqual([60, 120, 240, 480, 960, 1800]);
      expect(on.log).toEqual(Array(6).fill('start'));
    });

    it('a crash after lost lines: neither attaches over a receipt of the office nor submits without one', async () => {
      const on = phone();
      const { attachProof } = on.deps;
      on.deps.attachProof = async () => {
        throw new TypeError('Network request failed');
      };
      const uploaded = { ...(await processItem(newItem(), on.deps)), attempts: 3 } as OutboxItem;
      expect(uploaded).toMatchObject({ stage: 'uploaded', status: 'pending' });
      on.deps.attachProof = attachProof;
      const theirs = on.server.officeAttaches('exp_1');
      const { start } = on.parts;
      on.parts.start = async () => {
        throw SERVER_CRASH;
      };
      on.log.length = 0;
      expect(await processItem(uploaded, on.deps)).toMatchObject({ attempts: 4, stage: 'uploaded', status: 'pending' });
      expect(on.log).toEqual([]);

      on.parts.start = start;
      const question = await processItem(uploaded, on.deps);
      expect(question).toMatchObject({ otherReceipt: theirs, status: 'needsAttention' });
      const kept = { ...chooseReceipt(question, 'theirs', 0), attempts: 3 } as OutboxItem;
      on.server.expenses.get('exp_1')!.receipt = null;
      on.parts.start = async () => {
        throw SERVER_CRASH;
      };
      expect((await processItem(kept, on.deps)).status).toBe('pending');
      expect(on.log).not.toContain('submit');
    });

    it('any other text: the same words as the whole upload gives', async () => {
      const on = phone();
      const failed = await afterFailedUpload(on);
      on.parts.start = async () => {
        throw new ConvexError('Receipts must be 15 MB or smaller');
      };
      expect(await processItem(failed, on.deps)).toMatchObject({ problem: 'This receipt file is too large. Take a new photo.', status: 'needsAttention' });
    });

    it('says the photo is gone when it is no longer on the phone', async () => {
      const on = phone();
      const failed = await afterFailedUpload(on);
      on.parts.readReceipt = async () => {
        throw Object.assign(new Error('Receipt file missing'), { data: 'Receipt file missing' });
      };
      const refused = await processItem(failed, on.deps);
      expect(refused.problem).toMatch(/no longer on this phone/);
      expect(on.log).toEqual([]);
    });
  });

  describe('each answer to the finish', () => {
    it('incomplete: sends those parts and finishes again, but not for ever', async () => {
      const on = phone();
      const failed = await afterFailedUpload(on);
      const { finish } = on.parts;
      let drops = 1;
      on.parts.finish = async (uploadId) => {
        if (drops > 0) on.server.uploads.get(uploadId)!.parts.delete(3);
        drops -= 1;
        return finish(uploadId);
      };
      expect((await processItem(failed, on.deps)).status).toBe('done');
      expect(sentParts(on.log)).toEqual([...ALL_PARTS, 3]);

      const never = phone();
      const waiting = await afterFailedUpload(never);
      never.parts.finish = async () => {
        never.log.push('finish');
        return { missingParts: [2], state: 'incomplete' };
      };
      expect((await processItem(waiting, never.deps)).status).toBe('pending');
      expect(never.log.filter((entry) => entry === 'finish')).toHaveLength(3);
    });

    it('damaged: reads the photo afresh and starts again; after the second one it goes whole, also after a restart', async () => {
      const on = phone();
      const failed = await afterFailedUpload(on);
      const reads: number[] = [];
      on.parts.readReceipt = async () => {
        reads.push(on.log.length);
        return { bytes: PHOTO, sha256: sha256(PHOTO) };
      };
      const { postPart } = on.parts;
      on.parts.postPart = (part) => postPart({ ...part, bytes: part.bytes.map((byte) => byte ^ 1) });
      on.deps.uploadReceipt = async () => {
        on.log.push('whole');
        throw new TypeError('Network request failed');
      };
      const again = restarted(await processItem(failed, on.deps));
      expect(again).toMatchObject({ parts: { damaged: 2, gaveUp: true }, stage: 'created', status: 'pending' });
      expect(reads).toHaveLength(2);
      expect(on.log.at(-1)).toBe('whole');
      on.log.length = 0;
      await processItem(again, on.deps);
      expect(on.log).toEqual(['whole']);
    });

    it('UNAUTHORIZED, or no answer: tries again later, and it is no refusal', async () => {
      for (const error of [new ConvexError('UNAUTHORIZED'), new Error('[CONVEX M(crm/expenseAttachments:finishProofUpload)] Server Error'), new TypeError('Network request failed')]) {
        const on = phone();
        const failed = await afterFailedUpload(on);
        const { finish } = on.parts;
        on.parts.finish = async () => {
          throw error;
        };
        const waiting = await processItem(failed, on.deps);
        expect(waiting).toMatchObject({ stage: 'created', status: 'pending' });
        on.parts.finish = finish;
        on.log.length = 0;
        expect((await processItem(waiting, on.deps)).status).toBe('done');
        expect(on.log).toEqual(['start', 'finish', 'submit']);
      }
    });

    it('any other text: stops with the words for it', async () => {
      const on = phone();
      const failed = await afterFailedUpload(on);
      const { finish } = on.parts;
      on.parts.finish = async (uploadId) => {
        on.server.expenses.get('exp_1')!.approved = true;
        return finish(uploadId);
      };
      expect(await processItem(failed, on.deps)).toMatchObject({ final: true, problem: APPROVED, stage: 'created', status: 'needsAttention' });
    });

    it('UPLOAD_NOT_FOUND: starts again rather than telling the person the expense was refused', async () => {
      const on = phone();
      const failed = await afterFailedUpload(on);
      const { finish } = on.parts;
      let expired = false;
      on.parts.finish = async (uploadId) => {
        if (!expired) on.server.uploads.clear();
        expired = true;
        return finish(uploadId);
      };
      expect((await processItem(failed, on.deps)).status).toBe('done');
    });
  });

  describe('when the expense already has another receipt', () => {
    async function asked(on: Phone) {
      const failed = await afterFailedUpload(on);
      const theirs = on.server.officeAttaches('exp_1');
      const item = restarted(await processItem(failed, on.deps));
      expect(item).toMatchObject({ otherReceipt: theirs, problem: 'This expense already has another receipt.', stage: 'created', status: 'needsAttention' });
      expect(on.server.attached).toEqual([]);
      on.log.length = 0;
      return { item, theirs };
    }

    it('stops for the person at the finish too, with the parts kept, and the rest of the queue goes on', async () => {
      const on = phone();
      const failed = await afterFailedUpload(on);
      const { finish } = on.parts;
      let theirs = '';
      on.parts.finish = async (uploadId) => {
        theirs ||= on.server.officeAttaches('exp_1');
        return finish(uploadId);
      };
      const settled: OutboxItem[] = [];
      await drainOutbox({ deps: on.deps, isCurrent: () => true, items: [{ ...failed, nextAttemptAt: 0 }, newItem('ob_2')], onSettled: (item) => settled.push(item), staffId: 'staff_1' });
      expect(settled.map((item) => item.status)).toEqual(['done', 'needsAttention']);
      on.log.length = 0;
      expect((await processItem(chooseReceipt(settled[1]!, 'mine', 0), on.deps)).status).toBe('done');
      expect(on.log).toEqual([`start:${theirs}`, 'finish', 'submit']);
    });

    it('"Use my photo" replaces that receipt and no other: a newer one is asked about again', async () => {
      const on = phone();
      const { item, theirs } = await asked(on);
      const newer = on.server.officeAttaches('exp_1');
      const again = restarted(await processItem(restarted(chooseReceipt(item, 'mine', on.server.now)), on.deps));
      expect(on.log).toEqual([`start:${theirs}`]);
      expect(again).toMatchObject({ otherReceipt: newer, status: 'needsAttention' });
      expect(again.parts?.replaces).toBeUndefined();

      expect((await processItem(chooseReceipt(again, 'mine', on.server.now), on.deps)).status).toBe('done');
      expect(on.server.attached.map(({ previous }) => previous?.id)).toEqual([newer]);
    });

    it('"Use my photo" said days later, when the sent parts are gone, sends the photo from the phone again', async () => {
      const on = phone();
      const failed = await afterFailedUpload(on);
      const { finish } = on.parts;
      let theirs = '';
      on.parts.finish = async (uploadId) => {
        theirs ||= on.server.officeAttaches('exp_1');
        return finish(uploadId);
      };
      const item = restarted(await processItem(failed, on.deps));
      on.server.now += 4 * 24 * 60 * 60 * 1000;
      on.log.length = 0;
      expect((await processItem(chooseReceipt(item, 'mine', on.server.now), on.deps)).status).toBe('done');
      expect(on.log).toEqual([`start:${theirs}`, ...ALL_PARTS.map((index) => `part:${index}`), 'finish', 'submit']);
      expect(on.server.attached.map(({ previous }) => previous?.id)).toEqual([theirs]);
    });

    it('"Keep that one" submits with the receipt that is there, and sends no photo', async () => {
      const on = phone();
      const { item, theirs } = await asked(on);
      const kept = restarted(chooseReceipt(item, 'theirs', on.server.now));
      expect(kept).toMatchObject({ keeps: theirs, stage: 'attached', status: 'pending' });
      expect((await processItem(kept, on.deps)).status).toBe('done');
      expect(on.log).toEqual(['look', 'submit']);
      expect(on.server.expenses.get('exp_1')).toMatchObject({ receipt: { id: theirs }, submitted: true });
    });

    it('"Keep that one" asks again about a newer receipt, and sends the photo when the kept one is gone', async () => {
      const on = phone();
      const { item } = await asked(on);
      const newer = on.server.officeAttaches('exp_1');
      const again = await processItem(chooseReceipt(item, 'theirs', on.server.now), on.deps);
      expect(again).toMatchObject({ otherReceipt: newer, stage: 'created', status: 'needsAttention' });

      on.server.expenses.get('exp_1')!.receipt = null;
      expect((await processItem(chooseReceipt(again, 'theirs', on.server.now), on.deps)).status).toBe('done');
      // Never for approval without a receipt.
      expect(on.server.attached).toEqual([{ expenseId: 'exp_1', previous: null, way: 'parts' }]);
    });

    it('"Keep that one" for a photo too large for parts never submits without a receipt either', async () => {
      const on = phone({ maxBytes: 10 });
      const { item } = await asked(on);
      on.server.expenses.get('exp_1')!.receipt = null;
      expect((await processItem(chooseReceipt(item, 'theirs', on.server.now), on.deps)).status).toBe('done');
      expect(on.server.attached).toEqual([{ expenseId: 'exp_1', previous: null, way: 'whole' }]);
    });

    it('is only answered once, and a plain retry just asks again', async () => {
      const on = phone();
      const { item, theirs } = await asked(on);
      const chosen = chooseReceipt(item, 'theirs', on.server.now);
      expect(chooseReceipt(chosen, 'mine', on.server.now)).toBe(chosen);
      expect(chooseReceipt(newItem(), 'mine', 0)).toMatchObject({ stage: 'queued' });
      expect(await processItem(retryNow(item, on.server.now), on.deps)).toMatchObject({ otherReceipt: theirs, status: 'needsAttention' });
    });
  });

  describe('stopping', () => {
    it('sends nothing more, and saves nothing, once the phone was wiped', async () => {
      const on = phone();
      const failed = await afterFailedUpload(on);
      const { postPart } = on.parts;
      on.parts.postPart = async (part) => {
        if (part.index === 1) on.state.current = false;
        return postPart(part);
      };
      on.saved.length = 0;
      const settled: OutboxItem[] = [];
      await drainOutbox({ deps: on.deps, isCurrent: () => on.state.current, items: [{ ...failed, nextAttemptAt: 0 }, { ...failed, id: 'ob_2', nextAttemptAt: 0 }], onSettled: (item) => settled.push(item), staffId: 'staff_1' });
      expect(on.log).toEqual(['start', 'part:0', 'part:1']);
      expect(on.saved).toEqual([]);
      expect(settled).toEqual([]);
    });

    it('lets go of the part under way when the expense is deleted, and leaves it as it was saved', async () => {
      const on = phone();
      const failed = await afterFailedUpload(on);
      let signal: AbortSignal | undefined;
      on.parts.postPart = (part) => {
        on.log.push(`part:${part.index}`);
        signal = part.signal;
        // Going in parts, it may be stopped.
        expect(on.state.interruptible).toBe(true);
        setTimeout(() => on.state.stop.abort(), 0);
        return new Promise(() => undefined);
      };
      expect(await processItem(failed, on.deps)).toEqual(failed);
      expect(signal?.aborted).toBe(true);
      expect(on.log).toEqual(['start', 'part:0']);
      expect(on.state.interruptible).toBe(false);
    });

    it('may no longer be stopped by a delete once the finish is asked', async () => {
      const on = phone();
      const failed = await afterFailedUpload(on);
      const { finish } = on.parts;
      const seen: boolean[] = [];
      on.parts.finish = async (uploadId) => {
        seen.push(on.state.interruptible);
        return finish(uploadId);
      };
      await processItem(failed, on.deps);
      expect(seen).toEqual([false]);
    });

    it('asks nothing more once the connection is gone, and waits', async () => {
      const on = phone();
      const failed = await afterFailedUpload(on);
      const { postPart } = on.parts;
      on.parts.postPart = async (part) => {
        on.state.online = false;
        return postPart(part);
      };
      expect(await processItem(failed, on.deps)).toMatchObject({ stage: 'created', status: 'pending' });
      expect(on.log).toEqual(['start', 'part:0']);
    });
  });

  describe('saved by another version of the app', () => {
    it('goes on with what the version in the stores saved', async () => {
      // As that version writes it: the whole upload failed twice, no word of parts.
      const saved = JSON.parse(
        '{"attempts":2,"clientRef":"ob_1","createdAt":0,"draft":{"amount":1250.5,"category":"Transport","currency":"THB","expenseDate":"2026-11-06","paidBy":"Test Tour Manager","particulars":"Airport taxi"},"expenseId":"exp_1","id":"ob_1","jobCardId":"jc_test_1","nextAttemptAt":0,"receipt":{"fileName":"receipt.jpg","mimeType":"image/jpeg","size":18,"uri":"file:///receipts/ob_1.jpg"},"stage":"created","staffId":"staff_1","status":"pending","updatedAt":0}'
      );
      const [item] = readOutbox([saved]);
      expect(item).toEqual(saved);
      const on = phone();
      on.server.createExpense('ob_1');
      expect((await processItem(item!, on.deps)).status).toBe('done');
      expect(on.log).toEqual(['whole', 'attach', 'submit']);
    });

    it('drops what it cannot read of the parts, and keeps the rest', () => {
      const base = { ...newItem(), expenseId: 'exp_1' };
      const [odd, question, lost] = readOutbox([
        { ...base, parts: { damaged: 'x', gaveUp: 'yes', replaces: 4 }, stage: 'created' },
        { ...base, otherReceipt: 'att_1', problem: 'Words', stage: 'created', status: 'needsAttention' },
        { ...base, keeps: 7, otherReceipt: 'att_1', parts: 'x', stage: 'attached' },
      ]);
      expect(odd?.parts).toEqual({ damaged: 0 });
      expect(question).toMatchObject({ otherReceipt: 'att_1', problem: 'Words' });
      expect(lost).toEqual({ ...base, stage: 'attached' });
    });
  });
});
