import { useAppTheme, useReducedMotion } from '@citius/ui';
import { Camera, type CameraRef, type CircleLayerSpecification, GeoJSONSource, Layer, Map as NativeMap, type MapRef, RasterDEMSource, type SymbolLayerSpecification, type ViewStateChangeEvent } from '@maplibre/maplibre-react-native';
import { type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { type NativeSyntheticEvent, StyleSheet, useWindowDimensions } from 'react-native';

import { closestFor, CLOSEST_UNKNOWN, moveOf, type Point, type View as MapView } from '@/features/map/camera';
import { useLetters } from '@/features/map/letters';
import type { SavedMap } from '@/features/map/saved-map';
import { hasGround, type Sight } from '@/features/map/real-tiles';
import { GROUND_LAYERS, hillsOf, MAP_FONT_BOLD, MAP_LAYERS, mapStyle, NAME_LAYERS } from '@/features/map/style';

/** How a stop looks: happening (Citius orange), done, or still to come. */
export type StopLook = 'live' | 'done' | 'ahead';

/** A stop with a place on the map. `number` is its place in the day, as on its card. */
export interface MapStop extends Point {
  key: string;
  look: StopLook;
  /** Its name, written under its pin. */
  name: string;
  number: number;
}

export interface StopMapProps {
  /** It takes the place of a map that was found blank: it is looked at at once, not only after a while. */
  bare?: boolean;
  /** With no line: as far as the middle of the map may go (west, south, east, north), and no further out than it opens. */
  bounds?: [number, number, number, number];
  /** The depth of the phone's own files, which the map draws larger closer in. */
  deepest?: number;
  /** The stop the page is on, or null when it has no pin. */
  at: string | null;
  /** Moved and zoomed by hand (the large map); else the map takes no touch at all. */
  free?: boolean;
  /** The names stand beside the pins instead of under them, where the open part is low. */
  low?: boolean;
  /** The phone's own copy; null: from the network. */
  from: SavedMap | null;
  /**
   * Asked to say, a while after each move, and again for as long as there is none, whether the ground of the place is there
   * (`hasGround`). `idle`: it is not, and nothing more is on its way.
   */
  onBlank?: (blank: boolean, idle: boolean) => void;
  /** The first map is on the screen, streets and names and all (`useDrawn`). Never said while there is only the ground. */
  onDrawn?: () => void;
  /** There is something on the screen, if only the map's ground. */
  onFirst?: () => void;
  /** This map is taken away, and one that has drawn nothing may be in its place. */
  onLost?: () => void;
  /** Only with `free`: a pin was tapped. */
  onStop?: (key: string) => void;
  /** The part of it that is not under cards; unset: all of the screen. */
  sight?: Sight;
  stops: readonly MapStop[];
  /** Another number is another map, which asks for everything anew. */
  turn?: number;
  view: MapView;
  /** The app writes the pins' numbers and names itself; the map only keeps its own names off them. */
  wordless?: boolean;
}

/** Long enough for a weak line. */
const BLANK_AFTER = 5000;
/** One found blank is looked at again this soon, for as long as it is: it is said in words, which must go as it draws. */
const BLANK_AGAIN = 1000;
/** After so many looks a map not heard to stop, nor to move on, is taken to stand: a finger rests on it, say. */
const STILL_AFTER = 10;
/** All that is asked for: some places have a name in sight, and no road, water or wood. */
const ANY_MAP = [...MAP_LAYERS, ...NAME_LAYERS];
/** From the middle of a pin to its edge, and of the ring. */
const PIN_SIZE = 13;
const RING = 18;

/** The keys of a pin in the map's data; its colours travel with it. */
const PIN: CircleLayerSpecification['paint'] = { 'circle-color': ['to-color', ['get', 'fill']], 'circle-radius': PIN_SIZE, 'circle-stroke-color': ['to-color', ['get', 'edge']], 'circle-stroke-width': 2 };
/** The number stands for its whole pin: a name of the map that would lie under the pin, even in part, is left out. */
const NUMBER: SymbolLayerSpecification['layout'] = { 'text-allow-overlap': true, 'text-field': ['get', 'number'], 'text-font': MAP_FONT_BOLD, 'text-padding': 11, 'text-size': PIN_SIZE };
const RING_NUMBER: SymbolLayerSpecification['layout'] = { ...NUMBER, 'text-padding': 16 };
const NAME: SymbolLayerSpecification['layout'] = { 'text-field': ['get', 'name'], 'text-font': MAP_FONT_BOLD, 'text-padding': 4, 'text-size': 12 };
const UNDER: SymbolLayerSpecification['layout'] = { ...NAME, 'text-anchor': 'top', 'text-max-width': 14 };
const BESIDE: SymbolLayerSpecification['layout'] = { ...NAME, 'text-anchor': 'left', 'text-justify': 'left', 'text-max-width': 11 };
const NUMBER_INK: SymbolLayerSpecification['paint'] = { 'text-color': ['to-color', ['get', 'ink']] };

/**
 * The real map with the stops as numbered pins, and a ring on the stop of the page. The pins' colours travel in their
 * data: a layer painted again while a style loads crashes MapLibre on iOS (its issue 1735), so a new theme
 * is a new map (`key`), and nothing repaints a layer.
 */
export default function StopMap(props: StopMapProps) {
  const theme = useAppTheme();
  const letters = useLetters();
  // Before the first map there is, for a moment, only its ground.
  if (letters === undefined) return null;
  return <Drawn letters={letters} key={`${theme.color.mapGround} ${props.from?.tiles ?? ''} ${props.bounds?.join() ?? ''} ${props.turn ?? 0}`} {...props} />;
}

function Drawn({ at, bare = false, bounds, deepest, free = false, from, letters, low = false, onBlank, onDrawn, onFirst, onLost, onStop, sight, stops, view, wordless = false }: StopMapProps & { letters: string | null }) {
  const { color } = useAppTheme();
  const reduced = useReducedMotion();
  const camera = useRef<CameraRef>(null);
  const map = useRef<MapRef>(null);
  // Only the large map has all its pins from the first and keeps them. Taken once: other names would be another style, and the whole map drawn anew.
  const [pinned] = useState(() => (free ? stops.map((stop) => stop.name) : []));
  const style = useMemo(() => mapStyle(color, letters, from, deepest, pinned), [color, deepest, from, letters, pinned]);
  const hills = useMemo(() => hillsOf(color, from), [color, from]);
  // Where it opens; every later view is a move of the camera.
  const [first] = useState(() => ({ center: [view.lng, view.lat] as [number, number], zoom: view.zoom }));
  const shown = useRef(view);
  useEffect(() => {
    const before = shown.current;
    shown.current = view;
    // Made anew for the same place, it takes nobody back who has moved the map.
    if (before.lat === view.lat && before.lng === view.lng && before.zoom === view.zoom) return;
    const to = { center: [view.lng, view.lat] as [number, number], zoom: view.zoom };
    if (reduced) {
      camera.current?.jumpTo(to);
      return;
    }
    const { far, ms } = moveOf(before, view);
    if (far) camera.current?.flyTo({ ...to, duration: ms });
    else camera.current?.easeTo({ ...to, duration: ms });
  }, [reduced, view]);
  const sayBlank = useRef(onBlank);
  useEffect(() => {
    sayBlank.current = onBlank;
  }, [onBlank]);
  const screen = useWindowDimensions();
  const seen = useRef<Sight>(null);
  useEffect(() => {
    seen.current = sight ?? { height: screen.height, open: screen.height, width: screen.width };
  }, [screen, sight]);
  /** Where the map is, by its own last word, whoever moved it; null: where it was sent. */
  const now = useRef<MapView>(null);
  /** On its way, by a hand or on its own, for so many looks more; 0: it stands. */
  const moving = useRef(0);
  /** Its last picture had all it had asked for, be it only that nothing came. */
  const idle = useRef(false);
  const grounded = async () => {
    const where = now.current;
    const drawn = await map.current?.queryRenderedFeatures({ layers: ANY_MAP });
    // Nothing is made of what it had as it moved.
    if (!drawn || !seen.current || moving.current > 0 || now.current !== where) return undefined;
    return hasGround(drawn, where ?? shown.current, seen.current);
  };
  const isGrounded = useRef(grounded);
  useEffect(() => {
    isGrounded.current = grounded;
  });
  /** The ground of the place has been there: whatever comes after, a hand moving on or a line going, it is not looked for again. */
  const found = useRef(false);
  const asked = onBlank !== undefined;
  const soon = useRef(bare);
  // Made anew for the same place, as a line comes or goes, a view is no move.
  const place = `${view.lat} ${view.lng} ${view.zoom}`;
  useEffect(() => {
    now.current = null;
    moving.current = 0;
    idle.current = false;
    found.current = false;
    if (!asked) return;
    let asking = false;
    let gone = false;
    let waited = soon.current ? BLANK_AFTER : 0;
    soon.current = false;
    const timer = setInterval(() => {
      waited += BLANK_AGAIN;
      moving.current = Math.max(0, moving.current - 1);
      // An old phone can take seconds to answer for a large city.
      if (waited < BLANK_AFTER || asking || !map.current) return;
      if (found.current) {
        clearInterval(timer);
        return;
      }
      asking = true;
      isGrounded
        .current()
        .then((there) => {
          if (gone || there === undefined || found.current) return;
          found.current = there;
          sayBlank.current?.(!there, idle.current);
        })
        // One that cannot be asked yet has said nothing.
        .catch(() => undefined)
        .finally(() => {
          asking = false;
        });
    }, BLANK_AGAIN);
    return () => {
      gone = true;
      clearInterval(timer);
    };
  }, [asked, place]);
  const lost = useRef(onLost);
  useEffect(() => {
    lost.current = onLost;
  }, [onLost]);
  useEffect(() => () => lost.current?.(), []);
  const closest = useClosest(map, free);
  const onRegion = (event: NativeSyntheticEvent<ViewStateChangeEvent>, stopped: boolean) => {
    const { center, zoom } = event.nativeEvent;
    if (!stopped && moving.current === 0) onHold();
    now.current = { lat: center[1], lng: center[0], zoom };
    moving.current = stopped ? 0 : STILL_AFTER;
    closest.onMove?.(event);
  };
  /** As a hand takes hold: a place that has its ground by now keeps that word, though the map may still wait for more. */
  const onHold = () => {
    const [to, room] = [shown.current, seen.current];
    if (!asked || found.current || !room) return;
    map.current
      ?.queryRenderedFeatures({ layers: ANY_MAP })
      .then((drawn) => {
        if (shown.current !== to || !hasGround(drawn, to, room)) return;
        found.current = true;
        onBlank?.(false, false);
      })
      .catch(() => undefined);
  };
  const drawing = useDrawn(map, camera, shown, () => {
    onDrawn?.();
    // Its ground is said at once; none, only after its time.
    grounded()
      .then((there) => {
        if (!there) return;
        found.current = true;
        onBlank?.(false, false);
      })
      .catch(() => undefined);
  });
  // One letter it cannot have would stop the whole map: without them the pins are bare.
  const worded = letters !== null;
  const data = useMemo(
    (): GeoJSON.FeatureCollection => ({
      features: stops.map((stop) => ({
        geometry: { coordinates: [stop.lng, stop.lat], type: 'Point' },
        properties: {
          edge: stop.look === 'live' ? color.nowMark : color.mapPinEdge,
          fill: stop.look === 'live' ? color.nowMark : stop.look === 'done' ? color.mapBlock : color.paper,
          ink: stop.look === 'live' ? color.onNowMark : stop.look === 'done' ? color.quiet : color.ink,
          key: stop.key,
          name: stop.name,
          number: String(stop.number),
          on: stop.key === at ? 1 : 0,
          // Other data is drawn anew, every word with it.
          turn: drawing.turn,
        },
        type: 'Feature',
      })),
      type: 'FeatureCollection',
    }),
    [at, color, drawing.turn, stops],
  );
  // All but clear: a layer that is wholly clear keeps no room for its words.
  const words = { 'text-color': color.ink, 'text-halo-color': color.mapGround, 'text-halo-width': 1.6, 'text-opacity': wordless ? 0.01 : 1 };
  const numbers = { ...NUMBER_INK, 'text-opacity': wordless ? 0.01 : 1 };
  return (
    <NativeMap
      // A texture is clipped to the panel's corners and scrolls with the page; Android's usual surface does neither.
      androidView="texture"
      attribution={false}
      compass={false}
      doubleTapHoldZoom={free}
      doubleTapZoom={free}
      dragPan={free}
      logo={false}
      mapStyle={style}
      onDidFinishRenderingFrame={() => {
        idle.current = false;
        onFirst?.();
      }}
      onDidFinishRenderingFrameFully={() => {
        idle.current = true;
        (drawing.onFrame ?? onFirst)?.();
      }}
      onDidFinishRenderingMapFully={() => {
        idle.current = true;
        drawing.onMap();
        closest.onWhole?.();
      }}
      onRegionDidChange={(event) => onRegion(event, true)}
      onRegionIsChanging={free ? (event) => onRegion(event, false) : undefined}
      ref={map}
      style={StyleSheet.absoluteFill}
      touchPitch={false}
      touchRotate={false}
      touchZoom={free}
    >
      <Camera initialViewState={first} maxBounds={bounds} maxZoom={Math.max(closest.zoom, view.zoom)} minZoom={bounds ? first.zoom : 2} ref={camera} />
      <GeoJSONSource
        data={data}
        hitbox={{ bottom: 22, left: 22, right: 22, top: 22 }}
        id="stops"
        onPress={
          onStop
            ? (event) => {
                const key: unknown = event.nativeEvent.features[0]?.properties?.key;
                if (typeof key === 'string') onStop(key);
              }
            : undefined
        }
      >
        <Layer filter={['==', ['get', 'on'], 0]} id="pin" paint={PIN} type="circle" />
        {worded ? <Layer filter={['==', ['get', 'on'], 0]} id="pin-number" layout={NUMBER} paint={numbers} type="symbol" /> : null}
        {worded ? <Layer filter={['==', ['get', 'on'], 0]} id="pin-name" layout={low ? { ...BESIDE, 'text-allow-overlap': wordless, 'text-offset': [1.4, 0] } : { ...UNDER, 'text-allow-overlap': wordless, 'text-offset': [0, 1.4] }} paint={words} type="symbol" /> : null}
        {/* The page's own pin over all others, in its ring. */}
        <Layer filter={['==', ['get', 'on'], 1]} id="ring" paint={{ 'circle-color': color.paper, 'circle-radius': RING, 'circle-stroke-color': color.ink, 'circle-stroke-width': 2 }} type="circle" />
        <Layer filter={['==', ['get', 'on'], 1]} id="pin-on" paint={PIN} type="circle" />
        {worded ? <Layer filter={['==', ['get', 'on'], 1]} id="pin-on-number" layout={RING_NUMBER} paint={numbers} type="symbol" /> : null}
        {worded ? <Layer filter={['==', ['get', 'on'], 1]} id="pin-on-name" layout={low ? { ...BESIDE, 'text-allow-overlap': true, 'text-offset': [1.9, 0] } : { ...UNDER, 'text-allow-overlap': true, 'text-offset': [0, 1.8] }} paint={words} type="symbol" /> : null}
      </GeoJSONSource>
      {/* Only once the map has drawn: it waits for all it has been told of, and these may be late, or never come. */}
      {hills && drawing.done ? (
        <RasterDEMSource {...hills.source}>
          <Layer {...hills.layer} />
        </RasterDEMSource>
      ) : null}
    </NativeMap>
  );
}

/** Half the side of the square in the middle of the screen that is looked at first: in a town it alone has enough. */
const MIDDLE = 60;
const PLENTY = 12;

/** The roads and buildings in sight. The whole screen of a large city is thousands: it is looked at only where the middle has few. */
async function thingsOn(map: MapRef, width: number, height: number) {
  const layers = { layers: GROUND_LAYERS };
  const middle = (await map.queryRenderedFeatures([[width / 2 - MIDDLE, height / 2 - MIDDLE], [width / 2 + MIDDLE, height / 2 + MIDDLE]], layers)).length;
  return middle >= PLENTY ? (middle * width * height) / (2 * MIDDLE) ** 2 : (await map.queryRenderedFeatures(layers)).length;
}

/**
 * How close a hand may bring the map: as far as what is around still shows where one is (`closestFor`). The map is asked as it
 * is brought closer and each time it is whole, so a town opens further under the fingers and a lake does not.
 */
function useClosest(map: RefObject<MapRef | null>, free: boolean) {
  const { height, width } = useWindowDimensions();
  const [zoom, setZoom] = useState(CLOSEST_UNKNOWN);
  const asking = useRef(false);
  const last = useRef(0);
  const ask = (whole: boolean) => {
    const at = last.current;
    if (asking.current || closestFor(0, at) === null || !map.current) return;
    asking.current = true;
    thingsOn(map.current, width, height)
      .then((things) => {
        const next = closestFor(things, at);
        // Until all its squares are there it only opens further: one still to come is no bare ground.
        if (next !== null) setZoom((now) => (whole ? Math.max(next, last.current) : Math.max(now, next)));
      })
      // The map is going, or not there yet: asked again at its next move.
      .catch(() => undefined)
      .finally(() => {
        asking.current = false;
      });
  };
  const onMove = ({ nativeEvent }: NativeSyntheticEvent<ViewStateChangeEvent>) => {
    last.current = nativeEvent.zoom;
    ask(false);
  };
  return free ? { onMove, onWhole: () => ask(true), zoom } : { zoom };
}

/** Further in by this, which no eye sees, and the map has to draw again. */
const HAIR = 0.001;
/** Draws asked for before a map with no name anywhere on it is taken for one. */
const MOST_TURNS = 3;
/** A map that draws no more, however asked, is shown as it is. */
const LAST = 1500;

/**
 * When the map is on the screen, names too. A map that has just come to rest can be without a single word, and stays so
 * until it draws again (seen on an iPhone, in some openings out of a hundred). So its first full picture is not taken for
 * the last: it is made to draw once more, with new data and a hair closer in, and is only then asked whether its names are
 * placed. With none, it is asked again, up to `MOST_TURNS` times: some places have no name in sight.
 */
function useDrawn(map: RefObject<MapRef | null>, camera: RefObject<CameraRef | null>, shown: RefObject<MapView>, onDrawn: (() => void) | undefined) {
  const [turn, setTurn] = useState(0);
  const [done, setDone] = useState(false);
  const asking = useRef(false);
  const said = useRef(onDrawn);
  useEffect(() => {
    said.current = onDrawn;
  }, [onDrawn]);
  useEffect(() => {
    if (turn === 0 || done) return;
    const { lat, lng, zoom } = shown.current;
    camera.current?.jumpTo({ center: [lng, lat], zoom: zoom + (turn % 2) * HAIR });
  }, [camera, done, shown, turn]);
  const waiting = turn > 0 && !done;
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setDone(true), LAST);
    return () => clearTimeout(timer);
  }, [waiting]);
  useEffect(() => {
    if (done) said.current?.();
  }, [done]);
  const onFrame = () => {
    if (!waiting || asking.current) return;
    asking.current = true;
    const asked = map.current?.queryRenderedFeatures({ layers: NAME_LAYERS }) ?? Promise.resolve([]);
    asked
      .catch(() => [])
      .then((found) => {
        asking.current = false;
        if (found.length > 0 || turn >= MOST_TURNS) setDone(true);
        else setTurn((now) => now + 1);
      });
  };
  return { done, onFrame: waiting ? onFrame : undefined, onMap: () => setTurn((now) => Math.max(now, 1)), turn };
}
