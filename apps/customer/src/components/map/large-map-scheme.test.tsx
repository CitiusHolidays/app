import { customerDarkTheme, customerTheme, customerThemes, ThemeProvider, useSchemeTheme } from '@citius/ui';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Appearance, TurboModuleRegistry } from 'react-native';

import type { TripMap } from '@/features/map/use-trip-map';

import { LargeMap, type LargeMapStop } from './large-map';
import StopMap, { type StopMapProps } from './stop-map';

/** The phone turning dark, or light, while the large map is open. */

let mockStyle: { layers: { id: string; paint: Record<string, unknown> }[] } | null = null;
jest.mock('@maplibre/maplibre-react-native', () => ({
  Camera: () => null,
  GeoJSONSource: () => null,
  Layer: () => null,
  RasterDEMSource: () => null,
  Map: ({ mapStyle }: any) => {
    mockStyle = mapStyle;
    return null;
  },
}));
// The map itself, without the wait for its code, which Jest cannot follow.
jest.mock('./lazy-map', () => ({ LazyMap: (props: StopMapProps) => mockStopMap(props) }));
const mockStopMap = (props: StopMapProps) => <StopMap {...props} />;
jest.mock('@/features/map/letters', () => ({ useLetters: () => 'file:///letters/{fontstack}/{range}.pbf' }));
jest.mock('expo-router', () => ({ usePathname: () => '/trip/trip-1/plan' }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 0, left: 0, right: 0, top: 0 }) }));
jest.mock('@/i18n/i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
jest.mock('@/features/map/links', () => ({ openPlace: jest.fn() }));
jest.mock('@/lib/open-url', () => ({ openUrl: jest.fn() }));

const MAP: TripMap = { check: false, from: null, keptAt: () => null, known: true, online: true, piece: { bytes: null, save: jest.fn(), state: 'none' }, places: {}, ready: true, takeCopy: jest.fn(), whole: [] };
const STOPS: LargeMapStop[] = [{ key: 'a', label: 'Stop 1 of 1: Amber Fort', lat: 26.9859, lng: 75.8507, look: 'ahead', name: 'Amber Fort', number: 1, open: null, title: 'Amber Fort' }];

let mockPhone: 'dark' | 'light' = 'light';
let told: 'dark' | 'light' = 'light';
const listeners = new Set<(now: { colorScheme: 'dark' | 'light' }) => void>();
/**
 * As an iPhone does it: the page's own view passes the change on (RCTSurfaceHostingView), so a window that takes the page's
 * place, as every style but `overFullScreen` and the sheets does, keeps it from the app; asked, the phone says what it last told.
 */
const turn = (to: 'dark' | 'light') =>
  act(async () => {
    mockPhone = to;
    let window = screen.getByTestId('large-map').parent;
    while (window && !('animationType' in window.props)) window = window.parent;
    const { presentationStyle = 'fullScreen', transparent } = window!.props;
    if (presentationStyle === 'fullScreen' && !transparent) return;
    told = mockPhone;
    for (const listener of listeners) listener({ colorScheme: told });
  });

function App() {
  return (
    <ThemeProvider theme={useSchemeTheme(customerThemes)}>
      <LargeMap initial="a" map={MAP} onClose={() => undefined} stops={STOPS} />
    </ThemeProvider>
  );
}

it('follows the phone both ways while it is open: the map, and what is around it', async () => {
  jest.spyOn(TurboModuleRegistry, 'get').mockImplementation(((name: string) => (name === 'Appearance' ? { getColorScheme: () => told } : null)) as typeof TurboModuleRegistry.get);
  jest.spyOn(Appearance, 'addChangeListener').mockImplementation((listener) => {
    listeners.add(listener as never);
    return { remove: () => listeners.delete(listener as never) } as never;
  });
  await render(<App />);
  await fireEvent(screen.getByTestId('large-map'), 'layout', { nativeEvent: { layout: { height: 874, width: 402, x: 0, y: 0 } } });
  await fireEvent(screen.getByTestId('large-map-words'), 'layout', { nativeEvent: { layout: { height: 240, width: 402, x: 0, y: 634 } } });
  const ground = () => mockStyle!.layers.find(({ id }) => id === 'ground')!.paint['background-color'];
  for (const [scheme, theme] of [['light', customerTheme], ['dark', customerDarkTheme], ['light', customerTheme]] as const) {
    if (scheme !== mockPhone) await turn(scheme);
    expect(ground()).toBe(theme.color.mapGround);
    expect(screen.getByTestId('large-map')).toHaveStyle({ backgroundColor: theme.color.mapGround });
  }
});
