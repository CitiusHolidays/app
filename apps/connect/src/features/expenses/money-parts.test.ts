import { moneyParts } from './format';

describe('moneyParts', () => {
  it('splits an amount into its whole part and its fraction, so the paise can be set quieter', () => {
    expect(moneyParts('₹7,858.00')).toEqual({ fraction: '.00', whole: '₹7,858' });
    expect(moneyParts('$1,234.50')).toEqual({ fraction: '.50', whole: '$1,234' });
  });

  it('keeps a trailing code with the fraction, and leaves an amount without one whole', () => {
    expect(moneyParts('1.234,56 €')).toEqual({ fraction: ',56 €', whole: '1.234' });
    expect(moneyParts('¥1,200')).toEqual({ fraction: '', whole: '¥1,200' });
  });
});
