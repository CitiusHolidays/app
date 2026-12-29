import type { SavedMap } from './saved-map';

/** The web preview has no map, so nothing of it is kept. */
export const savedMap = (): SavedMap | null => null;

export function deleteSavedMaps() {}

export function finishWipe() {}

export const wipeDue = () => 0;
