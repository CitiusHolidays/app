import type { ComponentRef } from 'react';
import type { View } from 'react-native';

/** A mounted view, as a ref holds it. */
export type ViewHandle = ComponentRef<typeof View>;

/** Where a view sits on the screen, top edge and height in window points. */
export interface Frame {
  height: number;
  y: number;
}

/**
 * Whether the count with its everyone-here seal is on screen: at least half of it shows inside the
 * screen's own area (under the header, above the bottom edge). A hero scrolled away, or more than
 * half under the header, does not count.
 */
export function sealInView(hero: Frame | null, viewport: Frame | null): boolean {
  if (!hero || !viewport || hero.height <= 0) return false;
  const shown = Math.min(hero.y + hero.height, viewport.y + viewport.height) - Math.max(hero.y, viewport.y);
  return shown >= hero.height / 2;
}

/**
 * How the last tap of a stop is announced (R11). The seal popping, the ticker rolling to "All" and
 * the success buzz are the message when the count is on screen; a toast with the tick grid would
 * say it twice. It still comes when the count completes where the seal is out of sight (scrolled
 * down a long list), so the moment is never silent.
 */
export function completionToast(sealShown: boolean): boolean {
  return !sealShown;
}

/** A view's frame in the window, or null when it is not mounted. */
export function frameOf(view: ViewHandle | null): Promise<Frame | null> {
  return new Promise((resolve) => {
    if (!view) {
      resolve(null);
      return;
    }
    view.measureInWindow((_x, y, _width, height) => resolve({ height, y }));
  });
}
