/**
 * The app's faces are ready from the first frame: native builds embed them at build time (the
 * expo-font plugin in each app's app.json), so nothing loads at runtime and the splash never waits
 * for type. A build made before the plugin was added shows system type until it is rebuilt.
 */
export function useAppFonts() {
  return true;
}
