import { FADE_IN, NOTICE_IN, NOTICE_OUT, ROW_OUT, TEXT_SWAP_IN, TEXT_SWAP_OUT } from '@citius/ui';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { AccessibilityInfo, StyleSheet, Text } from 'react-native';

import { renderWithTheme, themed } from '@/test/render';

import { copyFrom } from './copy-from';
import { Freshness, SAVED_LINE_AFTER_MS, TitleFreshness } from './freshness';

jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://example.com' }));
jest.mock('@/components/destination-cover', () => ({ DestinationCover: () => null }));
jest.mock('@/i18n/i18n', () => {
  const { en } = jest.requireActual('@/i18n/locales/en');
  const fill = (text: string, vars: Record<string, string | number>) =>
    text.replace(/\{(\w+)\}/g, (_match: string, name: string) => String(vars[name] ?? ''));
  const t = (key: string, vars: Record<string, string | number> = {}) => fill(en[key] as string, vars);
  const tn = (key: string, count: number) => fill(en[`${key}_${count === 1 ? 'one' : 'other'}`] as string, { count });
  const { formatMoment } = jest.requireActual('@/i18n/format');
  const moment = (value: number, at: number) => formatMoment('en-GB', value, at);
  const { formatTime } = jest.requireActual('@/i18n/format');
  const time = (value: number) => formatTime('en-GB', value);
  return { useI18n: () => ({ dayRange: () => '15–20 Nov', formatDate: () => 'date', locale: 'en', moment, t, time, tn }) };
});

const reanimated = jest.requireMock('react-native-reanimated') as { useReducedMotion: () => boolean };

type Node = ReturnType<typeof screen.getByText>;

/** The nearest view at or above `node` that has `prop`. */
function holding(node: Node, prop: string) {
  let at: Node | null = node;
  while (at && at.props[prop] === undefined) at = at.parent;
  if (!at) throw new Error(`nothing above holds ${prop}`);
  return at;
}

const room = () => StyleSheet.flatten(screen.getByTestId('notice-room').props.style) as { height?: number; marginBottom?: number };
const position = (node: Node) => (StyleSheet.flatten(node.props.style) as { position?: string }).position;
const measure = (node: Node, height: number) => fireEvent(holding(node, 'onLayout'), 'layout', { nativeEvent: { layout: { height } } });

describe('freshness line', () => {
  const savedAt = new Date(2026, 11, 7, 15, 43).getTime();
  afterEach(() => jest.restoreAllMocks());

  it('gives only the time for something saved today', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(new Date(2026, 11, 7, 18, 0).getTime());
    await renderWithTheme(<Freshness offline savedAt={savedAt} />);
    expect(screen.getByText(/Updated 15:43$/)).toBeOnTheScreen();
  });

  it('adds the day for something saved on an earlier day, so old data does not look fresh', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(new Date(2026, 11, 12, 9, 0).getTime());
    await renderWithTheme(<Freshness offline savedAt={savedAt} />);
    expect(screen.getByText(/Updated 7 Dec, 15:43$/)).toBeOnTheScreen();
  });

  it('keeps an empty room while there is nothing to say, so going offline slides the blocks under it (X-3, F6)', async () => {
    const { rerender } = await renderWithTheme(<Freshness edge="bottom" gap={28} offline={false} savedAt={null} />);
    const room = () => StyleSheet.flatten(screen.getByTestId('notice-room').props.style);
    // Online with nothing saved: no line, and the room takes the screen's gap back.
    expect(screen.queryByText(/offline/)).toBeNull();
    expect(room()).toMatchObject({ height: 0, marginBottom: -28 });
    // Offline: the line arrives in the same room, which opens to it (on the UI thread, eased).
    await rerender(themed(<Freshness edge="bottom" gap={28} offline savedAt={null} />));
    expect(screen.getByText(/^Offline/)).toBeOnTheScreen();
    expect(screen.getByTestId('notice-room')).toBeOnTheScreen();
  });

  it('opens the room to the line once it is measured, and takes the line out of the flow (X-3, F6)', async () => {
    const { rerender } = await renderWithTheme(<Freshness edge="bottom" gap={28} offline={false} savedAt={null} />);
    await rerender(themed(<Freshness edge="bottom" gap={28} offline savedAt={null} />));
    const line = screen.getByText(/^Offline/);
    // Out of the flow: inside the room's clipping 0 pt it would be measured 0 and never open it.
    expect(position(holding(line, 'onLayout'))).toBe('absolute');
    await measure(line, 20);
    await rerender(themed(<Freshness edge="bottom" gap={28} offline savedAt={null} />));
    expect(room().height).toBe(20);
    // The gap the empty room took back is given back with it.
    expect(Math.abs(room().marginBottom ?? 0)).toBe(0);
  });

  it('shows the line in the flow on a screen opened offline, then holds the room at its measured height', async () => {
    const { rerender } = await renderWithTheme(<Freshness edge="bottom" gap={28} offline savedAt={null} />);
    const line = () => screen.getByText(/^Offline/);
    expect(position(holding(line(), 'onLayout'))).toBe('relative');
    expect(room().height).toBeUndefined();
    await measure(line(), 20);
    await rerender(themed(<Freshness edge="bottom" gap={28} offline savedAt={null} />));
    expect(room().height).toBe(20);
    expect(position(holding(line(), 'onLayout'))).toBe('absolute');
  });
});

describe('freshness line for a saved copy, online', () => {
  const savedAt = new Date(2026, 11, 7, 7, 51).getTime();
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 11, 7, 9, 0));
  });
  afterEach(() => jest.useRealTimers());

  it('says nothing while the live answer is on its way, so the screen never shows the line and then closes it up (N13)', async () => {
    const { rerender } = await renderWithTheme(<Freshness edge="bottom" gap={28} offline={false} savedAt={savedAt} />);
    expect(screen.queryByText(/Updated/)).toBeNull();
    expect(room()).toMatchObject({ height: 0, marginBottom: -28 });
    // The live answer lands seconds later (1.35 s on a loaded simulator's cold start, more on 3G):
    // nothing was shown, so nothing moves.
    await act(async () => jest.advanceTimersByTime(3000));
    await rerender(themed(<Freshness edge="bottom" gap={28} offline={false} savedAt={null} />));
    await act(async () => jest.advanceTimersByTime(SAVED_LINE_AFTER_MS));
    expect(screen.queryByText(/Updated/)).toBeNull();
    expect(room()).toMatchObject({ height: 0, marginBottom: -28 });
  });

  it('without a connection gives the time of what is on screen, also when it was live as the phone lost it', () => {
    expect(copyFrom({ savedAt, status: 'live' }, true)).toBe(savedAt);
    expect(copyFrom({ savedAt, status: 'saved' }, true)).toBe(savedAt);
    expect(copyFrom({ savedAt, status: 'saved' }, false)).toBe(savedAt);
    expect(copyFrom({ savedAt, status: 'live' }, false)).toBeNull();
  });

  it('says when the copy was saved once the live answer is late', async () => {
    await renderWithTheme(<Freshness edge="bottom" gap={28} offline={false} savedAt={savedAt} />);
    await act(async () => jest.advanceTimersByTime(SAVED_LINE_AFTER_MS - 1));
    expect(screen.queryByText(/Updated/)).toBeNull();
    await act(async () => jest.advanceTimersByTime(1));
    expect(screen.getByText('Updated 07:51')).toBeOnTheScreen();
  });

  it('keeps the saved time up when signal comes back before the live answer, then closes the line once it lands (F-4)', async () => {
    const { rerender } = await renderWithTheme(<Freshness edge="bottom" gap={28} offline savedAt={savedAt} />);
    expect(screen.getByText('Offline. Updated 07:51')).toBeOnTheScreen();
    // Signal is back, the copy on screen is still the saved one: only "Offline" goes.
    await rerender(themed(<Freshness edge="bottom" gap={28} offline={false} savedAt={savedAt} />));
    expect(screen.getByText('Updated 07:51')).toBeOnTheScreen();
    await act(async () => jest.advanceTimersByTime(SAVED_LINE_AFTER_MS * 2));
    expect(screen.getByText('Updated 07:51')).toBeOnTheScreen();
    // The live answer replaces the copy: the line closes, once.
    await rerender(themed(<Freshness edge="bottom" gap={28} offline={false} savedAt={null} />));
    expect(screen.queryByText(/Updated/)).toBeNull();
    // The next saved copy, opened online, gets the grace again.
    await rerender(themed(<Freshness edge="bottom" gap={28} offline={false} savedAt={savedAt} />));
    expect(screen.queryByText(/Updated/)).toBeNull();
  });

  it('keeps a late saved time up through a short drop in signal', async () => {
    const { rerender } = await renderWithTheme(<Freshness offline={false} savedAt={savedAt} />);
    await act(async () => jest.advanceTimersByTime(SAVED_LINE_AFTER_MS));
    expect(screen.getByText('Updated 07:51')).toBeOnTheScreen();
    await rerender(themed(<Freshness offline savedAt={savedAt} />));
    await rerender(themed(<Freshness offline={false} savedAt={savedAt} />));
    expect(screen.getByText('Updated 07:51')).toBeOnTheScreen();
  });

  it('says it at once offline', async () => {
    await renderWithTheme(<Freshness offline savedAt={savedAt} />);
    expect(screen.getByText(/Updated 07:51$/)).toBeOnTheScreen();
  });

  it('reads the line to a screen reader as its own words, never a stray comma (C-S3)', async () => {
    await renderWithTheme(<Freshness offline savedAt={savedAt} />);
    const line = screen.getByText(/Updated 07:51$/);
    const read = holding(line, 'accessibilityLabel').props.accessibilityLabel as string;
    expect(read).toBe(line.props.children);
    expect(read).not.toMatch(/^[\s,]|[\s,]$/);
  });
});

describe('freshness line under reduced motion', () => {
  const real = reanimated.useReducedMotion;
  afterEach(() => {
    reanimated.useReducedMotion = real;
  });

  it('swaps the line with a 4 pt rise by default', async () => {
    await renderWithTheme(<Freshness offline savedAt={null} />);
    const line = holding(screen.getByText(/^Offline/), 'entering');
    expect(line.props.entering).toBe(TEXT_SWAP_IN);
    expect(line.props.exiting).toBe(TEXT_SWAP_OUT);
  });

  it('only fades the line, and still fades it: the room snaps, the notice fades (F6, I22)', async () => {
    reanimated.useReducedMotion = () => true;
    await renderWithTheme(<Freshness offline savedAt={null} />);
    const line = holding(screen.getByText(/^Offline/), 'entering');
    // The notice presets are opacity only and set ReduceMotion.Never, so they play under reduced motion.
    expect(line.props.entering).toBe(NOTICE_IN);
    expect(line.props.exiting).toBe(NOTICE_OUT);
    // The notice's own fade (200 in, 150 out), not the quicker content fade beside it in the kit.
    expect(line.props.entering).toMatchObject({ animation: 'FadeIn', calls: expect.arrayContaining([['duration', [200]], ['reduceMotion', ['never']]]) });
    expect(line.props.exiting).toMatchObject({ animation: 'FadeOut', calls: expect.arrayContaining([['duration', [150]], ['reduceMotion', ['never']]]) });
  });

  it('can tell the kit’s fades apart, so the checks above name the one the line uses', () => {
    expect(NOTICE_IN).not.toBe(FADE_IN);
    expect(NOTICE_OUT).not.toBe(ROW_OUT);
  });

  describe('when Reduce Motion is changed with the app open', () => {
    /** The phone reporting the setting while the app runs, as React Native delivers it. */
    async function phoneSets(reduced: boolean) {
      const listeners = jest.mocked(AccessibilityInfo.addEventListener).mock.calls.filter(([event]) => event === 'reduceMotionChanged');
      expect(listeners.length).toBeGreaterThan(0);
      await act(async () => {
        for (const [, listener] of listeners) (listener as (on: boolean) => void)(reduced);
      });
    }
    const config = jest.requireMock<{ ReducedMotionConfig: jest.Mock }>('react-native-reanimated').ReducedMotionConfig;
    const told = () => (config.mock.calls.at(-1)?.[0] as { mode: string } | undefined)?.mode;
    afterEach(() => phoneSets(false));

    it('swaps to the fade at once, agreeing with the room and the rest of the app, and back again', async () => {
      config.mockClear();
      await renderWithTheme(<Freshness offline savedAt={null} />);
      const line = () => holding(screen.getByText(/^Offline/), 'exiting');
      expect(line().props.exiting).toBe(TEXT_SWAP_OUT);

      // Turned on: the line leaves with the 150 ms fade the room holds for, not a skipped rise
      // that would leave an empty beat, and Reanimated's own system setting is told the same.
      await phoneSets(true);
      expect(line().props.entering).toBe(NOTICE_IN);
      expect(line().props.exiting).toBe(NOTICE_OUT);
      expect(told()).toBe('always');

      await phoneSets(false);
      expect(line().props.exiting).toBe(TEXT_SWAP_OUT);
    });
  });
});

describe("the line under Journeys' title", () => {
  const savedAt = new Date(2026, 11, 7, 7, 12).getTime();
  const line = (offline: boolean, saved: number | null) => (
    <TitleFreshness offline={offline} savedAt={saved}>
      <Text>Monday, 7 December</Text>
    </TitleFreshness>
  );
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('is the date while the trips are live', async () => {
    await renderWithTheme(line(false, null));
    expect(screen.getByText('Monday, 7 December')).toBeOnTheScreen();
  });

  it.each([
    ['saved today', new Date(2026, 11, 7, 18, 0), savedAt, 'Offline. Updated 07:12'],
    ['saved on an earlier day', new Date(2026, 11, 12, 9, 0), savedAt, 'Offline. Updated 7 Dec, 07:12'],
    ['with nothing saved', new Date(2026, 11, 7, 18, 0), null, 'Offline'],
  ] as const)('says it is offline in place of the date: %s', async (_case, moment, saved, words) => {
    jest.spyOn(Date, 'now').mockReturnValue(moment.getTime());
    await renderWithTheme(line(true, saved));
    expect(screen.getByText(words)).toBeOnTheScreen();
    expect(screen.queryByText('Monday, 7 December')).toBeNull();
  });

  it('online, says when a saved copy is from only once the live answer is late', async () => {
    jest.useFakeTimers({ now: new Date(2026, 11, 7, 18, 0) });
    await renderWithTheme(line(false, savedAt));
    expect(screen.getByText('Monday, 7 December')).toBeOnTheScreen();
    await act(async () => jest.advanceTimersByTime(SAVED_LINE_AFTER_MS));
    expect(screen.getByText('Updated 07:12')).toBeOnTheScreen();
    expect(screen.queryByText('Monday, 7 December')).toBeNull();
  });
});
