import { onPage, pageAt, ringTrack, stopCentres, stopForPage, stopSize, stopTarget, trailingRoom } from './pager-dots';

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

describe('the map pager frame', () => {
  it('shrinks a long route\'s stops to fit, from 14 pt down to 6 pt', () => {
    expect(stopSize(3, 320)).toBe(14);
    expect(stopSize(20, 320)).toBe(10);
    expect(stopSize(60, 320)).toBe(6);
    expect(stopSize(0, 320)).toBe(14);
  });

  it('gives each stop a 44 pt touch area where there is room, else its share, never less than the stop', () => {
    expect(stopTarget(4, 340, 20, 14)).toBe(44);
    expect(stopTarget(12, 340, 20, 10)).toBe(25);
    expect(stopTarget(80, 340, 20, 6)).toBe(6);
  });

  it('leaves room after the last card so the last page rests one interval after the one before', () => {
    // A 351 pt panel, 20 pt inset, 279 pt cards 12 pt apart: the list could scroll only to the last
    // card's edge (20 short of its page); the room after it makes up the difference.
    const viewport = 351;
    const card = 279;
    const interval = card + 12;
    const pages = 5;
    const room = trailingRoom(viewport, 20, card);
    const content = 20 + pages * card + (pages - 1) * 12 + room;
    expect(content - viewport).toBe((pages - 1) * interval);
    expect(trailingRoom(200, 20, 279)).toBe(20);
  });

  it('puts the ring on each page\'s stop at that page\'s offset, pages sharing a stop waiting at it', () => {
    expect(ringTrack([0, 1, 2], [25, 170, 315], 300)).toEqual({ offsets: [0, 300, 600], xs: [25, 170, 315] });
    expect(ringTrack([0, 0, 1], [25, 315], 300)).toEqual({ offsets: [0, 300, 600], xs: [25, 25, 315] });
    // Before the route is laid out there are no centres, and no ring.
    expect(ringTrack([0, 1], [], 300)).toEqual({ offsets: [], xs: [] });
  });

  it('reads the last page from its own offset', () => {
    expect(pageAt(4 * 291, 291, 5)).toBe(4);
    expect(onPage(4 * 291, 291)).toBe(true);
  });
});
