import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { Dimensions, StyleSheet } from 'react-native';

import { layOut, type Placed } from '@/test/lay-out';
import { renderWithTheme } from '@/test/render';

import { AccessoryContent, type AccessoryWords } from './today-accessory';

const mockPush = jest.fn();
const mockNavigate = jest.fn();
let mockPath = '/';
jest.mock('expo-router', () => ({
  router: { navigate: (...args: unknown[]) => mockNavigate(...args), push: (...args: unknown[]) => mockPush(...args) },
  usePathname: () => mockPath,
}));
jest.mock('./trips-context', () => ({ useTrips: () => ({}) }));
jest.mock('@/features/gate/session', () => ({ useStaffSession: () => ({}) }));
jest.mock('@/features/field-sync/field-sync-context', () => ({ useFieldSync: () => ({ items: [] }) }));
jest.mock('@/features/expenses/outbox-context', () => ({ useOutbox: () => ({ items: [] }) }));

const NAMES = 'for K01, K03, K05, K07, K09';
const words: AccessoryWords = {
  figure: '97/126 here',
  note: { before: false, text: 'Gondola base' },
  orb: null,
  spoken: '10:15 for K01, K03, K05, K07, K09, Gulmarg gondola. 97/126 here · Gondola base',
  title: { named: true, rest: NAMES, short: 'for 5 coaches', time: '10:15' },
};
const hidden = { includeHiddenElements: true };
const layout = (width: number) => ({ nativeEvent: { layout: { height: 20, width, x: 0, y: 0 } } });

/** Lays the bar out as a phone would: its own width, and each way of saying the title. */
async function measure(bar: number, full: number, short: number) {
  await act(async () => void fireEvent(screen.getByTestId('bar-content'), 'layout', layout(bar)));
  await act(async () => void fireEvent(screen.getByTestId(`bar-way 10:15 ${NAMES}`, hidden), 'layout', layout(full)));
  await act(async () => void fireEvent(screen.getByTestId('bar-way 10:15 for 5 coaches', hidden), 'layout', layout(short)));
}
/** What the title says to the eye, leaving out the unseen ways it is measured by. */
const title = () => [NAMES, 'for 5 coaches'].filter((text) => screen.queryAllByText(text).length > 0);

describe('the bar over the tabs', () => {
  beforeEach(() => {
    mockPath = '/';
    mockPush.mockClear();
    mockNavigate.mockClear();
  });

  it('drops the bus picture before a name, and says a number before it would cut one', async () => {
    await renderWithTheme(<AccessoryContent compact={false} words={words} />);
    await measure(362, 240, 150);
    expect(title()).toEqual([NAMES]);
    expect(screen.queryByTestId('bar-picture')).not.toBeNull();
    await measure(362, 280, 150);
    expect(title()).toEqual([NAMES]);
    expect(screen.queryByTestId('bar-picture')).toBeNull();
    await measure(362, 340, 150);
    expect(title()).toEqual(['for 5 coaches']);
    expect(screen.getByText('10:15')).toBeOnTheScreen();
    // Every name is still said.
    expect(screen.getByRole('button', { name: words.spoken })).toBeOnTheScreen();
  });

  it('opens headcount, but on another tab opens Today when it could not name the coaches', async () => {
    await renderWithTheme(<AccessoryContent compact={false} words={words} />);
    await measure(362, 340, 150);
    await fireEvent.press(screen.getByRole('button'));
    expect(mockPush).toHaveBeenCalledWith('/headcount');
    mockPath = '/trip';
    await screen.rerender(<></>);
    await renderWithTheme(<AccessoryContent compact={false} words={words} />);
    await measure(362, 340, 150);
    await fireEvent.press(screen.getByRole('button'));
    expect(mockNavigate).toHaveBeenCalledWith('/');
    await measure(362, 240, 150);
    await fireEvent.press(screen.getByRole('button'));
    expect(mockPush).toHaveBeenCalledTimes(2);
  });

  it('cuts a place, never the time before it', async () => {
    const place = 'Gulmarg gondola to Kongdoori and back again';
    await renderWithTheme(<AccessoryContent compact={false} words={{ ...words, title: { named: false, rest: place, short: null, time: '10:15' } }} />);
    expect(screen.getByText(place).props.numberOfLines).toBe(1);
    const time = screen.getByText('10:15').parent!;
    expect(StyleSheet.flatten(time.props.style)).toMatchObject({ flexShrink: 0 });
  });

  it('keeps the orb in the narrowest one-line bar while offline', async () => {
    await renderWithTheme(<AccessoryContent compact native words={{ ...words, note: { before: true, text: 'Offline' }, orb: 'offline' }} />);
    await measure(200, 340, 150);
    expect(title()).toEqual(['for 5 coaches']);
    expect(screen.queryByTestId('bar-picture')).not.toBeNull();
  });

  describe('offline', () => {
    const phone = Dimensions.get('window');
    const textSize = (fontScale: number) => act(async () => Dimensions.set({ screen: { ...phone, fontScale }, window: { ...phone, fontScale } }));
    afterEach(() => textSize(phone.fontScale));

    /** A phone's text, near enough: every letter half its size, a little over the app's faces. */
    const widthOf = (text: string, size: number) => text.length * 0.55 * size;
    const LONG = 'for Bus 1 and Bus 2';
    const titles = {
      names: { named: true, rest: LONG, short: 'for 2 coaches', time: '10:15' },
      place: { named: false, rest: 'Gulmarg gondola to Kongdoori', short: null, time: '10:15' },
      stop: { named: false, rest: 'Gondola base', short: null, time: null },
    };

    describe.each([1, 1.2, 1.4, 3.1])('at text size %d', (fontScale) => {
      it.each(['Offline', 'Offline · 12 waiting', 'Connecting · 3 waiting'])('shows the orb or the whole word, and never cuts the word: %s', async (label) => {
        await textSize(fontScale);
        const scale = Math.min(fontScale, 1.4);
        const word = label.split(' · ')[0]!;
        // What a cut label shows at least.
        const least = word === label ? word : `${word}…`;
        for (const [kind, compact] of [['two lines', false], ['one line', true]] as const) {
          for (const title of Object.values(titles)) {
            for (const figure of ['9/14 here', '63/126 here', '150/300 here', 'All 300 here']) {
              const view = await renderWithTheme(<AccessoryContent compact={compact} native={compact} words={{ ...words, figure, note: { before: true, text: label }, orb: 'offline', title }} />);
              for (const way of screen.getAllByTestId(/^bar-way /, hidden)) {
                const text = String(way.props.testID).slice('bar-way '.length);
                const size = StyleSheet.flatten(within(way).getByText(text, hidden).props.style).fontSize as number;
                await act(async () => void fireEvent(way, 'layout', layout(widthOf(text, size * scale))));
              }
              if (compact) await act(async () => void fireEvent(screen.getByTestId('bar-end', hidden), 'layout', layout(widthOf(label, 15 * scale) + 15)));
              for (const bar of [200, 260, 280, 320, 335, 362, 390]) {
                await act(async () => void fireEvent(screen.getByTestId('bar-content'), 'layout', layout(bar)));
                const at = { bar, figure, kind };
                const orb = screen.queryByTestId('bar-picture') !== null;
                const said = compact ? StyleSheet.flatten(screen.getByTestId('bar-end', hidden).props.style).opacity !== 0 : screen.queryByTestId('bar-note', hidden) !== null;
                expect({ ...at, shown: orb || said }).toEqual({ ...at, shown: true });
                if (compact) expect({ ...at, orb }).toEqual({ ...at, orb: true });
                if (!said) continue;
                // The room the word is left: the bar, less its edges, the picture or the pad, and what stands beside it.
                const row = bar - 8 - 5 - (orb ? 36 + 12 : 12);
                const room = compact ? row - 12 - 15 - (title.time ? widthOf(title.time, 17 * scale) : 0) : row - 38 - 12 - widthOf(` · ${figure}`, 15 * scale);
                expect({ ...at, whole: room >= widthOf(least, 15 * scale) - 0.5 }).toEqual({ ...at, whole: true });
              }
              await view.unmount();
            }
          }
        }
      });
    });
  });

  it.each([1, 1.4, 3.1, 3.571])('keeps the bar’s usual room at its end, whatever ends the one line, at text size %d', async (fontScale) => {
    const phone = Dimensions.get('window');
    const cases = [
      { ...words, title: { named: false, rest: 'Gulmarg gondola to Kongdoori', short: null, time: '10:15' } },
      { ...words, title: { named: true, rest: 'for K01', short: 'for 1 coach', time: '10:15' } },
      { ...words, note: { before: true, text: 'Offline' }, orb: 'offline' as const, title: { named: true, rest: 'for K01', short: 'for 1 coach', time: '10:15' } },
    ];
    try {
      for (const width of [240, 362]) {
        await act(async () => Dimensions.set({ screen: { ...phone, fontScale }, window: { ...phone, fontScale } }));
        for (const each of cases) {
          const view = await renderWithTheme(<AccessoryContent compact native words={each} />);
          const placed = await layOut(() => screen.getByTestId('bar-content'), { fontScale, width });
          // What is seen: neither the unseen ways, nor an end that found no room.
          const seen = (one: Placed | null): boolean => one === null || (StyleSheet.flatten(one.element.props.style)?.opacity !== 0 && seen(one.parent));
          const texts = placed.filter((one) => one.element.type === 'Text' && seen(one));
          expect(texts.length).toBeGreaterThan(1);
          const last = Math.max(...texts.map(({ box }) => box[0] + box[2]));
          // As far from the end as words with no picture are from the start: 8 and 12.
          expect({ ends: last <= width - 20 + 1, width }).toEqual({ ends: true, width });
          await view.unmount();
        }
      }
    } finally {
      await act(async () => Dimensions.set({ screen: phone, window: phone }));
    }
  });
});
