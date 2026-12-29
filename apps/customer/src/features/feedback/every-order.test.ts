import { CUSTOMER_ERRORS, type FeedbackComments } from '@citius/backend/customer';
import { createMemoryStore, LiveStore } from '@citius/data';
import { act, renderHook } from '@testing-library/react-native';
import { ConvexError } from 'convex/values';

import { answerCount, draftKey, newerWords, readDraft, trimmed } from './draft';
import { showSending } from './sending';
import { useFeedback } from './use-feedback';

/**
 * The feedback form driven through every order of what a traveller, the network and the phone can do,
 * on the real hook, sender and store. After every step two things must hold: every word ever written
 * is with Citius or can still be read here, and nothing has left the phone that was not on it when
 * Send or Try again was tapped.
 */

const mockSend = jest.fn();
const mockPhoto = jest.fn();
let mockLive: LiveStore;
let mockIds = 0;

jest.mock('expo-crypto', () => ({ randomUUID: () => `id-${(mockIds += 1)}` }));
jest.mock('convex/react', () => ({ useMutation: () => mockSend }));
jest.mock('@citius/ui', () => ({ haptic: jest.fn() }));
jest.mock('@/lib/safe-log', () => ({ logEvent: jest.fn() }));
jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://www.citiusholidays.com' }));
jest.mock('@/lib/app-store', () => {
  const { useLiveValue } = jest.requireActual('@citius/data');
  return { useAppStore: () => ({ live: mockLive }), useStoredValue: (key: string, initial: unknown) => useLiveValue(mockLive, key, initial) };
});
jest.mock('@/features/session/session', () => ({ useCustomerSession: () => ({ online: true }) }));
jest.mock('@/specimens/use-specimen', () => ({ useSeed: () => 'off' }));
jest.mock('./photo-files', () => ({ deletePhoto: jest.fn(), keepPhoto: async (_photo: unknown, id: string) => `${id}.jpg` }));
jest.mock('./photo-upload', () => ({ sendPhoto: (_trip: string, photo: { id: string }) => mockPhoto(photo.id) }));
jest.mock('./pick-photos', () => ({ pickPhotos: async () => [{ uri: 'file:///picked.heic' }] }));

const TRIP = 'trip-bali';

const STEPS = {
  open: 'the form is opened',
  type: 'a word is added',
  photo: 'a photo is added',
  tap: 'Send, or Try again, is tapped',
  answer: 'Citius answers',
  noAnswer: 'no answer comes in time',
  late: 'the answer comes late',
  lateLost: 'the late words arrive, but not the answer',
  fail: 'the words are dropped on the way',
  failLost: 'the words arrive, the answer is dropped',
  restart: 'the app is restarted, what was on its way is lost',
  restartArrived: 'the app is restarted, what was on its way arrives',
  close: 'the form is closed',
} as const;
type Step = keyof typeof STEPS;

interface Request {
  comments: FeedbackComments;
  id: string;
  reject: (error: unknown) => void;
  resolve: (value?: unknown) => void;
  /** The app has stopped waiting for it. */
  timedOut: boolean;
}

/** Lets everything that can settle by itself settle, effects included. */
const settle = () => act(async () => jest.advanceTimersByTimeAsync(0));

/** One phone and one Citius, from an empty form on. */
async function world(photoFails: () => boolean) {
  const disk = createMemoryStore();
  mockLive = new LiveStore(disk);
  showSending(TRIP, null);
  jest.clearAllTimers();
  let form: Awaited<ReturnType<typeof renderHook<ReturnType<typeof useFeedback>, 'open' | 'sent'>>> | null = null;
  let requests: Request[] = [];
  /** The feedback Citius has: the first to reach it. */
  let has: Pick<Request, 'comments' | 'id'> | null = null;
  let written = 0;
  /** What was on the phone whenever Send or Try again was tapped. */
  const tapped = { photos: new Set<string>(), words: new Set<string>() };
  const faults: string[] = [];

  mockSend.mockImplementation(({ clientFeedbackId: id, comments }: { clientFeedbackId: string; comments: FeedbackComments }) => {
    if (!tapped.words.has(JSON.stringify(comments))) faults.push(`words left the phone before a tap: "${comments.overall}"`);
    return new Promise((resolve, reject) => requests.push({ comments, id, reject, resolve, timedOut: false }));
  });
  mockPhoto.mockImplementation(async (id: string) => {
    if (!tapped.photos.has(id)) faults.push('a photo left the phone before a tap');
    return photoFails() ? { code: 'network' } : null;
  });

  const status = () => (has ? 'sent' : 'open');
  /** The words reach Citius. Whether it takes them as its own. */
  const reach = ({ comments, id }: Request) => {
    has ??= { comments, id };
    return has.id === id && JSON.stringify(has.comments) === JSON.stringify(comments);
  };
  const answer = (request: Request) => {
    requests = requests.filter((each) => each !== request);
    if (reach(request)) request.resolve();
    else request.reject(new ConvexError(CUSTOMER_ERRORS.feedbackAlreadySent));
  };
  const awaited = () => requests.find((request) => !request.timedOut);
  const overdue = () => requests.find((request) => request.timedOut);
  const kept = async () => readDraft(await disk.getJSON(draftKey(TRIP)));
  const writing = () => form !== null && form.result.current.stage === 'form' && !has;

  /** The steps that can happen now. */
  function next(): Step[] {
    const now = form?.result.current;
    const canTap = now && !now.sending && (now.stage === 'photosLeft' || (now.stage === 'form' && (now.unsure || answerCount(now.draft.comments) > 0)));
    const can: Record<Step, unknown> = {
      open: !form,
      type: writing(),
      photo: writing() && now!.draft.photos.length < 2,
      tap: canTap,
      answer: awaited(),
      noAnswer: awaited(),
      late: overdue(),
      lateLost: overdue(),
      fail: awaited(),
      failLost: awaited(),
      restart: written || form,
      restartArrived: requests.length,
      close: form,
    };
    return (Object.keys(can) as Step[]).filter((step) => can[step]);
  }

  async function restart() {
    await form?.unmount();
    form = null;
    requests = [];
    // What was in the app's memory goes; what is on the disk stays.
    showSending(TRIP, null);
    jest.clearAllTimers();
    mockLive = new LiveStore(disk);
  }

  const happen: Record<Step, () => Promise<unknown> | void> = {
    open: async () => {
      form = await renderHook((state: 'open' | 'sent') => useFeedback(TRIP, { closesAt: null, state }), { initialProps: status() });
    },
    type: () => {
      written += 1;
      const { draft, setComment } = form!.result.current;
      setComment('overall', `${draft.comments.overall} word${written}`);
    },
    photo: () => form!.result.current.addPhotos(),
    tap: () => {
      const { draft, send } = form!.result.current;
      tapped.words.add(JSON.stringify(trimmed(draft.comments)));
      for (const { id } of draft.photos) tapped.photos.add(id);
      void send();
    },
    answer: () => answer(awaited()!),
    noAnswer: async () => {
      awaited()!.timedOut = true;
      await jest.advanceTimersByTimeAsync(30_000);
    },
    late: () => answer(overdue()!),
    lateLost: () => {
      const request = overdue()!;
      reach(request);
      requests = requests.filter((each) => each !== request);
    },
    fail: () => {
      const request = awaited()!;
      requests = requests.filter((each) => each !== request);
      request.reject(new TypeError('dropped'));
    },
    failLost: () => {
      const request = awaited()!;
      reach(request);
      requests = requests.filter((each) => each !== request);
      request.reject(new TypeError('dropped'));
    },
    restart,
    restartArrived: () => {
      reach(requests[0]!);
      return restart();
    },
    close: async () => {
      await form!.unmount();
      form = null;
    },
  };

  /** Every word written so far is with Citius, or in front of the traveller, or (the form closed) on the phone. */
  async function check() {
    const now = form?.result.current;
    if (now && !now.loaded) faults.push('the form does not load');
    const draft = now ? now.draft : await kept();
    const inFields = !now ? draft?.words === 'writing' : now.stage === 'form' || now.stage === 'sending';
    const here = !draft ? '' : inFields ? draft.comments.overall : newerWords(draft).map(({ text }) => text).join(' ');
    const words = new Set(`${here} ${has?.comments.overall ?? ''}`.split(/\s+/));
    for (let word = 1; word <= written; word += 1) if (!words.has(`word${word}`)) faults.push(`word${word} is lost`);
  }

  return {
    end: async () => {
      await form?.unmount();
      jest.clearAllTimers();
    },
    next,
    /** Takes one step, and says the first thing that is wrong after it. */
    take: async (step: Step) => {
      // Mounting and unmounting bring their own `act`.
      if (step === 'open' || step === 'close' || step === 'restart' || step === 'restartArrived') await happen[step]();
      else await act(async () => happen[step]());
      await settle();
      if (form) await form.rerender(status());
      await settle();
      await check();
      return faults[0] ?? null;
    },
  };
}

/** Long enough for the shortest order known to have lost words (eight): all of those are run. Beyond it, this many are picked. */
const STEPS_IN_FULL = 8;
const PICKED = 1000;
const STEPS_PICKED = 16;

/** The same numbers on every run, so an order that fails can be followed again. */
function dice(start: number) {
  let at = start;
  return () => (at = (at * 48271) % 2147483647) / 2147483647;
}

interface Tally {
  failed: number;
  first: string | null;
  orders: number;
}

const told = (order: readonly Step[], fault: string) => `${fault}, after: ${order.map((step) => STEPS[step]).join('; ')}`;

/** Every order of `length` steps that starts with an empty form, each run once: at its end a run goes on with the first step that can follow, and leaves the others for later. */
async function every(length: number, tally: Tally) {
  const waiting: Step[][] = [['open']];
  for (let start = waiting.pop(); start; start = waiting.pop()) {
    const one = await world(() => false);
    const order: Step[] = [];
    let fault: string | null = null;
    while (order.length < length && !fault) {
      let step = start[order.length];
      if (!step) {
        const [first, ...others] = one.next();
        waiting.push(...others.map((other) => [...order, other]));
        step = first!;
      }
      order.push(step);
      fault = await one.take(step);
    }
    await one.end();
    tally.orders += 1;
    if (fault) {
      tally.failed += 1;
      tally.first ??= told(order, fault);
    }
  }
}

/** `count` longer orders, picked by the dice. */
async function some(count: number, length: number, roll: () => number, tally: Tally) {
  for (let run = 0; run < count; run += 1) {
    const one = await world(() => roll() < 0.3);
    const order: Step[] = [];
    let fault: string | null = null;
    while (order.length < length && !fault) {
      const can = one.next();
      const step = can[Math.floor(roll() * can.length)]!;
      order.push(step);
      fault = await one.take(step);
    }
    await one.end();
    tally.orders += 1;
    if (fault) {
      tally.failed += 1;
      tally.first ??= told(order, fault);
    }
  }
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it(`loses no word and sends nothing before a tap, in every order of ${STEPS_IN_FULL} steps`, async () => {
  const tally: Tally = { failed: 0, first: null, orders: 0 };
  await every(STEPS_IN_FULL, tally);
  expect(tally).toMatchObject({ failed: 0, first: null });
  // Not passing for want of orders.
  expect(tally.orders).toBeGreaterThan(8000);
}, 120_000);

it('loses no word and sends nothing before a tap, in longer orders picked at random', async () => {
  const tally: Tally = { failed: 0, first: null, orders: 0 };
  await some(PICKED, STEPS_PICKED, dice(1), tally);
  expect(tally).toMatchObject({ failed: 0, first: null });
}, 120_000);
