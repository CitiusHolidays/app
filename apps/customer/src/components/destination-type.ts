import { typeSteps } from '@citius/ui';

/**
 * The destination's name, set larger than the display style where it is the subject of the view.
 * The loading placeholders size their bars from the same values, so nothing moves when the name
 * arrives.
 */
export const DESTINATION_TYPE = {
  /** The trip screen's photo header. */
  hero: typeSteps.photoName,
  /** The invite's destination card. */
  invite: typeSteps.passName,
} as const;
