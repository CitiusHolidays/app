import { act, fireEvent, screen } from '@testing-library/react-native';
import { Dimensions } from 'react-native';

import { renderWithTheme } from '@/test/render';

import type { PlanChoice } from './plan-groups';
import { PlanPicker } from './plan-picker';

const choice = (id: string): PlanChoice => ({ id, label: id, names: null, notice: null, plan: null, spoken: `Plan for ${id}`, text: null, today: [], updated: null });
const choices = ['K01', 'K02', 'K03', 'K04', 'K05', 'K06'].map(choice);
const onChoose = jest.fn();
const draw = () => renderWithTheme(<PlanPicker choices={choices} onChoose={onChoose} shape={{ perRow: 4, rows: 2 }} value="K01" />);
const layout = (width: number) => ({ nativeEvent: { layout: { height: 44, width, x: 0, y: 0 } } });

describe('plan picker', () => {
  const window = Dimensions.get('window');
  const textSize = (fontScale: number) => act(async () => Dimensions.set({ screen: { ...window, fontScale }, window: { ...window, fontScale } }));
  beforeEach(() => {
    onChoose.mockClear();
    return textSize(1);
  });
  afterEach(() => textSize(window.fontScale));

  it('names each plan’s group in full to a screen reader, and chooses only another plan', async () => {
    await draw();
    expect(screen.getByRole('tab', { name: 'Plan for K01' })).toBeSelected();
    await fireEvent.press(screen.getByRole('tab', { name: 'Plan for K01' }));
    expect(onChoose).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('tab', { name: 'Plan for K06' }));
    expect(onChoose).toHaveBeenCalledWith('K06');
  });

  it('slides sideways, never cutting a name, when the widest does not fit its button', async () => {
    await draw();
    const measure = screen.getByTestId('plan-picker-measure', { includeHiddenElements: true });
    await fireEvent(measure.parent!, 'layout', layout(362));
    await fireEvent(measure, 'layout', layout(60));
    expect(screen.queryByTestId('plan-picker-slides')).toBeNull();
    // A button is (362 - 8) / 4 wide, less 8 on each side: 72.
    await fireEvent(measure, 'layout', layout(73));
    expect(screen.getByTestId('plan-picker-slides')).toBeOnTheScreen();
  });

  it('leaves a tap on the clock to the page, which goes to its top', async () => {
    await textSize(3.1);
    await draw();
    expect(screen.getByTestId('plan-picker-slides').props.scrollsToTop).toBe(false);
  });

  it('slides at large text, and its words grow less than the plan’s, because it stays on screen', async () => {
    await textSize(3.1);
    await draw();
    expect(screen.getByTestId('plan-picker-slides')).toBeOnTheScreen();
    expect(screen.getAllByText('K01')[0]!.props.maxFontSizeMultiplier).toBeLessThan(2);
  });
});
