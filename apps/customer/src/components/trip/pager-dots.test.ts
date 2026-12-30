import { androidSnapPage, onPage, pageAt, releaseCorrection, releasePage, stopForPage, trailingRoom } from './pager-dots';

describe('the day pager route', () => {
  it('gives each page its day stop, and a page with no day the day before it', () => {
    const steps = [{ dayLabel: null }, { dayLabel: 'Day 1' }, { dayLabel: null }, { dayLabel: 'Day 2' }, { dayLabel: 'Day 3' }];
    expect(stopForPage(steps)).toEqual([0, 0, 0, 1, 2]);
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

describe('where a pager comes to rest when let go', () => {
  // Cards 300 apart; the drag began on page 1 (offset 300).
  it('brings a slow nudge back to the page it began on, either way', () => {
    expect(releasePage(1, 330, 0.05, 300, 5)).toBe(1);
    expect(releasePage(1, 270, -0.05, 300, 5)).toBe(1);
  });

  it('turns the page once the drag, carried on by its speed, is past half a page', () => {
    expect(releasePage(1, 460, 0, 300, 5)).toBe(2);
    // A flick: 40 points at 1.4 points per ms carries it on 139 more.
    expect(releasePage(1, 340, 1.4, 300, 5)).toBe(2);
    expect(releasePage(1, 260, -1.4, 300, 5)).toBe(0);
  });

  it('never turns more than one page, nor past the first or the last', () => {
    expect(releasePage(1, 700, 6, 300, 5)).toBe(2);
    expect(releasePage(0, -50, -3, 300, 5)).toBe(0);
    expect(releasePage(4, 1250, 3, 300, 5)).toBe(4);
  });

  it('knows Android\'s own snap turns the page for any speed, however small the drag', () => {
    expect(androidSnapPage(330, 0.05, 300, 5)).toBe(2);
    expect(androidSnapPage(270, -0.05, 300, 5)).toBe(0);
    expect(androidSnapPage(330, 0, 300, 5)).toBe(1);
  });

  it('on Android, brings a slow nudge back instead of letting the platform turn the page (Android snapToInterval)', () => {
    // The finger moved left (content toward later pages) at 0.05 points per ms, 30 points in.
    expect(releaseCorrection('android', 1, 330, -0.05, 300, 5)).toBe(1);
    expect(releaseCorrection('android', 1, 270, 0.05, 300, 5)).toBe(1);
  });

  it('leaves a flick, a drag past half a page and a release at rest to the platform', () => {
    expect(releaseCorrection('android', 1, 340, -1.4, 300, 5)).toBeNull();
    expect(releaseCorrection('android', 1, 470, -0.2, 300, 5)).toBeNull();
    expect(releaseCorrection('android', 1, 330, 0, 300, 5)).toBeNull();
  });

  it('leaves iOS alone', () => {
    expect(releaseCorrection('ios', 1, 330, 0.05, 300, 5)).toBeNull();
  });
});

describe('the map pager frame', () => {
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

  it('reads the last page from its own offset', () => {
    expect(pageAt(4 * 291, 291, 5)).toBe(4);
    expect(onPage(4 * 291, 291)).toBe(true);
  });
});
