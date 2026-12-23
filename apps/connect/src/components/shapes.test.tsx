import { screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { renderWithTheme, withTheme } from '@/test/render';

import { MarkShape, SeatMark } from './shapes';

const styleOf = (testID: string) => StyleSheet.flatten(screen.getByTestId(testID, { includeHiddenElements: true }).props.style);

describe('MarkShape', () => {
  it('swaps the ring for the check in one frame by default, as on the headcount roster', async () => {
    await renderWithTheme(<MarkShape here />);
    expect(styleOf('mark-check')).toMatchObject({ opacity: 1 });
    expect(styleOf('mark-ring')).toMatchObject({ opacity: 0 });
    expect(styleOf('mark-check')).not.toHaveProperty('transitionDuration');
    expect(styleOf('mark-ring')).not.toHaveProperty('transitionProperty');
  });

  it('cross-fades only where a screen asks for it', async () => {
    await renderWithTheme(<MarkShape animate here={false} />);
    expect(styleOf('mark-ring')).toMatchObject({ opacity: 1, transitionProperty: 'opacity' });
    expect(styleOf('mark-check')).toMatchObject({ opacity: 0, transitionProperty: 'opacity' });
  });
});

describe('SeatMark', () => {
  it('lights in one frame, with both pictures kept, and leaves the words to its row', async () => {
    const view = await renderWithTheme(<SeatMark here={false} />);
    expect(styleOf('seat-lit')).toMatchObject({ opacity: 0 });
    await view.rerender(withTheme(<SeatMark here />));
    expect(styleOf('seat-lit')).toMatchObject({ opacity: 1 });
    expect(styleOf('seat-lit')).not.toHaveProperty('transitionDuration');
    expect(screen.queryByTestId('seat-lit')).toBeNull();
  });
});
