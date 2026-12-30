import { CUSTOMER_ERRORS } from '@citius/backend/customer';
import { ConvexError } from 'convex/values';

import { en } from '@/i18n/locales/en';

import { PHOTO_PROBLEM, photoProblem, problemShown, type ProblemCode, WORDS_PROBLEM, wordsProblem } from './problems';

describe('why feedback did not go', () => {
  it('reads each refusal of the words', () => {
    expect([CUSTOMER_ERRORS.unauthorized, CUSTOMER_ERRORS.feedbackNotYours, CUSTOMER_ERRORS.feedbackClosed, CUSTOMER_ERRORS.feedbackAlreadySent].map((code) => wordsProblem(new ConvexError(code)).code)).toEqual(['signIn', 'notYours', 'closed', 'alreadySent']);
    expect(wordsProblem(new ConvexError('Add a comment in at least one section.'))).toEqual({ code: 'says', text: 'Add a comment in at least one section.' });
    expect(wordsProblem(new TypeError('Network request failed'))).toEqual({ code: 'network' });
  });

  it.each([
    [401, 'signIn'],
    [403, 'notYours'],
    [409, 'wordsFirst'],
    [410, 'closed'],
    [413, 'tooLarge'],
    [429, 'tooMany'],
    [500, 'network'],
  ])('reads an upload answered %i as %s', (code, problem) => {
    expect(photoProblem(code, '{"error":"X"}')).toEqual({ code: problem });
  });

  it('shows a sentence from Citius as it came, and takes a 201 as arrived', () => {
    expect(photoProblem(400, '{"error":"You can add up to 8 photos."}')).toEqual({ code: 'says', text: 'You can add up to 8 photos.' });
    expect(photoProblem(400, 'not json')).toEqual({ code: 'network' });
    expect(photoProblem(201, '{"photoCount":1,"success":true}')).toBeNull();
  });

  it('has its own plain words for every refusal Citius can give', () => {
    const own = (codes: readonly (keyof typeof WORDS_PROBLEM)[], table: typeof WORDS_PROBLEM) => new Set(codes.map((code) => en[table[code]])).size;
    const words = ['signIn', 'notYours', 'closed', 'alreadySent', 'network', 'offline'] as const;
    const photo = ['signIn', 'notYours', 'wordsFirst', 'closed', 'tooLarge', 'tooMany', 'network', 'offline', 'missing'] as const;
    expect(own(words, WORDS_PROBLEM)).toBe(words.length);
    expect(own(photo, PHOTO_PROBLEM)).toBe(photo.length);
  });

  it('says that the answers are saved after every send that failed, once, and never beside another title', () => {
    const saved = (shown: ReturnType<typeof problemShown>) => Number(shown!.kept) + Number(typeof shown!.body === 'string' && /saved on this phone/.test(en[shown!.body]));
    for (const code of Object.keys(WORDS_PROBLEM) as ProblemCode[]) {
      // Feedback given elsewhere has a page of its own.
      if (code === 'alreadySent') continue;
      expect([code, saved(problemShown({ open: true, problem: { code }, unsure: false }))]).toEqual([code, 1]);
    }
    expect(saved(problemShown({ open: true, problem: { code: 'says', text: 'No.' }, unsure: false }))).toBe(1);
    expect(problemShown({ open: true, problem: { code: 'signIn' }, unsure: true })!.kept).toBe(false);
    expect(problemShown({ open: false, problem: null, unsure: false })!.kept).toBe(false);
  });
});
