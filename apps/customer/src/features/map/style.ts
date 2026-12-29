import type { FilterSpecification, LayerSpecification, LineLayerSpecification, StyleSpecification } from '@maplibre/maplibre-react-native';

import type { SavedMap } from './saved-map';

/**
 * The map's look: the app's own map palette (navy at night, pale by day) drawn over OpenFreeMap's
 * free tiles (OpenStreetMap data in the OpenMapTiles layout; no key, no account).
 */

/** Which file each tile is, and how current; also asked to see whether the tiles can be reached. */
export const TILES_URL = 'https://tiles.openfreemap.org/planet';
export const LETTERS_URL = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
/** The deepest tiles there are; closer in, the map draws these larger. */
export const TILES_MAX_ZOOM = 14;

/**
 * The least the licences ask for, the same in every language. OpenMapTiles (LICENSE.md): "visibly credit \"OpenMapTiles.org\"
 * or reference \"OpenMapTiles\" with a link", "in the corner of the map". OpenStreetMap (Attribution Guidelines, Interactive
 * maps): "any corner of the map is acceptable". OpenFreeMap: its own name "is optional". All three are in Licences too.
 */
export const MAP_CREDIT = '© OpenMapTiles.org © OpenStreetMap';
export const MAP_CREDIT_URL = 'https://www.openstreetmap.org/copyright';

const REGULAR = 'Noto Sans Regular';
const BOLD = 'Noto Sans Bold';
/** The two weights the map's names and numbers use. */
export const MAP_FONTS = [REGULAR, BOLD];
export const MAP_FONT_BOLD = [BOLD];

export interface MapPalette {
  ink: string;
  mapBlock: string;
  mapGround: string;
  mapPark: string;
  mapRoad: string;
  mapWater: string;
  quiet: string;
}

/** No time at all: the map moves nothing here, so there is no timing to take from the motion tokens. */
const AT_ONCE = 0;

/** A colour `part` of the way from one to another, both as #rrggbb. */
function between(from: string, to: string, part: number) {
  const at = (color: string, index: number) => parseInt(color.slice(1 + index * 2, 3 + index * 2), 16);
  return `#${[0, 1, 2].map((index) => Math.round(at(from, index) + (at(to, index) - at(from, index)) * part).toString(16).padStart(2, '0')).join('')}`;
}

/** The roads: white by day; at night the palette's own are hard to tell from the ground, so they are lifted toward the words' colour. */
export function roadColor({ ink, mapGround, mapRoad }: Pick<MapPalette, 'ink' | 'mapGround' | 'mapRoad'>) {
  const night = parseInt(ink.slice(1, 3), 16) > parseInt(mapGround.slice(1, 3), 16);
  return night ? between(mapRoad, ink, 0.22) : mapRoad;
}

type Test = Extract<FilterSpecification, ['match', ...unknown[]]>;
const classes = (...names: string[]): Test => ['match', ['get', 'class'], names, true, false];
type Width = NonNullable<NonNullable<LineLayerSpecification['paint']>['line-width']>;
const grows = (from: number, thin: number, to: number, wide: number): Width => ['interpolate', ['exponential', 1.5], ['zoom'], from, thin, to, wide];

/**
 * Woods, and the green that people keep. No heath, scrub or plain grass: mapped by each country for itself, they end on the
 * border in the squares (Sindh, Aksai Chin), and draw it.
 */
const TENDED: Test = ['match', ['get', 'subclass'], ['park', 'garden', 'golf_course', 'recreation_ground', 'village_green', 'meadow'], true, false];

type ExpressionSpecification = Exclude<Extract<FilterSpecification, ['!', unknown]>[1], boolean>;

/**
 * The map takes no side on where a country ends. It draws no border of any kind, disputed or not (the tiles' `boundary`),
 * and no protected area (`park`): in Ladakh and Arunachal the edge of those is the disputed line itself. And no name that says whose a disputed place is: a place with a claimed region in its name, and those one side has put or
 * named there (Aksai Chin, and the line in the east). Names of hills are left out everywhere: the two armies have named hundreds
 * along the lines between them. Found in the squares over Kashmir, Ladakh and Arunachal of 27 December 2026.
 */
export const CLAIMING_WORDS = ['Kashmir', 'J&K', 'Ladakh', 'Baltistan', 'Arunachal', 'Aksai Chin', 'Zangnan', 'South Tibet', 'Siachen', 'Line of Control', 'Actual Control'];
export const CLAIMING_NAMES = [
  ...["He'an", 'Hekang', 'Cenling', 'Hongliu', 'Tianshuihai', 'Heweitan', 'Kota Jilga post', 'Quanshui Lake', 'Hongshan Lake'],
  ...['Luowa', 'Luowa New Village', 'Zhuangna Village', 'Zhuangna No. 2 resettlement site', 'Zhuangdui Village', 'Sambadong Village', 'Mipa New Village', 'Langgong', 'Langgong Rumu No.1 Project', 'Langgong Rumu No.2 Project'],
];

/**
 * Names are in Latin letters in every language: the map cannot join Hindi letters, and sets their vowel signs in the wrong place.
 * A place with no such name has none here.
 * With `saved` it is drawn from the phone's own files, the closest of which are at `deepest`.
 */
export function mapStyle(color: MapPalette, saved: SavedMap | null = null, deepest = TILES_MAX_ZOOM): StyleSpecification {
  const source = { source: 'openmaptiles' } as const;
  const roads = roadColor(color);
  const name: ExpressionSpecification = ['coalesce', ['get', 'name:en'], ['get', 'name:latin']];
  const fill = (id: string, layer: string, paint: string, more: { filter?: FilterSpecification; minzoom?: number } = {}): LayerSpecification => ({ ...source, ...more, id, paint: { 'fill-color': paint }, 'source-layer': layer, type: 'fill' });
  const road = (id: string, filter: FilterSpecification, minzoom: number, width: Width): LayerSpecification => ({
    ...source,
    filter,
    id,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    minzoom,
    paint: { 'line-color': roads, 'line-width': width },
    'source-layer': 'transportation',
    type: 'line',
  });
  const claims: ExpressionSpecification = ['any', ['match', name, CLAIMING_NAMES, true, false], ...CLAIMING_WORDS.map((word): ExpressionSpecification => ['in', word, name])];
  const label = (id: string, layer: string, size: number, more: { bold?: boolean; filter?: ExpressionSpecification; maxzoom?: number; minzoom?: number; quiet?: boolean }): LayerSpecification => ({
    ...source,
    filter: more.filter ? ['all', more.filter, ['!', claims]] : ['!', claims],
    ...(more.maxzoom ? { maxzoom: more.maxzoom } : {}),
    ...(more.minzoom ? { minzoom: more.minzoom } : {}),
    id,
    layout: { 'text-field': name, 'text-font': [more.bold ? BOLD : REGULAR], 'text-max-width': 8, 'text-padding': 6, 'text-size': size },
    paint: { 'text-color': more.quiet ? color.quiet : color.ink, 'text-halo-color': color.mapGround, 'text-halo-width': 1.4 },
    'source-layer': layer,
    type: 'symbol',
  });
  return {
    glyphs: saved ? saved.letters : LETTERS_URL,
    layers: [
      { id: 'ground', paint: { 'background-color': color.mapGround }, type: 'background' },
      fill('wood', 'landcover', color.mapPark, { filter: ['any', classes('wood'), TENDED] }),
      fill('water', 'water', color.mapWater, { filter: ['!=', ['get', 'brunnel'], 'tunnel'] }),
      { ...source, id: 'river', minzoom: 8, paint: { 'line-color': color.mapWater, 'line-width': grows(8, 0.6, 16, 6) }, 'source-layer': 'waterway', type: 'line' },
      fill('building', 'building', color.mapBlock, { minzoom: 14 }),
      road('road-small', classes('minor', 'service', 'track', 'path'), 13, grows(13, 0.8, 18, 9)),
      road('road-usual', classes('secondary', 'tertiary'), 10, grows(10, 0.6, 18, 14)),
      road('road-big', classes('motorway', 'trunk', 'primary'), 6, grows(6, 0.7, 18, 18)),
      { ...source, filter: classes('rail'), id: 'rail', minzoom: 12, paint: { 'line-color': color.mapBlock, 'line-width': 1.2 }, 'source-layer': 'transportation', type: 'line' },
      label('name-water', 'water_name', 11, { minzoom: 8, quiet: true }),
      label('name-spot', 'poi', 11, { filter: ['all', ['<=', ['get', 'rank'], 12], classes('attraction', 'castle', 'museum', 'park', 'place_of_worship', 'railway', 'hospital')], minzoom: 14, quiet: true }),
      label('name-village', 'place', 11, { filter: classes('village', 'suburb', 'island'), minzoom: 10 }),
      label('name-town', 'place', 12, { filter: classes('town'), minzoom: 7 }),
      label('name-city', 'place', 14, { bold: true, filter: classes('city'), minzoom: 4 }),
      label('name-country', 'place', 13, { bold: true, filter: classes('country'), maxzoom: 7 }),
    ],
    sources: { openmaptiles: saved ? { maxzoom: deepest, tiles: [saved.tiles], type: 'vector' } : { type: 'vector', url: TILES_URL } },
    // Words come at once, not by a fade: on an iPhone a map at rest stops drawing, and a fade cut short by that left pins without a number or a name.
    transition: { delay: AT_ONCE, duration: AT_ONCE },
    version: 8,
  };
}

/** The layers that show there is a map, and not only its ground. */
export const MAP_LAYERS = ['wood', 'water', 'river', 'road-small', 'road-usual', 'road-big'];
/** The layers of its names. */
export const NAME_LAYERS = ['name-water', 'name-spot', 'name-village', 'name-town', 'name-city', 'name-country'];
