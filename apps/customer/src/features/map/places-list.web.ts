import type { Names } from './place';

export const PLACES_VERSION = 'none';

/** The web preview has no map, so nothing is looked up. */
export const findNames = async (): Promise<Names> => new Map();
export const findRegion = async () => ({ country: '', state: '' });
