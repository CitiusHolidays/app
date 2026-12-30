import type { ColorRoles } from '@citius/ui';
import type { FilterSpecification, HillshadeLayerSpecification, LayerSpecification, LineLayerSpecification, RasterDEMSourceProps, StyleSpecification } from '@maplibre/maplibre-react-native';

import type { SavedMap } from './saved-map';

/**
 * The map's look, "Window seat": the land as seen from the plane, sunlit hills and shallow water by day, the lights of the
 * towns by night. Drawn over OpenFreeMap's free tiles (OpenStreetMap data in the OpenMapTiles layout; no key, no account).
 */

/** Which file each tile is, and how current; also asked to see whether the tiles can be reached. */
export const TILES_URL = 'https://tiles.openfreemap.org/planet';
/** The deepest tiles there are; closer in, the map draws these larger. */
export const TILES_MAX_ZOOM = 14;

/**
 * The least the licences ask for, the same in every language. OpenMapTiles (LICENSE.md): "visibly credit \"OpenMapTiles.org\"
 * or reference \"OpenMapTiles\" with a link", "in the corner of the map". OpenStreetMap (Attribution Guidelines, Interactive
 * maps): "any corner of the map is acceptable". OpenFreeMap: its own name "is optional". All three are in Licences too.
 */
export const MAP_CREDIT = '© OpenMapTiles.org © OpenStreetMap';
export const MAP_CREDIT_URL = 'https://www.openstreetmap.org/copyright';

const REGULAR = 'Allo Medium';
const BOLD = 'Allo SemiBold';
/** The two weights the map's names and numbers use: the app's own face, which it carries as letter files (`letters.ts`). */
export const MAP_FONTS = [REGULAR, BOLD];
export const MAP_FONT_BOLD = [BOLD];

/** The one switch for the hills. */
export const HILLS_ON = true;
/** Open heights: Terrain Tiles on AWS (Tilezen; no key, no account), each point's height in its colour. */
const HILLS_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
/**
 * The closest heights that are read; closer in, the map draws these larger. One step closer they hold the tall houses of a flat
 * city, and lay grey smudges between its streets.
 */
export const HILLS_MAX_ZOOM = 11;
/** Among the buildings the heights are too coarse to look like anything but stains: there the hills are gone. */
const HILLS_GONE = 14.5;

export type MapPalette = Pick<
  ColorRoles,
  | 'ink'
  | 'mapBeach'
  | 'mapBuilding'
  | 'mapGround'
  | 'mapHillLight'
  | 'mapHillShade'
  | 'mapName'
  | 'mapNameWater'
  | 'mapPark'
  | 'mapRail'
  | 'mapRoad'
  | 'mapRoadEdge'
  | 'mapRoadGlow'
  | 'mapRoadSmall'
  | 'mapRoadUsual'
  | 'mapShade'
  | 'mapShallow'
  | 'mapWater'
  | 'mapWood'
>;

/** No time at all: the map moves nothing here, so there is no timing to take from the motion tokens. */
const AT_ONCE = 0;

/** How broad the roads are: at night, when they are lights, a little less. */
function breadth({ ink, mapGround }: MapPalette) {
  const night = parseInt(ink.slice(1, 3), 16) > parseInt(mapGround.slice(1, 3), 16);
  return night ? 0.85 : 1;
}

type Test = Extract<FilterSpecification, ['match', ...unknown[]]>;
const classes = (...names: string[]): Test => ['match', ['get', 'class'], names, true, false];
type LinePaint = NonNullable<LineLayerSpecification['paint']>;
type Width = NonNullable<LinePaint['line-width']>;
const grows = (from: number, thin: number, to: number, wide: number): Width => ['interpolate', ['exponential', 1.5], ['zoom'], from, thin, to, wide];

/**
 * Woods, and the green that people keep. No heath, scrub or plain grass: mapped by each country for itself, they end on the
 * border in the squares (Sindh, Aksai Chin), and draw it.
 */
const TENDED: Test = ['match', ['get', 'subclass'], ['park', 'garden', 'golf_course', 'recreation_ground', 'village_green', 'meadow'], true, false];

/** Only the sand at the water, and dunes: a desert ends on the border too. */
const BEACH: Test = ['match', ['get', 'subclass'], ['beach', 'dune'], true, false];

const SMALL = classes('minor', 'service', 'track', 'path');
const USUAL = classes('secondary', 'tertiary');
const BIG = classes('motorway', 'trunk', 'primary');
const OPEN_WATER: FilterSpecification = ['!=', ['get', 'brunnel'], 'tunnel'];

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

/** Greek letters with none like them in Latin. A few names there call English are Greek: one is left out whole, sooner than written with letters missing. */
export const GREEK_ALONE = [...'ΓΔΘΛΞΠΣΦΨΩαβγδεζηθικλμνξπρςστυφχψωΆΈΉΊΌΎΏΪΫΐάέήίΰϊϋόύώ'];

/**
 * Names are in Latin letters in every language: the map cannot join Hindi letters, and sets their vowel signs in the wrong place.
 * A place with no such name has none here.
 * `letters` is where the phone has the letter files. Null: it could not be given any, and a map that asks for one it cannot
 * have never draws, so this one has no words at all.
 * With `saved` it is drawn from the phone's own files, the closest of which are at `deepest`.
 * `pinned` are the names that its pins carry: the map does not write them a second time beside.
 * The hills are not in it (`hillsOf`): a map waits for all that its style names.
 */
export function mapStyle(color: MapPalette, letters: string | null, saved: SavedMap | null = null, deepest = TILES_MAX_ZOOM, pinned: readonly string[] = []): StyleSpecification {
  const source = { source: 'openmaptiles' } as const;
  const broad = breadth(color);
  const name: ExpressionSpecification = ['coalesce', ['get', 'name:en'], ['get', 'name:latin']];
  const fill = (id: string, layer: string, paint: string, more: { filter?: FilterSpecification; minzoom?: number } = {}): LayerSpecification => ({ ...source, ...more, id, paint: { 'fill-color': paint }, 'source-layer': layer, type: 'fill' });
  const line = (id: string, layer: string, paint: LinePaint, more: { filter?: FilterSpecification; minzoom?: number } = {}): LayerSpecification => ({ ...source, ...more, id, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint, 'source-layer': layer, type: 'line' });
  const road = (id: string, filter: FilterSpecification, minzoom: number, paint: string, width: Width) => line(id, 'transportation', { 'line-color': paint, 'line-width': width }, { filter, minzoom });
  const claims: ExpressionSpecification = ['any', ['match', name, CLAIMING_NAMES, true, false], ...CLAIMING_WORDS.map((word): ExpressionSpecification => ['in', word, name])];
  const left: ExpressionSpecification = ['any', claims, ...(pinned.length ? [['match', name, [...new Set(pinned)], true, false] satisfies Test] : []), ...GREEK_ALONE.map((letter): ExpressionSpecification => ['in', letter, name])];
  const label = (id: string, layer: string, size: number, more: { bold?: boolean; close?: boolean; filter?: ExpressionSpecification; maxzoom?: number; minzoom?: number; water?: boolean }): LayerSpecification => ({
    ...source,
    filter: more.filter ? ['all', more.filter, ['!', left]] : ['!', left],
    ...(more.maxzoom ? { maxzoom: more.maxzoom } : {}),
    ...(more.minzoom ? { minzoom: more.minzoom } : {}),
    id,
    layout: { 'text-field': name, 'text-font': [more.bold ? BOLD : REGULAR], 'text-letter-spacing': more.water ? 0.04 : 0, 'text-max-width': 8, 'text-padding': more.close ? 1 : 6, 'text-size': size },
    paint: { 'text-color': more.water ? color.mapNameWater : color.mapName, 'text-halo-color': more.water ? color.mapWater : color.mapGround, 'text-halo-width': 1.4 },
    'source-layer': layer,
    type: 'symbol',
  });
  const words = [
    label('name-water', 'water_name', 12, { minzoom: 8, water: true }),
    label('name-spot', 'poi', 11, { filter: ['all', ['<=', ['get', 'rank'], 12], classes('attraction', 'castle', 'museum', 'park', 'place_of_worship', 'railway', 'hospital')], minzoom: 14 }),
    label('name-village', 'place', 11.5, { filter: classes('village', 'suburb', 'island'), minzoom: 10 }),
    label('name-town', 'place', 12.5, { filter: classes('town'), minzoom: 7 }),
    // Close to a pin a city still has room for its name, before its districts.
    label('name-city', 'place', 15, { bold: true, close: true, filter: classes('city'), minzoom: 4 }),
    label('name-country', 'place', 13, { bold: true, filter: classes('country'), maxzoom: 7 }),
  ];
  return {
    ...(letters ? { glyphs: letters } : {}),
    layers: [
      { id: 'ground', paint: { 'background-color': color.mapGround }, type: 'background' },
      // All land that is no more than ground, in the ground's own colour: nobody sees it, but the map finds it, and so knows a desert from a square that has not come.
      fill('land', 'landcover', color.mapGround),
      fill('beach', 'landcover', color.mapBeach, { filter: BEACH }),
      fill('park', 'landcover', color.mapPark, { filter: TENDED }),
      fill('wood', 'landcover', color.mapWood, { filter: classes('wood') }),
      // The hills come in here, under the water.
      fill('water', 'water', color.mapWater, { filter: OPEN_WATER }),
      // On the shore itself and hardly blurred: one moved out to sea, or blurred more, sticks out in spikes where the coast is ragged.
      line('shallow', 'water', { 'line-blur': 0.7, 'line-color': color.mapShallow, 'line-width': 2.5 }, { filter: OPEN_WATER, minzoom: 9 }),
      line('river', 'waterway', { 'line-color': color.mapWater, 'line-width': grows(8, 0.6, 16, 6) }, { minzoom: 8 }),
      { ...source, id: 'building-shade', minzoom: 14, paint: { 'fill-color': color.mapShade, 'fill-translate': [1.5, 2] }, 'source-layer': 'building', type: 'fill' },
      fill('building', 'building', color.mapBuilding, { minzoom: 14 }),
      // Narrow, and hardly blurred: a broad blur sticks out in thorns at every sharp bend.
      line('glow', 'transportation', { 'line-blur': grows(9, 0.5, 13, 0.9), 'line-color': color.mapRoadGlow, 'line-width': grows(9, 2.4, 13, 6.5) }, { filter: BIG, minzoom: 9 }),
      // Every edge before any road, so that roads run into one another.
      road('road-edge-small', SMALL, 12, color.mapRoadEdge, grows(12, 0.9, 18, 11)),
      road('road-edge-usual', USUAL, 10, color.mapRoadEdge, grows(10, 1.2, 18, 15.5)),
      road('road-edge', BIG, 8, color.mapRoadEdge, grows(8, 1.6, 18, 19.5)),
      road('road-small', SMALL, 12, color.mapRoadSmall, grows(12, 0.5, 18, 9)),
      road('road-usual', USUAL, 10, color.mapRoadUsual, grows(10, 0.6 * broad, 18, 13 * broad)),
      road('road-big', BIG, 6, color.mapRoad, grows(6, 0.7 * broad, 18, 17 * broad)),
      line('rail', 'transportation', { 'line-color': color.mapRail, 'line-width': 1 }, { filter: classes('rail'), minzoom: 12 }),
      ...(letters ? words : []),
    ],
    sources: { openmaptiles: saved ? { maxzoom: deepest, tiles: [saved.tiles], type: 'vector' } : { type: 'vector', url: TILES_URL } },
    // Words come at once, not by a fade: on an iPhone a map at rest stops drawing, and a fade cut short by that left pins without a number or a name.
    transition: { delay: AT_ONCE, duration: AT_ONCE },
    version: 8,
  };
}

/** The hills: where their heights come from, how they are shaded, and the layer they lie under. */
export interface Hills {
  layer: Pick<HillshadeLayerSpecification, 'id' | 'maxzoom' | 'paint' | 'type'> & { beforeId: string };
  source: Required<Pick<RasterDEMSourceProps, 'encoding' | 'id' | 'maxzoom' | 'tileSize' | 'tiles'>>;
}

/**
 * The hills, to be laid into a map that has drawn: it is whole without them, and never waits for a height that is late, refused
 * or broken. With `saved` they are read from the phone, when it has the heights, and never from the network. Null: no hills.
 */
export function hillsOf(color: MapPalette, saved: SavedMap | null = null, on = HILLS_ON): Hills | null {
  const tiles = saved ? saved.hills : HILLS_URL;
  if (!on || !tiles) return null;
  return {
    layer: {
      beforeId: 'water',
      id: 'hills',
      maxzoom: HILLS_GONE,
      paint: { 'hillshade-accent-color': color.mapHillShade, 'hillshade-exaggeration': ['interpolate', ['linear'], ['zoom'], 12.5, 0.4, HILLS_GONE, 0], 'hillshade-highlight-color': color.mapHillLight, 'hillshade-shadow-color': color.mapHillShade },
      type: 'hillshade',
    },
    source: { encoding: 'terrarium', id: 'heights', maxzoom: HILLS_MAX_ZOOM, tileSize: 256, tiles: [tiles] },
  };
}

/** The layers that show there is a map, and not only its ground. Not the hills: they may never come. */
export const MAP_LAYERS = ['land', 'beach', 'wood', 'park', 'water', 'river', 'road-small', 'road-usual', 'road-big'];
/** The layers of its names. */
export const NAME_LAYERS = ['name-water', 'name-spot', 'name-village', 'name-town', 'name-city', 'name-country'];
/** What a pin can be known by close in: how much of it there is says how close the map goes (`closestFor`). */
export const GROUND_LAYERS = ['road-small', 'road-usual', 'road-big', 'building'];
