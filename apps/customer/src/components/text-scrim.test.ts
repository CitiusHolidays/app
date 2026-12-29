import { customerDarkTheme, customerTheme } from '@citius/ui';

import { waterColours } from '@/features/trips/cover';

import { HERO_SHADE } from './text-scrim-hero';

jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://www.citiusholidays.com' }));

type Rgb = [number, number, number];
const rgb = (hex: string) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)) as Rgb;
const over = (top: Rgb, alpha: number, under: Rgb) => top.map((value, at) => value * alpha + under[at]! * (1 - alpha)) as Rgb;
function light(colour: Rgb) {
  const [r, g, b] = colour.map((value) => (value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4)) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a: Rgb, b: Rgb) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);

const WHITE: Rgb = [255, 255, 255];
const BASE83 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz#$%*+,-.:;=?@[]^_{|}~';
/** A photo whose average is this colour. */
function photoOf([r, g, b]: Rgb) {
  let value = r * 65_536 + g * 256 + b;
  let digits = '';
  for (let index = 0; index < 4; index += 1) {
    digits = BASE83[value % 83] + digits;
    value = Math.floor(value / 83);
  }
  return { path: '/a.webp', placeholder: `U0${digits}` };
}
const LEVELS = [0, 64, 128, 192, 255];
const PHOTOS = LEVELS.flatMap((r) => LEVELS.flatMap((g) => LEVELS.map((b) => photoOf([r, g, b]))));

describe.each([
  ['day', customerTheme],
  ['night', customerDarkTheme],
])("the shade behind the trip header's words, by %s", (_name, theme) => {
  const words = rgb(theme.color.onNavy);

  it('holds them at 4.5:1 over plain white, whatever colour the photo gives the water', () => {
    // The name starts at the second stop. The rest of the words stand further down, where it is stronger.
    const { alpha } = HERO_SHADE.photo.turn;
    for (const photo of PHOTOS) {
      const { foot, lake } = waterColours(theme.color, photo);
      for (const strength of [alpha[1], alpha[2]]) expect(contrast(words, over(rgb(lake), strength, WHITE))).toBeGreaterThanOrEqual(4.5);
      expect(contrast(words, over(rgb(foot), alpha[3], WHITE))).toBeGreaterThanOrEqual(4.5);
      // The phone's own clock and icons are white.
      for (const strength of HERO_SHADE.clock.alpha.slice(0, 2)) expect(contrast(WHITE, over(rgb(lake), strength, WHITE))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("takes the photo's own colour, and the drawn sky's night without one", () => {
    const [blue, sand] = [waterColours(theme.color, photoOf([129, 169, 199])), waterColours(theme.color, photoOf([182, 149, 127]))];
    expect(light(rgb(sand.lake))).toBeLessThan(light(rgb(blue.lake)));
    expect(blue.foot).toBe(theme.color.foot);
    expect(waterColours(theme.color, { path: '/a.webp', placeholder: '' })).toEqual({ foot: theme.color.foot, lake: theme.color.lake });
    const sky = waterColours(theme.color, null);
    expect(contrast(words, rgb(sky.lake))).toBeGreaterThan(10);
  });
});
