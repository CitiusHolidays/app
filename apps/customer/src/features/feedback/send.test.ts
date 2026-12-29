import { CUSTOMER_ERRORS } from '@citius/backend/customer';
import { ConvexError } from 'convex/values';

import { type DraftPhoto, type FeedbackDraft, newDraft, newerWords, sameWords, type Sending, settled, stageOf, tidied, trimmed, withComment } from './draft';
import type { Problem } from './problems';
import { checkFeedback, sendFeedback, type SendDeps } from './send';

const photo = (id: string): DraftPhoto => ({ id, name: `${id}.jpg`, problem: null, sent: false });
const words = (overall: string) => ({ ...newDraft('x').comments, overall });

const turn = () => new Promise<void>((resolve) => setImmediate(() => resolve()));

/** A phone with one draft, and a Citius that answers as told. What the draft holds is what a restart would find. */
function phone(start: Partial<FeedbackDraft> = {}) {
  const calls: string[] = [];
  const shown: (Sending | null)[] = [];
  const state = { draft: { ...newDraft('one'), comments: words(' Calm '), ...start } as FeedbackDraft | null };
  const deps: SendDeps = {
    online: () => true,
    read: () => state.draft,
    sendPhoto: jest.fn(async (item: DraftPhoto) => {
      calls.push(item.id);
      return null as Problem | null;
    }),
    sendWords: jest.fn(async (id: string, comments) => {
      calls.push(`words:${id}:${comments.overall}`);
    }),
    show: (sending) => shown.push(sending),
    wait: () => new Promise<void>(() => undefined),
    write: (next) => {
      state.draft = next;
    },
  };
  return { calls, deps, shown, state };
}

const refuse = (code: string) => async () => {
  throw new ConvexError(code);
};

describe('sending feedback', () => {
  it('sends the words first, trimmed, then the photos one by one, and keeps no words afterwards', async () => {
    const { calls, deps, shown, state } = phone({ photos: [photo('a'), photo('b')] });
    await sendFeedback(deps);
    expect(calls).toEqual(['words:one:Calm', 'a', 'b']);
    expect(shown).toEqual([{ photos: 2, step: 'words' }, { of: 2, photo: 1, step: 'photos' }, { of: 2, photo: 2, step: 'photos' }, null]);
    expect(state.draft).toMatchObject({ answered: 1, words: 'arrived' });
    const { draft, files } = tidied(state.draft!)!;
    expect(files).toEqual(['a.jpg', 'b.jpg']);
    expect(draft).toMatchObject({ answered: 1, asked: [], comments: words('') });
    expect(tidied(draft)).toBeNull();
  });

  it('never has two photos on their way at once', async () => {
    const { deps } = phone({ photos: ['a', 'b', 'c'].map(photo) });
    let going = 0;
    let most = 0;
    deps.sendPhoto = async () => {
      most = Math.max(most, (going += 1));
      await Promise.resolve();
      going -= 1;
      return null;
    };
    await sendFeedback(deps);
    expect(most).toBe(1);
  });

  it('keeps words that did not go, with their id, and sends no photo before them', async () => {
    const { calls, deps, state } = phone({ photos: [photo('a')] });
    const works = deps.sendWords;
    deps.sendWords = async () => {
      throw new TypeError('no connection');
    };
    await sendFeedback(deps);
    expect(calls).toEqual([]);
    expect(state.draft).toMatchObject({ comments: words(' Calm '), id: 'one', problem: { code: 'network' }, words: 'writing' });
    deps.sendWords = works;
    await sendFeedback(deps);
    expect(calls).toEqual(['words:one:Calm', 'a']);
  });

  it('tries nothing offline and says so', async () => {
    const { calls, deps, state } = phone();
    deps.online = () => false;
    await sendFeedback(deps);
    expect(calls).toEqual([]);
    expect(state.draft?.problem).toEqual({ code: 'offline' });
  });

  it('never sends words twice once they have arrived', async () => {
    const { calls, deps } = phone({ photos: [photo('a')], words: 'arrived' });
    await sendFeedback(deps);
    await sendFeedback(deps);
    expect(calls).toEqual(['a']);
  });

  it('goes on past one photo that fails, then tries that one alone', async () => {
    const { calls, deps, state } = phone({ photos: ['a', 'b', 'c'].map(photo) });
    const works = deps.sendPhoto;
    deps.sendPhoto = async (item, number) => (item.id === 'b' ? { code: 'network' } : works(item, number));
    await sendFeedback(deps);
    expect(state.draft?.photos.map(({ sent }) => sent)).toEqual([true, false, true]);
    expect(stageOf(state.draft!, { closesAt: null, state: 'sent' }, null)).toBe('photosLeft');
    calls.length = 0;
    deps.sendPhoto = works;
    await sendFeedback(deps, 'b');
    expect(calls).toEqual(['b']);
    expect(stageOf(state.draft!, { closesAt: null, state: 'sent' }, null)).toBe('thanks');
  });

  it.each<Problem['code']>(['closed', 'notYours', 'tooMany', 'signIn'])('stops at a photo refused for a reason they all share: %s', async (code) => {
    const { deps, state } = phone({ photos: ['a', 'b'].map(photo) });
    deps.sendPhoto = jest.fn(async () => ({ code }) as Problem);
    await sendFeedback(deps);
    expect(deps.sendPhoto).toHaveBeenCalledTimes(1);
    expect(state.draft?.photos.map(({ problem }) => problem?.code)).toEqual([code, code]);
  });

  it('sends the words again, as they were, when Citius wants them before a photo', async () => {
    const { calls, deps } = phone({ photos: [photo('a')] });
    const works = deps.sendPhoto;
    let first = true;
    deps.sendPhoto = async (item, number) => {
      if (!first) return works(item, number);
      first = false;
      return { code: 'wordsFirst' };
    };
    await sendFeedback(deps);
    expect(calls).toEqual(['words:one:Calm', 'words:one:Calm', 'a']);
  });

  it('knows its own words when the first answer was lost and they were changed since', async () => {
    const { deps, state } = phone({ asked: [words('First')], comments: words('Changed') });
    deps.sendWords = async (_id, comments) => {
      if (comments.overall !== 'First') throw new ConvexError(CUSTOMER_ERRORS.feedbackAlreadySent);
    };
    await sendFeedback(deps);
    expect(state.draft?.words).toBe('arrived');
    expect(newerWords(state.draft!)).toEqual([{ category: 'overall', has: 'First', text: 'Changed' }]);
  });

  it.each<[string, () => never, Problem['code']]>([
    ['is dropped', () => { throw new TypeError('dropped'); }, 'network'],
    ['meets a sign-in that has run out', () => { throw new ConvexError(CUSTOMER_ERRORS.unauthorized); }, 'signIn'],
    ['finds feedback closed', () => { throw new ConvexError(CUSTOMER_ERRORS.feedbackClosed); }, 'closed'],
  ])('decides nothing when asking again %s, and loses no word, photo or try', async (_name, fail, code) => {
    const { deps, state } = phone({ asked: [words('First')], comments: words('First, and more'), photos: [photo('a'), photo('b')] });
    deps.sendWords = async (_id, comments) => {
      if (comments.overall === 'First') fail();
      throw new ConvexError(CUSTOMER_ERRORS.feedbackAlreadySent);
    };
    await sendFeedback(deps);
    expect(state.draft).toMatchObject({ asked: [words('First')], comments: words('First, and more'), problem: { code }, words: 'writing' });
    expect(state.draft?.photos).toHaveLength(2);
    expect(tidied(state.draft!)).toBeNull();
    // The next try, with a connection, gets there.
    deps.sendWords = async (_id, comments) => {
      if (comments.overall !== 'First') throw new ConvexError(CUSTOMER_ERRORS.feedbackAlreadySent);
    };
    await sendFeedback(deps);
    expect(state.draft?.photos.every(({ sent }) => sent)).toBe(true);
    expect(newerWords(state.draft!)[0]?.text).toBe('First, and more');
  });

  it('takes feedback for another phone’s only when Citius refuses the first words as already sent too', async () => {
    const { deps, state } = phone({ asked: [words('First')], comments: words('Changed') });
    deps.sendWords = refuse(CUSTOMER_ERRORS.feedbackAlreadySent);
    await sendFeedback(deps);
    expect(state.draft?.words).toBe('elsewhere');
    expect(newerWords(state.draft!)).toEqual([{ category: 'overall', has: null, text: 'Changed' }]);
    expect(tidied(state.draft!)).toBeNull();
  });

  it('keeps answers added since when a late answer comes while they are being typed', async () => {
    const { deps, state } = phone();
    let answer: (value?: unknown) => void = () => undefined;
    deps.sendWords = () => new Promise((resolve) => (answer = resolve));
    deps.wait = async () => undefined;
    await sendFeedback(deps);
    state.draft = withComment(state.draft!, 'hotel', 'The lift was broken');
    answer();
    await new Promise<void>((resolve) => setImmediate(() => resolve()));
    expect(state.draft.words).toBe('arrived');
    expect(newerWords(state.draft)).toEqual([{ category: 'hotel', has: '', text: 'The lift was broken' }]);
    expect(tidied(state.draft)).toBeNull();
  });

  it('keeps answers added since when the late answer comes during a retry that then gets none', async () => {
    const { deps, state } = phone({ comments: words('First') });
    const answers: ((value?: unknown) => void)[] = [];
    let expire: () => void = () => undefined;
    deps.sendWords = () => new Promise((resolve) => answers.push(resolve));
    deps.wait = () => new Promise((resolve) => (expire = resolve));
    const first = sendFeedback(deps);
    expire();
    await first;
    state.draft = withComment(state.draft!, 'hotel', 'The lift was broken');
    const retry = sendFeedback(deps);
    answers[0]!();
    await turn();
    expire();
    await retry;
    expect(state.draft).toMatchObject({ asked: [words('First')], problem: null, words: 'arrived' });
    expect(newerWords(state.draft)).toEqual([{ category: 'hotel', has: '', text: 'The lift was broken' }]);
    expect(tidied(state.draft)).toBeNull();
  });

  it('asks about the words sent before when every answer has been taken out since, and sends no blanks', async () => {
    const { calls, deps, state } = phone({ asked: [words('First')], comments: words('') });
    await sendFeedback(deps);
    expect(calls).toEqual(['words:one:First']);
    expect(state.draft?.words).toBe('arrived');
  });

  it('notes the words before they go, for an app closed before the answer', async () => {
    const { deps, state } = phone();
    let noted: unknown;
    deps.sendWords = async () => {
      noted = state.draft?.asked;
    };
    await sendFeedback(deps);
    expect(noted).toEqual([words('Calm')]);
  });

  it('does not take feedback sent from another phone for its own, and sends it no photos', async () => {
    const { calls, deps, state } = phone({ photos: [photo('a')] });
    deps.sendWords = refuse(CUSTOMER_ERRORS.feedbackAlreadySent);
    await sendFeedback(deps);
    expect(calls).toEqual([]);
    expect(state.draft?.words).toBe('elsewhere');
    expect(stageOf(state.draft!, { closesAt: null, state: 'sent' }, null)).toBe('elsewhere');
  });

  it('stops waiting for an answer, and still takes one that comes late', async () => {
    const { deps, state } = phone();
    let answer: (value?: unknown) => void = () => undefined;
    deps.sendWords = () => new Promise((resolve) => (answer = resolve));
    deps.wait = async () => undefined;
    await sendFeedback(deps);
    expect(state.draft).toMatchObject({ problem: { code: 'network' }, words: 'writing' });
    answer();
    await new Promise<void>((resolve) => setImmediate(() => resolve()));
    expect(state.draft?.words).toBe('arrived');
  });

  it('writes nothing once the phone has been cleared', async () => {
    const { deps, state } = phone({ photos: [photo('a')] });
    deps.sendWords = async () => {
      state.draft = null;
    };
    await sendFeedback(deps);
    expect(state.draft).toBeNull();
    expect(deps.sendPhoto).not.toHaveBeenCalled();
  });
});

describe('asking what has arrived', () => {
  it('asks only about words that were sent, then stops: what came after stays here, and so do the photos', async () => {
    const { calls, deps, shown, state } = phone({ asked: [words('First'), words('Second')], comments: words('Second, and half a tho'), photos: [photo('a')] });
    const works = deps.sendWords;
    deps.sendWords = async (id, comments) => {
      await works(id, comments);
      if (comments.overall === 'First') throw new ConvexError(CUSTOMER_ERRORS.feedbackAlreadySent);
    };
    await checkFeedback(deps);
    expect(calls).toEqual(['words:one:First', 'words:one:Second']);
    expect(shown).toEqual([{ step: 'check' }, null]);
    expect(newerWords(state.draft!)).toEqual([{ category: 'overall', has: 'Second', text: 'Second, and half a tho' }]);
    expect(stageOf(state.draft!, { closesAt: null, state: 'sent' }, null)).toBe('photosLeft');
  });

  it('asks nothing for a draft that was never sent', async () => {
    const { calls, deps, state } = phone({ photos: [photo('a')] });
    const before = state.draft;
    await checkFeedback(deps);
    expect(calls).toEqual([]);
    expect(state.draft).toBe(before);
  });
});

/** The same numbers on every run, so a failure can be followed again. */
function dice(start: number) {
  let at = start;
  return () => (at = (at * 48271) % 2147483647) / 2147483647;
}

it('never loses or misreports a word, whatever the order of edits, lost and late answers, restarts and another phone', async () => {
  const roll = dice(1);
  const faults: string[] = [];
  for (let run = 0; run < 4000; run += 1) {
    // What Citius has: the first words to reach it, or another phone's.
    let has: string | null = null;
    let late: (() => void)[] = [];
    const log: string[] = [];
    const reach = (text: string) => (has ??= text) === text;
    const answerLate = () => late.splice(0).forEach((answer) => answer());
    const { deps, state } = phone({ comments: words('v0'), photos: roll() < 0.5 ? [photo('a')] : [] });
    deps.sendPhoto = async () => (roll() < 0.3 ? { code: 'network' } : null);
    deps.wait = async () => {
      if (roll() < 0.5) answerLate();
      await turn();
    };
    deps.sendWords = (_id, { overall }) => {
      const luck = roll();
      const refused = new ConvexError(CUSTOMER_ERRORS.feedbackAlreadySent);
      if (luck < 0.35) {
        // Lost on the way there, or on the way back.
        const reached = luck >= 0.2 && reach(overall);
        log.push(`${overall} lost${reached ? ' after arriving' : ''}`);
        return Promise.reject(new TypeError('dropped'));
      }
      log.push(`${overall} ${luck < 0.65 ? 'late' : 'answered'}`);
      if (luck < 0.65) return new Promise((resolve, reject) => late.push(() => (reach(overall) ? resolve(null) : reject(refused))));
      return reach(overall) ? Promise.resolve() : Promise.reject(refused);
    };
    for (let step = 1; step < 7 && !faults.length; step += 1) {
      const next = roll();
      if (next < 0.35 && state.draft!.words === 'writing') {
        state.draft = withComment(state.draft!, 'overall', `v${step}`);
        log.push(`edit v${step}`);
      } else if (next < 0.45) {
        late = [];
        log.push('restart');
        state.draft = settled(state.draft!, { closesAt: null, state: has ? 'sent' : 'open' });
        if (has) await checkFeedback(deps);
      } else if (next < 0.5) {
        has ??= 'another phone';
      } else if (next < 0.65) {
        answerLate();
        await turn();
      } else await sendFeedback(deps);
      const draft = state.draft!;
      const newer = newerWords(draft);
      if (draft.words === 'elsewhere' && has !== 'another phone') faults.push(`its own taken for another phone's: ${log.join(', ')}`);
      if (draft.words === 'arrived' && !has?.startsWith('v')) faults.push(`said to have arrived: ${log.join(', ')}`);
      if (draft.words === 'arrived' && newer.some((answer) => answer.has !== has)) faults.push(`wrong version named: ${log.join(', ')}`);
      if (draft.words === 'arrived' && !newer.length && !sameWords(trimmed(draft.comments), words(has ?? ''))) faults.push(`newer words not shown: ${log.join(', ')}`);
    }
  }
  expect(faults).toEqual([]);
});
