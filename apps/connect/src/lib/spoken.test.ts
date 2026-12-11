import { sentences } from './spoken';

describe('sentences', () => {
  it('ends each part with one full stop', () => {
    expect(sentences('Unread', 'Expense approved', 'Your claim was approved.', 'Fri 6 Nov, 08:15')).toBe(
      'Unread. Expense approved. Your claim was approved. Fri 6 Nov, 08:15.'
    );
  });

  it('keeps a part that already ends a sentence, and leaves out empty ones', () => {
    expect(sentences(null, 'Rooming list ready!', '', 'Any questions?')).toBe('Rooming list ready! Any questions?');
  });
});
