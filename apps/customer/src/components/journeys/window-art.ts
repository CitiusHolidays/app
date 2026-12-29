/**
 * The plane window's pictures and its measures. A window is 52 by 70 units, whatever size a unit is,
 * and is drawn in layers: the recess behind (`back`), the view through the glass, the shade
 * pulled down over it, and the moulding in front (`frame`). The moulding catches the light the
 * shade lets in, so there is one for a window open, one nearly shut and one shut.
 *
 * Large pieces are 1092 x 1470 px (364 x 490 pt at 3x) and decode to about 6.4 MB each; small ones
 * are 360 x 484 px, for the little windows and to stand in while the large ones arrive.
 */
export const WINDOW = { height: 70, width: 52 } as const;

/** The glass inside a window, in units from the window's top left. Its round corners sit behind the moulding. */
export const GLASS = { height: 48.8, left: 9.6, radius: 14.5, top: 10.6, width: 32.8 } as const;

/** How far a shade travels from shut to fully up; its lip stays in sight at the top. */
export const SHADE_TRAVEL = 45.7;

/** How far down the drawn sky starts under a waiting invite, in units, so its first light is what shows. */
export const FIRST_LIGHT = 17.4;

/** What light falls on the moulding: a shade more than this far up is open, any less is low. */
const OPEN_FROM = 0.4;

export type WindowLight = 'low' | 'open' | 'shut';

export function windowLight(up: number): WindowLight {
  if (up <= 0) return 'shut';
  return up < OPEN_FROM ? 'low' : 'open';
}

export interface WindowArt {
  back: number;
  frame: Record<WindowLight, number>;
  shade: number;
}

export type WindowSize = 'large' | 'small';

export const WINDOW_ART: Record<'dark' | 'light', Record<WindowSize, WindowArt>> = {
  dark: {
    large: {
      back: require('../../../assets/images/window/back-night.webp'),
      frame: {
        low: require('../../../assets/images/window/frame-low-night.webp'),
        open: require('../../../assets/images/window/frame-open-night.webp'),
        shut: require('../../../assets/images/window/frame-shut-night.webp'),
      },
      shade: require('../../../assets/images/window/shade-night.webp'),
    },
    small: {
      back: require('../../../assets/images/window/back-night-small.webp'),
      frame: {
        low: require('../../../assets/images/window/frame-low-night-small.webp'),
        open: require('../../../assets/images/window/frame-open-night-small.webp'),
        shut: require('../../../assets/images/window/frame-shut-night-small.webp'),
      },
      shade: require('../../../assets/images/window/shade-night-small.webp'),
    },
  },
  light: {
    large: {
      back: require('../../../assets/images/window/back-day.webp'),
      frame: {
        low: require('../../../assets/images/window/frame-low-day.webp'),
        open: require('../../../assets/images/window/frame-open-day.webp'),
        shut: require('../../../assets/images/window/frame-shut-day.webp'),
      },
      shade: require('../../../assets/images/window/shade-day.webp'),
    },
    small: {
      back: require('../../../assets/images/window/back-day-small.webp'),
      frame: {
        low: require('../../../assets/images/window/frame-low-day-small.webp'),
        open: require('../../../assets/images/window/frame-open-day-small.webp'),
        shut: require('../../../assets/images/window/frame-shut-day-small.webp'),
      },
      shade: require('../../../assets/images/window/shade-day-small.webp'),
    },
  },
};
