import { EXPENSE_CATEGORIES } from '@citius/backend';
import { staffThemes } from '@citius/ui';
import { fireEvent, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { contrast, laidOver } from '@/test/contrast';
import { renderWithTheme } from '@/test/render';

import { segments } from './category-colours';
import { SpendCard } from './spend-card';

jest.mock('@/features/gate/session', () => ({ useStaffSession: () => ({ online: true }) }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

/** What a colour becomes for someone without red, green or blue cones (Machado and others, 2009), on linear light. */
const SIGHT = {
  'full colour': [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  'no blue cones': [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
  'no green cones': [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  'no red cones': [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
};
type Sight = keyof typeof SIGHT;

/** A colour as that person sees it, in OKLab, where equal distances look equally different. */
function look(colour: readonly number[], sight: Sight) {
  const light = colour.map((value) => (value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4));
  const [r, g, b] = SIGHT[sight].map((row) => Math.min(1, Math.max(0, row.reduce((sum, part, index) => sum + part * light[index]!, 0)))) as [number, number, number];
  const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0515 * b);
  const m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b);
  const s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * b);
  return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s] as const;
}

describe('the category colours', () => {
  const drawn = (scheme: 'dark' | 'light') => {
    const { color } = staffThemes[scheme];
    const card = laidOver(color.raised, 1, [0, 0, 0]);
    return { card, color, seen: segments(color).map((segment) => laidOver(segment.color, segment.opacity, card)) };
  };
  const cases = (['light', 'dark'] as const).flatMap((scheme) => (Object.keys(SIGHT) as Sight[]).map((sight) => [scheme, sight] as const));

  it.each(cases)('are seven that can be told apart, most of all side by side (%s, %s)', (scheme, sight) => {
    const colours = drawn(scheme).seen.map((colour) => look(colour, sight));
    expect(colours).toHaveLength(EXPENSE_CATEGORIES.length);
    const apart = (one: number, other: number) => Math.hypot(...colours[one]!.map((value, axis) => value - colours[other]![axis]!));
    const pairs = colours.flatMap((_, one) => colours.slice(one + 1).map((__, step) => [one, one + 1 + step] as const));
    // The old seven came down to 0.04 in the list.
    expect(Math.min(...pairs.map(([one, other]) => apart(one, other)))).toBeGreaterThan(0.06);
    expect(Math.min(...pairs.filter(([one, other]) => other === one + 1).map(([one, other]) => apart(one, other)))).toBeGreaterThan(0.11);
  });

  it('are one family by day: the plum is no louder and no lighter than the blue and the green beside it', () => {
    const { color } = staffThemes.light;
    const [plum, ...siblings] = [color.plum, color.link, color.success].map((colour) => {
      const [light, a, b] = look(laidOver(colour, 1, [0, 0, 0]), 'full colour');
      return { light, strength: Math.hypot(a, b) };
    });
    expect(plum!.strength).toBeLessThanOrEqual(Math.max(...siblings.map((one) => one.strength)));
    expect(plum!.light).toBeLessThanOrEqual(Math.max(...siblings.map((one) => one.light)) + 0.01);
  });

  it('never use the colour of now, and none is dim at night', () => {
    for (const scheme of ['light', 'dark'] as const) expect(segments(staffThemes[scheme].color).map((segment) => segment.color)).not.toContain(staffThemes[scheme].color.nowMark);
    const night = drawn('dark');
    for (const colour of night.seen) expect(contrast(colour, night.card)).toBeGreaterThanOrEqual(3);
  });
});

describe('the spend card', () => {
  it('speaks the same share of a category as it shows, also of one under a half percent', async () => {
    const spent = (category: string, amount: number) => ({ amount, category, currency: 'INR' }) as const;
    await renderWithTheme(<SpendCard entries={[spent('Hotel', 99_800), spent('Tips', 200)]} label="Spent on this trip" loading={false} partial={false} />);
    expect(screen.getByText('1%', { includeHiddenElements: true })).toBeOnTheScreen();
    expect(screen.getByLabelText('INR by category: Hotel 100 percent, Tips 1 percent')).toBeOnTheScreen();
  });

  it('draws the total smaller rather than cutting it, and says it whole', async () => {
    await renderWithTheme(<SpendCard entries={[{ amount: 1_298_500, category: 'Hotel', currency: 'INR' }]} label="Spent on this trip" loading={false} partial={false} />);
    const amount = () => screen.getByText(/12,98,500|1,298,500/);
    const size = () => StyleSheet.flatten(amount().props.style).fontSize as number;
    await fireEvent(amount().parent!, 'layout', { nativeEvent: { layout: { height: 56, width: 400, x: 0, y: 0 } } });
    const roomy = size();
    await fireEvent(amount().parent!, 'layout', { nativeEvent: { layout: { height: 56, width: 280, x: 0, y: 0 } } });
    expect(size()).toBeLessThan(roomy);
    expect(screen.getByLabelText(/^Spent on this trip: ₹(12,98,500|1,298,500)\.00$/)).toBeOnTheScreen();
  });
});
