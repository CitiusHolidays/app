import { lookAt, onScreen, tileName, tilesOf, zoomFor } from './camera';

const SRINAGAR = { lat: 34.084, lng: 74.797 };
const GULMARG = { lat: 34.05, lng: 74.384 };
const NISHAT = { lat: 34.125, lng: 74.88 };

describe('where the map looks', () => {
  it('puts the stop in the middle of the open part, above the cards, anywhere on earth', () => {
    for (const point of [SRINAGAR, { lat: -8.51, lng: 115.26 }, { lat: 64.1, lng: -21.9 }, { lat: 0, lng: 179.9 }]) {
      for (const zoom of [8, 11.5, 13]) {
        const { x, y } = onScreen(point, lookAt(point, zoom, 330, 148), 370, 330);
        expect(x).toBeCloseTo(185, 3);
        expect(y).toBeCloseTo(74, 3);
      }
    }
  });

  it('comes close enough for streets and stays wide enough for the nearest other stop', () => {
    const reach = { x: 130, y: 57 };
    const zoom = zoomFor(SRINAGAR, [NISHAT, GULMARG], reach);
    const view = { ...SRINAGAR, zoom };
    const at = onScreen(NISHAT, view, 370, 330);
    const part = Math.max(Math.abs(at.x - 185) / reach.x, Math.abs(at.y - 165) / reach.y);
    expect(part).toBeLessThanOrEqual(1);
    expect(part).toBeGreaterThan(0.5);
    // Gulmarg is 38 km off: with both in sight neither could be known again.
    expect(zoomFor(SRINAGAR, [GULMARG], reach)).toBe(12);
    // One stop alone, two on one spot, and two at one gate.
    expect(zoomFor(SRINAGAR, [], reach)).toBe(12);
    expect(zoomFor(SRINAGAR, [SRINAGAR], reach)).toBe(12);
    expect(zoomFor(SRINAGAR, [{ lat: 34.0841, lng: 74.797 }], reach)).toBe(13);
  });

  it('names the files a view is drawn from, as the tile server does, and wraps round the date line', () => {
    // OpenStreetMap's own numbers for Srinagar at zoom 12.
    expect(tilesOf({ ...SRINAGAR, zoom: 12.5 }, 1, 1).map(tileName)).toEqual(['12/2899/1635']);
    const names = tilesOf({ ...SRINAGAR, zoom: 12.5 }, 370, 420).map(tileName);
    expect(names).toContain('12/2899/1635');
    expect(names.length).toBeLessThanOrEqual(6);
    for (const { x } of tilesOf({ lat: 0, lng: 180, zoom: 8 }, 400, 400)) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(256);
    }
  });
});
