import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { Dimensions, StyleSheet } from 'react-native';

import { renderWithTheme } from '@/test/render';

import type { TodayWords } from './plan-groups';
import { NextBlock } from './today-next';
import { awayWords } from './today-plan';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (...args: unknown[]) => mockPush(...args) } }));
jest.mock('./trips-context', () => ({ useTrips: () => ({}) }));
jest.mock('@/features/gate/session', () => ({ useStaffSession: () => ({}) }));

const words = (over: Partial<TodayWords> = {}): TodayWords => ({
  big: '10:15',
  bigNote: 'in 34 min',
  calm: false,
  footnote: null,
  heading: 'Next for K01, K03, K05, K07 and people with no bus',
  list: [],
  listCaption: null,
  others: [],
  spoken: 'Next for K01, K03, K05, K07 and people with no bus: 10:15, in 34 minutes. Gulmarg gondola',
  title: 'Gulmarg gondola',
  ...over,
});
const layout = (width: number) => ({ nativeEvent: { layout: { height: 44, width, x: 0, y: 0 } } });
const room = (testID: string) => StyleSheet.flatten(screen.getByTestId(testID).props.style).paddingRight as number;

describe('whose time is next', () => {
  const phone = Dimensions.get('window');
  const textSize = (fontScale: number) => act(async () => Dimensions.set({ screen: { ...phone, fontScale }, window: { ...phone, fontScale } }));
  beforeEach(() => textSize(1));
  afterEach(() => textSize(phone.fontScale));

  it('wraps long names before the Schedule link, as wide as the phone draws it, and never cuts them', async () => {
    await renderWithTheme(<NextBlock words={words()} />);
    expect(screen.getByTestId('today-heading').props.numberOfLines).toBeUndefined();
    await act(async () => void fireEvent(screen.getByTestId('today-schedule'), 'layout', layout(91)));
    expect(room('today-heading')).toBeGreaterThan(91);
  });

  it('puts the link under the words at large text, where the names take the whole width', async () => {
    await textSize(3);
    await renderWithTheme(<NextBlock words={words()} />);
    expect(room('today-heading')).toBe(0);
    expect(StyleSheet.flatten(screen.getByTestId('today-schedule').props.style)?.position).toBeUndefined();
  });

  it("opens the schedule, and says each other coach's time once", async () => {
    const others = [
      { key: 'tb_2', spoken: 'K02: 11:00, Gulmarg gondola', time: '11:00', who: 'K02', words: 'Gulmarg gondola' },
      { key: 'tb_4', spoken: 'K04 and K06: No plan published yet', time: null, who: 'K04 and K06', words: 'No plan published yet' },
      { key: 'rest', spoken: 'K08: from 11:15, see Schedule', time: null, who: 'K08', words: 'from 11:15, see Schedule' },
    ];
    await renderWithTheme(<NextBlock words={words({ footnote: 'Later times today differ by coach.', others })} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Schedule' }));
    expect(mockPush).toHaveBeenCalledWith({ params: { view: 'schedule' }, pathname: '/trip' });
    expect(within(screen.getByLabelText('K02: 11:00, Gulmarg gondola')).getByText('11:00')).toBeOnTheScreen();
    // The names that hold the column's width are out of a screen reader's reach.
    expect(screen.getAllByText('K04 and K06')).toHaveLength(1);
    expect(screen.getByText('Later times today differ by coach.')).toBeOnTheScreen();
  });

  it('gives a stop with no time no made-up one', async () => {
    await renderWithTheme(<NextBlock words={words({ list: [{ place: 'Free afternoon', state: null, time: null }] })} />);
    const row = screen.getByLabelText('Free afternoon');
    expect(within(row).queryByText(/\d|—|–/)).toBeNull();
  });
});

describe('the words while the trip is not on', () => {
  const trip = { destination: 'Tokyo', travelEndDate: '2026-12-30', travelStartDate: '2026-12-23' };
  const on = (month: number, day: number) => new Date(2026, month - 1, day).getTime();
  it.each([
    [on(12, 11), '12 days to go. Starts Wed 23 Dec in Tokyo'],
    [on(12, 22), '1 day to go. Starts Wed 23 Dec in Tokyo'],
    [on(12, 31), 'Finished. Ended yesterday, Wed 30 Dec'],
    [new Date(2027, 0, 4).getTime(), 'Finished. Ended Wed 30 Dec'],
  ])('at %i', (today, spoken) => {
    expect(awayWords(trip, today).spoken).toBe(spoken);
  });

  it('claims no dates when none are set', () => {
    expect(awayWords({ ...trip, travelEndDate: '', travelStartDate: '' }, on(12, 11))).toMatchObject({ big: 'Dates not set', title: 'Tokyo' });
  });
});
