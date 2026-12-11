import { screen } from '@testing-library/react-native';

import { renderWithTheme } from '@/test/render';

import { GlassChip } from './photo-chrome';

describe('the frosted chip on a photo', () => {
  it('keeps one line on a card of fixed height', async () => {
    await renderWithTheme(<GlassChip label="You: Asha Testguest" />);
    expect(screen.getByText('You: Asha Testguest').props.numberOfLines).toBe(1);
  });

  it('wraps on the lead cover, which grows with its words, so a long name keeps its end at large text', async () => {
    await renderWithTheme(<GlassChip label="You: Asha Testguest" wrap />);
    expect(screen.getByText('You: Asha Testguest').props.numberOfLines).toBeUndefined();
  });
});
