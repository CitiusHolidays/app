import { screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { renderWithTheme } from '@/test/render';

import { MarkShape } from './shapes';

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
