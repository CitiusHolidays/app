import { onPage, pageAt, stopCentres, stopForPage } from './pager-dots';

describe('the day pager route', () => {
  it('gives each page its day stop, and a page with no day the day before it', () => {
    const steps = [{ dayLabel: null }, { dayLabel: 'Day 1' }, { dayLabel: null }, { dayLabel: 'Day 2' }, { dayLabel: 'Day 3' }];
    expect(stopForPage(steps)).toEqual([0, 0, 0, 1, 2]);
  });

  it('spreads the stops from one inset to the other, centre to centre', () => {
    expect(stopCentres(3, 340, 20, 10)).toEqual([25, 170, 315]);
    expect(stopCentres(1, 340, 20, 10)).toEqual([25]);
    expect(stopCentres(0, 340, 20, 10)).toEqual([]);
  });

  it('reads the settled page from the offset, within the pages there are', () => {
    expect(pageAt(0, 300, 5)).toBe(0);
    expect(pageAt(310, 300, 5)).toBe(1);
    expect(pageAt(2000, 300, 5)).toBe(4);
    expect(pageAt(-40, 300, 5)).toBe(0);
  });

  it('knows a pager at rest on a card from one left between two', () => {
    expect(onPage(600, 300)).toBe(true);
    expect(onPage(450, 300)).toBe(false);
  });
});
