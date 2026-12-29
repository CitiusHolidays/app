import { posterPlanesReach, staffThemes } from '@citius/ui';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { Dimensions, StyleSheet } from 'react-native';

import { contrast, laidOver } from '@/test/contrast';
import { layOut } from '@/test/lay-out';
import { renderWithTheme, withTheme } from '@/test/render';

import { type Shade, SHADES } from './cover-shades';
import { TripBand } from './trip-band';

jest.mock('@/features/gate/session', () => ({ useStaffSession: () => ({ gate: { kind: 'staff', offline: false }, online: true }) }));
const mockCover = jest.fn();
jest.mock('@/components/destination-cover', () => ({
  ...jest.requireActual('@/components/destination-cover'),
  DestinationCover: (props: { shade: string }) => {
    mockCover(props);
    return null;
  },
}));

const band = <TripBand cover={null} meta="6–9 Dec" code="JC-DEVAPP-002" place="Jaipur, Rajasthan" title="Synthetic Pharma Incentive" />;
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

  it('sets every name in the title size and in full, at every text size (approved picture D3)', async () => {
    const long = 'Synthetic Pharma Incentive Programme, Kerala Leadership Retreat';
    for (const fontScale of [1, 3.571]) {
      for (const name of [long, 'Acme Pharma']) {
        await textSize(fontScale);
        await renderWithTheme(<TripBand cover={null} meta="6–9 Dec" code="JC-DEVAPP-002" place="Kochi, Kerala" title={name} />);
        const title = screen.getByText(name);
        expect(title.props.numberOfLines).toBeUndefined();
        expect(StyleSheet.flatten(title.props.style)).toMatchObject({ fontSize: staffThemes.light.type.section.fontSize });
      }
    }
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
    await view.rerender(withTheme(<TripBand cover={photo} meta="6–9 Dec" code="JC-DEVAPP-002" place="Jaipur, Rajasthan" title="Synthetic Pharma Incentive" />));
    expect(inset()).toBe(0);
  });

  describe('the shade over a photo', () => {
    const shade = () => (mockCover.mock.lastCall as [{ shade: Shade }] | undefined)?.[0].shade;
    const lay = (title: string, count: number) => fireEvent(screen.getByText(title), 'textLayout', { nativeEvent: { lines: Array.from({ length: count }, () => ({ text: title })) } });
    const draw = (title: string) => <TripBand cover={photo} meta="6–9 Dec" code="JC-DEVAPP-002" place="Jaipur" title={title} />;
    beforeEach(() => mockCover.mockClear());

    it('goes by the lines the name takes, not its letters: a long name on one line leaves the picture bright', async () => {
      await textSize(1);
      await renderWithTheme(draw('Synthetic Pharma Incentive'));
      await lay('Synthetic Pharma Incentive', 1);
      expect(shade()).toBe('foot');
      await renderWithTheme(draw('Synthetic Dealer Rewards, Kerala Retreat'));
      await lay('Synthetic Dealer Rewards, Kerala Retreat', 2);
      expect(shade()).toBe('whole');
    });

    it('shows no photo until the lines are known, so it never turns brighter or darker, and knows them at once the next time', async () => {
      await textSize(1);
      const view = await renderWithTheme(draw('Acme Pharma'));
      expect(mockCover).not.toHaveBeenCalled();
      expect(screen.getByTestId('band-waiting')).toBeOnTheScreen();
      await lay('Acme Pharma', 1);
      expect(screen.queryByTestId('band-waiting')).toBeNull();
      // Another trip's name keeps the last count until its own is in.
      await view.rerender(withTheme(draw('Another Name Altogether, On Two Lines')));
      expect(shade()).toBe('foot');
      await lay('Another Name Altogether, On Two Lines', 2);
      expect(shade()).toBe('whole');
      await view.unmount();
      mockCover.mockClear();
      await renderWithTheme(draw('Acme Pharma'));
      expect((mockCover.mock.calls as [{ shade: Shade }][]).map(([props]) => props.shade)).toEqual(['foot']);
    });

    it('is the whole one at large text, with nothing to wait for', async () => {
      await textSize(2);
      await renderWithTheme(draw('Bright Name'));
      expect(shade()).toBe('whole');
    });

    /** How strong the navy is at `at` (0 top, 1 foot), read off the shade's own stops. */
    function strength(name: Shade, at: number) {
      const { colors, locations } = SHADES[name];
      const alpha = colors.map((role) => Number(/([\d.]+)\)$/.exec(staffThemes.light.color[role])![1]));
      const next = Math.max(1, locations.findIndex((stop) => stop >= at));
      const [from, to] = [locations[next - 1]!, locations[next]!];
      return alpha[next - 1]! + ((at - from) / (to - from)) * (alpha[next]! - alpha[next - 1]!);
    }
    /** Every line of the band from its top, laid out as the band does: the name, then the place and dates. */
    function linesOf(fontScale: number, counts: readonly [number, number, number]) {
      const { secondary, section } = staffThemes.light.type;
      const [name, small] = [Math.min(fontScale, section.maxFontSizeMultiplier!), fontScale];
      const kinds = [{ line: section.lineHeight * name, size: section.fontSize * name }, ...Array(2).fill({ line: secondary.lineHeight * small, size: secondary.fontSize * small })];
      const words = counts.reduce((sum, count, kind) => sum + count * kinds[kind].line, 0) + 2 * 2;
      const height = Math.max(180 * (fontScale < 1.3 ? fontScale : 1), words + 18 * 2);
      let y = height - 18 - words;
      return counts.flatMap((count, kind) => {
        const { line, size } = kinds[kind];
        const tops = Array.from({ length: count }, (_, index) => ({ at: (y + index * line + (line - size) / 2) / height, large: size >= 24 }));
        y += count * line + 2;
        return tops;
      });
    }
    it.each<[Shade, number, readonly [number, number, number]]>([
      ['foot', 1, [1, 1, 1]], ['foot', 1.29, [1, 1, 1]],
      ['whole', 1, [2, 1, 1]], ['whole', 1, [3, 1, 1]], ['whole', 1.29, [2, 1, 1]], ['whole', 1.29, [3, 1, 1]],
      ...[1.3, 1.59, 2, 3.1, 3.571].flatMap((scale) => ([[1, 1, 1], [1, 2, 1], [2, 2, 1], [3, 3, 2]] as const).map((counts) => ['whole', scale, counts] as [Shade, number, readonly [number, number, number]])),
    ])('%s keeps every line readable on a pure white photo, at %f times the text and %j lines', (name, fontScale, counts) => {
      const { navy, onNavy } = staffThemes.light.color;
      const words = laidOver(onNavy, 1, [0, 0, 0]);
      for (const line of linesOf(fontScale, counts)) {
        const ratio = contrast(words, laidOver(navy, strength(name, line.at), [255, 255, 255]));
        expect(ratio).toBeGreaterThanOrEqual(line.large ? 3 : 4.5);
      }
    });
  });

  it('cuts no line at large text, so the trip and place stay readable (AX2: "Synthetic Pharma Ince…")', async () => {
    await textSize(2.35);
    await renderWithTheme(band);
    for (const text of ['Jaipur, Rajasthan ·', 'Synthetic Pharma Incentive', '6–9 Dec']) {
      expect(screen.getByText(text).props.numberOfLines).toBeUndefined();
    }
  });

  it.each([1.3, 2, 3.571])('keeps the job code in one piece at every width, on its own line, then smaller, never broken, at text size %d', async (fontScale) => {
    for (const width of [360, 402]) {
      for (const [code, title] of [['JC-DEVAPP-002', 'Acme Pharma'], ['JC-2026-KASHMIR-0021', 'JC-2026-KASHMIR-0021']] as const) {
        await act(async () => Dimensions.set({ screen: { ...window, fontScale, width }, window: { ...window, fontScale, width } }));
        const view = await renderWithTheme(<TripBand code={code} cover={null} meta="6–9 Dec" place="Jaipur, Rajasthan" title={title} />);
        const root = () => screen.getByRole('header', { name: `${title}, Jaipur, Rajasthan · ${code}, 6–9 Dec` });
        const placed = await layOut(root, { fontScale, width: width - 40 });
        const inside = width - 40 - 18;
        // The band is as tall as its words: none of them runs off its top or foot.
        const boxOf = (text: string) => placed.find(({ element }) => element === screen.getByText(text))!.box;
        const [, metaTop, , metaTall] = boxOf('6–9 Dec');
        expect({ fontScale, width, first: boxOf(title === code ? 'Jaipur, Rajasthan ·' : title)[1] >= -18, last: metaTop + metaTall <= placed[0]!.box[3] - 17 }).toEqual({ first: true, fontScale, last: true, width });
        const drawn = screen.getAllByText(code);
        expect(drawn).toHaveLength(title === code ? 2 : 1);
        const place = placed.find(({ element }) => element === screen.getByText('Jaipur, Rajasthan ·'))!.box;
        for (const element of drawn) {
          const [x, y] = placed.find((each) => each.element === element)!.box;
          const at = { code, fontScale, width };
          // One line, and at the size it is drawn, it ends inside the card.
          expect(element.props.numberOfLines).toBe(1);
          // Its unseen twin, laid out with no limit, is that wide at the phone's size (or the title's cap).
          const twin = placed.find((each) => each.element !== element && each.element.children[0] === code && StyleSheet.flatten(each.element.props.style).fontSize === StyleSheet.flatten(element.props.style).fontSize && !drawn.includes(each.element))!;
          const full = Math.min(fontScale, twin.element.props.maxFontSizeMultiplier ?? fontScale);
          const wide = (twin.parent!.box[2] * element.props.maxFontSizeMultiplier) / full;
          expect({ ...at, whole: wide <= inside - 18 }).toEqual({ ...at, whole: true });
          // Never under its normal size.
          expect(element.props.maxFontSizeMultiplier).toBeGreaterThanOrEqual(1);
          // Beside the place or under it, give or take the points a phone rounds to.
          if (y >= place[1]) expect({ ...at, clear: x >= place[0] + place[2] || y >= place[1] + place[3] - 2 }).toEqual({ ...at, clear: true });
        }
        await view.unmount();
      }
    }
  });

  it('gives up size for the job code only when its own line cannot hold it', async () => {
    await textSize(1.65);
    await renderWithTheme(band);
    expect(screen.getByText('JC-DEVAPP-002').props.maxFontSizeMultiplier).toBe(1.65);
  });
});
