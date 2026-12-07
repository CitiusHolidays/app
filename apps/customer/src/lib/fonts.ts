/**
 * The app's faces are ready from the first frame. iOS uses Apple's system faces, and Android's
 * (Instrument Serif, Inter 400/500/600, JetBrains Mono 500) are built into the app by the
 * `expo-font` plugin in app.json, so nothing loads at runtime. A build made before the plugin was
 * added shows system type until it is rebuilt.
 */
export function useAppFonts() {
  return true;
}
