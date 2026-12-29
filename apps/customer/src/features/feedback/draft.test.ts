import { arrived, cardOf, newDraft, newerWords, readDraft, settled, stageOf, tidied, trimmed, withComment, withoutNewer } from './draft';

const status = (state: 'closed' | 'open' | 'sent') => ({ closesAt: null, state });
const empty = newDraft('one');
const written = withComment(empty, 'food', 'Good');

describe('where feedback stands', () => {
  it('shows nothing on the trip page for an older server or while closed', () => {
    expect(cardOf(null, undefined, null)).toBeNull();
    expect(cardOf(written, undefined, null)).toBeNull();
    expect(cardOf(null, status('closed'), null)).toBeNull();
  });

  it('asks while open and says sent after, from this phone or another', () => {
    expect(cardOf(null, status('open'), null)).toBe('ask');
    expect(cardOf(null, status('sent'), null)).toBe('sent');
    // The saved trip still says open: the draft knows better, so it is never asked for twice.
    expect(cardOf({ ...empty, words: 'arrived' }, status('open'), null)).toBe('sent');
  });

  it('keeps photos that did not go in reach from the trip page', () => {
    const photos = [{ id: 'a', name: 'a.jpg', problem: null, sent: false }];
    expect(cardOf({ ...empty, photos, words: 'arrived' }, status('sent'), null)).toBe('photosLeft');
  });

  it('does not guess whose feedback Citius has when words went out and no answer came', () => {
    const asked = { ...written, asked: [written.comments] };
    expect(settled(asked, status('sent'))).toBe(asked);
    expect(stageOf(asked, status('sent'), null)).toBe('form');
    expect(cardOf(asked, status('sent'), null)).toBe('unsure');
    expect(tidied(asked)).toBeNull();
    expect(stageOf(written, status('sent'), null)).toBe('elsewhere');
  });

  it('keeps words Citius does not have in reach until they are removed', () => {
    const newer = withComment(arrived(written, trimmed(written.comments)), 'hotel', 'Noisy');
    expect(cardOf(newer, status('sent'), null)).toBe('words');
    expect(tidied(newer)).toBeNull();
    const removed = withoutNewer(newer);
    expect(newerWords(removed)).toEqual([]);
    expect(cardOf(removed, status('sent'), null)).toBe('sent');
    expect(tidied(removed)?.draft).toMatchObject({ answered: 1, asked: [] });
    const elsewhere = settled(written, status('sent'));
    expect(cardOf(elsewhere, status('sent'), null)).toBe('words');
    expect(stageOf(withoutNewer(elsewhere), status('sent'), null)).toBe('thanks');
  });

  it('lets the files go once no photo is left to send, or none ever will be', () => {
    const photo = (id: string, sent: boolean) => ({ id, name: `${id}.jpg`, problem: null, sent });
    const some = { ...arrived(written, written.comments), photos: [photo('a', true), photo('b', false)] };
    expect(tidied(some)).toBeNull();
    // The refused one taken out: the files of those that arrived go too.
    expect(tidied({ ...some, photos: [photo('a', true)] })?.files).toEqual(['a.jpg']);
    const elsewhere = tidied({ ...written, photos: [photo('a', false)], words: 'elsewhere' })!;
    expect(elsewhere.files).toEqual(['a.jpg']);
    expect(newerWords(elsewhere.draft)).toHaveLength(1);
    // Known still, so the page can say they were removed; and there is nothing more to clear.
    expect(elsewhere.draft.photos).toHaveLength(1);
    expect(tidied(elsewhere.draft)).toBeNull();
  });

  it('opens the form only while open, but leaves words in front of whoever was writing', () => {
    expect(stageOf(empty, status('open'), null)).toBe('form');
    expect(stageOf(empty, status('closed'), null)).toBe('closed');
    expect(stageOf(empty, undefined, null)).toBe('closed');
    expect(stageOf(written, status('closed'), null)).toBe('form');
  });

  it('reads back what it stored, and nothing else', () => {
    expect(readDraft(JSON.parse(JSON.stringify(written)))).toEqual(written);
    expect(readDraft(null)).toBeNull();
    expect(readDraft({ id: 'one' })).toBeNull();
  });
});
