import { customerTheme, themeForScript, ThemeProvider } from '@citius/ui';
import { isLargeText } from '@citius/ui/src/text-size';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Dimensions, View } from 'react-native';

import type { StopMapProps } from '@/components/map/stop-map';
import { onScreen } from '@/features/map/camera';
import type { Placed } from '@/features/map/place';
import { MAP_OPEN, onePerSpot } from '@/features/map/trip-map';
import type { PieceState } from '@/features/map/trip-piece';
import type { TripMap } from '@/features/map/use-trip-map';
import { all, type Drawn, layOut } from '@/test/touch';

import { MapPager, type PagerMapStop } from './map-pager';

/** No pin of the small map is left out for the words that stand by it, or lies under them, on any trip, phone and text size. */

let mockLanguage: 'en' | 'hi' = 'en';
jest.mock('@/i18n/i18n', () => {
  const { createI18n } = jest.requireActual('@/i18n/create-i18n');
  const { languageFor } = jest.requireActual('@/i18n/languages');
  const both = { en: createI18n(languageFor('en')), hi: createI18n(languageFor('hi')) };
  return { useI18n: () => both[mockLanguage] };
});
let mockMap: StopMapProps;
jest.mock('@/components/map/lazy-map', () => ({ LazyMap: (props: StopMapProps) => ((mockMap = props), null) }));
jest.mock('@/components/map/large-map', () => ({ LargeMap: () => null }));
jest.mock('@/components/journeys/animated-list', () => {
  const RN = jest.requireActual('react-native');
  return { AnimatedFlashList: ({ data, renderItem }: any) => <RN.View style={{ flexDirection: 'row' }}>{data.map((item: string, index: number) => <RN.View key={item}>{renderItem({ index, item })}</RN.View>)}</RN.View> };
});

/** The same draws every run. */
let state = 41;
const draw = () => (state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0) / 2 ** 32;
const pick = <T,>(from: readonly T[]) => from[Math.floor(draw() * from.length)]!;

const WIDTHS = [320, 360, 375, 402, 440];
const SCALES = [1, 1.3, 1.5, 2, 3.1];
const STATES: readonly PieceState[] = ['ready', 'saving', 'failed', 'refused', 'saved', 'none'];
interface Case {
  fontScale: number;
  language: 'en' | 'hi';
  map: TripMap;
  needs: boolean;
  stops: PagerMapStop[];
  whole: boolean;
  width: number;
}
function anyCase(): Case {
  const from = { lat: draw() * 110 - 50, lng: draw() * 340 - 170 };
  const spread = 10 ** (-draw() * 3) * 6;
  const places = Array.from({ length: 2 + Math.floor(draw() * 7) }, (_, index): Placed => ({ lat: from.lat + (draw() - 0.5) * spread, lng: from.lng + (draw() - 0.5) * spread, name: `Town ${index}` }));
  // The page's own stop has a place, or none, and then the whole trip is in view.
  const whole = draw() < 0.5;
  const stops = places.map((at, index): PagerMapStop => ({ at: whole && index === 0 ? null : at, key: `s${index}`, label: '', look: 'ahead', open: null, title: '' }));
  const pieceState = pick(STATES);
  return {
    fontScale: pick(SCALES),
    language: draw() < 0.5 ? 'en' : 'hi',
    map: { check: false, from: null, keptAt: () => null, known: true, online: true, piece: { bytes: 12_400_000, save: () => undefined, state: pieceState }, places: { 'day-1-0-0': places[0]! }, ready: true, takeCopy: () => undefined, whole: places },
    needs: draw() < 0.3,
    stops,
    whole,
    width: pick(WIDTHS),
  };
}

const before = Dimensions.get('window');
afterAll(() => act(async () => Dimensions.set({ screen: before, window: before })));
const show = async ({ fontScale, language, map, needs, stops, width }: Case) => {
  mockLanguage = language;
  await act(async () => Dimensions.set({ screen: { ...before, fontScale, width }, window: { ...before, fontScale, height: 874, width } }));
  const { unmount } = await render(
    <ThemeProvider theme={themeForScript(customerTheme, language === 'hi' ? 'indic' : 'latin')}>
      <View style={{ paddingHorizontal: customerTheme.frame }}>
        <MapPager initialIndex={0} low={isLargeText(fontScale, width)} map={map} pageKey={(page) => page} pageStops={stops.map((_, index) => index)} pages={stops.map(({ key }) => key)} renderCard={(_page, card) => <View style={{ height: 150, width: card }} />} stops={stops} />
      </View>
    </ThemeProvider>,
  );
  await fireEvent(screen.getAllByTestId('pager-card')[0]!, 'layout', { nativeEvent: { layout: { height: 150, width: 300, x: 0, y: 0 } } });
  if (needs) await act(async () => mockMap.onBlank!(true, false));
  else await act(async () => mockMap.onDrawn!());
  return unmount;
};

it('draws every pin of the view, whole, and clear of whatever words there are', async () => {
  const cases = Array.from({ length: 300 }, anyCase);
  const pictures: Drawn[] = [];
  for (const one of cases) {
    const unmount = await show(one);
    pictures.push(screen.toJSON() as unknown as Drawn);
    await unmount();
  }
  const roots = layOut(pictures.map((drawn, index) => ({ drawn, fontScale: cases[index]!.fontScale, width: cases[index]!.width })));
  const wrong: string[] = [];
  const met = { needs: 0, others: 0, tooWide: 0, whole: 0, words: 0 };
  for (const [index, one] of cases.entries()) {
    const of = (id: string) => all(roots[index]!).find(({ drawn }) => drawn.props.testID === id)?.box;
    const [panel, words] = [of('map-panel')!, of('map-piece')];
    const unmount = await show(one);
    // As the phone tells where the words are.
    if (words) await fireEvent(screen.getByTestId('map-piece'), 'layout', { nativeEvent: { layout: { height: words[3], width: words[2], x: 0, y: 0 } } });
    const { stops, view } = mockMap;
    const height = Number((screen.getByTestId('stop-map', { includeHiddenElements: true }).props.style as { height: number }[]).at(-1)!.height);
    const drawn = new Set(stops.map(({ lat, lng }) => `${lat} ${lng}`));
    const wanted = onePerSpot(one.whole ? one.map.whole : one.stops.flatMap(({ at }) => at ?? []));
    const low = isLargeText(one.fontScale, one.width);
    const open = low ? MAP_OPEN.low : MAP_OPEN.usual;
    for (const [at, pin] of wanted.entries()) {
      const spot = onScreen(pin, view, panel[2], height);
      const seen = spot.x >= 15 && spot.x <= panel[2] - 15 && spot.y >= 15 && spot.y <= open - 15;
      // The whole trip is all in view, but for one so wide that the low map cannot hold it as far out as a map goes.
      if (!seen && (!one.whole || (low && view.zoom === 2))) {
        met.tooWide += one.whole ? 1 : 0;
        continue;
      }
      const say = `${index}: pin ${at} at ${spot.x.toFixed()},${spot.y.toFixed()} on ${one.width} at ${one.fontScale}, ${one.needs ? 'needs' : one.map.piece.state}`;
      if (!seen) wrong.push(`${say}, cut`);
      if (!drawn.has(`${pin.lat} ${pin.lng}`)) wrong.push(`${say}, left out`);
      const [x, y] = [panel[0] + spot.x, panel[1] + spot.y];
      if (words && x + 15 > words[0] && x - 15 < words[0] + words[2] && y + 15 > words[1] && y - 15 < words[1] + words[3]) wrong.push(`${say}, under the words`);
      met.others += at > 0 ? 1 : 0;
    }
    met.whole += one.whole ? 1 : 0;
    met.needs += one.needs ? 1 : 0;
    met.words += words ? 1 : 0;
    await unmount();
  }
  expect(wrong).toEqual([]);
  expect(met.tooWide).toBeLessThan(60);
  expect(met.words).toBeGreaterThan(200);
  expect(met.whole).toBeGreaterThan(100);
  expect(met.needs).toBeGreaterThan(50);
  expect(met.others).toBeGreaterThan(400);
}, 60_000);
