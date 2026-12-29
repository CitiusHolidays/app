import { act, screen } from '@testing-library/react-native';
import { Dimensions, StyleSheet } from 'react-native';

import { renderWithTheme } from '@/test/render';

import type { DayPlanDay } from './plan-days';
import { PlanRow } from './trip-plan';

const window = Dimensions.get('window');
const textSize = (fontScale: number) => act(async () => Dimensions.set({ screen: { ...window, fontScale }, window: { ...window, fontScale } }));
afterEach(() => textSize(window.fontScale));

const day: DayPlanDay = {
  date: null,
  key: 'day-3',
  label: 'Day 3',
  state: 'current',
  stops: [{ details: ['Meet in the lobby'], endTime: null, key: 'lunch', place: 'Lunch at the harbour', state: null, time: '13:00' }],
  text: null,
  title: null,
};

describe('a stop of the plan', () => {
  it('stands its words beside the time again after large text, in the width the time leaves', async () => {
    await textSize(3.1);
    await renderWithTheme(<PlanRow item={{ day, key: 'today', kind: 'planToday' }} onToggle={jest.fn()} />);
    const words = () => StyleSheet.flatten(screen.getByText('Lunch at the harbour').parent!.props.style);
    expect(words() ?? {}).toEqual({});
    await textSize(1);
    // Not `flex: 1`: the phone keeps that basis from the large text, as tall as the words were there.
    expect(words()).toEqual({ flexGrow: 1, width: 0 });
  });
});
