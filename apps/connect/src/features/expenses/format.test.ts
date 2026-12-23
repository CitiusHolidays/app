import { figureScale, formatMoney, moneyParts, parseAmount } from './format';

describe('expense amounts', () => {
  it('accepts positive amounts with up to two decimals and thousands separators', () => {
    expect(parseAmount('1,250.50')).toBe(1250.5);
    expect(parseAmount(' 80 ')).toBe(80);
  });

  it('rejects zero, negatives, words and extra decimals', () => {
    for (const text of ['0', '-5', 'abc', '12.345', '', '1.2.3']) {
      expect(parseAmount(text)).toBeNull();
    }
  });

  it('formats in the expense currency', () => {
    expect(formatMoney(1250.5, 'THB', 'en-GB')).toMatch(/^THB\s1,250\.50$/);
  });
});

describe('the size of a total', () => {
  /** The figure role's sizes, and its faces' real widths in ems: a tabular figure, a comma, a full stop. */
  const FIGURE = { fontSize: 50, fractionSize: 30 };
  const drawn = (text: string, size: number) => Array.from(text).reduce((sum, letter) => sum + (/[.,]/.test(letter) ? 0.277 : 0.617) * size, 0);

  it.each(['₹900.00', '₹8,500.00', '₹98,500.00', '₹12,98,500.00', '₹1,12,98,500.00'])('draws all of %s on a 360 wide phone, at every text size', (text) => {
    const { fraction, whole } = moneyParts(text);
    for (const scale of [1, 1.3, 1.5]) {
      const size = figureScale({ ...FIGURE, fraction, room: 280, scale, whole });
      expect(size).toBeLessThanOrEqual(scale);
      expect(drawn(whole, FIGURE.fontSize * size) + drawn(fraction, FIGURE.fractionSize * size)).toBeLessThanOrEqual(280);
    }
  });

  it('is the reader’s own size while it fits, and before the card is measured', () => {
    expect(figureScale({ ...FIGURE, fraction: '.00', room: 322, scale: 1, whole: '₹8,500' })).toBe(1);
    expect(figureScale({ ...FIGURE, fraction: '.00', room: 0, scale: 1.5, whole: '₹98,500' })).toBe(1.5);
  });
});
