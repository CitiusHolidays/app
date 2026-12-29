import { fireEvent, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { renderWithTheme } from '@/test/render';

import type { CoachGroup } from './coach-groups';
import { CoachPicker } from './coach-picker';

const coach = (value: string): CoachGroup => ({ here: 0, kind: 'coach', label: value, left: 4, total: 4, value });

describe('the field under the chosen coach', () => {
  it.each([
    ['its usual height', 50, 50],
    ['the height of its words at large text', 97, 97],
    ['never less than a thumb needs', 42, 50],
  ])('has %s', async (_, words, field) => {
    await renderWithTheme(<CoachPicker complete current="B01" groups={['B01', 'B02'].map(coach)} onChoose={() => undefined} />);
    const layout = (node: Parameters<typeof fireEvent.layout>[0], height: number, width: number) => fireEvent.layout(node, { height, width, x: 0, y: 0 });
    await layout(screen.getByLabelText('Coach'), words + 8, 360);
    await layout(screen.getByTestId('picker-width', { includeHiddenElements: true }), 40, 80);
    let half = screen.getByRole('radio', { name: 'B01, 4 to mark' }).parent;
    while (half && StyleSheet.flatten(half.props.style)?.width !== '50%') half = half.parent;
    if (half?.props.onLayout) await layout(half, words, 176);
    expect(StyleSheet.flatten(screen.getByTestId('picker-thumb').props.style).height).toBe(field);
  });
});
