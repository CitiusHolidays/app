import type { FeedbackComments } from '@citius/backend/customer';

import { answerCount, arrived, type DraftPhoto, type FeedbackDraft, photosLeft, sameWords, type Sending, trimmed, withPhoto } from './draft';
import { isFinal, type Problem, stopsAll, wordsProblem } from './problems';

export interface SendDeps {
  /** Whether the phone has a connection to try. */
  online: () => boolean;
  /** The draft as it is now, or null when it has gone (signed out): the run then ends without a trace. */
  read: () => FeedbackDraft | null;
  /** Sends one photo; `number` is its place among them. Never throws. */
  sendPhoto: (photo: DraftPhoto, number: number) => Promise<Problem | null>;
  sendWords: (id: string, comments: FeedbackComments) => Promise<unknown>;
  show: (sending: Sending | null) => void;
  /** Resolves after the longest the words may take. */
  wait: () => Promise<void>;
  write: (next: FeedbackDraft) => void;
}

const TOO_LONG = Symbol('no answer in time');

type WordsAnswer = { late: Promise<unknown> | null; problem: Problem | null };

/** Sends these words once. After `wait` with no answer it stops waiting; `late` still settles if one comes. */
async function ask(deps: SendDeps, id: string, comments: FeedbackComments): Promise<WordsAnswer> {
  try {
    const request = deps.sendWords(id, comments);
    // Its failure is read below, or by whoever takes `late`; never left unhandled.
    request.catch(() => undefined);
    const answer = await Promise.race([request, deps.wait().then(() => TOO_LONG)]);
    return answer === TOO_LONG ? { late: request, problem: { code: 'network' } } : { late: null, problem: null };
  } catch (error) {
    return { late: null, problem: wordsProblem(error) };
  }
}

/** An answer that came after the wait for it was over: those words did arrive, whatever has been written since. */
function takeLate(deps: SendDeps, { late }: WordsAnswer, version: FeedbackComments) {
  const take = () => {
    const draft = deps.read();
    if (draft?.words === 'writing') deps.write(arrived(draft, version));
  };
  void late?.then(take, () => undefined);
}

/**
 * Citius has feedback already. Is it this phone's? The words sent before are asked about again, as
 * they were: taken, they are the ones it has. Only when it refuses every one of them as already sent
 * did the feedback come from elsewhere; any other answer leaves it open.
 */
async function whose(deps: SendDeps, draft: FeedbackDraft, tried: FeedbackComments | null): Promise<Problem | { version: FeedbackComments } | 'elsewhere'> {
  for (const earlier of draft.asked) {
    if (tried && sameWords(earlier, tried)) continue;
    const answer = await ask(deps, draft.id, earlier);
    if (!answer.problem) return { version: earlier };
    takeLate(deps, answer, earlier);
    if (answer.problem.code !== 'alreadySent') return answer.problem;
  }
  return 'elsewhere';
}

/** The words. True once they are with Citius. */
async function words(deps: SendDeps): Promise<boolean> {
  const draft = deps.read();
  if (!draft || draft.words === 'elsewhere') return false;
  if (draft.words === 'arrived') return true;
  if (!deps.online()) {
    deps.write({ ...draft, problem: { code: 'offline' } });
    return false;
  }
  const comments = trimmed(draft.comments);
  // All taken out since: there is nothing new to send, only the earlier words to ask about.
  if (draft.asked.length && !answerCount(comments)) return check(deps);
  const asked = draft.asked.some((earlier) => sameWords(earlier, comments)) ? draft.asked : [...draft.asked, comments];
  // Noted before they go: the app may be closed before the answer comes.
  deps.write({ ...draft, asked, problem: null });
  deps.show({ photos: draft.photos.length, step: 'words' });
  const answer = await ask(deps, draft.id, comments);
  const { problem } = answer;
  if (problem?.code === 'alreadySent') return decide(deps, draft, await whose(deps, draft, comments));
  const now = deps.read();
  if (!now) return false;
  // A late answer to earlier words came meanwhile: those are the ones Citius has, and these are only here.
  if (now.words !== 'writing') return now.words === 'arrived';
  if (!problem) {
    deps.write(arrived(now, comments));
    return true;
  }
  // Refused, they are not with Citius; with no answer they may be.
  deps.write({ ...now, asked: problem.code === 'network' ? asked : draft.asked, problem });
  takeLate(deps, answer, comments);
  return false;
}

/** Takes in whose the feedback is that Citius has. While that is not known, everything stays as it was. True when it is ours. */
function decide(deps: SendDeps, before: FeedbackDraft, answer: Awaited<ReturnType<typeof whose>>) {
  const now = deps.read();
  // A late answer may have settled it meanwhile.
  if (!now || now.words !== 'writing') return now?.words === 'arrived';
  if (answer === 'elsewhere') deps.write({ ...now, asked: [], problem: null, words: 'elsewhere' });
  else if ('version' in answer) deps.write(arrived(now, answer.version));
  else deps.write({ ...now, asked: before.asked, problem: answer });
  return typeof answer === 'object' && 'version' in answer;
}

/**
 * Asks Citius which of the words sent from this phone it has, when an answer was lost. It asks only
 * about those, as they were: what has been written or chosen since goes nowhere. True when it has some.
 */
async function check(deps: SendDeps): Promise<boolean> {
  const draft = deps.read();
  if (!draft || draft.words !== 'writing' || !draft.asked.length) return draft?.words === 'arrived';
  if (!deps.online()) {
    deps.write({ ...draft, problem: { code: 'offline' } });
    return false;
  }
  deps.write({ ...draft, problem: null });
  deps.show({ step: 'check' });
  return decide(deps, draft, await whose(deps, draft, null));
}

/** The check alone, which needs no tap: it sends nothing new, and photos wait on the page that follows. */
export async function checkFeedback(deps: SendDeps) {
  try {
    await check(deps);
  } finally {
    deps.show(null);
  }
}

/** One photo; when Citius wants the words first, they go again (the same id adds nothing) and then the photo once more. */
async function photo(deps: SendDeps, item: DraftPhoto, number: number): Promise<Problem | null> {
  if (!deps.online()) return { code: 'offline' };
  const problem = await deps.sendPhoto(item, number);
  if (problem?.code !== 'wordsFirst') return problem;
  const draft = deps.read();
  const comments = draft?.asked.at(-1);
  if (!draft || !comments || (await ask(deps, draft.id, comments)).problem) return problem;
  return deps.sendPhoto(item, number);
}

/** The photos not there yet, one at a time. What stops one stops only that one, unless it holds for them all. */
async function photos(deps: SendDeps, only: string | null) {
  const waiting = photosLeft(deps.read() ?? NOTHING).filter((item) => (only ? item.id === only : !isFinal(item.problem)));
  for (const [index, item] of waiting.entries()) {
    deps.show(only ? { photoId: only, step: 'photo' } : { of: waiting.length, photo: index + 1, step: 'photos' });
    // One at a time, on purpose: a slow link carries one photo sooner than eight together.
    const problem = await photo(deps, item, (deps.read()?.photos.findIndex(({ id }) => id === item.id) ?? 0) + 1);
    const draft = deps.read();
    if (!draft) return;
    if (problem && stopsAll(problem)) {
      const left = new Set(waiting.slice(index).map(({ id }) => id));
      const same = (each: DraftPhoto) => left.has(each.id) || (isFinal(problem) && !each.sent);
      deps.write({ ...draft, photos: draft.photos.map((each) => (same(each) ? { ...each, problem } : each)) });
      return;
    }
    deps.write(withPhoto(draft, item.id, { problem, sent: problem === null }));
  }
}

const NOTHING = { photos: [] as DraftPhoto[] } as FeedbackDraft;

/**
 * Sends a trip's feedback: the words, then the photos one by one. Everything it learns is written to
 * the draft as it learns it, so it can stop anywhere (no answer, the app closed) and be asked
 * again: what has arrived is never sent twice. With `only`, one photo is tried again alone.
 */
export async function sendFeedback(deps: SendDeps, only: string | null = null) {
  try {
    if (await words(deps)) await photos(deps, only);
  } finally {
    deps.show(null);
  }
}
