import { customerDarkTheme, customerTheme } from '@citius/ui';

import { CLAIMING_NAMES, CLAIMING_WORDS, MAP_LAYERS, mapStyle, NAME_LAYERS } from './style';

type Drawn = (globals: { zoom: number }, feature: { properties: Record<string, unknown>; type: 1 }) => boolean;
/** MapLibre's own reading of a filter. */
const { featureFilter } = jest.requireActual<{ featureFilter: (filter: unknown, at: string) => { filter: Drawn } }>('@maplibre/maplibre-gl-style-spec');

interface Layer {
  filter?: unknown;
  id: string;
  layout?: Record<string, unknown>;
  maxzoom?: number;
  minzoom?: number;
  'source-layer'?: string;
  type: string;
}
const layers = mapStyle(customerTheme.color).layers as Layer[];
/** The layers that would write this name, at any zoom, whatever kind of place it is. */
function writing(name: string) {
  const kinds = [
    ...['city', 'town', 'village', 'suburb', 'island', 'country', 'state', 'region', 'province'].map((kind) => ({ class: kind, layer: 'place' })),
    ...['lake', 'bay', 'sea'].map((kind) => ({ class: kind, layer: 'water_name' })),
    ...['peak', 'saddle', 'ridge'].map((kind) => ({ class: kind, layer: 'mountain_peak' })),
    ...['attraction', 'castle', 'museum', 'park', 'place_of_worship', 'railway', 'hospital'].map((kind) => ({ class: kind, layer: 'poi' })),
  ];
  return kinds.flatMap(({ class: kind, layer }) =>
    ['name:en', 'name:latin'].flatMap((key) =>
      layers.filter((one) => one.type === 'symbol' && one['source-layer'] === layer && featureFilter(one.filter, `${one.id}.filter`).filter({ zoom: one.minzoom ?? 0 }, { properties: { class: kind, [key]: name, rank: 1 }, type: 1 })).map(({ id }) => id),
    ),
  );
}

describe('the map takes no side on where a country ends', () => {
  it.each([
    ['by day', customerTheme.color, null],
    ['by night', customerDarkTheme.color, null],
    ['from the phone', customerTheme.color, { letters: 'l', tiles: 't' }],
  ])('draws no border of any kind, %s: its lines are rivers, roads and railways', (_, color, saved) => {
    const all = mapStyle(color, saved).layers as Layer[];
    expect(all.filter((layer) => /bound|admin|disput/i.test(JSON.stringify(layer)))).toEqual([]);
    expect([...new Set(all.filter(({ type }) => type === 'line').map((layer) => layer['source-layer']))].sort()).toEqual(['transportation', 'waterway']);
    // Nor by an edge: 358 of the 577 km round the Karakoram sanctuary lie on a border. Woods and water have their own shapes.
    expect([...new Set(all.filter(({ type }) => type === 'fill').map((layer) => layer['source-layer']))].sort()).toEqual(['building', 'landcover', 'water']);
  });

  it('fills no heath, scrub or plain grass, which end on the border in the squares, and keeps woods, parks and gardens', () => {
    const green = layers.filter((layer) => layer['source-layer'] === 'landcover');
    const filled = (kind: string, subclass: string) => [5, 7, 9, 11, 14].some((zoom) => green.some((layer) => featureFilter(layer.filter, `${layer.id}.filter`).filter({ zoom }, { properties: { class: kind, subclass }, type: 1 })));
    const kinds = [['grass', 'heath'], ['grass', 'scrub'], ['grass', 'grass'], ['grass', 'grassland'], ['grass', 'fell'], ['grass', 'tundra'], ['farmland', 'farmland'], ['sand', 'sand'], ['wetland', 'wetland'], ['ice', 'glacier'], ['rock', 'bare_rock']] as const;
    expect(kinds.filter(([kind, subclass]) => filled(kind, subclass))).toEqual([]);
    for (const [kind, subclass] of [['wood', 'wood'], ['wood', 'forest'], ['grass', 'park'], ['grass', 'garden'], ['grass', 'golf_course'], ['grass', 'recreation_ground'], ['grass', 'village_green'], ['grass', 'meadow']] as const) expect(filled(kind, subclass)).toBe(true);
  });

  it('writes no name that says whose a disputed place is, nor of any hill', () => {
    const found = [
      ...CLAIMING_NAMES,
      ...CLAIMING_WORDS,
      // As they stand in the squares.
      ...['Mandian (J&K)', 'Vijay Pur, Jammu and Kashmir', 'Tangdhar, Jammu and Kashmir', 'Barrian, Azad Kashmir', 'Rangla Azad Jammu Kashmir', 'Sudhan Gali Azad Kashmir', 'Ratta, Azad Kashmir', 'Chowki, Azad Kashmir', 'Jammu Kashmir Joint Awami Action Committee JAAC', 'Azad Kashmir', 'Gilgit-Baltistan', 'Jammu and Kashmir', 'Arunachal Pradesh', 'Line of Actual Control'],
    ];
    expect(found.filter((name) => writing(name).length > 0)).toEqual([]);
    expect(layers.filter((layer) => layer['source-layer'] === 'mountain_peak')).toEqual([]);
  });

  it('still writes the names of ordinary towns there, on both sides, and of countries', () => {
    for (const name of ['Srinagar', 'Leh', 'Kargil', 'Demchok', 'Jammu', 'Muzaffarabad', 'Skardu', 'Tawang', 'Itanagar', 'Kibithu', 'Tsona']) expect(writing(name)).toEqual(expect.arrayContaining(['name-city', 'name-town', 'name-village']));
    expect(writing('Pangong Tso')).toContain('name-water');
    expect(writing('India')).toContain('name-country');
  });

  it('asks the map only for layers it has', () => {
    const ids = new Set(layers.map(({ id }) => id));
    expect([...MAP_LAYERS, ...NAME_LAYERS].filter((id) => !ids.has(id))).toEqual([]);
    expect(layers.filter(({ type }) => type === 'symbol').map(({ id }) => id).sort()).toEqual([...NAME_LAYERS].sort());
  });
});
