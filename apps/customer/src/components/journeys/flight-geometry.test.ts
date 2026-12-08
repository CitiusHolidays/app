import { cornerClips, coverRect, fillRect, lerpRect } from './flight-geometry';

const FRAME = { height: 760, width: 390 };
const RAIL_CARD = { height: 320, width: 301, x: 20, y: 480 };
const HERO = { height: 760, width: 390, x: 0, y: 0 };

/** Whether a point is inside a rounded rect of the frame's size at `offset` with radius `r`. */
function inClip(px: number, py: number, offset: { x: number; y: number }, r: number) {
  const x = px - offset.x;
  const y = py - offset.y;
  if (x < 0 || y < 0 || x > FRAME.width || y > FRAME.height) return false;
  const cx = Math.min(Math.max(x, r), FRAME.width - r);
  const cy = Math.min(Math.max(y, r), FRAME.height - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r + 1e-6;
}

describe('the photo in flight', () => {
  it('moves from the card at 0 to the hero at 1', () => {
    expect(lerpRect(RAIL_CARD, HERO, 0)).toEqual(RAIL_CARD);
    expect(lerpRect(RAIL_CARD, HERO, 1)).toEqual(HERO);
  });

  it('shows through a window that is exactly its rect with round corners of the same radius, at every shape on the way', () => {
    const r = 28;
    for (const t of [0, 0.3, 0.7, 1]) {
      const rect = lerpRect(RAIL_CARD, HERO, t);
      const clips = cornerClips(rect, FRAME);
      const inside = (x: number, y: number) => clips.every((offset) => inClip(x, y, offset, r));
      // The middle and the middle of every edge are in; just outside every edge is out.
      expect(inside(rect.x + rect.width / 2, rect.y + rect.height / 2)).toBe(true);
      expect(inside(rect.x + 0.5, rect.y + rect.height / 2)).toBe(true);
      expect(inside(rect.x + rect.width - 0.5, rect.y + rect.height / 2)).toBe(true);
      expect(inside(rect.x + rect.width / 2, rect.y + 0.5)).toBe(true);
      expect(inside(rect.x + rect.width / 2, rect.y + rect.height - 0.5)).toBe(true);
      expect(inside(rect.x - 0.5, rect.y + rect.height / 2)).toBe(false);
      expect(inside(rect.x + rect.width + 0.5, rect.y + rect.height / 2)).toBe(false);
      // Every corner is a circle of radius r: its very tip is cut, a point on the arc's inside is in.
      const corners: [number, number, number, number][] = [
        [rect.x, rect.y, 1, 1],
        [rect.x + rect.width, rect.y, -1, 1],
        [rect.x, rect.y + rect.height, 1, -1],
        [rect.x + rect.width, rect.y + rect.height, -1, -1],
      ];
      for (const [x, y, dx, dy] of corners) {
        expect(inside(x + dx * 1, y + dy * 1)).toBe(false);
        const along = r - r / Math.SQRT2 + 0.5;
        expect(inside(x + dx * along, y + dy * along)).toBe(true);
        expect(inside(x + dx * (along - 1.5), y + dy * (along - 1.5))).toBe(false);
      }
    }
  });

  it('covers its rect with the photo scaled the same both ways (it crops, never stretches)', () => {
    const rect = lerpRect(RAIL_CARD, HERO, 0.4);
    const cover = coverRect(rect, FRAME);
    expect(FRAME.width * cover.scale).toBeGreaterThanOrEqual(rect.width - 1e-9);
    expect(FRAME.height * cover.scale).toBeGreaterThanOrEqual(rect.height - 1e-9);
    expect(FRAME.width / 2 + cover.translateX).toBeCloseTo(rect.x + rect.width / 2, 9);
    expect(FRAME.height / 2 + cover.translateY).toBeCloseTo(rect.y + rect.height / 2, 9);
  });

  it('stretches the darkening to fill its rect exactly', () => {
    const rect = lerpRect(RAIL_CARD, HERO, 0.4);
    const fill = fillRect(rect, FRAME);
    expect(FRAME.width * fill.scaleX).toBeCloseTo(rect.width, 9);
    expect(FRAME.height * fill.scaleY).toBeCloseTo(rect.height, 9);
  });
});
