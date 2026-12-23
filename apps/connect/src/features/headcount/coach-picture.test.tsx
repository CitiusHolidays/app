import { staffThemes } from '@citius/ui';
import { screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { renderWithTheme, withTheme } from '@/test/render';

import { CoachPicture } from './coach-picture';
import { CoachPictureSample } from './coach-picture-sample';

const hidden = { includeHiddenElements: true };
const windows = () => screen.queryAllByTestId(/^coach-(shell|end|seats|last|lit-rows|lit-row)$/, hidden);
const style = (id: string) => StyleSheet.flatten(screen.getByTestId(id, hidden).props.style);

describe('CoachPicture', () => {
  it('says how many are here once, as one picture', async () => {
    await renderWithTheme(<CoachPicture here={38} total={42} width={90} />);
    expect(screen.getAllByLabelText(/here/)).toHaveLength(1);
    expect(screen.getByRole('image', { name: '38 of 42 here' })).toBeOnTheScreen();
    expect(windows()).toHaveLength(5);
  });

  it('says nothing inside a link that already does', async () => {
    await renderWithTheme(<CoachPicture here={38} silent total={42} width={90} />);
    expect(screen.queryByRole('image')).toBeNull();
    expect(screen.queryByLabelText(/here/, hidden)).toBeNull();
  });

  it('lights a seat by moving a window, with no picture added', async () => {
    const view = await renderWithTheme(<CoachPicture here={0} total={42} width={90} />);
    const before = windows().length;
    expect(style('coach-lit-row').width).toBe(0);
    await view.rerender(withTheme(<CoachPicture here={1} total={42} width={90} />));
    expect(windows()).toHaveLength(before);
    expect(style('coach-lit-row').width).toBeGreaterThan(0);
  });

  it('draws bars above 42 and for people with no coach, lit in the seat colour', async () => {
    const view = await renderWithTheme(<CoachPicture here={8} total={160} width={90} />);
    expect(windows()).toHaveLength(0);
    expect(screen.getAllByTestId('coach-bar', hidden)).toHaveLength(16);
    expect(style('coach-bar-lit')).toMatchObject({ backgroundColor: staffThemes.light.color.lamp, width: '80%' });
    expect(screen.getByRole('image', { name: '8 of 160 here' })).toBeOnTheScreen();
    await view.rerender(withTheme(<CoachPicture here={4} noCoach total={6} width={90} />));
    expect(screen.getAllByTestId('coach-bar', hidden)).toHaveLength(6);
    expect(screen.getAllByTestId('coach-bar-lit', hidden)).toHaveLength(4);
  });
});

describe('the sample page', () => {
  it.each(['light', 'dark'] as const)('draws every size, standing and lying, and the bars (%s)', async (scheme) => {
    await renderWithTheme(<CoachPictureSample />, staffThemes[scheme]);
    expect(screen.getAllByTestId('coach-shell', hidden)).toHaveLength(16);
    for (const words of ['26 of 30 here', '27 of 31 here', '33 of 37 here', '34 of 38 here', '37 of 41 here', '38 of 42 here']) expect(screen.getAllByText(words)).toHaveLength(2);
    expect(screen.getByText('Each bar is 10 people')).toBeOnTheScreen();
  });
});
