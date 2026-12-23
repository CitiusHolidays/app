import { customerTheme, themeForScript } from '@citius/ui';
import { screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { renderWithTheme } from '@/test/render';

import { useOneLine, wholeWord } from './one-line';

function Lines() {
  return <Text>{JSON.stringify([useOneLine('lead')?.lineHeight ?? null, useOneLine('body')?.lineHeight ?? null])}</Text>;
}

describe('a line that never wraps', () => {
  it('is 21 for a lead and 19 for body', async () => {
    await renderWithTheme(<Lines />);
    expect(screen.getByText('[21,19]')).toBeOnTheScreen();
  });

  it("keeps the role's taller line in Hindi, so no mark is cut", async () => {
    await renderWithTheme(<Lines />, themeForScript(customerTheme, 'indic'));
    expect(screen.getByText('[null,null]')).toBeOnTheScreen();
  });
});

describe('a destination in a title', () => {
  it('shrinks to its line when it is one word, and wraps between words otherwise', () => {
    expect(wholeWord('Thiruvananthapuram ')).toMatchObject({ adjustsFontSizeToFit: true, numberOfLines: 1 });
    expect(wholeWord('Japan: Tokyo and Kyoto')).toBeUndefined();
  });
});
