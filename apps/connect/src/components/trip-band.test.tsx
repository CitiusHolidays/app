import { posterPlanesReach, typeSteps } from '@citius/ui';
import { act, screen } from '@testing-library/react-native';
import { Dimensions, StyleSheet } from 'react-native';

import { renderWithTheme, withTheme } from '@/test/render';
import { connectThemes } from '@/lib/theme';

import { TripBand } from './trip-band';

jest.mock('@/features/gate/session', () => ({ useStaffSession: () => ({ gate: { kind: 'staff', offline: false }, online: true }) }));
const mockCover = jest.fn();
jest.mock('@/components/destination-cover', () => ({
  ...jest.requireActual('@/components/destination-cover'),
  DestinationCover: (props: { veil: boolean }) => {
    mockCover(props);
    return null;
  },
}));

const band = <TripBand cover={null} meta="6–9 Dec" place="Jaipur, Rajasthan · JC-DEVAPP-002" title="Synthetic Pharma Incentive" />;
const photo = { path: '/images/jaipur.jpg', placeholder: 'L00000fQfQfQfQfQfQfQfQfQfQfQ' };

describe('TripBand', () => {
  const window = Dimensions.get('window');
  const textSize = async (fontScale: number) => {
    await act(async () => Dimensions.set({ screen: { ...window, fontScale }, window: { ...window, fontScale } }));
  };
  afterEach(() => textSize(window.fontScale));

  it("keeps the place and dates to a line, and never cuts the trip's name (round 2)", async () => {
    await textSize(1);
    await renderWithTheme(band);
    expect(screen.getByText('Synthetic Pharma Incentive').props.numberOfLines).toBeUndefined();
    expect(screen.getByText('Jaipur, Rajasthan · JC-DEVAPP-002').props.numberOfLines).toBe(1);
  });

  it('sets a long name a size down and in full, at every text size (round 2: "Synthetic Pharma Incen…")', async () => {
    const long = 'Synthetic Pharma Incentive Programme, Kerala Leadership Retreat';
    for (const fontScale of [1, 3.571]) {
      await textSize(fontScale);
      await renderWithTheme(<TripBand cover={null} meta="6–9 Dec" place="Kochi, Kerala · JC-DEVAPP-002" title={long} />);
      const title = screen.getByText(long);
      expect(title.props.numberOfLines).toBeUndefined();
      expect(StyleSheet.flatten(title.props.style)).toMatchObject(typeSteps.longName);
    }
    await textSize(1);
    await renderWithTheme(<TripBand cover={null} meta="6–9 Dec" place="Jaipur" title="Acme Pharma" />);
    expect(StyleSheet.flatten(screen.getByText('Acme Pharma').props.style)).toMatchObject({ fontSize: connectThemes.light.type.display.fontSize });
  });

  it('sets the job code once, under the title, never as a line above it (F9)', async () => {
    await textSize(1);
    await renderWithTheme(band);
    const title = screen.getByText('Synthetic Pharma Incentive');
    const place = screen.getByText('Jaipur, Rajasthan · JC-DEVAPP-002');
    const lines = title.parent!.children as unknown[];
    expect(lines.indexOf(title)).toBeLessThan(lines.indexOf(place));
    expect(screen.getAllByText(/JC-DEVAPP-002/)).toHaveLength(1);
  });

  it("keeps the title clear of the night poster's planes, and takes the full width on a photo (F1)", async () => {
    await textSize(1);
    const view = await renderWithTheme(band);
    // Where the words stop: the title's box also reaches past its line, and back by as much (`displayRoom`).
    const inset = () => {
      const { marginRight, paddingRight } = StyleSheet.flatten(screen.getByText('Synthetic Pharma Incentive').props.style);
      return Number(paddingRight) + Number(marginRight);
    };
    expect(inset()).toBe(posterPlanesReach(0.5) - 18);
    await view.rerender(withTheme(<TripBand cover={photo} meta="6–9 Dec" place="Jaipur, Rajasthan · JC-DEVAPP-002" title="Synthetic Pharma Incentive" />));
    expect(inset()).toBe(0);
  });

  it('shades the whole photo when the name can climb above its foot: a long name, or large text', async () => {
    const shaded = async (title: string, fontScale: number) => {
      await textSize(fontScale);
      await renderWithTheme(<TripBand cover={photo} meta="6–9 Dec" place="Jaipur" title={title} />);
      return (mockCover.mock.lastCall as [{ veil: boolean }])[0].veil;
    };
    expect(await shaded('Acme Pharma', 1)).toBe(false);
    expect(await shaded('Synthetic Pharma Incentive', 1)).toBe(true);
    expect(await shaded('Acme Pharma', 2)).toBe(true);
  });

  it('cuts no line at large text, so the trip and place stay readable (AX2: "Synthetic Pharma Ince…")', async () => {
    await textSize(2.35);
    await renderWithTheme(band);
    for (const text of ['Jaipur, Rajasthan · JC-DEVAPP-002', 'Synthetic Pharma Incentive', '6–9 Dec']) {
      expect(screen.getByText(text).props.numberOfLines).toBeUndefined();
    }
  });
});
