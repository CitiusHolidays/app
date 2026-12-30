import { customerDarkTheme, customerTheme } from '@citius/ui';

import { CLAIMING_NAMES, CLAIMING_WORDS, GREEK_ALONE, HILLS_MAX_ZOOM, hillsOf, MAP_FONTS, MAP_LAYERS, mapStyle, NAME_LAYERS } from './style';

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
const LETTERS = 'file:///letters/{fontstack}/{range}.pbf';
const layers = mapStyle(customerTheme.color, LETTERS).layers as Layer[];
let written = layers;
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
      written.filter((one) => one.type === 'symbol' && one['source-layer'] === layer && featureFilter(one.filter, `${one.id}.filter`).filter({ zoom: one.minzoom ?? 0 }, { properties: { class: kind, [key]: name, rank: 1 }, type: 1 })).map(({ id }) => id),
    ),
  );
}

describe('the map takes no side on where a country ends', () => {
  it.each([
    ['by day', customerTheme.color, null],
    ['by night', customerDarkTheme.color, null],
    ['from the phone', customerTheme.color, { tiles: 't' }],
  ])('draws no border of any kind, %s: its lines are shores, rivers, roads and railways', (_, color, saved) => {
    const all = mapStyle(color, LETTERS, saved).layers as Layer[];
    expect(all.filter((layer) => /bound|admin|disput/i.test(JSON.stringify(layer)))).toEqual([]);
    expect([...new Set(all.filter(({ type }) => type === 'line').map((layer) => layer['source-layer']))].sort()).toEqual(['transportation', 'water', 'waterway']);
    // Nor by an edge: 358 of the 577 km round the Karakoram sanctuary lie on a border. Woods and water have their own shapes.
    expect([...new Set(all.filter(({ type }) => type === 'fill').map((layer) => layer['source-layer']))].sort()).toEqual(['building', 'landcover', 'water']);
  });

  it('fills no heath, scrub or plain grass, which end on the border in the squares, and keeps woods, parks and gardens', () => {
    // One layer has them all, for the map to know a desert by: in the ground's own colour, so nobody sees where it ends.
    const [land] = layers.filter(({ id }) => id === 'land');
    expect(land).toMatchObject({ paint: { 'fill-color': customerTheme.color.mapGround } });
    const green = layers.filter((layer) => layer['source-layer'] === 'landcover' && layer !== land);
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

  it('leaves a Greek name out whole, and writes one that has only letters like the Latin ones', () => {
    expect(['Γυμνάσιο Καλογερόπουλου', "ΙΣΤ' Limassol Zakaki Kindergarten", 'Αθήνα', ...GREEK_ALONE].filter((name) => writing(name).length > 0)).toEqual([]);
    for (const name of ['Theatre Dimitris Ηorn', 'ΑΒ Shop and Go', 'Τhe Caravan', 'Элба төв']) expect(writing(name)).toContain('name-spot');
  });

  it('does not write a second time what a pin says, and writes every other name of the trip', () => {
    written = mapStyle(customerTheme.color, LETTERS, null, 14, ['Abu Dhabi', 'Abu Dhabi', 'Hawa Mahal']).layers as Layer[];
    try {
      expect(writing('Abu Dhabi')).toEqual([]);
      expect(writing('Hawa Mahal')).toEqual([]);
      for (const name of ['Dubai', 'Abu Dhabi Island', 'Jaipur']) expect(writing(name)).toContain('name-city');
    } finally {
      written = layers;
    }
  });

  it('asks the map only for layers it has', () => {
    const ids = new Set(layers.map(({ id }) => id));
    expect([...MAP_LAYERS, ...NAME_LAYERS].filter((id) => !ids.has(id))).toEqual([]);
    expect(layers.filter(({ type }) => type === 'symbol').map(({ id }) => id).sort()).toEqual([...NAME_LAYERS].sort());
  });
});

/** MapLibre's own check of a style. */
const { validateStyleMin } = jest.requireActual<{ validateStyleMin: (style: unknown) => { message: string }[] }>('@maplibre/maplibre-gl-style-spec');
const LOOKS = [['by day', customerTheme.color], ['by night', customerDarkTheme.color]] as const;

describe('the look', () => {
  it.each(LOOKS)('is a style MapLibre can read, with the hills laid into it, %s', (_, color) => {
    for (const saved of [null, { hills: 'file:///{z}/{x}/{y}.png', tiles: 'file:///{z}/{x}/{y}.pbf' }]) {
      const style = mapStyle(color, LETTERS, saved, 12);
      const { layer: { beforeId, ...layer }, source: { id, ...heights } } = hillsOf(color, saved)!;
      const under = style.layers.findIndex((one) => one.id === beforeId);
      expect(under).toBeGreaterThan(0);
      const whole = { ...style, layers: [...style.layers.slice(0, under), { ...layer, source: id }, ...style.layers.slice(under)], sources: { ...style.sources, [id]: { ...heights, type: 'raster-dem' } } };
      expect(validateStyleMin(whole)).toEqual([]);
      expect(validateStyleMin(mapStyle(color, null, saved))).toEqual([]);
    }
  });

  it.each(LOOKS)('asks a server for its squares and nothing else: letters come from the phone, %s', (_, color) => {
    const style = JSON.stringify(mapStyle(color, LETTERS));
    expect(style.match(/https?:[^"]+/g)).toEqual(['https://tiles.openfreemap.org/planet']);
    expect(new Set(layers.flatMap(({ layout }) => (layout?.['text-font'] as string[] | undefined) ?? []))).toEqual(new Set(MAP_FONTS));
    expect(JSON.stringify(mapStyle(color, LETTERS, { tiles: 'file:///{z}/{x}/{y}.pbf' }))).not.toMatch(/https?:/);
  });

  it('draws every road on an edge that is broader than it, and no line beside where it is mapped', () => {
    const { layers: drawn } = mapStyle(customerTheme.color, LETTERS) as unknown as { layers: { id: string; paint: Record<string, unknown> }[] };
    const place = (id: string) => drawn.findIndex((layer) => layer.id === id);
    const width = (id: string) => (drawn[place(id)]!.paint['line-width'] as number[]).slice(3);
    for (const [edge, road] of [['road-edge-small', 'road-small'], ['road-edge-usual', 'road-usual'], ['road-edge', 'road-big']] as const) {
      expect(place(edge)).toBeLessThan(place('road-small'));
      expect(width(edge).at(-1)).toBeGreaterThan(width(road).at(-1)!);
    }
    // Moved aside, a line sticks out in spikes along a ragged coast.
    expect(JSON.stringify(drawn)).not.toContain('line-offset');
    // So does one that is blurred by much: none is by more than a point.
    const blurs = drawn.flatMap(({ paint }) => {
      const blur = paint['line-blur'] as number | [string, unknown, unknown, ...number[]] | undefined;
      // Zoom and blur by turns, after the first three words.
      return Array.isArray(blur) ? (blur.slice(3) as number[]).filter((_, index) => index % 2 === 1) : [blur ?? 0];
    });
    expect(Math.max(...blurs)).toBeLessThanOrEqual(1);
    for (const { layout, type } of layers) if (type === 'line') expect(layout).toMatchObject({ 'line-cap': 'round', 'line-join': 'round' });
  });

  it('has one switch that turns the hills off, and has them no closer than their heights go', () => {
    expect(hillsOf(customerTheme.color, null, false)).toBeNull();
    expect(hillsOf(customerTheme.color)!.source.maxzoom).toBe(HILLS_MAX_ZOOM);
    expect(HILLS_MAX_ZOOM).toBe(11);
  });
});
