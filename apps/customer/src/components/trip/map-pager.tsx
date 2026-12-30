import { CSS_EASE_OUT, haptic, motion, NOTICE_OUT, space, Text, useAppTheme, useReducedMotion } from '@citius/ui';
import type { FlashListRef } from '@shopify/flash-list';
import { type ComponentRef, type ReactElement, type Ref, type RefObject, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { type GestureResponderEvent, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { AnimatedFlashList } from '@/components/journeys/animated-list';
import { LargeMap, type LargeMapStop } from '@/components/map/large-map';
import { LazyMap } from '@/components/map/lazy-map';
import { useSheet } from '@/components/map/needs-internet';
import type { MapStop, StopLook, StopMapProps } from '@/components/map/stop-map';
import { VEIL_FADE } from '@/components/status-veil';
import { onScreen, type View as MapView } from '@/features/map/camera';
import type { PlaceToOpen } from '@/features/map/links';
import { whenMapsAnswer } from '@/features/map/maps-answer';
import type { Placed } from '@/features/map/place';
import { pieceShows } from '@/features/map/piece-words';
import { MAP_CREDIT } from '@/features/map/style';
import { hasPins, MAP_OPEN, onePerSpot, viewOf, wholeView, wordsOf } from '@/features/map/trip-map';
import type { TripMap } from '@/features/map/use-trip-map';
import { useI18n } from '@/i18n/i18n';

import { MapPiece, type PieceBox } from './map-piece';
import { onPage, pageAt, releaseCorrection, trailingRoom } from './pager-dots';
import { PinDots, PinWords } from './pin-words';

export interface PagerMapStop {
  /** Where it is; null: it has no pin, only its card. */
  at: Placed | null;
  key: string;
  /** The stop as read out: "Stop 2 of 5: Hawa Mahal". */
  label: string;
  look: StopLook;
  /** What the maps app opens for it; null: it has no button. */
  open: PlaceToOpen | null;
  /** Its name on the large map. */
  title: string;
}

export interface MapPagerHandle {
  /**
   * Pages to `page` when the pager on screen is the one keyed `key` (one `selection` when the page
   * changes); false, and nothing moves, when it is another.
   */
  show: (page: number, key: string) => boolean;
}

export interface MapPagerProps<T> {
  /** The cards of every body there is (`bodyKey`): the panel has room for the tallest from the start. Unset: there is only this one. */
  everyPage?: readonly T[];
  /** One card per page. */
  pages: readonly T[];
  pageKey: (page: T) => string;
  renderCard: (page: T, width: number) => ReactElement;
  /** The stops in order, numbered from 1, and the stop each page belongs to. */
  stops: readonly PagerMapStop[];
  pageStops: readonly number[];
  initialIndex: number;
  /** A new key swaps in new cards, once they can be drawn; the map stays, and moves to the new stops. */
  bodyKey?: string;
  /** A low map, close over its cards. */
  low?: boolean;
  /** What is known of the trip's map; null: this build has none, and the cards stand alone. */
  map: TripMap | null;
  ref?: Ref<MapPagerHandle>;
}

const NOWHERE: readonly Placed[] = [];
/** Read once: a worklet takes plain values, not `Platform` itself. */
const OS = Platform.OS;
/** A tap this near a pin's middle is on the pin. */
const PIN_REACH = 26;
/** From a pin's middle to its edge, and the height of a name of two lines under it. */
const PIN = 15;
const NAME = 38;
/** The credit's height. */
const CREDIT = 20;

/**
 * A card pager over the real map (board picks 16 and 17): the stops as numbered pins where they are, one dark card per
 * page under them, the next one peeking, snapping card by card. The ring marks the stop of the page on screen, and the
 * map moves to it once the pager settles. Each time the pager settles on a different page, one `selection` tick, in the
 * frame it settles; a drag back to the same page gives none.
 *
 * The map itself takes no touch. The list of cards lies over it, each card with the open part above it as a clear button:
 * so a finger that starts on the map turns the cards as one on a card does, up and down scrolls the page, and only a tap
 * is a tap. On a pin it shows its card; anywhere else on the open map it opens the map large.
 *
 * Nothing on the page moves because of the map (`useRoom`): whether there is room for one is decided once, as the page
 * comes up. The room then has the pins on plain ground from its first frame, written by the app, and the streets come in
 * under them when they are drawn. They may never come, or go again; the pins stay. With no room, the cards stand alone.
 *
 * The panel keeps its height too. Under it, on the plan page, is a list that is being scrolled as the day of the cards
 * changes; a list that moves under a finger takes that for the finger's own speed, and runs away once let go. A new day's
 * cards are a new list, which is empty until it has measured itself, so the height is held for it (`holds`), and the
 * last day's cards stay on the screen until it has its own (`Turning`).
 *
 * A card whose stop has no place has the whole trip above it, every town of it and none chosen, for the streets of another
 * stop would be taken for its own.
 *
 * The trip's day pager pages through its days; the day plan's pages through one day's stops.
 */
export function MapPager<T>({ bodyKey, everyPage, initialIndex, low = false, map, ref, stops, ...body }: MapPagerProps<T>) {
  const theme = useAppTheme();
  const { t } = useI18n();
  const id = bodyKey ?? '';
  const pager = useRef<MapPagerHandle>(null);
  const { pageKey, pages, renderCard } = body;
  const turn = useTurn(id);
  const [settled, setSettled] = useState({ page: initialIndex, turn });
  const page = settled.turn === turn ? settled.page : initialIndex;
  const { at, current, pins, ring } = usePins(stops, body.pageStops[page] ?? -1);
  // The cards' own height: the map lies under them too.
  const [cards, setCards] = useState(0);
  const taller = (tall: number) => setCards((was) => Math.max(was, Math.round(tall)));
  const box = useRef<ComponentRef<typeof View>>(null);
  const room = useRoom(map, box);
  const [large, setLarge] = useState(false);
  const shown = ring === null ? undefined : current;
  const panel = usePanel(shown, pins, map?.whole ?? NOWHERE, { cards, low, mapped: room });
  const { above, foot, height, view, width } = panel;
  const { bare, ...streets } = useStreets(map, view);
  const { corner, onBox } = useCorner(room ? map : null, bare);
  const seen = useSeen(shown, pins, panel, { corner, low });
  useImperativeHandle(ref, () => ({ show: (to, key) => pager.current?.show(to, key) ?? false }));
  const showStop = (key: string) => {
    if (key !== at) pager.current?.show(body.pageStops.indexOf(stops.findIndex((stop) => stop.key === key)), id);
  };
  const press = ({ nativeEvent: { locationY, pageX } }: GestureResponderEvent) => {
    if (!view || !current || ring === null) return;
    const pin = pinAt({ x: pageX - (theme.frame - space.xs), y: locationY }, seen, view, { height, width });
    if (pin && pin.key !== at) showStop(pin.key);
    else setLarge(true);
  };
  return (
    <View ref={box} style={[styles.outer, room && [styles.clip, { backgroundColor: theme.color.mapGround, borderRadius: theme.radius.card, paddingBottom: foot }]]} testID="map-panel">
      {room && cards > 0 ? <MapBehind {...streets} at={ring} bare={bare} height={height} low={low} map={map} stops={seen} view={view} width={width} /> : null}
      <View style={{ minHeight: above + cards }} testID="pager-holds">
        <Turning cards={{ initialIndex, page, pageKey, pages, renderCard }} turn={`${turn} ${room}`}>
          {({ cards: shown, onReady, waits }) => (
            <PagerBody
              {...shown}
              above={above}
              handle={shown.leaves ? null : pager}
              id={id}
              inset={room ? theme.frame : space.xs}
              mapLabel={room && !shown.leaves && !waits ? [t('plan.map'), ...(ring === null ? (map?.whole ?? NOWHERE).map((town) => town.name) : pins.map((pin) => pin.label))].filter(Boolean).join('. ') : null}
              opens={ring !== null}
              onCard={taller}
              onMap={press}
              onReady={onReady}
              onSettled={(to) => setSettled({ page: to, turn })}
            />
          )}
        </Turning>
      </View>
      {map && room ? <MapPiece band={bandUnder(corner, seen, view, { height, width })} low={low} needs={bare} onBox={onBox} online={map.online} piece={map.piece} width={width} /> : null}
      {everyPage ? <Tallest cardWidth={cardOf(width).card} onHeight={taller} pageKey={body.pageKey} pages={everyPage} renderCard={body.renderCard} /> : null}
      <LargeWhen initial={large ? current?.key : undefined} map={map} onClose={(left) => {
        setLarge(false);
        showStop(left);
      }} stops={pins} />
    </View>
  );
}

/** The corner that the words on the map take, of its copy or that it is `bare` for want of internet. */
function useCorner(map: TripMap | null, bare: boolean) {
  const [box, onBox] = useState<PieceBox | null>(null);
  return { corner: map && (bare || pieceShows(map.piece, map.online)) ? box : null, onBox };
}

/** A number of its own for each time `id` changes: a day come back to is a new list too, on its own opening card. */
function useTurn(id: string) {
  const [turn, setTurn] = useState({ count: 0, id });
  if (turn.id === id) return turn.count;
  const next = { count: turn.count + 1, id };
  setTurn(next);
  return next.count;
}

type Cards<T> = Pick<MapPagerProps<T>, 'initialIndex' | 'pageKey' | 'pages' | 'renderCard'> & { page: number };

/**
 * The cards of `turn`. When it changes, the last ones stay, out of reach, until the new list has drawn its own unseen in
 * the same place; then the two change over by a fade, or at once with reduced motion. Of several changes in a row only
 * the last is waited for.
 */
function Turning<T>({ cards, children, turn }: {
  cards: Cards<T>;
  children: (body: { cards: Cards<T> & { leaves: boolean }; onReady: () => void; waits: boolean }) => ReactElement;
  turn: string;
}) {
  const reduced = useReducedMotion();
  const [drawn, setDrawn] = useState({ cards, turn });
  const waits = drawn.turn !== turn;
  // What is on the screen, as last told: it is what stays.
  if (!waits && (drawn.cards.pages !== cards.pages || drawn.cards.page !== cards.page || drawn.cards.renderCard !== cards.renderCard)) setDrawn({ cards, turn });
  const fade = reduced ? null : { transitionDuration: motion.quick, transitionProperty: 'opacity', transitionTimingFunction: CSS_EASE_OUT } as const;
  const bodies = waits ? [{ ...drawn, leaves: true }, { cards, leaves: false, turn }] : [{ cards, leaves: false, turn }];
  return bodies.map((body) => {
    const hidden = waits && !body.leaves;
    return (
      <Animated.View
        accessibilityElementsHidden={waits}
        exiting={body.leaves && !reduced ? NOTICE_OUT : undefined}
        importantForAccessibility={waits ? 'no-hide-descendants' : 'auto'}
        key={body.turn}
        pointerEvents={waits ? 'none' : 'auto'}
        style={[body.leaves ? styles.leaves : null, { opacity: hidden ? 0 : 1 }, fade]}
        testID={body.leaves ? 'cards-leaving' : hidden ? 'cards-coming' : 'cards'}
      >
        {children({ cards: { ...body.cards, leaves: body.leaves }, onReady: () => (body.leaves ? undefined : setDrawn({ cards, turn })), waits })}
      </Animated.View>
    );
  });
}

/** `value`, or the last one when that says the same. */
function useSame<T>(value: T): T {
  const [last, keep] = useState(value);
  if (last === value) return last;
  if (JSON.stringify(last) === JSON.stringify(value)) return last;
  keep(value);
  return value;
}

/** The stops that have a place, numbered as their cards are, the key of the page's own stop, and the pin the map stands at. */
function usePins(stops: readonly PagerMapStop[], shown: number) {
  // The clock makes the stops anew each minute: the same pins are the same map.
  const pins = useSame(useMemo(
    (): LargeMapStop[] => stops.flatMap(({ at, ...stop }, index) => (at ? [{ ...stop, lat: at.lat, lng: at.lng, name: at.name, number: index + 1 }] : [])),
    [stops],
  ));
  const at = stops[shown]?.key ?? null;
  // A page whose stop has no pin leaves the map on the last one that had.
  const [last, setLast] = useState(at);
  const current = pins.find((pin) => pin.key === at) ?? pins.find((pin) => pin.key === last) ?? pins[0];
  if (current && current.key !== last) setLast(current.key);
  return { at, current, pins, ring: current?.key === at ? at : null };
}

/** The open part of the map, with the gap under it, and what is left of it under the cards: its bottom corner, with the credit in it. No pin is ever there. */
function roomOf(low: boolean, mapped: boolean) {
  const open = low ? MAP_OPEN.low : MAP_OPEN.usual;
  return { above: mapped ? open + space.sm : 0, foot: mapped ? (low ? CREDIT : CREDIT + space.xs) : 0, open };
}

/** The panel's size, and where its map looks: at the current pin, or over the `towns` of the whole trip. */
function usePanel(current: LargeMapStop | undefined, pins: readonly LargeMapStop[], whole: readonly Placed[], { cards, low, mapped }: { cards: number; low: boolean; mapped: boolean }) {
  const theme = useAppTheme();
  const { width: phone } = useWindowDimensions();
  const { above, foot, open } = roomOf(low, mapped);
  // The panel is the column, out by `space.xs` each side.
  const width = phone - theme.frame * 2 + space.xs * 2;
  const height = above + cards + foot;
  const towns = useSame(whole);
  const view = useMemo(() => {
    if (!mapped || (!current && !towns.length)) return null;
    return current ? viewOf(current, pins, { height, open, width }) : wholeView(towns, { height, open, width });
  }, [current, height, mapped, open, pins, towns, width]);
  return { above, foot, height, open, towns, view, width };
}

/** The pins drawn on the panel; `corner`: what the words on the map take of its top left. */
function useSeen(current: LargeMapStop | undefined, pins: readonly LargeMapStop[], { height, open, towns, view, width }: ReturnType<typeof usePanel>, { corner, low }: { corner: PieceBox | null; low: boolean }) {
  return useMemo((): readonly MapStop[] => {
    if (!view) return pins;
    if (current) return pinsInSight(current, onePerSpot([current, ...pins]), view, { corner, height, low, open, width });
    const all = towns.map(({ lat, lng, name }, index) => ({ key: `whole-${index}`, lat, lng, look: 'ahead' as const, name, number: 0 }));
    return pinsInSight(all.find((pin) => !isUnder(corner, onScreen(pin, view, width, height))) ?? all[0]!, all, view, { corner, height, low, open, width });
  }, [corner, current, height, low, open, pins, towns, view, width]);
}

/** The pin under a finger, or null. */
function pinAt(finger: { x: number; y: number }, pins: readonly MapStop[], view: MapView, { height, width }: { height: number; width: number }) {
  const near = pins.map((pin) => {
    const spot = onScreen(pin, view, width, height);
    return { apart: Math.hypot(spot.x - finger.x, spot.y - finger.y), pin };
  });
  const closest = near.reduce((best, one) => (one.apart < best.apart ? one : best), near[0]!);
  return closest.apart <= PIN_REACH ? closest.pin : null;
}

/** How far down the words in the map's corner reach, for the band behind them; null where that would take a pin with it. */
function bandUnder(corner: PieceBox | null, pins: readonly MapStop[], view: MapView | null, { height, width }: { height: number; width: number }) {
  if (!corner || !view) return null;
  const foot = space.xs + corner.height;
  // The last of the fade, over a pin's edge, is not seen.
  return pins.every((pin) => onScreen(pin, view, width, height).y - PIN >= foot + VEIL_FADE / 2) ? foot : null;
}

/** Whether a pin there would lie under the words in the map's top left corner. */
const isUnder = (corner: PieceBox | null, { x, y }: { x: number; y: number }) => corner !== null && x < space.xs + corner.width + PIN && y < space.xs + corner.height + PIN;

/**
 * The pins to draw, the page's own first. No pin and no name lies under a card, or half under it: a pin is drawn where it
 * is whole, and its name where that is. Nor under the words on the map's copy, in its corner.
 */
function pinsInSight(current: MapStop, pins: readonly MapStop[], view: MapView, { corner, height, low, open, width }: { corner: PieceBox | null; height: number; low: boolean; open: number; width: number }) {
  const others = pins.flatMap((pin) => {
    if (pin === current) return [];
    const spot = onScreen(pin, view, width, height);
    if (spot.y < PIN || spot.y > open - PIN || isUnder(corner, spot)) return [];
    return [low || spot.y <= open - PIN - NAME ? pin : { ...pin, name: '' }];
  });
  const pinned = [current, ...others];
  // The map keeps its own names off what is written here, so it is told of no other.
  return wordsOf(pinned, view, { height, low, width }).map(({ name }, index) => (name || !pinned[index]!.name ? pinned[index]! : { ...pinned[index]!, name: '' }));
}

/** Below the screen by this much more, a page being flung up does not show it opening. */
const OUT_OF_SIGHT = 160;

/**
 * Whether the panel has room for a map. Decided once, as the page comes up: the trip has places on the map, and there is a
 * line or a whole copy on the phone. What comes later changes nothing on the page: not the streets, however late, not a
 * line lost or back, not a new theme, not the clock. A finger on its way to a number would land on the next one.
 *
 * The first time a trip is ever opened its places are found only after the page is up. The room opens then only if all it
 * moves is still below the screen; else it is there the next time.
 */
function useRoom(map: TripMap | null, box: RefObject<ComponentRef<typeof View> | null>) {
  const { height } = useWindowDimensions();
  const could = map !== null && map.ready && hasPins(map.places);
  const [open, setOpen] = useState(could);
  const waits = could && !open;
  useEffect(() => {
    if (!waits) return;
    box.current?.measureInWindow((_x, y) => {
      if (y >= height + OUT_OF_SIGHT) setOpen(true);
    });
    // Looked at when there is something to show, and not again as the page is scrolled.
  }, [box, height, waits]);
  return open;
}

/** Whether the streets are on the screen. They come and go in the room there is. */
function useStreets(map: TripMap | null, view: MapView | null) {
  const [state, set] = useState<'blank' | 'drawn' | 'none'>('none');
  const [woke, setWoke] = useState(false);
  const { check = false, from = null, online = true, piece, takeCopy } = map ?? {};
  const kept = from !== null && !check;
  const { bare, blank, onBlank, turn } = useSheet({ at: view ? `${view.lat} ${view.lng} ${view.zoom}` : '', kept, online, woke });
  // A copy that came to the phone in the meantime is not left lying beside a blank map.
  const copied = blank && piece?.state === 'saved';
  useEffect(() => {
    if (copied) takeCopy?.();
  }, [copied, takeCopy]);
  // A line that did not answer is asked until it does, once in the life of the page: after that it is no news.
  const waits = bare && online && !woke;
  useEffect(() => {
    if (!waits) return;
    const stop = whenMapsAnswer((after) => {
      stop();
      setWoke(after);
    });
    return stop;
  }, [waits]);
  return {
    bare: bare && view !== null,
    onBlank: kept || !view ? undefined : (blank: boolean) => {
      onBlank(blank);
      // Only with no line does a stop with nothing kept of it hide what was drawn before it.
      set((now) => (now === 'none' ? now : !blank ? 'drawn' : check ? 'blank' : now));
    },
    onDrawn: () => set('drawn'),
    // Another map in its place (a new theme) has drawn nothing yet.
    onLost: () => set('none'),
    streets: state === 'drawn',
    turn,
  };
}

type Behind = Pick<StopMapProps, 'at' | 'bare' | 'onBlank' | 'onDrawn' | 'onLost' | 'turn'> & { height: number; low: boolean; map: TripMap | null; stops: readonly MapStop[]; streets: boolean; view: MapView | null; width: number };

/** The map itself under the cards, the ground it comes in on, what is written on its pins, and its credit. */
function MapBehind({ at, bare, height, low, map, onBlank, onDrawn, onLost, stops, streets, turn, view, width }: Behind) {
  const theme = useAppTheme();
  const here = view !== null;
  // Once there, the map stays for as long as the page does: on a day with no pins it lies under the ground where it was. To
  // take it away and make another is slow, and on Android each time is a chance to crash (`map-library-patch.test.ts`).
  const [last, setLast] = useState(view);
  if (view && view !== last) setLast(view);
  const stands = view ?? last;
  return (
    <>
      {/*
        In a box of its own that ends where the cards do, and under a sheet of the map's plain ground until it is drawn:
        what Android puts up for a map with no picture yet is solid black, however clear the map is made. It is not made
        clear: a view that is wholly clear is never drawn at all, so the map would never come.
      */}
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none" style={styles.box} testID="map-box">
        {stands ? (
          <View style={[styles.map, { height }]} testID="stop-map">
            <LazyMap at={at} bare={bare} from={map?.from ?? null} low={low} onBlank={onBlank} onDrawn={onDrawn} onLost={onLost} stops={stops} turn={turn} view={stands} wordless />
          </View>
        ) : null}
        {streets && here ? null : (
          <Animated.View exiting={NOTICE_OUT} style={[StyleSheet.absoluteFill, { backgroundColor: theme.color.mapGround }]} testID="map-ground">
            {here ? <PinDots height={height} at={at} stops={stops} view={view} width={width} /> : null}
          </Animated.View>
        )}
      </View>
      {here ? <PinWords height={height} low={low} still={!streets} stops={stops} view={view} width={width} /> : null}
      {streets && here ? (
        <View pointerEvents="none" style={[styles.credit, { backgroundColor: theme.color.mapGround }]} testID="map-credit">
          <Text allowFontScaling={false} numberOfLines={1} tone="quiet" variant="label">
            {MAP_CREDIT}
          </Text>
        </View>
      ) : null}
    </>
  );
}

/** The large map, while there is a stop to open it on. */
function LargeWhen({ initial, map, ...large }: { initial: string | undefined; map: TripMap | null; onClose: (stop: string) => void; stops: readonly LargeMapStop[] }) {
  return initial !== undefined && map ? <LargeMap {...large} initial={initial} map={map} /> : null;
}

/** A card's width in a panel this wide, and from one card to the next. */
function cardOf(panel: number) {
  const card = Math.round((panel - space.xs * 2) * 0.84);
  return { card, interval: card + space.md };
}

/** Every card side by side, unseen, unheard and out of reach, for as long as it takes to say how high the tallest is. */
function Tallest<T>({ cardWidth, onHeight, pageKey, pages, renderCard }: Pick<MapPagerProps<T>, 'pageKey' | 'pages' | 'renderCard'> & { cardWidth: number; onHeight: (height: number) => void }) {
  const { fontScale } = useWindowDimensions();
  const size = `${cardWidth} ${fontScale} ${pages.map(pageKey).join()}`;
  const [measured, setMeasured] = useState<string | null>(null);
  const row = useRef<ComponentRef<typeof View>>(null);
  const tell = (height: number) => {
    onHeight(height);
    setMeasured(size);
  };
  // Before the first picture, so the panel is never seen to grow; `onLayout` where a view cannot be asked.
  useLayoutEffect(() => {
    const height = row.current?.getBoundingClientRect?.().height;
    if (height) tell(height);
  });
  if (measured === size) return null;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={(event) => tell(event.nativeEvent.layout.height)}
      pointerEvents="none"
      ref={row}
      style={styles.tallest}
      testID="pager-tallest"
    >
      {pages.map((page) => (
        <View key={pageKey(page)}>{renderCard(page, cardWidth)}</View>
      ))}
    </View>
  );
}

function PagerBody<T>({
  above,
  handle,
  id,
  initialIndex,
  inset,
  mapLabel,
  onCard,
  onMap,
  onReady,
  onSettled,
  opens,
  page: shownPage,
  pageKey,
  pages,
  renderCard,
}: Pick<MapPagerProps<T>, 'initialIndex' | 'pageKey' | 'pages' | 'renderCard'> & {
  /** The open part of the map and the gap under it, as a clear button over each card; 0: there is no map. */
  above: number;
  handle: Ref<MapPagerHandle>;
  id: string;
  inset: number;
  /** The map as read out, once; null while it is not to be seen. */
  mapLabel: string | null;
  onCard: (height: number) => void;
  onMap: (event: GestureResponderEvent) => void;
  /** The list has its cards on it, at the card it opens on. */
  onReady: () => void;
  onSettled: (page: number) => void;
  /** A tap on the map opens it large, or a pin's card; not on the whole trip's. */
  opens: boolean;
  page: number;
}) {
  const theme = useAppTheme();
  const { width } = useWindowDimensions();
  const reduced = useReducedMotion();
  const list = useRef<FlashListRef<T>>(null);
  const column = width - theme.frame * 2;
  const { card: cardWidth, interval } = cardOf(column + space.xs * 2);
  const pageCount = pages.length;
  // The panel is the column, out by `space.xs` each side.
  const viewport = column + space.xs * 2;

  const settled = useSharedValue(initialIndex);
  const turned = (page: number) => {
    haptic('selection');
    onSettled(page);
  };
  const settle = (offset: number) => {
    'worklet';
    const page = pageAt(offset, interval, pageCount);
    if (page === settled.get()) return;
    settled.set(page);
    scheduleOnRN(turned, page);
  };
  // The page a drag began on, so a release turns at most one page from it.
  const begun = useSharedValue(initialIndex);
  const turnTo = (page: number) => list.current?.scrollToOffset({ animated: !reduced, offset: page * interval });
  const onScroll = useAnimatedScrollHandler({
    onBeginDrag: (event) => {
      begun.set(pageAt(event.contentOffset.x, interval, pageCount));
    },
    onEndDrag: (event) => {
      const x = event.contentOffset.x;
      // Android's snap turns the page for any speed, however slight the drag: a slow nudge goes
      // where the release was heading instead (`releaseCorrection`). Settled first, like `show`.
      const page = releaseCorrection(OS, begun.get(), x, event.velocity?.x ?? 0, interval, pageCount);
      if (page !== null) {
        settle(page * interval);
        scheduleOnRN(turnTo, page);
        return;
      }
      // Let go without a fling, right on a card: no momentum follows, so it has settled here.
      if (onPage(x, interval)) settle(x);
    },
    onMomentumEnd: (event) => {
      settle(event.contentOffset.x);
    },
  });

  const show = (page: number) => {
    const to = Math.min(pageCount - 1, Math.max(0, page));
    if (to < 0) return;
    // Settled first, so the scroll's own end (where the platform reports one) finds no change.
    if (to !== settled.get()) {
      settled.set(to);
      turned(to);
    }
    list.current?.scrollToOffset({ animated: !reduced, offset: to * interval });
  };
  useImperativeHandle(handle, () => ({
    show: (page, key) => {
      if (key !== id) return false;
      show(page);
      return true;
    },
  }));

  return (
    <AnimatedFlashList
      contentContainerStyle={{ paddingLeft: inset, paddingRight: trailingRoom(viewport, inset, interval) }}
      data={pages}
      decelerationRate="fast"
      extraData={`${shownPage} ${mapLabel ?? ''}`}
      disableIntervalMomentum
      horizontal
      initialScrollIndex={initialIndex}
      // FlashList scrolls to the page's x plus the list's leading padding (its first item
      // offset), which would open every pager one frame past its page. Take the padding back off.
      initialScrollIndexParams={{ viewOffset: -inset }}
      keyExtractor={pageKey}
      onLoad={onReady}
      onScroll={onScroll}
      ref={list}
      // Every page the same width, its gap included, the last too: the list takes the pages it has not
      // drawn to be as wide as those it has, so one narrower page put its later ones short of their place.
      renderItem={({ index, item }) => {
        const read = mapLabel !== null && index === shownPage;
        return (
          <View>
            {above ? (
              <Pressable
                accessibilityElementsHidden={!read}
                accessibilityLabel={read ? mapLabel : undefined}
                accessibilityRole={opens ? 'button' : 'image'}
                accessible={read}
                disabled={mapLabel === null || !opens}
                importantForAccessibility={read ? 'yes' : 'no-hide-descendants'}
                onPress={onMap}
                style={{ height: above, width: interval }}
                testID="open-map"
              />
            ) : null}
            <View onLayout={(event) => onCard(event.nativeEvent.layout.height)} testID="pager-card" style={{ paddingRight: space.md }}>
              {renderCard(item, cardWidth)}
            </View>
          </View>
        );
      }}
      scrollEventThrottle={16}
      showsHorizontalScrollIndicator={false}
      snapToAlignment="start"
      snapToInterval={interval}
    />
  );
}


const styles = StyleSheet.create({
  box: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
  clip: { overflow: 'hidden' },
  leaves: { left: 0, position: 'absolute', right: 0, top: 0 },
  credit: { alignItems: 'flex-end', bottom: 0, height: CREDIT, justifyContent: 'center', left: 0, paddingHorizontal: space.lg, position: 'absolute', right: 0 },
  map: { left: 0, position: 'absolute', right: 0, top: 0 },
  tallest: { alignItems: 'flex-start', flexDirection: 'row', left: 0, opacity: 0, position: 'absolute', top: 0 },
  outer: { marginHorizontal: -space.xs },
});
