import { useAppTheme, useReducedMotion } from '@citius/ui';
import { Camera, type CameraRef, type CircleLayerSpecification, GeoJSONSource, Layer, Map as NativeMap, type MapRef, type SymbolLayerSpecification } from '@maplibre/maplibre-react-native';
import { type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';

import { moveOf, type Point, type View as MapView } from '@/features/map/camera';
import type { SavedMap } from '@/features/map/saved-map';
import { MAP_FONT_BOLD, MAP_LAYERS, mapStyle, NAME_LAYERS } from '@/features/map/style';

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
  /** Asked to say, a while after each move, whether there is a map there or only its ground (with no line, and nothing kept of the place). */
  onBlank?: (blank: boolean) => void;
  /** The first map is on the screen, streets and names and all (`useDrawn`). Never said while there is only the ground. */
  onDrawn?: () => void;
  /** There is something on the screen, if only the map's ground. */
  onFirst?: () => void;
  /** This map is taken away, and one that has drawn nothing may be in its place. */
  onLost?: () => void;
  /** Only with `free`: a pin was tapped. */
  onStop?: (key: string) => void;
  stops: readonly MapStop[];
  view: MapView;
  /** The app writes the pins' numbers and names itself; the map only keeps its own names off them. */
  wordless?: boolean;
}

/** Long enough for a weak line. */
const BLANK_AFTER = 5000;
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
  return <Drawn key={`${theme.color.mapGround} ${props.from?.tiles ?? ''} ${props.bounds?.join() ?? ''}`} {...props} />;
}

function Drawn({ at, bounds, deepest, free = false, from, low = false, onBlank, onDrawn, onFirst, onLost, onStop, stops, view, wordless = false }: StopMapProps) {
  const { color } = useAppTheme();
  const reduced = useReducedMotion();
  const camera = useRef<CameraRef>(null);
  const map = useRef<MapRef>(null);
  const style = useMemo(() => mapStyle(color, from, deepest), [color, deepest, from]);
  // Where it opens; every later view is a move of the camera.
  const [first] = useState(() => ({ center: [view.lng, view.lat] as [number, number], zoom: view.zoom }));
  const shown = useRef(view);
  useEffect(() => {
    const before = shown.current;
    if (before === view) return;
    shown.current = view;
    const to = { center: [view.lng, view.lat] as [number, number], zoom: view.zoom };
    if (reduced) {
      camera.current?.jumpTo(to);
      return;
    }
    const { far, ms } = moveOf(before, view);
    if (far) camera.current?.flyTo({ ...to, duration: ms });
    else camera.current?.easeTo({ ...to, duration: ms });
  }, [reduced, view]);
  useEffect(() => {
    if (!onBlank) return;
    const timer = setTimeout(() => {
      map.current
        ?.queryRenderedFeatures({ layers: MAP_LAYERS })
        .then((found) => onBlank(found.length === 0))
        .catch(() => undefined);
    }, BLANK_AFTER);
    return () => clearTimeout(timer);
  }, [onBlank, view]);
  const lost = useRef(onLost);
  useEffect(() => {
    lost.current = onLost;
  }, [onLost]);
  useEffect(() => () => lost.current?.(), []);
  const drawing = useDrawn(map, camera, shown, onDrawn);
  const data = useMemo(
    (): GeoJSON.FeatureCollection => ({
      features: stops.map((stop) => ({
        geometry: { coordinates: [stop.lng, stop.lat], type: 'Point' },
        properties: {
          edge: stop.look === 'live' ? color.nowMark : color.mapBlock,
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
      onDidFinishRenderingFrame={onFirst}
      onDidFinishRenderingFrameFully={drawing.onFrame ?? onFirst}
      onDidFinishRenderingMapFully={drawing.onMap}
      ref={map}
      style={StyleSheet.absoluteFill}
      touchPitch={false}
      touchRotate={false}
      touchZoom={free}
    >
      <Camera initialViewState={first} maxBounds={bounds} maxZoom={17} minZoom={bounds ? first.zoom : 2} ref={camera} />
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
        <Layer filter={['==', ['get', 'on'], 0]} id="pin-number" layout={NUMBER} paint={numbers} type="symbol" />
        <Layer filter={['==', ['get', 'on'], 0]} id="pin-name" layout={low ? { ...BESIDE, 'text-allow-overlap': wordless, 'text-offset': [1.4, 0] } : { ...UNDER, 'text-allow-overlap': wordless, 'text-offset': [0, 1.4] }} paint={words} type="symbol" />
        {/* The page's own pin over all others, in its ring. */}
        <Layer filter={['==', ['get', 'on'], 1]} id="ring" paint={{ 'circle-color': color.paper, 'circle-radius': RING, 'circle-stroke-color': color.ink, 'circle-stroke-width': 2 }} type="circle" />
        <Layer filter={['==', ['get', 'on'], 1]} id="pin-on" paint={PIN} type="circle" />
        <Layer filter={['==', ['get', 'on'], 1]} id="pin-on-number" layout={RING_NUMBER} paint={numbers} type="symbol" />
        <Layer filter={['==', ['get', 'on'], 1]} id="pin-on-name" layout={low ? { ...BESIDE, 'text-allow-overlap': true, 'text-offset': [1.9, 0] } : { ...UNDER, 'text-allow-overlap': true, 'text-offset': [0, 1.8] }} paint={words} type="symbol" />
      </GeoJSONSource>
    </NativeMap>
  );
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
  return { onFrame: waiting ? onFrame : undefined, onMap: () => setTurn((now) => Math.max(now, 1)), turn };
}
