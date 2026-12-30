import { OfflineManager } from '@maplibre/maplibre-react-native';

/**
 * The one way to MapLibre's own store. The library has one build for `import` and another for `require`, and a bundle with
 * both registers every native view twice, which closes the app. So it is only ever imported, and what needs it late
 * requires this file instead (`scripts/map-copies.mjs` counts the copies).
 */

/** Deletes the file of the squares it has shown, and makes a new one. */
export const resetStore = () => OfflineManager.resetDatabase();

/** Takes the squares out of the file, which can still hold what was in it. */
export const emptyStore = () => OfflineManager.clearAmbientCache();
