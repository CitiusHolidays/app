import type { SyncWords } from './count-words';
import { officeLine } from './office-line';

const words = (kind: SyncWords['kind'], action: SyncWords['action'] = null): SyncWords => ({ action, kind, short: kind, text: kind });

describe('the line about the office', () => {
  it('lets today speak before an earlier day’s refused stop', () => {
    for (const today of [words('refused', 'why'), words('partial', 'refresh'), words('offline'), words('waiting')]) {
      expect(officeLine({ earlier: true, notes: true, words: today })).toEqual({ action: today.action, words: today });
    }
    for (const today of [words('synced'), words('none')]) {
      expect(officeLine({ earlier: true, notes: true, words: today })).toMatchObject({ action: 'earlier', words: { text: 'Earlier stop not synced' } });
    }
  });
  it('keeps a note on a sent count one tap away, also when the line says nothing', () => {
    expect(officeLine({ earlier: false, notes: true, words: words('synced') }).action).toBe('note');
    expect(officeLine({ earlier: false, notes: true, words: words('none') }).action).toBe('note');
    expect(officeLine({ earlier: false, notes: false, words: words('synced') }).action).toBeNull();
  });
});
