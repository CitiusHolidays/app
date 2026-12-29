import { space } from '@citius/ui';

/**
 * How far down a tab's title starts, so it stands at one height on Journeys, Updates and Me. The
 * island or notch pushes the clock down further than the title needs; under a plain status bar it
 * needs a little room.
 */
export const titleTop = (inset: number) => (inset > 50 ? inset - 7 : inset + space.xs);
