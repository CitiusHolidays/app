import { act, screen } from '@testing-library/react-native';
import { Dimensions, StyleSheet } from 'react-native';

import { renderWithTheme } from '@/test/render';

import { AccessoryContent, type AccessoryWords } from './today-accessory';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/features/field-sync/status-layer', () => ({ Orb: () => null }));
jest.mock('./trips-context', () => ({ useTrips: jest.fn() }));
jest.mock('./use-today-count', () => ({ useTodayCount: jest.fn() }));
jest.mock('expo-sqlite/kv-store', () => ({ __esModule: true, default: { getItemSync: () => null, setItemSync: () => undefined } }));

const words: AccessoryWords = { answer: '9 of 14 here', figure: '9/14 here', note: { before: false, text: 'Hotel lobby' }, orb: null, subtitle: '9/14 here · Hotel lobby', title: 'Bus 07:30' };
const size = (text: string) => {
  const { fontSize, lineHeight } = StyleSheet.flatten(screen.getAllByText(text, { includeHiddenElements: true })[0]!.props.style);
  return `${fontSize}/${lineHeight}`;
};

const window = Dimensions.get('window');
const phone = (fontScale: number) => act(async () => Dimensions.set({ screen: { ...window, fontScale }, window: { ...window, fontScale } }));
beforeAll(() => phone(1));
afterAll(() => phone(window.fontScale));

it('sets the title 17/21 over a line of 15/19, the count and the stop alike', async () => {
  await renderWithTheme(<AccessoryContent compact={false} words={words} />);
  expect(['Bus 07:30', '9', 'Hotel lobby'].map(size)).toEqual(['17/21', '15/19', '15/19']);
});

it('keeps the connection beside the title at 15/19 when it has one line', async () => {
  await renderWithTheme(<AccessoryContent compact words={{ ...words, note: { before: true, text: 'Offline' } }} />);
  expect(size('Offline')).toBe('15/19');
});
