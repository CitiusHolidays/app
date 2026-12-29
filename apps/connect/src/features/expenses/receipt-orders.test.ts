import { receiptServer, sha256 } from '@/test/receipt-server';

import { chooseReceipt, createOutboxItem, drainOutbox, mayPass, othersOpen, type OutboxDeps, type OutboxItem, readOutbox, retryNow } from './outbox';

/**
 * Two expenses, and at times a third, sent over a line that fails in every way there is, in random orders, against the
 * model server. Each order is its seed, so a failure names the seed that repeats it. What must
 * hold, whatever happens:
 *
 *  a. a receipt of the office's is never replaced without the person's yes to that very one. Today's
 *     whole upload replaces without a word, so there it holds for what was on the expense when the
 *     server was last asked;
 *  b. no expense is submitted without a receipt the server is known to have;
 *  c. every expense ends, or waits with a pause that grows until something gets through;
 *  d. a part that is there is never sent again, whatever restarts there were;
 *  e. an expense that reached the office with a receipt is never called refused, nor submitted again
 *     once it is known to be approved;
 *  f. a whole upload that did not get through is followed by parts, also when the app was killed.
 */
const SEEDS = 4000;
const DAY_MS = 24 * 60 * 60 * 1000;

function dice(seed: number) {
  let state = seed + 0x6d2b79f5;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
  return {
    below: (limit: number) => Math.floor(next() * limit),
    chance: (share: number) => next() < share,
  };
}

/** The app was killed: whatever it was doing never came back. */
class Killed extends Error {}
/** A part the server answers with 503: an answer, where a function that crashed is an error. */
class BusyPart extends Error {}

interface Told {
  /** The receipt on the expense when the server last answered about it. */
  receipt: string | null;
}

function scenario(seed: number) {
  const { below, chance } = dice(seed);
  const server = receiptServer({ maxBytes: chance(0.1) ? 12 : 1000, maxOpen: chance(0.15) ? 1 : 20, partBytes: 3 + below(4) });
  const happened: string[] = [];
  const events = { aside: 0, attach: 0, crash: 0, kill: 0, replacedAgreed: 0, reused: 0 };
  const withoutFunctions = chance(0.05);
  /** Faults and office changes stop after this many requests, so that everything can end. */
  let trouble = 20 + below(60);
  let tokens = 1;
  server.tokens.add('token-1');

  const photos = new Map([
    ['ob_1', Uint8Array.from({ length: 5 + below(26) }, (_, index) => index + 1)],
    ['ob_2', Uint8Array.from({ length: 5 + below(26) }, (_, index) => 200 - index)],
  ]);
  const item = (id: string) =>
    createOutboxItem({
      draft: { amount: 100, category: 'Transport', currency: 'THB', expenseDate: '2026-11-06', paidBy: 'T', particulars: id },
      id,
      jobCardId: 'jc_1',
      now: server.now,
      receipt: { fileName: `${id}.jpg`, mimeType: 'image/jpeg', size: photos.get(id)!.length, uri: `file:///${id}.jpg` },
      staffId: 'staff_1',
    });

  /** The phone's disk: only what was saved survives a restart. */
  let disk = JSON.stringify([item('ob_1'), item('ob_2')]);
  const read = () => readOutbox(JSON.parse(disk));
  const write = (items: OutboxItem[]) => {
    disk = JSON.stringify(items);
  };
  const agreed = new Set<string>();
  /** Expenses whose submit reached the server, and those the app was told are approved with a receipt. */
  const submitArrived = new Set<string>();
  const approvedSeen = new Set<string>();
  /** Receipts whose whole upload, and expenses whose attach, was begun at least once. */
  const triedWhole = new Set<string>();
  const triedAttach = new Set<string>();
  const told = new Map<string, Told>();
  /** Per expense: the parts the server asked for since its last start or finish, not yet sent. */
  const wanted = new Map<string, Set<number>>();
  let requests = 0;
  /** Parts that arrived, whatever became of them later. */
  let arrivedParts = 0;
  // Kept, not only thrown: thrown inside a request, the app would take it for a failed line.
  let broken: Error | null = null;
  const fail = (rule: string): never => {
    broken ??= new Error(`Seed ${seed} breaks (${rule}) after: ${happened.join(', ').slice(-1500)}`);
    throw broken;
  };

  const receiptOf = (expenseId: string) => server.expenses.get(expenseId)?.receipt?.id ?? null;
  /** Expenses the server answered about in this life of the app. */
  let asked = new Set<string>();
  const tell = (expenseId: string) => {
    told.set(expenseId, { receipt: receiptOf(expenseId) });
    asked.add(expenseId);
  };
  const saved = (expenseId: string) => read().find((old) => old.expenseId === expenseId);

  /** Something the office does, between any two requests. */
  function office() {
    const ids = [...server.expenses.keys()];
    const expenseId = ids[below(ids.length)];
    if (!expenseId) return;
    const roll = below(20);
    if (roll < 8) happened.push(`office attaches ${server.officeAttaches(expenseId)} to ${expenseId}`);
    else if (roll < 11) {
      server.expenses.get(expenseId)!.receipt = null;
      happened.push(`office removes the receipt of ${expenseId}`);
    } else if (roll < 12) {
      server.deleteExpense(expenseId);
      happened.push(`office deletes ${expenseId}`);
    } else if (roll < 13) {
      server.approve(expenseId);
      happened.push(`office approves ${expenseId}`);
    } else if (roll < 17) {
      server.tokens = new Set([`token-${(tokens += 1)}`]);
      happened.push('token runs out');
    } else {
      const upload = [...server.uploads.values()].find((candidate) => !candidate.finished && candidate.parts.size > 0);
      if (upload) upload.parts.set([...upload.parts.keys()][0]!, new Uint8Array(upload.partBytes));
      happened.push('a kept part is wrong');
    }
  }

  function deliverNoting<T>(at: number, deliver: () => T) {
    try {
      return deliver();
    } catch (error) {
      happened[at] += ` refused (${String((error as { data?: unknown }).data ?? 'no such function')})`;
      throw error;
    }
  }

  /** One request over the line: it may be lost, its answer may be, and the app may be killed. */
  async function wire<T>(name: string, alive: { is: boolean }, deliver: () => T): Promise<T> {
    if (!alive.is) throw new Killed();
    requests += 1;
    await Promise.resolve();
    if (trouble <= 0) {
      const at = happened.push(name) - 1;
      return deliverNoting(at, deliver);
    }
    trouble -= 1;
    if (chance(0.15)) office();
    if (chance(0.02)) files();
    const fate = below(100);
    if (fate < 12) {
      happened.push(`${name} lost`);
      throw new TypeError('Network request failed');
    }
    if (fate >= 32 && fate < 38) {
      happened.push(`${name} crashes`);
      events.crash += 1;
      return crash(name);
    }
    const kill = fate >= 24 && fate < 32;
    if (kill && chance(0.5)) {
      happened.push(`${name} lost, app killed`);
      events.kill += 1;
      alive.is = false;
      throw new Killed();
    }
    const at = happened.push(name) - 1;
    const answer = deliverNoting(at, deliver);
    if (fate < 24 || kill) {
      happened[at] = `${name} arrives, answer lost${kill ? ', app killed' : ''}`;
      if (kill) events.kill += 1;
      alive.is = !kill;
      throw kill ? new Killed() : new TypeError('Network request failed');
    }
    return answer;
  }

  /** The server fails for a reason of its own, and changes nothing. */
  function crash(name: string): never {
    throw name.startsWith('part') ? new BusyPart() : new Error(`[CONVEX M(${name})] [Request ID: 1] Server Error`);
  }

  /** One life of the app: a run over what is on the disk, until it ends or the app is killed. */
  async function run() {
    const alive = { is: true };
    asked = new Set();
    let sending: string | null = null;
    const stop = new AbortController();
    let mayStop = false;
    const guard = (expenseId: string) => {
      if (stop.signal.aborted) fail('sends after a delete');
      return expenseId;
    };
    const deps: OutboxDeps = {
      attachProof: ({ expenseId, storageId }) => {
        const again = triedAttach.has(expenseId);
        triedAttach.add(expenseId);
        return wire(`attach ${expenseId}`, alive, () => {
          const before = server.attached.length;
          const previous = receiptOf(expenseId);
          const known = told.get(expenseId);
          // Once the receipt failed, the server is asked before every attach.
          if ((saved(expenseId)?.parts || again) && !withoutFunctions && !asked.has(expenseId)) fail('a: attaches unasked');
          server.attachProof({ expenseId, storageId });
          if (server.attached.length > before && previous?.startsWith('att') && known && known.receipt === previous && !mine(previous) && !agreed.has(previous)) fail('a');
          tell(expenseId);
          events.attach += 1;
        });
      },
      createExpense: (args) => wire(`create ${String(args.clientRef)}`, alive, () => server.createExpense(String(args.clientRef))),
      findExpenseByRef: async () => null,
      generateUploadUrl: (expenseId) => wire(`url ${expenseId}`, alive, () => server.generateUploadUrl(expenseId)),
      lookUp: (expenseId) =>
        wire(`look ${expenseId}`, alive, () => {
          const row = server.lookUp(expenseId);
          tell(expenseId);
          if (row?.approved && row.receiptId) approvedSeen.add(expenseId);
          return row;
        }),
      now: () => server.now,
      parts: {
        finish: (uploadId) =>
          wire(`finish ${uploadId}`, alive, () => {
            const upload = server.uploads.get(uploadId);
            const expenseId = guard(upload?.args.expenseId ?? '');
            const previous = receiptOf(expenseId);
            const before = server.attached.length;
            const answer = server.finish(uploadId);
            if (server.attached.length > before && previous) {
              if (!agreed.has(previous)) fail('a');
              events.replacedAgreed += 1;
            }
            tell(expenseId);
            if (answer.state === 'incomplete') wanted.set(uploadId, new Set(answer.missingParts));
            return answer;
          }),
        interruptible: (can) => {
          mayStop = can;
        },
        isCurrent: () => true,
        onArrived: (percent) => {
          if (percent !== null && (percent < 0 || percent > 100)) fail('percent');
        },
        online: () => true,
        othersDue: () => mayPass(read(), server.now, 'staff_1').length > 0,
        othersOpen: () => othersOpen(read(), sending, 'staff_1'),
        postPart: (part) =>
          wire(`part ${part.uploadId}/${part.index}`, alive, () => {
            guard(part.uploadId);
            const answer = server.postPart(part);
            if (answer.status === 200) arrivedParts += 1;
            // A part goes once for each time the server asked for it; a new token is the only reason to repeat it.
            if (answer.status !== 401 && !wanted.get(part.uploadId)?.delete(part.index)) fail('d');
            return answer;
          }).catch((error: unknown) => {
            if (error instanceof BusyPart) return { body: JSON.stringify({ error: 'TRY_AGAIN' }), status: 503 };
            throw error;
          }),
        readReceipt: async (receipt) => {
          const bytes = photos.get(receipt.fileName.slice(0, -4))! as Uint8Array<ArrayBuffer>;
          return { bytes, sha256: sha256(bytes) };
        },
        start: (args) =>
          wire(`start ${args.expenseId}${args.replaces ? ` replaces ${args.replaces}` : ''}`, alive, () => {
            guard(args.expenseId);
            if (withoutFunctions) throw new Error("[CONVEX M(crm/expenseAttachments:startProofUpload)] Could not find public function for 'crm/expenseAttachments:startProofUpload'");
            if (args.replaces && !agreed.has(args.replaces)) fail('a');
            // Every answer but a refusal, "too large" and "too many" included, comes after the server looked.
            tell(args.expenseId);
            const answer = server.start(args);
            if (answer.state === 'open') {
              if (answer.missingParts.length * answer.partBytes < args.fileSize) events.reused += 1;
              wanted.set(answer.uploadId, new Set(answer.missingParts));
            }
            return answer;
          }),
        stop: () => stop.signal,
        token: async () => [...server.tokens][0]!,
      },
      save: async (next) => {
        if (!alive.is) throw new Killed();
        write(read().map((old) => (old.id === next.id ? next : old)));
      },
      submitExpense: (expenseId) =>
        wire(`submit ${expenseId}`, alive, () => {
          // A deleted expense takes no submit; asking is how the app gets the server's words for it.
          const deleted = server.expenses.get(expenseId)?.deleted;
          if (!deleted && !told.get(expenseId)?.receipt) fail('b');
          if (!deleted && approvedSeen.has(expenseId)) fail('e: starts the review of an approved expense again');
          submitArrived.add(expenseId);
          if (saved(expenseId)?.keeps !== undefined && !asked.has(expenseId)) fail('b: the kept receipt was not looked for');
          server.submit(expenseId);
        }),
      uploadReceipt: (_url, receipt) => {
        const id = receipt.fileName.slice(0, -4);
        // Whether it came to an end or the app was killed: one whole try, then parts, unless they were given up.
        const old = read().find((candidate) => candidate.id === id);
        if (triedWhole.has(id) && !withoutFunctions && !old?.parts?.gaveUp && !asked.has(old?.expenseId ?? '')) fail('f: goes whole again without trying parts');
        triedWhole.add(id);
        return wire(`whole ${receipt.fileName}`, alive, () => server.upload(photos.get(id)!));
      },
    };
    const mine = (receiptId: string) => ![...happened].some((entry) => entry.includes(`attaches ${receiptId} `));
    const before = new Map(read().map((old) => [old.id, old]));
    const arrivedBefore = arrivedParts;
    const requestsBefore = requests;
    const steppedAside = await drainOutbox({
      claim: (id) => {
        sending = id;
        // Now and then the person deletes the expense while its receipt is on the way.
        if (trouble > 0 && chance(0.03)) {
          void Promise.resolve().then(() => {
            if (!mayStop) return;
            stop.abort();
            happened.push(`person deletes ${id}`);
            write(read().filter((old) => old.id !== id));
          });
        }
        return !stop.signal.aborted;
      },
      deps,
      isCurrent: () => alive.is,
      items: read(),
      onSettled: () => undefined,
      release: () => {
        sending = null;
      },
      staffId: 'staff_1',
    });
    // Three expenses of at most 10 parts each: a run is never a loop.
    if (requests - requestsBefore > 120) fail('c: a run does not end');
    if (!alive.is || stop.signal.aborted) return;
    if (steppedAside) {
      events.aside += 1;
      if (!read().some((left) => mayPass([left], server.now, 'staff_1').length > 0)) fail('c: steps aside for nobody');
      return;
    }
    for (const now of read()) {
      const old = before.get(now.id);
      // Filed during this run: the next one is the first that may send it.
      if (!old) continue;
      if (now.status !== 'pending' || old.nextAttemptAt > server.now) continue;
      const pause = now.nextAttemptAt - server.now;
      if (pause < 30_000) fail('c: no pause');
      const headway = now.stage !== old.stage || arrivedParts > arrivedBefore;
      if (!headway && now.attempts <= old.attempts) fail('c: the pause does not grow');
    }
  }

  /** A new expense, while others may be on their way. */
  function files() {
    if (photos.size > 2 || trouble <= 0) return;
    photos.set('ob_3', Uint8Array.from({ length: 5 + below(26) }, (_, index) => 100 + index));
    write([...read(), item('ob_3')]);
    happened.push('person files ob_3');
  }

  /** The person answers a question, sometimes days later, or tries a refused expense again. */
  function person() {
    write(
      read().map((old) => {
        if (old.status !== 'needsAttention') return old;
        if (old.otherReceipt === undefined) return trouble > 0 && chance(0.3) ? retryNow(old, server.now) : old;
        if (trouble > 0 && chance(0.3)) return old;
        if (chance(0.2)) server.now += 4 * DAY_MS;
        if (chance(0.5)) {
          agreed.add(old.otherReceipt);
          happened.push(`person: my photo over ${old.otherReceipt}`);
          return chooseReceipt(old, 'mine', server.now);
        }
        happened.push(`person: keep ${old.otherReceipt}`);
        return chooseReceipt(old, 'theirs', server.now);
      })
    );
  }

  return {
    async play() {
      for (let round = 0; round < 120; round += 1) {
        await run();
        if (broken) throw broken;
        person();
        const pending = read().filter((left) => left.status === 'pending');
        const refusedOnly = read().every((left) => left.status === 'done' || (left.status === 'needsAttention' && left.otherReceipt === undefined));
        if (pending.length === 0 && refusedOnly) return { disk: read(), events, happened, server, submitArrived };
        if (pending.length > 0) server.now = Math.max(server.now + 1000, Math.min(...pending.map((left) => left.nextAttemptAt)));
      }
      return fail('c: an expense neither ends nor gets through');
    },
  };
}

it(`holds over ${SEEDS} random orders`, async () => {
  const seen = { aside: 0, attach: 0, crash: 0, done: 0, kill: 0, refused: 0, replacedAgreed: 0, reused: 0 };
  const words = new Set<string>();
  for (let seed = 0; seed < SEEDS; seed += 1) {
    const { disk, events, happened, server, submitArrived } = await scenario(seed).play();
    for (const item of disk) {
      if (item.status === 'done') {
        seen.done += 1;
        expect(server.expenses.get(item.expenseId)).toMatchObject({ submitted: true });
      } else {
        // The only end without a submit: the office deleted or approved the expense meanwhile.
        seen.refused += 1;
        const expense = server.expenses.get(item.expenseId!)!;
        if (item.stage === 'attached' && !expense.deleted && expense.receipt && submitArrived.has(item.expenseId!)) throw new Error(`Seed ${seed}: calls a submitted expense refused (${item.problem})`);
        if (!item.final && item.status === 'needsAttention') throw new Error(`Seed ${seed}: offers a try again that cannot work`);
        if (!expense.deleted && !expense.approved) throw new Error(`Seed ${seed}: refused for no reason (${item.problem})`);
      }
    }
    seen.aside += events.aside;
    seen.attach += events.attach;
    seen.crash += events.crash;
    seen.kill += events.kill;
    seen.replacedAgreed += events.replacedAgreed;
    seen.reused += events.reused;
    for (const entry of happened) words.add(entry.replace(/\w+_\d+(\/\d+)?(\.jpg)?/g, '#'));
  }
  // The orders reach what they are for; without this a test that does nothing would pass too.
  expect(seen.done).toBeGreaterThan(SEEDS);
  for (const count of Object.values(seen)) expect(count).toBeGreaterThan(50);
  expect([...words]).toEqual(
    expect.arrayContaining(['part #', 'part # lost', 'part # arrives, answer lost', 'part # crashes', 'start # crashes', 'finish # crashes', 'look #', 'attach # crashes', 'finish # arrives, answer lost, app killed', 'start # replaces #', 'token runs out', 'a kept part is wrong', 'person deletes #', 'person: keep #', 'office deletes #', 'office approves #'])
  );
  // Two seconds alone; a busy machine takes several times that.
}, 60_000);
