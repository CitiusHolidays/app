import type { TripDetail, TripFlight, TripStay } from '@citius/backend/customer';
import { customerTheme, faces, themeForScript } from '@citius/ui';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { Dimensions, Linking, Platform, StyleSheet } from 'react-native';

import { TripSheet } from '@/components/trip/sheet';
import { planSchedule } from '@/features/plan/plan-schedule';
import { upNext } from '@/features/trips/up-next';
import { translate } from '@/i18n/catalog';
import { seedDetail } from '@/specimens/seed';
import { darkTheme, lightColoursDrawn, renderWithTheme } from '@/test/render';
import { runLayout } from '@/test/run-layout';
import type { Box, Drawn } from '@/test/touch';

let mockLanguage: 'en' | 'hi' = 'en';
// A list of places with one town in it.
jest.mock('@/features/map/places-list', () => {
  const { KASHMIR, namesOf, SRINAGAR } = jest.requireActual('@/test/places');
  return { findNames: async () => namesOf([KASHMIR, SRINAGAR]), findRegion: async () => ({ country: 'India', state: 'Jammu and Kashmir' }) };
});
jest.mock('@/features/session/session', () => ({}));
jest.mock('@/features/map/trip-piece', () => ({}));
jest.mock('@/i18n/i18n', () => {
  const { createI18n } = jest.requireActual('@/i18n/create-i18n');
  const { languageFor } = jest.requireActual('@/i18n/languages');
  return { useI18n: () => createI18n(languageFor(mockLanguage)) };
});
jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://www.citiusholidays.com' }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('@citius/ui/src/haptics', () => ({ haptic: jest.fn() }));
jest.mock('@/components/destination-cover', () => ({ DestinationCover: () => null }));
jest.mock('@/components/family-card', () => ({ FamilyCard: () => null }));
jest.mock('@/features/checklist/section', () => ({ ChecklistSection: () => null }));
jest.mock('@/features/feedback/card', () => ({ FeedbackCard: () => null }));

const MIDNIGHT = new Date(2026, 11, 11).getTime();
const at = (hours: number, minutes = 0) => new Date(2026, 11, 11, hours, minutes).getTime();
const flight = (id: string, more: Partial<TripFlight>): TripFlight => ({ airline: 'IndiGo', arriveTime: null, date: '2026-12-11', dateLabel: null, departTime: null, flightNumber: `6E ${id}`, from: null, id, to: null, ...more });
const stay = (name: string, more: Partial<TripStay>): TripStay => ({ address: null, checkInDate: null, checkOutDate: null, city: null, id: name, mapPlace: null, name, note: null, phone: null, ...more });

const MORNING = flight('5215', { arriveTime: '12:25', departTime: '09:40', from: 'Mumbai', to: 'Srinagar' });
const NIGHT = flight('77', { arriveTime: '01:10', departTime: '22:55', from: 'Srinagar', to: 'Delhi' });
const HOME = flight('5218', { arriveTime: '15:55', date: '2026-12-14', departTime: '13:10', from: 'Srinagar', to: 'Mumbai' });
const TONIGHT = stay('Lake View Houseboats', { address: 'Ghat 9, Dal Lake, Srinagar', checkInDate: '2026-12-09', checkOutDate: '2026-12-12', city: 'Srinagar', mapPlace: 'Lake View Houseboats, Dal Lake', note: 'Ask for the Citius group.', phone: '+91 194 000 0001' });
const LATER = stay('Lidder Pine Hotel', { address: 'Main Road, Pahalgam', checkInDate: '2026-12-12', checkOutDate: '2026-12-13', city: 'Pahalgam', mapPlace: 'Lidder Pine Hotel, Pahalgam', phone: '194 00/01' });

/** Its longest word is wider than the row of a small phone, at any text size. */
const LONG = stay('Hotel am Schwarzenbergplatz', { address: 'Schwarzenbergplatz 9, Vienna', checkInDate: '2026-12-13' });

type Added = Partial<Pick<TripDetail, 'contacts'>> & Pick<TripDetail, 'flights' | 'localContacts' | 'stays'>;
const page = (added: Added, id = 'seed-planToday') => <TripSheet detail={{ ...seedDetail(id, MIDNIGHT)!, ...added }} live now={MIDNIGHT} offline={false} savedAt={null} tripId={id} />;
const show = (added: Added, options: { id?: string; theme?: typeof darkTheme } = {}) => renderWithTheme(page(added, options.id), options.theme);
/** The page as drawn, but for the numbers the gestures count up. */
const words = () => JSON.stringify(screen.toJSON(), (key, value) => (key === 'handlerTags' ? undefined : value));
const button = (name: RegExp | string) => screen.getByRole('button', { name });
const open = (name: RegExp) => button(name).props.accessibilityState?.expanded;

const device = { screen: Dimensions.get('screen'), window: Dimensions.get('window') };
beforeEach(() => {
  jest.useFakeTimers({ now: at(8) });
  jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
});
afterEach(async () => {
  await act(async () => Dimensions.set(device));
  mockLanguage = 'en';
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe('a trip with no flights, hotels or local contacts', () => {
  it('has the page it had before the fields existed, sent empty or not at all', async () => {
    const before = await show({});
    const old = words();
    await before.unmount();
    expect(old).not.toMatch(/Flights|Hotels|Tonight/);
    await show({ flights: [], localContacts: [], stays: [] });
    expect(words()).toBe(old);
  });
});

describe('the day of a flight', () => {
  it("leads with it in Up next's place, says once that times are not live, and keeps the plan's words", async () => {
    await show({ flights: [HOME, MORNING] });
    expect(screen.queryByTestId('up-next')).toBeNull();
    expect(screen.getByText('Flight today')).toBeOnTheScreen();
    expect(screen.getAllByLabelText(/09:40, 6E 5215, Mumbai to Srinagar, Lands 12:25 · IndiGo/)).toHaveLength(2);
    expect(screen.getAllByText('Times are not live. Check the airport screens.')).toHaveLength(1);
    // The coach to it, and where to meet, are not lost under the flight.
    expect(screen.getByText('08:30 Coaches leave Srinagar')).toBeOnTheScreen();
    expect(screen.getByText(/Hotel lobby/)).toBeOnTheScreen();
  });

  it('shows both of two in order, and gives Up next back once the last has left', async () => {
    await show({ flights: [NIGHT, MORNING] });
    expect(screen.getByText('Flights today')).toBeOnTheScreen();
    const card = words();
    expect(card.indexOf('6E 5215')).toBeLessThan(card.indexOf('6E 77'));
    // The first has left: quiet in all its lines, the second still to come.
    await act(async () => jest.advanceTimersByTime(at(9, 40) - at(8)));
    const inks = (text: string) => screen.getAllByText(text).map((node) => StyleSheet.flatten(node.props.style).color);
    for (const line of ['09:40', '6E 5215', 'Mumbai to Srinagar', 'Lands 12:25 · IndiGo']) expect(new Set(inks(line))).toEqual(new Set([customerTheme.color.quiet]));
    for (const line of ['22:55', '6E 77']) expect(new Set(inks(line))).toEqual(new Set([customerTheme.color.ink]));
    await act(async () => jest.advanceTimersByTime(at(22, 54) - at(9, 40)));
    expect(screen.getByTestId('flight-today')).toBeOnTheScreen();
    await act(async () => jest.advanceTimersByTime(60_000));
    expect(screen.queryByTestId('flight-today')).toBeNull();
    expect(screen.getByTestId('up-next')).toBeOnTheScreen();
    expect(screen.queryByText(/not live/)).toBeNull();
  });

  it('stays all day for a flight with no time', async () => {
    jest.setSystemTime(at(23, 59));
    await show({ flights: [flight('9', { from: 'Delhi' })] });
    expect(screen.getByTestId('flight-today')).toBeOnTheScreen();
    expect(screen.getAllByText('Time not listed · IndiGo')).toHaveLength(2);
    expect(screen.getAllByText('From Delhi')).toHaveLength(2);
  });

  it('is not any other day, nor one known only in words', async () => {
    await show({ flights: [HOME, flight('1', { date: null, dateLabel: '11 Dec', departTime: '20:00' })] });
    expect(screen.getByTestId('up-next')).toBeOnTheScreen();
    expect(screen.queryByText(/not live/)).toBeNull();
    const list = words();
    expect(list.indexOf('11 Dec"')).toBeLessThan(list.indexOf('Mon, 14 Dec'));
    // Shown as written, never called today.
    expect(screen.getByLabelText(/^11 Dec, 20:00, 6E 1/)).toBeOnTheScreen();
    expect(screen.queryByLabelText(/^Today, /)).toBeNull();
  });

  it('never says a flight lands the next day, or that it is next or live', async () => {
    await show({ flights: [NIGHT] });
    expect(words()).not.toMatch(/next day|\+1|Next flight|On time/i);
  });

  it('shows on a trip with no plan', async () => {
    await renderWithTheme(<TripSheet detail={{ ...seedDetail('seed-planToday', MIDNIGHT)!, flights: [MORNING], plan: null, trip: { ...seedDetail('seed-planToday', MIDNIGHT)!.trip, travelEndDate: null, travelStartDate: null } }} live now={MIDNIGHT} offline={false} savedAt={null} tripId="seed-planToday" />);
    expect(screen.getByTestId('flight-today')).toBeOnTheScreen();
  });
});

describe('the hotels', () => {
  it("have tonight's open with its address, a map and a call, one tap each", async () => {
    await show({ stays: [LATER, TONIGHT] });
    expect(screen.getByText('Hotels')).toBeOnTheScreen();
    expect(open(/^Tonight, Lake View Houseboats, Srinagar · 9 to 12 Dec · 3/)).toBe(true);
    expect(screen.getByText('Ghat 9, Dal Lake, Srinagar')).toBeOnTheScreen();
    await fireEvent.press(await screen.findByRole('button', { name: 'Find Lake View Houseboats in Maps, opens Google Maps' }));
    await fireEvent.press(button('Call Lake View Houseboats'));
    expect(jest.mocked(Linking.openURL).mock.calls).toEqual([[`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent('Lake View Houseboats, Dal Lake, Ghat 9, Dal Lake, Srinagar, Jammu and Kashmir')}`], ['tel:+911940000001']]);
  });

  it('open and close with a tap, and say which they are', async () => {
    await show({ stays: [TONIGHT, LATER] });
    expect(open(/^Lidder Pine Hotel/)).toBe(false);
    expect(screen.queryByText('Main Road, Pahalgam')).toBeNull();
    await fireEvent.press(button(/^Lidder Pine Hotel/));
    expect(open(/^Lidder Pine Hotel/)).toBe(true);
    expect(screen.getByText('Main Road, Pahalgam')).toBeOnTheScreen();
    // Two numbers in one cannot be dialled: there to read, with no button.
    expect(screen.getByText('194 00/01')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Call Lidder Pine Hotel' })).toBeNull();
    await fireEvent.press(button(/^Tonight/));
    expect(open(/^Tonight/)).toBe(false);
  });

  it('have names no smaller than the page’s own words, a hyphen being a place to break', async () => {
    const size = (name: string) => StyleSheet.flatten(screen.getByText(name).props.style).fontSize;
    await act(async () => Dimensions.set({ screen: { ...device.screen, fontScale: 1, width: 320 }, window: { ...device.window, fontScale: 1, width: 320 } }));
    const [usual, parted, endless] = ['Lidder Pine Hotel', 'Schloss-Schwarzenberg-Residenz', 'Donaudampfschifffahrtsgesellschaft'];
    await show({ stays: [usual, parted, endless].map((name) => stay(name!, { address: 'Vienna' })) });
    expect(size(usual!)).toBe(customerTheme.type.section.fontSize);
    // Its longest piece decides, not its whole length.
    expect(size(parted!)).toBeGreaterThan(20);
    expect(size(endless!)).toBe(customerTheme.type.body.fontSize);
  });

  it('say on an iPhone that the map is Google’s, in Hindi too, and not on Android; the word on it stays', async () => {
    const before = Platform.OS;
    try {
      const page = await show({ stays: [TONIGHT] });
      expect(await screen.findByRole('button', { name: /opens Google Maps$/ })).toHaveTextContent(/Map$/);
      await page.unmount();
      mockLanguage = 'hi';
      const hindi = await show({ stays: [TONIGHT] });
      expect(await screen.findByRole('button', { name: 'Lake View Houseboats नक्शे में देखें, Google Maps में खुलेगा' })).toHaveTextContent(/नक्शा$/);
      await hindi.unmount();
      mockLanguage = 'en';
      Platform.OS = 'android';
      await show({ stays: [TONIGHT] });
      expect(await screen.findByRole('button', { name: 'Find Lake View Houseboats in Maps' })).toBeOnTheScreen();
    } finally {
      mockLanguage = 'en';
      Platform.OS = before;
    }
  });

  it('offer no map without words for one, and are no button with nothing to open', async () => {
    await show({ stays: [{ ...TONIGHT, mapPlace: ' ' }, stay('Plain Inn', {})] });
    expect(screen.queryByRole('button', { name: /^Find Lake View Houseboats/ })).toBeNull();
    expect(screen.getByLabelText('Plain Inn')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /Plain Inn/ })).toBeNull();
  });
});

describe('who to call', () => {
  it('waits for the tour manager in words only while there is nobody else to call', async () => {
    const waiting = translate('en', 'trip.noContacts');
    const guide = { id: 'l1', name: 'Bashir Ahmed', phone: '+91 194 000 0002', role: 'Local guide' };
    const alone = await show({ contacts: [], localContacts: [guide] });
    expect(screen.queryByText(waiting)).toBeNull();
    expect(button('Call Bashir Ahmed')).toBeOnTheScreen();
    await alone.unmount();
    // A guide who cannot be rung is nobody to call yet.
    const silent = await show({ contacts: [], localContacts: [{ ...guide, phone: 'ask the desk' }] });
    expect(screen.getByText(waiting)).toBeOnTheScreen();
    await silent.unmount();
    await show({ contacts: [], localContacts: [] });
    expect(screen.getByText(waiting)).toBeOnTheScreen();
  });

  it('lets a number with no button be copied, the row still read as one', async () => {
    const [manager, desk] = seedDetail('seed-planToday', MIDNIGHT)!.contacts;
    await show({ contacts: [{ ...manager!, phone: '+91 98200 00000 / 1' }, desk!], localContacts: [{ id: 'l1', name: 'Yumi Tanaka', phone: '+81 3 3833 0111 245', role: 'Guide' }] });
    for (const [name, role, phone] of [[manager!.name, translate('en', 'trip.contactGroup'), '+91 98200 00000 / 1'], ['Yumi Tanaka', 'Guide', '+81 3 3833 0111 245']] as const) {
      expect(screen.getByLabelText(`${name}, ${role}, ${phone}`).props.accessible).toBe(true);
      expect(screen.getByText(phone).props).toMatchObject({ importantForAccessibility: 'no', selectable: true });
      expect(screen.queryByRole('button', { name: `Call ${name}` })).toBeNull();
    }
    expect(screen.getByText(desk!.phone!).props.selectable).toBeUndefined();
    expect(button(`Call ${desk!.name}`)).toBeOnTheScreen();
  });

  it("dials a guide's and a hotel's number without the zero in brackets, and shows one it cannot be sure of", async () => {
    await show({ localContacts: [{ id: 'l1', name: 'Yumi Tanaka', phone: '+81 (0)3 3833 0111', role: 'Guide' }], stays: [{ ...TONIGHT, phone: '+91 194 000 0001 (24)' }] });
    await fireEvent.press(button('Call Yumi Tanaka'));
    expect(Linking.openURL).toHaveBeenCalledWith('tel:+81338330111');
    expect(screen.queryByRole('button', { name: `Call ${TONIGHT.name}` })).toBeNull();
    expect(screen.getByText('+91 194 000 0001 (24)')).toBeOnTheScreen();
  });

  it('has the local guides and drivers after the tour managers, with a call only for a real number', async () => {
    await show({ localContacts: [{ id: 'l1', name: 'Bashir Ahmed', phone: '+91 194 000 0002', role: 'Local guide' }, { id: 'l2', name: 'Farida Jan', phone: 'ask the desk', role: ' ' }] });
    const list = words();
    expect(list.indexOf('Citius trip desk')).toBeLessThan(list.indexOf('Bashir Ahmed'));
    expect(list.indexOf('Farida Jan')).toBeLessThan(list.indexOf(translate('en', 'trip.officeEmail')));
    expect(screen.getByText('Local guide')).toBeOnTheScreen();
    await fireEvent.press(button('Call Bashir Ahmed'));
    expect(Linking.openURL).toHaveBeenCalledWith('tel:+911940000002');
    expect(screen.queryByRole('button', { name: 'Call Farida Jan' })).toBeNull();
  });
});

it('draws from the dark colours alone at night', async () => {
  await show({ flights: [MORNING, NIGHT], localContacts: [{ id: 'l1', name: 'Bashir Ahmed', phone: '+91 194 000 0002', role: 'Local guide' }], stays: [TONIGHT, LATER] }, { theme: darkTheme });
  expect(lightColoursDrawn()).toEqual([]);
});

const FONTS = Object.fromEntries(
  Object.values(faces).flatMap(({ family, file, postScriptName, weight }) => [postScriptName, `${family} ${weight}`].map((name) => [name, `${process.cwd()}/../../${file}`]))
);
interface Part {
  down?: number;
  id: number;
  label?: string;
  parent: Part | null;
  role?: string;
  room?: [left: number, top: number, right: number, bottom: number];
  text?: string;
  /** Every word of it on a line of its own, for how wide each is. */
  words?: object[];
}

/** The card, the list or a local contact's row on a phone this wide with its text at this size, for `runLayout`. */
async function laid(language: 'en' | 'hi', width: number, fontScale: number, time: number) {
  mockLanguage = language;
  jest.setSystemTime(time);
  await act(async () => Dimensions.set({ screen: { ...device.screen, fontScale, width }, window: { ...device.window, fontScale, width } }));
  const { FlightTodayCard } = jest.requireActual<typeof import('./flight-today-card')>('./flight-today-card');
  const { TravelSection } = jest.requireActual<typeof import('./section')>('./section');
  const { LocalContactRow } = jest.requireActual<typeof import('./local-contact-row')>('./local-contact-row');
  const flights = [MORNING, { ...NIGHT, airline: 'Singapore Airlines', from: 'Singapore (SIN)', to: 'Tokyo Haneda (HND)' }];
  const { plan, trip } = seedDetail('seed-planToday', MIDNIGHT)!;
  const choice = upNext(planSchedule(plan, trip, MIDNIGHT).steps, { phase: 'ongoing' }, MIDNIGHT);
  const view = await renderWithTheme(
    <>
      <FlightTodayCard choice={choice} flights={flights} lastLeft={-1} onSeeDay={() => undefined} party={['Asha Rao']} today={MIDNIGHT} />
      <TravelSection detail={{ flights: [...flights, HOME], stays: [TONIGHT, LATER, LONG], trip: { destination: 'Kashmir' } }} today={MIDNIGHT} />
      <LocalContactRow contact={{ id: 'l1', name: 'Bashir Ahmed', phone: '+91 194 000 0002', role: 'Houseboat manager' }} />
    </>,
    language === 'hi' ? themeForScript(customerTheme, 'indic') : customerTheme
  );
  const parts: Part[] = [];
  const describe = ({ children, props, type }: Drawn, parent: Part | null): object => {
    const part: Part = { id: parts.length + 1, label: props.accessibilityLabel as string, parent, role: props.accessibilityRole as string };
    parts.push(part);
    const style = StyleSheet.flatten(props.style as never) ?? {};
    if (type !== 'Text') return { children: (children ?? []).filter((child): child is Drawn => typeof child !== 'string').map((child) => describe(child, part)), id: part.id, style };
    part.text = (children ?? []).join('');
    // A name or a strong line steps itself down once the phone has laid it out (`WholeWords`), which this cannot.
    const steps = fontScale > 1 && !props.maxFontSizeMultiplier && String((style as { fontFamily?: string }).fontFamily).endsWith('SemiBold');
    const { fontFamily, fontSize, fontWeight, letterSpacing, lineHeight, marginTop = 0, paddingBottom = 0, paddingLeft = 0, paddingRight = 0, paddingTop = 0 } = style as Record<string, number>;
    // On an iPhone a title's box reaches past its line, so its tall letters are not cut: its line is what is looked at.
    part.room = [paddingLeft, paddingTop, paddingRight, paddingBottom];
    // The letters sit that much lower in the line, which itself stays put.
    part.down = marginTop;
    if (!steps) part.words = part.text.split(/\s+/).map((text, index) => ({ id: `${part.id}-${index}`, lines: 1, maxScale: props.maxFontSizeMultiplier, style: { alignSelf: 'flex-start', fontFamily, fontSize, fontWeight, letterSpacing, lineHeight }, text }));
    return { id: part.id, lines: props.numberOfLines, maxScale: props.maxFontSizeMultiplier, style, text: part.text };
  };
  const drawn = screen.toJSON() as unknown as Drawn;
  const root = { children: (drawn.children as Drawn[]).map((child) => describe(child, null)), id: 0, style: { paddingHorizontal: customerTheme.frame, width } };
  await view.unmount();
  return { parts, tree: { fontScale, root, width }, wordTree: { fontScale, root: { children: parts.flatMap(({ words: each }) => each ?? []), id: 'words', style: { width: 9999 } }, width: 9999 } };
}

it('fits every phone width at the usual and the largest text, in English and Hindi: nothing past its card, no word broken, every button a full target', async () => {
  const phones = (['en', 'hi'] as const).flatMap((language) => [320, 360, 390].flatMap((width) => [1, 3.12].map((fontScale) => ({ fontScale, language, width }))));
  const pages = [];
  for (const phone of phones) pages.push({ phone, ...(await laid(phone.language, phone.width, phone.fontScale, at(11))) });
  const boxes = runLayout<Record<string, Box>[]>({ fonts: FONTS, trees: pages.flatMap(({ tree, wordTree }) => [tree, wordTree]) });
  for (const [index, { parts, phone }] of pages.entries()) {
    const box = (part: Part): Box => {
      const [left, top, width, height] = boxes[index * 2]![part.id]!;
      const [start, over, end, under] = part.room ?? [0, 0, 0, 0];
      // It is drawn that much higher again (`DisplayText`).
      return [left + start, top - (part.down ?? 0), width - start - end, height - over - under];
    };
    const past: string[] = [];
    let buttons = 0;
    for (const part of parts) {
      const [left, top, width, height] = box(part);
      const name = part.text ?? part.label ?? 'a view';
      if (left < customerTheme.frame - 1 || left + width > phone.width - customerTheme.frame + 1) past.push(`${name} leaves the page`);
      if (part.parent && part.text !== undefined) {
        const [edge, , room] = box(part.parent);
        if (left < edge - 1 || left + width > edge + room + 1) past.push(`${name} leaves its box`);
      }
      for (const each of part.words?.keys() ?? []) {
        if (boxes[index * 2 + 1]![`${part.id}-${each}`]![2] > width + 1) past.push(`${name} breaks inside a word`);
      }
      if (part.role === 'button') {
        buttons += 1;
        if (width < 44 || height < 44) past.push(`${name} is ${width} by ${height}`);
      }
      // Two texts of one parent never lie over each other; their lines' own edges may meet by a hair.
      for (const other of parts) {
        if (other.id <= part.id || other.parent !== part.parent || part.text === undefined || other.text === undefined) continue;
        const [x, y, wide, tall] = box(other);
        if (Math.min(left + width, x + wide) - Math.max(left, x) > 1 && Math.min(top + height, y + tall) - Math.max(top, y) > 2) past.push(`${name} lies over ${other.text}`);
      }
    }
    expect({ ...phone, past }).toEqual({ ...phone, past: [] });
    // See the day, tonight's row, its map and call, the other hotels' rows, and the guide's call.
    expect(buttons).toBe(7);
    // The plan's own words were laid out with the rest.
    expect(parts.some(({ text }) => text?.includes('Kongdoori'))).toBe(true);
    // The flights and the hotels of the list start on one line.
    const lefts = parts.filter(({ text }) => text === MORNING.flightNumber || text === TONIGHT.name || text === LATER.name || text === TONIGHT.address).map((part) => ({ part, x: box(part)[0] }));
    const inList = lefts.filter(({ part }) => part.text !== MORNING.flightNumber).map(({ x }) => x);
    expect(Math.max(...inList) - Math.min(...inList)).toBeLessThanOrEqual(1);
  }
});
