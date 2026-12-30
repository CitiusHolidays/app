import { lookAt, type Point, type Tile, tilesOf, worldPoint } from './camera';
import { hasGround, squareOf } from './real-tiles';

/** What a map answers is the squares' own points, written as degrees: here made as they are, from whole steps of a square's grid. */
let seed = 9;
const draw = () => (seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0) / 2 ** 32;
/** As an iPhone writes a point, whole, and as Android does, with seven decimals. */
const WRITES = { android: (degrees: number) => Math.round(degrees * 1e7) / 1e7, ios: (degrees: number) => degrees };
const degrees = ({ x, y, z }: Tile, right: number, down: number, phone: keyof typeof WRITES) => {
  const at = (side: number, part: number) => (side + part / 4096) / 2 ** z;
  return [WRITES[phone](at(x, right) * 360 - 180), WRITES[phone]((Math.atan(Math.sinh(Math.PI * (1 - 2 * at(y, down)))) * 180) / Math.PI)];
};
const step = () => Math.floor(draw() * 4096);
const roads = (tile: Tile, count: number, phone: keyof typeof WRITES) => Array.from({ length: count }, () => ({ geometry: { coordinates: Array.from({ length: 2 + Math.floor(draw() * 9) }, () => degrees(tile, step(), step(), phone)) } }));
const squareAt = (point: Point, z: number): Tile => {
  const { x, y } = worldPoint(point);
  return { x: Math.floor(x * 2 ** z), y: Math.floor(y * 2 ** z), z };
};
const SIGHTS = [{ height: 304, open: 148, width: 370 }, { height: 190, open: 40, width: 288 }, { height: 874, open: 634, width: 402 }];

describe.each(['ios', 'android'] as const)('the ground of a place, as an %s phone tells it', (phone) => {
  it('is known by its own squares, and never by coarser ones stretched or finer ones shrunk, anywhere and at every depth', () => {
    const wrong: string[] = [];
    for (let turn = 0; turn < 400; turn += 1) {
      const place = { lat: draw() * 130 - 60, lng: draw() * 359 - 179.5 };
      const zoom = 2 + Math.floor(draw() * 28) / 2;
      const sight = SIGHTS[turn % 3]!;
      const view = lookAt(place, zoom, sight.height, sight.open);
      const z = Math.min(14, Math.floor(zoom));
      const say = (what: string) => wrong.push(`${what} at ${zoom}, ${place.lat} ${place.lng}`);
      if (!hasGround(tilesOf(view, sight.width, sight.height, z).flatMap((tile) => roads(tile, 6, phone)), view, sight)) say('its own not known');
      // On the very edge between two depths a map may draw from either.
      for (let coarser = zoom === z ? 2 : 1; coarser <= Math.min(5, z); coarser += 1) if (hasGround(roads(squareAt(place, z - coarser), 20, phone), view, sight)) say(`${coarser} coarser taken for it`);
      for (let finer = 1; finer <= Math.min(5, 14 - z); finer += 1) if (hasGround(roads(squareAt(place, z + finer), 20, phone), view, sight)) say(`${finer} finer taken for it`);
      if (hasGround([], view, sight)) say('nothing taken for it');
    }
    expect(wrong).toEqual([]);
  });

  it('is known by a sea that fills its square and has only its corners', () => {
    const sea = (tile: Tile) => ({ geometry: { coordinates: [[[-64, -64], [4160, -64], [4160, 4160], [-64, 4160], [-64, -64]].map(([right, down]) => degrees(tile, right!, down!, phone))] } });
    const place = { lat: 15, lng: 70 };
    expect(squareOf(sea(squareAt(place, 12)), 12)).toEqual({ at: squareAt(place, 12), from: 'square' });
    expect(squareOf(sea(squareAt(place, 8)), 12).from).toBe('coarser');
  });
});

it('takes things that do not show where they are from for the ground', () => {
  const view = { lat: 27, lng: 78, zoom: 12 };
  expect(hasGround([{}, { geometry: null }], view, SIGHTS[0]!)).toBe(true);
  expect(hasGround([{ geometry: { coordinates: [[77.123456, 27.65432], [77.2222222, 27.77777], [77.31, 27.7123]] } }], view, SIGHTS[0]!)).toBe(true);
});
