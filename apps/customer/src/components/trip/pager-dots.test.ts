import { customerTheme, space } from '@citius/ui';

import { androidSnapPage, dottedPath, onPage, pageAt, pageCentres, PIN_BORDER, pinNumberSize, pinSize, releaseCorrection, releasePage, ringCentre, routeY, stopCentres, stopForPage, stopTarget, trailingRoom } from './pager-dots';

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

  it("gives each page the middle of its stop, pages sharing a stop the same one", () => {
    expect(pageCentres([0, 1, 2], [25, 170, 315])).toEqual([25, 170, 315]);
    expect(pageCentres([0, 0, 1], [25, 315])).toEqual([25, 25, 315]);
    // Before the route is laid out there are no centres, and no ring.
    expect(pageCentres([0, 1], [])).toEqual([]);
    expect(ringCentre({ centres: [], interval: 300, moving: false, offset: 0, page: 0 })).toBeNull();
  });

  it('follows the scroll from stop to stop only while the pager moves', () => {
    const ring = { centres: [25, 170, 315], interval: 300, page: 1 };
    expect(ringCentre({ ...ring, moving: true, offset: 450 })).toBe(242.5);
    expect(ringCentre({ ...ring, moving: true, offset: 9000 })).toBe(315);
    expect(ringCentre({ ...ring, moving: true, offset: -40 })).toBe(25);
    expect(ringCentre({ ...ring, moving: false, offset: 450 })).toBe(170);
  });

  it('rests the ring on the middle of the pin that is open, for 1 to 20 stops, any pin size, on any phone', () => {
    const off: string[] = [];
    for (let width = 320; width <= 430; width += 1) {
      const column = width - customerTheme.frame * 2;
      const route = column + space.xs * 2;
      const interval = Math.round(column * 0.84) + space.md;
      for (let stops = 1; stops <= 20; stops += 1) {
        for (const size of [18, pinSize(stops, column - space.lg), 26]) {
          const centres = stopCentres(stops, route, customerTheme.frame, stopTarget(stops, route, customerTheme.frame, size));
          // How far the list can scroll, every page as wide as the next.
          const most = customerTheme.frame + stops * interval + trailingRoom(route, customerTheme.frame, interval) - route;
          for (let page = 0; page < stops; page += 1) {
            const pin = centres[page]!;
            const rested = ringCentre({ centres, interval, moving: false, offset: page * interval - 50, page })!;
            const arrived = ringCentre({ centres, interval, moving: true, offset: Math.min(most, page * interval), page })!;
            if (rested !== pin || Math.abs(arrived - pin) > 0.01) off.push(`${width} wide, stop ${page + 1} of ${stops}, pins ${size}: ${rested - pin}, ${arrived - pin}`);
          }
        }
      }
    }
    expect(off).toEqual([]);
  });

  it('reads the last page from its own offset', () => {
    expect(pageAt(4 * 291, 291, 5)).toBe(4);
    expect(onPage(4 * 291, 291)).toBe(true);
  });
});

describe('the curved route', () => {
  it('swings up and down the route and keeps its pad clear above and below', () => {
    const ys = Array.from({ length: 351 }, (_, x) => routeY(x, 350, 92, 20));
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(20);
    expect(Math.max(...ys)).toBeLessThanOrEqual(72);
    // A real swing, not a straight line: the stops scatter at least half the free height apart.
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(26);
  });

  it('dots the path evenly along the curve from the first stop to the last', () => {
    const y = (x: number) => routeY(x, 350, 92, 20);
    const dots = dottedPath(33, 317, y, 9);
    expect(dots[0]).toEqual({ x: 33, y: y(33) });
    expect(dots.at(-1)!.x).toBeLessThanOrEqual(317);
    const gaps = dots.slice(1).map((dot, index) => Math.hypot(dot.x - dots[index]!.x, dot.y - dots[index]!.y));
    for (const gap of gaps) {
      expect(gap).toBeGreaterThanOrEqual(8);
      expect(gap).toBeLessThan(11);
    }
    expect(dottedPath(10, 10, y, 9)).toEqual([]);
  });

  it('numbers pins at 26 pt with room, and never below the 18 pt that holds two digits', () => {
    expect(pinSize(4, 330)).toBe(26);
    expect(pinSize(14, 330)).toBe(19);
    expect(pinSize(40, 330)).toBe(18);
  });

  it('fits two digits on one line inside the pin, for any plan on any phone', () => {
    // A figure of the label's face (Allo Medium, tabular) is 0.618 of its size wide.
    const FIGURE = 0.618;
    const tooTight: string[] = [];
    for (let width = 320; width <= 430; width += 1) {
      for (let stops = 1; stops <= 40; stops += 1) {
        const size = pinSize(stops, width - customerTheme.frame * 2 - space.lg);
        if (pinNumberSize(size) * FIGURE * 2 > size - PIN_BORDER * 2) tooTight.push(`${stops} stops at ${width}`);
      }
    }
    expect(tooTight).toEqual([]);
  });
});
