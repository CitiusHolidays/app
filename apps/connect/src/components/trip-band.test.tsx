import { act, screen } from '@testing-library/react-native';
import { Dimensions } from 'react-native';

import { renderWithTheme } from '@/test/render';

import { TripBand } from './trip-band';

jest.mock('@/components/destination-cover', () => ({ DestinationCover: () => null }));

const band = <TripBand cover={null} kicker="JC-DEVAPP-002" meta="Jaipur, Rajasthan · 6–9 Dec" title="Synthetic Pharma Incentive" />;

describe('TripBand', () => {
  const window = Dimensions.get('window');
  const textSize = async (fontScale: number) => {
    await act(async () => Dimensions.set({ screen: { ...window, fontScale }, window: { ...window, fontScale } }));
  };
  afterEach(() => textSize(window.fontScale));

  it('keeps its lines short at the default text size', async () => {
    await textSize(1);
    await renderWithTheme(band);
    expect(screen.getByText('Synthetic Pharma Incentive').props.numberOfLines).toBe(2);
    expect(screen.getByText('Jaipur, Rajasthan · 6–9 Dec').props.numberOfLines).toBe(1);
  });

  it('cuts no line at large text, so the trip and place stay readable (AX2: "Synthetic Pharma Ince…")', async () => {
    await textSize(2.35);
    await renderWithTheme(band);
    for (const text of ['JC-DEVAPP-002', 'Synthetic Pharma Incentive', 'Jaipur, Rajasthan · 6–9 Dec']) {
      expect(screen.getByText(text).props.numberOfLines).toBeUndefined();
    }
  });
});
